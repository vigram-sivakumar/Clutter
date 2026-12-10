# Clutter — Implementation Rulebook

This document governs **how** architecture changes are implemented, not what the architecture is. The architecture itself is frozen in `docs/architecture/frozen-specification.md`, motivated by `docs/archive/legacy/architecture-target.md`, and justified against evidence in `docs/archive/legacy/architecture-assessment.md`. `ARCHITECTURE_RULES.md` and `docs/engineering/architecture-compliance.md` state *what* must be true of the code; this document states *how implementation work must proceed* so that what's true of the code stays true after every change.

Every rule below traces back to one of the three source documents. None of them are new architectural opinions — where this document says "never X," the assessment already found X caused a problem, the target document already decided against X, or the specification already defines a contract X would violate.

**This document is read twice per task: before starting (§1–2) and after finishing (§3–4), with §5–6 as standing background at all times.**

---

## 1. Pre-Implementation Checklist

Complete every item before writing any code. If an item can't be answered, that is itself a signal — see §5 (Failure Conditions).

- [ ] **Which migration phase does this work belong to?** Name the phase from `docs/archive/legacy/architecture-target.md`'s migration plan (Phase 1–6), or state explicitly that this is post-migration feature work built on the completed target architecture. Work that doesn't map to any phase and isn't post-migration feature work is out of sequence — resolve this before continuing (see §5).
- [ ] **Which subsystems are affected?** List every subsystem from the specification's twelve (Platform, Vault Ingest, Vault Domain Model, Sync, Persistence Gate, `PageOperations`, `FolderOperations`, Navigation Router, `DocumentEditing`, `Workspace`, Composition Root, UI/Features) that this change touches, directly or by dependency.
- [ ] **Which public APIs are involved?** For each affected subsystem, cite the exact method signatures from §-numbered sections of `docs/architecture/frozen-specification.md` that are being called, extended, or implemented. If a method doesn't yet exist in the spec, that's a specification gap, not something to improvise around (see §5).
- [ ] **Which ownership rules apply?** Identify the specific rule(s) in `ARCHITECTURE_RULES.md` (numbered 1–12) that bound this work — at minimum, confirm which single facade/subsystem owns the capability being touched.
- [ ] **Which invariants must remain true?** List the specific invariants (from the affected subsystems' "Invariants" sections in the specification) that this change must not violate. Write them down explicitly, not just "the usual ones" — an invariant that isn't named is one that won't be checked.
- [ ] **Which approved behavioural contracts and prohibited states are affected, including indirectly?** Record the impact matrix required by [§7's behavioural preservation gate](#behavioural-preservation-gate-owner-approved-2026-12-01) before editing. A requested outcome cannot implicitly override an existing invariant; identify the precise approved amendment or preserve the original contract.
- [ ] **Which existing implementation is being replaced?** Name the specific file(s)/method(s) being retired, per the target document's migration plan, and confirm their existing test coverage will carry over (per the target plan's stated approach of migrating tests alongside logic, not discarding them).
- [ ] **Which existing implementation must remain untouched?** Explicitly name adjacent subsystems the target document marks "leave alone" or "unchanged" for this phase (e.g., `DocumentEditing` internals per ADR-010, the knowledge-graph builders' internal logic per ADR-004) so they aren't opportunistically refactored as a side effect.
- [ ] **Does this work require changes to the specification?** If the requested work cannot be expressed within the current contracts in `docs/architecture/frozen-specification.md`, stop and produce a specification amendment (a new or superseding ADR) before writing implementation code — do not let the implementation silently become the new de facto specification (see §5, "specification is internally inconsistent" and §4, "handling divergence").
- [ ] **Is there already an approved abstraction that should be extended instead of creating a new one?** Check the capability map and subsystem list for an existing facade method, `PersistenceOperation` kind, or extractor/builder shape that already covers this need. A new abstraction is only justified when none of the existing ones can be extended to cover it (see §2, "new abstractions require justification," and §6, "when a new subsystem is justified").
- [ ] **What is the smallest correct change?** State explicitly what will *not* be touched. This is not a formality — the assessment's central finding was that small features kept expanding into large, uncoordinated changes; naming the boundary up front is what keeps that from recurring.

---

## 2. Implementation Rules

These are the engineering rules followed while writing code, derived directly from the specification's invariants and the assessment's findings about what went wrong without them.

1. **Never write to disk or mutate `Vault` from outside the Persistence Gate or Sync.** (Spec §5, §3; Assessment's finding of three uncoordinated write paths; `ARCHITECTURE_RULES.md` rules 2–3.) If a task seems to require a new write call site, the correct action is adding a `PersistenceOperation` kind to the Gate, never a direct `fileSystem`/`Vault` call elsewhere.
2. **Never give a capability a second owner.** (Spec §6–7; `ARCHITECTURE_RULES.md` rule 1.) Before adding a new method for "create," "save," "delete," "move," "rename," "archive," or "restore" anywhere other than `PageOperations`/`FolderOperations`, confirm the facade doesn't already own this capability under a different name.
3. **Never add a facade method whose entire body is an unconditional forward.** (Spec §8, "Note what is absent"; `ARCHITECTURE_RULES.md` rule 9.) If the new method would just call another method with no added validation, decision, or side effect, the caller should hold a reference to that other method directly instead.
4. **Never duplicate a business rule across files.** (`ARCHITECTURE_RULES.md` rule 5; Assessment's finding of duplicated grouping/page-model logic.) Draft promotion, collision-free naming, and path computation each have exactly one implementation (`PageOperations`'s shared `persistDraft` helper — see ADR-017 — `PagePathResolver`, `MoveService`, respectively) — extend that implementation, never reimplement its logic nearby "because it's easier than importing it."
5. **Never move a responsibility across a subsystem boundary as a side effect of an unrelated change.** (Spec's per-subsystem "must never own" sections; `ARCHITECTURE_RULES.md` rule 7.) If implementing capability A reveals that capability B's logic is misplaced, that is a separate, explicitly scoped task — not a drive-by fix bundled into A's PR.
6. **Never introduce a new abstraction (service, coordinator, builder, facade) without citing which existing one it replaces or which specification gap it closes.** (Assessment's speculative-abstraction findings; `ARCHITECTURE_RULES.md` rule 1 and the compliance checklist's Migration Rules.) "This felt cleaner as its own class" is not sufficient justification; "the specification has no home for this and here is the ADR proposing one" is.
7. **Preserve every public contract listed in `docs/architecture/frozen-specification.md` unless the specification itself is amended first.** (Spec's framing as "the contract implementers build against.") A method signature, invariant, or lifecycle description in the frozen spec is not renegotiable mid-implementation — if it turns out to be wrong, that's a specification-amendment conversation (§4), not a quiet signature change.
8. **Never leave a capability half-migrated across two write paths.** (`ARCHITECTURE_RULES.md` rule 12.) If a PR moves a capability's UI entry point to the new facade but the facade still writes around the Gate (or vice versa), the capability is not done — ship both halves together or not at all.
9. **Never manipulate path strings outside `vault/ingest/VaultPath.ts` and `platform/`.** (Target document §11; `ARCHITECTURE_RULES.md` rule 10.) Any new code that needs a parent directory, a filename, or a folder-membership check calls the `VaultPath` helper, even if inlining feels like less code for this one call site.
10. **Never construct a long-lived subsystem instance outside the Composition Root.** (Spec §11; `ARCHITECTURE_RULES.md` rule 11.) If a new object needs to be shared across multiple consumers, it is wired in `Application.ts`'s `bootstrap()`/`attachVault()`, not instantiated where it's first needed.
11. **Never let UI code import a concrete application-layer or vault-layer class.** (Spec §12; `ARCHITECTURE_RULES.md` rule 6.) Components receive facades and query objects as props; a new component reaching for `new VaultQuery(vault)` or importing `PageOperations` directly is a boundary violation regardless of how small the usage.
12. **Never leave a stub wired to a live UI control.** (Assessment's finding of shortcut handlers throwing at runtime.) A method that isn't implemented yet must not be reachable from a button, menu item, or shortcut a user can actually trigger — either implement it, or disable/remove the control until it is.
13. **Never treat "it's lazy" or "it's disposable" as license to add new unconsumed machinery.** (ADR-004's explicit caveat.) Lazy evaluation and full-rebuild-from-source are properties that make *existing* speculative work cheap to retain — they are not a justification for building new speculative projections, extractors, or indexes without a shipped consumer.
14. **When in doubt, add a method to an existing facade before adding a file.** (Target document §6, Coding Rule 1.) The default answer to "where does this go" should almost always be resolvable by reading the twelve-subsystem list in the specification; reaching for a new top-level file is the exception, not the default.

---

## 3. Code Review Checklist

Run after implementation, before merge. Every item is objectively verifiable against the specification, the target document's migration plan, or the code itself — not a matter of opinion.

- [ ] **Did ownership remain unchanged for every capability not in scope for this task?** (Verify against the capability map in `docs/archive/legacy/architecture-target.md`.)
- [ ] **Does the capability this task targets now have exactly one owner and exactly one write path?** (`ARCHITECTURE_RULES.md` rule 12 — check both halves: facade method and Gate operation.)
- [ ] **Were all invariants named in the Pre-Implementation Checklist actually preserved?** (Check each one named against the diff, not just against intuition.)
- [ ] **Does the final diff preserve the behavioural impact matrix and test integrity?** Review changed, removed and newly added expectations against the accepted baseline; trace every behavioural delta to explicit approval and assert affected prohibited states and cross-interaction paths under §7.
- [ ] **Were dependency directions preserved — no new import points upward per the dependency diagram?** (Compare new import statements against `docs/archive/legacy/architecture-target.md`'s dependency diagram.)
- [ ] **Were architectural boundaries respected — no direct `VaultFileSystem` write call, no direct `Vault` mutation, outside their approved owners?** (Grep the diff for `writeFile`/`deleteFile`/`moveFile`/`addPage`/`replacePage`/`removePage`/`updatePagePath`/`moveFolder` call sites.)
- [ ] **Was a new abstraction introduced, and if so, is it accompanied by a citation of the specification gap or ADR that justifies it?**
- [ ] **Was unnecessary complexity introduced** — a new layer, wrapper, or forwarding method not required by the task's stated scope?
- [ ] **Was dead code produced by this change actually removed** (the retired file/method, not left alongside its replacement "just in case")?
- [ ] **Was duplicate logic eliminated rather than added to** — did this change extend an existing implementation (`PagePathResolver`, `PageOperations`'s `persistDraft`, `MoveService`, etc.) instead of writing a parallel version?
- [ ] **Is the implementation consistent with the exact method signatures and types in `docs/architecture/frozen-specification.md`,** or does it silently diverge (extra parameters, different return shape, different error behavior)?
- [ ] **Does every write path exercised by this change go through the Persistence Gate's queue**, verified by tracing the actual call chain, not by assuming the facade "must" call it?
- [ ] **Were tests added or migrated for every new/changed public method**, per the specification's per-subsystem testing strategy?
- [ ] **Is any UI control wired to a method that isn't fully implemented?**
- [ ] **Does the Composition Root construct every touched subsystem exactly once**, with no new duplicate instantiation introduced?
- [ ] **If this PR is part of a migration phase, does it leave that phase either fully complete or explicitly, visibly incomplete (tracked issue), never silently half-done with both old and new patterns live for the same capability?**

---

## 4. Post-Implementation Verification

Review source-level items at each checkpoint; execute the required verification at final batch acceptance under §7 before considering the task complete.

### Architectural verification
Re-read the specific subsystem section(s) of `docs/architecture/frozen-specification.md` touched by this change and confirm the implemented code matches — public API shape, lifecycle, and ownership — line for line where the spec gives an exact signature.

### Dependency verification
Diff the new/changed import statements against the dependency diagram in `docs/archive/legacy/architecture-target.md`. Any import crossing a layer boundary in the disallowed direction fails verification immediately, regardless of how "obviously fine" it seems for this one case.

### Ownership verification
For the capability this task targeted, confirm there is exactly one file implementing it and exactly one operation kind in the Persistence Gate backing it. For every other capability, confirm nothing changed about who owns it.

### Concurrency verification
If this task touched the Persistence Gate or added a new `PersistenceOperation` kind, run (or write, if missing) a test that enqueues two operations for the same page id and confirms they resolve in enqueue order. If this task touched `Vault` mutation methods, run (or write) a test confirming id/path map consistency after the mutation. Skipping this step is only acceptable if the task provably added no new concurrent-write surface — state why, explicitly, if skipping.

### Public API verification
Confirm every new/changed method matches its specification signature exactly (parameter types, return type, error behavior). If it doesn't match, this is a divergence — handle per the process below, don't let it merge silently.

### Invariant verification
Re-check every invariant named in the Pre-Implementation Checklist against the final diff, not the plan — implementation often reveals an invariant needs a different guard than originally expected. Confirm the actual guard is present, not just the intent.

### Regression verification
Run the full existing test suite for every subsystem touched, not just new tests for the new code. Confirm the specific tests that covered the retired implementation (if this task replaced one, per §1) still exercise equivalent behavior against the new implementation, rather than having been deleted along with the old code.

### Handling divergence from the specification

If verification reveals the implementation had to diverge from `docs/architecture/frozen-specification.md` to be correct or buildable:

1. **Stop before merging.** A divergence that ships silently is exactly how the pre-migration architecture drifted (per the assessment's evolution findings) — a working implementation that quietly disagrees with the spec is better handled the moment it's noticed than left for the next person to discover.
2. **Determine which is wrong: the implementation, or the specification.** If the spec's contract is achievable but the implementation took a shortcut, fix the implementation. If the spec's contract turns out to be genuinely unachievable or wrong once real code was written against it, the specification has a flaw.
3. **If the specification is wrong, write an ADR proposing the amendment** — following the format in `docs/adr/`: Context, Decision, Alternatives Considered, Consequences, Why the chosen approach is preferred. Update `docs/architecture/frozen-specification.md` only after the ADR is accepted, never as an incidental part of the implementation PR.
4. **Never let "the implementation revealed a flaw" become an excuse to relitigate the whole architecture.** The amendment should be as narrow as the actual flaw — a single method signature, a single invariant's exact wording — not a reopening of decisions the ADRs already settled (e.g., don't use one method-signature mismatch as license to reconsider whether the Persistence Gate should exist).

---

## 5. Failure Conditions

Stop implementation immediately — do not proceed by improvising a resolution — in any of the following situations.

- **The specification is internally inconsistent** (two sections describe incompatible behavior for the same subsystem, or a sequence in the "Sequence Specifications" section doesn't match the public API defined earlier in the same document). *Do instead:* document the exact inconsistency and raise it for a specification correction before writing code against either interpretation.
- **A requested change violates a frozen architectural invariant** (e.g., a feature request implies a second write path, or a UI component needs to construct an application-layer service directly to work). *Do instead:* find the way to deliver the requested product outcome within the existing contracts (usually: extend a facade method or add a `PersistenceOperation` kind) before assuming the invariant must bend; if no compliant path exists, escalate as a specification-amendment proposal, not a one-off exception.
- **A requested behaviour conflicts with an approved behavioural invariant, or a test would need to legitimise a prohibited state.** *Do instead:* find a solution preserving both. If no compliant solution exists, stop before editing and obtain an explicit owner-approved amendment identifying the exact changed contract and affected expectations. General approval to proceed is not approval to change an unrelated invariant.
- **Two governing documents contradict each other** (e.g., `docs/archive/legacy/architecture-target.md`'s folder plan and `docs/architecture/frozen-specification.md`'s subsystem boundaries disagree about where something lives). *Do instead:* treat `docs/architecture/frozen-specification.md` as authoritative for contracts and `docs/archive/legacy/architecture-target.md` as authoritative for rationale/sequencing; if the contradiction is substantive rather than cosmetic, flag it for reconciliation rather than picking a side silently.
- **Implementing the requested feature would require inventing a new architecture** (a genuinely new aggregate needing a facade shape not covered by the `PageOperations`/`FolderOperations` pattern, or a capability that doesn't fit the Gate's operation-kind model at all). *Do instead:* stop, and produce a proposal (following the ADR format) for the new pattern before implementing — this is a legitimate outcome of the architecture growing, not a violation, but it must happen deliberately, not as an implementation-time improvisation.
- **The migration phase this work depends on is unfinished** (e.g., a task assumes `PageOperations` exists and is the sole owner of page mutation, but Phase 2 of the migration plan hasn't completed and the old services still exist alongside it). *Do instead:* either complete the dependency phase first, or explicitly scope this task to work correctly against the current, not-yet-migrated state — never write new code assuming a target state that isn't actually true yet.
- **The task cannot be traced to a phase in the migration plan or to explicitly-scoped post-migration feature work.** *Do instead:* classify it first (which phase, or which facade's natural extension) before writing any code — an unclassified task is how "temporary" exceptions entered the pre-migration codebase.
- **An existing test would need to be deleted (not migrated) to make the change pass.** *Do instead:* treat this as a signal the change removes tested behavior rather than replacing it equivalently — confirm deliberately whether that behavior is meant to disappear, and if so, note it explicitly rather than deleting the test silently alongside the code change.

---

## 6. Continuous Architecture Guardrails

Standing rules for evaluating work over time, not just at the moment of one implementation task.

**How to decide whether a new subsystem is justified.** A new subsystem (not just a new file) is justified only when it represents a genuinely new category of responsibility not covered by any of the twelve in the specification — for example, a future "Sync Conflict Resolution" concern that doesn't fit inside `Sync`'s current reactive-reconciliation shape. It is not justified merely because an existing subsystem "feels crowded" — crowding is addressed by splitting along the existing ownership lines (e.g., a new `*Operations` facade for a genuinely new aggregate, per ADR-002), not by inventing a new kind of layer.

**When a new service/facade is allowed.** Only for a new aggregate that doesn't fit `PageOperations`/`FolderOperations` (e.g., Templates, Attachments) — and even then, it must follow the same shape (open/create/mutate/delete backed by the Persistence Gate), not a novel structure. A new facade for an *existing* aggregate's capability is never allowed — extend the existing one.

**When code should be merged instead of expanded.** Whenever two files independently implement the same shape for different triggers (the historical example: `persistSyncedPageDocument` and the Gate's write-parse-rebuild-replace step) — the fix is a shared internal helper called by both entry points, not a third implementation, and not leaving the duplication in place because "they serve different callers."

**How to detect duplicate ownership.** Before merging any PR that adds a method to any facade, grep for existing methods elsewhere in the codebase with similar names or the same verb (create/delete/move/rename/archive/restore) applied to the same aggregate. Two hits for the same verb-and-aggregate pair outside of one designated owner is duplicate ownership by definition, not a judgment call.

**How to detect accidental layering violations.** Diff new import statements against the dependency diagram on every PR — not just when a violation is suspected. An import from a lower layer into a higher one, or from a sibling subsystem into another sibling it isn't listed as depending on in the specification's per-subsystem "may depend on" section, is a violation regardless of how small or well-intentioned the specific import is.

**How to evaluate future pull requests against the architecture.** Every PR — architectural or ordinary feature work — is evaluated against §3 (Code Review Checklist) as a matter of course, not only when a reviewer suspects an issue. A PR that passes ordinary code review (readable, tested, does what it says) but fails the architecture checklist does not merge on the strength of the former; the two are independent gates, and the second one exists specifically because the pre-migration codebase's individual services were, by and large, well-written and well-tested in isolation — that was never what went wrong.

**The standing test for architectural health.** Periodically (and always before starting a new migration phase), re-ask the assessment's own question: for a handful of recently-shipped capabilities, is there exactly one file a new contributor would need to open to understand the whole thing, and exactly one write path underneath it? If the answer starts becoming "no" for new work the way it was for the pre-migration codebase, that is the signal to pause feature work and address it — not a signal to write a more detailed rule, but to recognize a rule already exists and isn't being followed, and ask why.

---

## 7. Mandatory architecture and regression gate (all contributors and AI agents)

This is a hard, repository-wide acceptance rule for every implementation batch, including bug fixes, refactors, dependency/configuration changes and presentation/CSS changes. Source and contract review apply at every development checkpoint; full execution is scheduled at final acceptance. It applies to ChatGPT, Codex, Claude, Cursor, Copilot, other agents and human contributors equally. Small diffs, direct-to-development-branch work and urgent requests are not exemptions. Documentation-only changes still require a scope/diff and consistency review, but do not require unrelated runtime tests.

Follow this sequence; do not skip or reorder steps:

1. **Identify the root cause and baseline.** Inspect the current branch, actual implementation, relevant decisions and tests. Reproduce the reported failure where possible. Record the current test baseline and distinguish observed evidence from hypotheses. Do not treat a symptom, CSS workaround or speculative rewrite as a root-cause fix.
2. **Check architectural and behavioural contracts.** Identify the owning subsystem, source of truth, dependent components, invariants, and existing accepted behaviour. State what must remain unchanged. CSS, DOM geometry, focus, event handling and keyboard interaction can share a behavioural contract; a styling-only label is not proof of isolation. Escalate conflicts before editing under §5.
3. **Implement the smallest complete root-cause correction.** Extend the existing owner and inventory/migrate all affected consumers of that responsibility together, not individual symptoms. Record the old path's retirement or an explicit, justified exception. Do not introduce a parallel state, write path, wrapper, event handler, or abstraction merely to bypass the root cause. Add a regression test for the defect, covering both logical state and visible behaviour where applicable. Do not delete, weaken, skip or rewrite acceptance tests merely to make a change pass; an intentional behaviour change must be explicitly authorised and reflected in the relevant contract.
4. **Review every checkpoint and verify the whole affected system at acceptance.** Review the production/test diff against §§1–4 and the compliance checklist. Add or migrate affected regression assertions at each step. Focused diagnostic checks are permitted; full regression, required type/build, affected/cross-subsystem and architecture checks run on the final batch candidate under the cadence below. Record exact commands, outcomes and missing evidence. Resolve or escalate known failures; do not silently redefine acceptance.
5. **Verify real runtime behaviour at acceptance where required.** DOM-only tests cannot establish native layout, focus, pointer capture, IME, clipboard, selection painting or keyboard delivery. Execute relevant end-to-end and native Tauri/WebKit checks on the final changed revision; exercise combinations and reversals. Missing native evidence leaves the candidate unverified.
6. **Commit candidates during development; approve before promotion.** Source-reviewed coherent checkpoints may be committed/pushed to a dedicated testing branch without full regression. A candidate is not acceptance. Before promoting to shared development/main or releasing, all required checks must pass on the exact candidate and the owner must approve. Report evidence, deviations and SHA. No force-push, test bypass or unapproved release.

### Behavioural preservation gate (owner-approved 2026-12-01)

This gate is mandatory for every runtime change in every subsystem, including bug fixes, visual changes, refactors and internal testing-branch checkpoints. Its pre-edit and pre-publication reviews apply to every checkpoint; execution is governed by the final acceptance cadence below. Its purpose is to prevent an implementation from meeting a new requirement by silently breaking a previously accepted one.

**1. Before editing — establish the behavioural baseline.** Read the applicable binding specification, ADRs, ODRs, accepted product decisions and owning subsystem contracts, not just the changed file or its nearest test. Trace the actual shared owner, state transitions, event/transaction paths, transitive callers and dependent operations. Compare the accepted behaviour with current source and tests; current code and historical research do not by themselves override a binding decision. If a relevant invariant is buried in a prior approved decision, record it in the owning contract with its provenance rather than inventing a new policy. If the accepted behaviour cannot be established, report the gap; do not guess or silently redefine it.

Record a compact impact matrix in the task/batch ledger, PR or durable decision/verification record, with one row per affected contract or meaningful interaction family:

| Binding contract and source | Owner and affected operation(s) | Preserve / explicitly approved change | Required positive and negative assertions | Evidence / outstanding checks |
| --- | --- | --- | --- | --- |
| Exact clause or decision link | Actual state/transaction owner and dependent entrypoints | Expected behaviour, forbidden state and any exact superseding approval | Existing and additional test identifiers, applicable combinations and real-runtime checks | Baseline, candidate revision, observed result or reason not run |

Keep the matrix proportional to the actual dependency reach. Include indirect effects (selection clearing on document change, event precedence, focus transfer, async completion, history, persistence, read-only mode, failure recovery) where relevant. State exclusions and why they are unaffected. Do not create speculative work or duplicate authoritative subsystem documents just to fill a matrix.

**2. Contract precedence — no implicit supersession.** A new UX request authorises only its stated delta. All other approved behaviour, architectural invariants and safety guarantees remain unchanged. General permission to implement, a convenient implementation, a green suite, a proposed example or an agent's own recommendation does not authorise an incompatible side effect. If the new request and an existing invariant cannot coexist, follow §5 and obtain an explicit owner-approved amendment before editing the conflicting behaviour; record precisely which clause is superseded and which remain binding.

**3. Test integrity — protect the invariant, not the patch.** Review the acceptance expectations in the previously verified runtime baseline and all test changes (including new tests) against the impact matrix. Removing, weakening, skipping, narrowing or inverting a protected assertion is forbidden. An approved behaviour change may migrate only the expectations it explicitly supersedes; document the approval and preserve all unaffected assertions. Never use a new test whose expected outcome is a known prohibited state. If existing tests miss a protected invariant, add a regression test at the shared owner and applicable real entrypoint; do not reinterpret missing coverage as permission. A changed fixture or test count is not evidence of equivalence.

**4. Verify meaningful interactions and forbidden states.** For each affected contract, assert both the intended result and absence of the prohibited result. Test sequences, both directions, boundaries, reversals, failures and shared consumers where applicable. For editor operations this includes source, logical selection, visible selection/caret, navigation, focus, history, clipboard and read-only ownership; for persistence/concurrency this includes actual content, admission, ordering, durability/reconciliation and failure side effects. Use deterministic tests through real command/transaction and integration entrypoints where possible, not mocks that replace the behaviour being protected. For a defect regression, establish that the test detects the old defect (run against the defective revision or a controlled counterexample where feasible) and passes against the correction. If this cannot be executed, record the limitation, inspect the counterexample and leave the evidence unverified; do not claim a red/green run. Native browser/platform behaviours still require the actual runtime checks in step 5 above.

**5. Pre-publication regression prevention review.** Re-read the final production and test diff against the matrix and the verified baseline, independently of the implementation rationale. Check for unlisted behaviour changes, interactions not exercised, expectations that legitimise forbidden states, missing negative assertions and accidental weakening of coverage. Resolve known defects and contract/test-design gaps before publishing a candidate. A passing total alone is not sufficient. Report the specific reviewed invariants, approved changes, test evidence, unverified checks and scope exclusions in the milestone summary. Do not claim implementation acceptance while any required evidence is missing.

**6. Regression ownership and unavailable execution.** The implementing contributor/agent must perform the analysis, test design, available verification and correction; the owner is not the regression discovery mechanism. Use available automated, end-to-end and native execution before requesting owner acceptance. Native checks remain a necessary independent gate when applicable; automation and source review cannot prove native geometry/focus/keyboard behaviour. If the necessary environment is inaccessible, use only the existing isolated testing-branch exception after the above source and test-integrity review, with exact outstanding checks and the smallest actionable local verification batch. Do not repeatedly send the owner broad manual checklists for predictable defects, request acceptance of a known broken candidate, promise zero regressions, or claim checks that were not run. No promotion while the acceptance gate is blocked; correct known failures before proceeding with dependent work. Related, source-reviewed implementation may continue when execution is merely scheduled for the final gate, not when a known contract failure makes it unsafe.

### Portable-first test authoring and execution

The default for new regression coverage is a platform-independent automated test. This is a test-design rule, not a change to product architecture, ownership or release acceptance; execution follows the final batch cadence below.

- **Portable by default:** place application unit/integration/full-stack regressions in the existing colocated Vitest inventory. Exercise real owning services, public commands and transactions; use the existing in-memory filesystem, watcher and injected native boundary doubles where the assertion does not depend on OS behaviour. Test positive/negative outcomes and interacting operations. Keep fixtures deterministic, disposable and independent of user directories, locale, timezone, live network, and installed native applications. Test platform-specific business decisions via explicit inputs or boundary responses rather than the host OS. Use jsdom only for DOM contracts it can actually establish.
- **Native only when essential:** real APFS guarantees, native authorization/bookmarks, OS Trash, actual file-watcher semantics, IPC runtime permissions, native WebKit geometry/focus/IME/clipboard/input delivery, Sparkle installation, and packaged macOS behaviour remain native where their assertions require it. Keep native Rust and real-app automation in their existing owners. For each new native-only test, record in its source or change evidence the invariant that cannot be proven portably, why a boundary double is insufficient, and the relevant native invocation. Add complementary portable tests for separable policy and state transitions. Do not duplicate an entire portable suite natively.
- **No coverage substitution:** never skip a test solely because Linux is the host, weaken assertions, move a portable test into the native suite to hide a failure, replace real business logic with a mock, or add production abstractions/conditional behaviour solely for test portability. Investigate the cause of cross-platform failures; if a truly native assertion was misplaced, preserve the assertion in its native owner and document the change. Preserve existing feature-dependent and ignored-test decisions; no new exceptions without review.
- **Execution:** `npm run verify:portable` runs all existing Vitest files and the portable tooling/build checks on Linux or macOS. `npm run verify:native` runs the locked default Cargo test suite on macOS without rerunning Vitest; use the existing automation and packaged acceptance runbooks for required real-app cases. These are complementary entry points, not replacement acceptance criteria. The original `npm run check:release` retains its combined checks. No CI provider, cloud machine, paid service, publishing, or credentials are required by the new entry points. Consult [testing commands](../testing/README.md#portable-and-native-verification) for prerequisites and limitations.
- **Review and evidence:** classify each new/changed test as portable or native-required in the change review. Record the exact candidate SHA, executed platform, command, outcome, skips and missing evidence. A portable pass never waives native or manual verification required by this rulebook, and a source-reviewed classification is not a demonstrated Linux pass. Before declaring a test portable, verify its behaviour on Linux when available; if unavailable, retain the explicit evidence limitation.

### Final batch verification cadence (owner-approved 2026-12-10)

This supersedes the intermediate execution cadence approved 2026-11-29 and generalises the snapshot programme's 2026-12-06 scheduling exception. It changes when checks execute, never what must pass. The owner directs full regression at the end, manually, before merge — not after each development commit.

- **Read-only audit/documentation:** pin revision, review source/contracts and document scope, exclusions and diff consistency; no unrelated runtime tests.
- **Internal development checkpoint:** review owner, all affected consumers, contracts, test integrity, dependency direction and actual diff. Add/migrate assertions with the change. Commit coherent checkpoints on a dedicated `testing/<task>` branch; record SHA and unexecuted checks. Focused type/build/architecture checks and targeted tests are permitted when useful; neither full regression nor execution of every affected suite is required for each checkpoint. Never misreport results or ignore a known failure. Do not mix unrelated batches.
- **Final acceptance, before promotion:** review the complete candidate independently of the implementing rationale; use a separate reviewer/session where available and disclose self-review otherwise. Examine duplicate owners, parallel mechanisms, unnecessary abstractions, unused/retired paths, dependency boundaries, documentation and test integrity. Run the complete unfiltered portable regression/build/tooling/architecture suite, applicable native verification, dependency advisories and required real-app interaction checks on the exact clean committed candidate. All editor/table and durability/native contracts remain binding. Execute manually using the existing verification commands or the manual GitHub workflow, with separate real-app evidence as needed.
- **CI scheduling:** the hosted Clutter verification workflow uses only `workflow_dispatch`; no push or pull-request event automatically starts the full gate, including on main. Existing branches must contain the updated workflow before their pushes follow this cadence. A manual run on the final candidate is required for hosted evidence; local equivalent evidence and applicable native checks follow the same acceptance contract. Do not confuse manual scheduling with optional acceptance or assume branch protection is configured.
- **Failure and promotion:** fix failures in the same batch, reverify changed runtime/configuration, and record exact SHA, commands, platforms and results. Missing, skipped, cancelled or failed required evidence blocks promotion. No weakening/filtering tests or new exceptions to pass. Promote the exact verified runtime tree only with owner approval; main advancement is fast-forward only. Reuse evidence for documentation-only commits only after proving non-documentation/runtime and verification inputs unchanged. Full release checks still run on the final packaged candidate; no intermediate release.

Maintain a proportional ledger of root cause, owner, consumer inventory, invariants, approved changes, dependency/test scope and evidence. Source review supplements, never replaces, execution. The historical snapshot scheduling exception is superseded by this repository-wide manual final-batch cadence; its historical evidence remains intact.

### Isolated testing-branch candidate publication (owner-approved)

A dedicated testing branch may contain source-reviewed, explicitly unverified implementation checkpoints during a coherent batch even when execution is available but intentionally deferred. Complete the behavioural preservation pre-publication review and add/migrate coverage; record base, candidate SHA and unexecuted checks. When an execution environment is unavailable, provide the smallest actionable verification procedure. This is a review/validation branch, not shared development or distribution. Resolve known failures without dependent work that relies on broken contracts. No test bypass, force-push, promotion or release before required final evidence and explicit approval. Documentation-only governance amendments require scope/diff/consistency review.

### Required table and editor regression contract

Before any further table enhancement, establish a verified stability checkpoint on the active development branch. Audit the changes since the last accepted table-engine baseline using `docs/archive/legacy/table-rewrite-progress.md` and actual Git history; do not assume historical acceptance applies to newer commits.

Preserve these invariants:
- Markdown is the sole document source of truth; root CodeMirror owns the only document transaction stream and undo/redo history (ADR-034).
- At most one active nested cell editor per root editor; inactive cells render static HTML; read-only embeds never mount editable cell editors.
- The table engine owns validated parsing, commands and exact-source serialization. The interaction controller owns logical table selection, navigation and editing; document selection belongs to root CodeMirror. Rendered highlights are derived state, not another selection owner.
- The projection owns stable cell DOM/address mapping. Pointer ownership must remain stable through cross-cell dragging, reversal and horizontal scrolling. Geometry changes must not invalidate cell addresses, focus or logical selection.
- CSS owns presentation; it must not substitute for logical interaction fixes. Preserve automatic bounded column sizing, centred breakout, scrolling and independent control gutters. No manual column resizing unless explicitly approved.
- A selection visual update must not mutate Markdown or add a history event. Copy, cut, delete, paste, typing and history must operate on the correct owner and source range.
- Rendered embeds are atomic objects, not editable text positions. Preserve the [embed atomicity invariant and interaction coverage](../decisions/embed-block-boundaries.md#permanent-embed-atomicity-invariant) when that decision is applicable; explicit source-edit mode and incomplete/raw source are distinct from rendered-object interaction.

For every coherent table/editor runtime batch, verify the applicable automated cases, full app regression and native smoke scenarios together at acceptance; internal steps follow the final batch cadence above: parsing/serialization and structural commands; typing and empty cells; Enter/Shift+Enter (edit destination with caret), Tab/Shift+Tab and arrows; Cmd/Ctrl+A from root and cells, Escape and selection transfer; forward/reverse rectangular drag, cell padding, full-range selection, edge auto-scroll, pointer release/cancel and reordering; clipboard/paste; undo/redo after mixed operations; add row/column, handles and drop indicators; centred table expansion and narrow/overflowing panes; document-range highlights for tables/images/PDFs/notes/placeholders versus cell/axis/object selections; light/dark rendering; read-only nested embeds and IME. Existing accepted behaviours must remain intact unless the owner explicitly changes them.

Record the result in the progress ledger for each verified table milestone. CI should enforce the automated regression checks as a required merge gate; native verification remains a separate acceptance gate. A repository instruction is not proof that CI or branch protection is configured.

---

## Operational Contract

For every future implementation task:

1. Read this document in full.
2. Read the specific sections of `docs/architecture/frozen-specification.md` (and, if rationale is unclear, `docs/archive/legacy/architecture-target.md` and `docs/archive/legacy/architecture-assessment.md`) relevant to the task.
3. State explicitly, before writing code, which items in §1 apply and what they resolve to for this task.
4. Implement only within the rules in §2, treating any needed exception as a trigger for §5, not a judgment call to make silently.
5. Review each checkpoint under §§1–4; execute every required verification step at final acceptance under §7 before promotion. The final acceptance requirements remain binding.
6. Report — in the PR description or task summary, not buried in a comment — any point where implementation diverged from the specification, why, and whether it was resolved by fixing the code or by proposing a specification amendment. A clean report with nothing to disclose is the expected common case, not a formality to skip because nothing seemed to happen.
