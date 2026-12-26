# Clutter rebuild working rules

Read [START-HERE.md](START-HERE.md), root [AGENTS.md](../../AGENTS.md), and the
[mandatory Structured architecture rules](../architecture.md#mandatory-architecture-rules).
Product and table contracts in this folder own confirmed target behavior.
Historical class/API specifications are retired; Git history is the archive.

- Work on the user-authorized Structured task branch.
  Clutter Markdown is the independent main worktree. Inspect/preserve user work;
  no reset/clean, main switch, automatic commit or push. Merge only with explicit
  user approval and after the ledger completion gate below. The user applies
  delivered incremental patches when working outside the shared writable checkout.
- User explicitly authorizes complete replacement: both full/compact Markdown,
  CM6, old vault/persistence/domain/native logic, UI controllers, tests and docs.
  Keep only code that fits the selected architecture. No courtesy reuse, compatibility
  façade, duplicate writer or existing-user/data migration project.
- One Core/SpaceService and command catalogue. UI/CLI/MCP are peer clients. Rust and
  desktop runtime own mechanisms, not semantic page/task/save/undo policy.
- One shared React web UI/editor for Mac/Windows/future browser. PM owns editable DOM;
  React owns surrounding components. Do not restore OS-specific feature UIs or React
  body mirrors. Implement NodeView renderer adapters when rich components need them.
- Page/window/pane/context identities and lifetimes differ. Closing/navigating a view
  never silently discards pending work/history. Window close guards every retained
  page and unresolved mutation, not just the visible editor.
- No active product/test imports from docs/research/hardcoded node_modules. Module
  directions in ../../tools/check-boundaries.mjs enforce the selected split. Exact
  native locks are checked in; no old experiment cache or new lock export required.
- Root command is npm run desktop. Current builds/locators use Git metadata
  clutter-structured53. New product entry does not consume old proof sessions.
  Use synthetic content until installed format/security/durability gates close.
- Confirmed table/keyboard behavior survives the teardown: Enter down same column
  stops at bottom; Shift+Enter inserts a break; final Tab stays; Escape retains cell
  highlight without caret; selected-mode Tab moves highlight, Enter edits; triple
  click selects text; axis handles preserve active cell/caret/focus. The implemented table behavior and scoped native results are recorded in
  rebuild/table-insertion.md.
- Preserve user-observed prior native passes and intermittent/unreproduced caret
  risk. No repeated old manual/profiling suite for bookkeeping. H11 input/presentation
  measurement stayed blocked; no latency ranking was established. F010 ends that
  research as an implementation-entry prerequisite. Do not restart it unasked.
- Integration access remains one connection per user/device across local Spaces by
  default, optional restrictions, no per-Space enrollment codes. Tasks retain one identity/location with eventual full-page body/properties scope;
  stage3 UX starts them inline until explicit icon conversion. No semantic subtasks.
- Update current checkpoint and scoped evidence for
  meaningful changes. Separate Linux integration checks, user manual observations,
  native compile results and shipping qualifications. Deleted obsolete tests are not
  passing tests. Run checks relevant to the change, not a growing research project.
- For patch handoffs outside the shared writable checkout, deliver source-only
  incremental patch ZIP against the latest delivered tree; verify apply/reapply/main
  refusal. For authorized local branches, edit the actual checkout, review the diff
  and include the ledger in related commits only when authorized. No generated
  binaries/cache/private sessions. Download names in quoted user Bash paths use
  SPACES.

## Task ledger and AI handover

`WORK_IN_PROGRESS.md` at the repository root is one temporary, branch-local
recovery ledger for an active investigation, discussion, implementation or
multi-step task. This is the canonical workflow linked from root AGENTS.md.
Self-contained work with no handover needs no new ledger.
Existing product contracts, architecture decisions, development documentation,
and qualification records remain the permanent authorities. Link to them instead of copying their contents.

### Lifecycle and contents

- Before substantial work, inspect the authorized branch, current commit,
  worktree and relevant instructions. Create the ledger if absent; otherwise
  reconcile it before continuing. Do not overwrite unrelated work or switch
  to another branch merely to create a ledger.
- Update it without prompting at every decision, new evidence, checkpoint,
  blocker or verification change, including when stopping mid-discussion.
  Replace stale status and next steps rather than appending a chat transcript.
  Keep a single ledger on the task branch, including successive task phases.
- Include the ledger update in each related **user-authorized** Git commit;
  record the resulting commit references at the next update. This is not
  authorization to commit, stage unrelated changes or push automatically.
  Record uncommitted work explicitly; never invent a commit or imply that
  tests on a dirty tree verify a particular commit.
- At minimum, keep the following fields current:

  | Field | Required detail |
  | --- | --- |
  | Objective | Authorized scope, non-goals and task outcome sought. |
  | Git | Active branch, starting baseline SHA, last reviewed revision, uncommitted changes and latest published checkpoint if any. |
  | Phase | Current phase and status; completed work with associated commits. |
  | Decisions | Approved decisions and rationale; proposed decisions, rejected alternatives, unresolved questions. |
  | Evidence | Actual owners and entry points, affected consumers, investigation findings and source links. |
  | Work remaining | Dependencies, risks, blockers and relevant temporary cleanup. |
  | Verification | Exact commands or manual checklist, tested revision or worktree, environment, results, unrun checks and final-gate status. |
  | Next action | One exact actionable continuation, or the specific question/approval on which work is paused. |

### Recover an existing task

Read repository instructions, find the ledger, inspect the actual branch,
Git history and worktree, and reconcile evidence, source and decision authority.
Treat the ledger as a navigation aid, not as proof. Independently challenge
material assumptions and fix stale or contradictory entries. Reuse valid
verification evidence without replaying unrelated previously passed checks.
If the ledger is absent on unfinished work, recover from Git and permanent
records within authorized scope. Give a brief resumption summary that names
the current checkpoint and outstanding action.

Distinguish **proposed** (not approved), **approved** (explicit user decision or
recorded standing authority), **implemented** (code/docs exist),
**source-reviewed** (checked against actual changes and architecture),
**verified** (named automated or manual check actually passed, with its scope),
and **accepted** (explicit user acceptance). These are distinct facts, not
automatic progression. Distinguish failure, blocked and pending separately.
Do not infer approval, native behavior, or a successful test from code changes,
a proposal or an earlier unrelated result.

Resume only the previously authorized scope. If the handoff is a discussion,
continue it and obtain any outstanding decision before implementation. Respect
the one-question-at-a-time Stage 3 UX workflow and the one-capability-at-a-time
delivery rule. Complete the mandatory architecture review and relevant
UI/CLI/MCP, native and durability checks at their actual scope.

### Completion and merge gate

- Before merging, move enduring decisions into the existing product/architecture
  decision authority and retain necessary scoped verification evidence in the
  existing permanent records. Resolve outstanding work or obtain explicit user
  approval to exclude/defer it. Do not claim broader qualification than observed.
- Delete the temporary ledger in a normal, user-authorized Git commit on the
  task branch. No ledger may be present in the merge candidate targeting main,
  and history must never be rewritten to remove it.
- Perform final verification and the mandatory completion review against the
  exact candidate commit (including ledger removal), with a clean worktree.
  Record results and limitations against that SHA in the permanent verification
  record or the review's durable check evidence. If final
  checks reveal further work, recreate the ledger and continue this lifecycle;
  repeat the cleanup and final verification after resolution.
- Do not merge without the user's explicit approval. No automatic commit,
  push, history rewrite or main switch is implied by this workflow.

### Permissions and investigation-only work

Ledger maintenance never overrides a read-only, research-only or
investigation-only no-modification instruction, or filesystem permissions.
When repository modifications are prohibited, supply the equivalent handover in
the conversation and clearly state that the ledger was not created/updated.
Keep secrets, private Space data, credentials, generated builds and raw private
logs out of the ledger and Git.

## UX agreement from stage3 onward

Before implementing a new stage of editor or surrounding UI work,
discuss expected UX with the user. Ask ONE question at a time, record their answers
and resolve that stage's UX before coding it. Do not batch questions or infer the
new UX from retired controllers/sample UI. Do not re-ask already confirmed behavior.
This is the requested product workflow, not permission for more architecture research.

## Mandatory completion review — every change

Apply the [required architecture review](../architecture.md#required-review-for-each-task)
to the actual source and final diff. When learning from Markdown main, check
every imported dependency against the Structured owners before reusing it.
Carry the same review into resumed work and handoffs.

### Library-provided behavior

User instruction 2026-12-16: use what the library provides out of the box; when
the required behavior is unavailable, stop and ask. Inspect the installed,
pinned public API, plugin, stylesheet and defaults before writing interaction
code. Reuse upstream commands/selection types instead of implementing custom
selection, gesture or deletion algorithms. Do not patch internals or create a
custom fallback to conceal a missing capability. Record library support and
required application integration in the existing ledger. When upstream defaults
conflict with an already approved product rule, describe the concrete difference
and obtain the user's decision before changing behavior or retaining an override.
This does not authorize wholesale rewrites of unrelated accepted capabilities.

Explicit exception2026-12-17: user approved the macOS termination adapter after
being told the pinned stack lacks a public cancellable Dock/normal OS quit hook.
Use an application-owned public Cocoa delegate proxy, preserve framework delegate
callbacks and route requests to the existing all-window/shared save-protection
guard. No framework class mutation/fork, duplicate semantic owner or Force Quit/
power-loss claim. See [scoped implementation/evidence](rebuild/view-lifecycle-review.md#remaining-quit-entry-points-and-in-flight-evidence--2026-12-17).

User explicitly requires the WHOLE architecture check on every task, not only a
CLI/MCP test: remove superseded implementations; search for duplicate behavior/owners;
verify package/platform boundaries; confirm UI, CLI and MCP use the same accepted
Core and persistence path, with interactive history remaining context-owned. Verify
relevant real CLI/MCP client behavior and record the evidence. Keep one shared
indentation transform and one policy-driven insertion/conversion path where these
behaviors apply; no UI/native/CLI forks or leftover alternative handlers.
Distinguish automated/Linux evidence from actual Mac/manual results. The dedicated Mac CLI/MCP milestone passed at its recorded scope.
Keep relevant peer-client checks part of subsequent implementation.

### Integration evidence required for completion

For each meaningful capability, identify the acceptance behaviours and the
integration boundaries they exercise in the existing task ledger. Extend existing
tests and records; do not create a parallel checklist or documentation system.
For cross-cutting work, record a compact impact matrix before editing. Link
each affected contract to its owner, the behaviour to preserve or change,
the success and failure cases to verify, and the evidence or outstanding check.

- Review required runtime dependencies end to end: JavaScript, framework CSS,
  assets/fonts, package exports, build transforms, native configuration and
  permissions where relevant. Confirm required files/rules reach the actual
  served/bundled application; an import or source declaration alone is not proof.
- Match each claim to evidence at the appropriate level:

  | Claim | Evidence required |
  | --- | --- |
  | Model/command behaviour | Actual editor/Core tests, including relevant identity, history, conflict and persistence cases. |
  | Framework/app integration | Tests using the built application or emitted assets/configuration; verify the dependency is delivered and used. |
  | Native presentation/input | Scoped observation on the target runtime for caret/selection paint, focus, IME or OS gestures; jsdom cannot establish these. |
  | Completion/acceptance | Recorded results for required behaviours, unresolved failures and explicit user acceptance where required by the working agreement. |

- For a reported defect, trace the path from user action through model,
  rendering/presentation and packaging. Establish a regression that fails at
  the faulty boundary before the correction where feasible; record any limits
  of reproduction. Fix the owning integration and remove superseded workarounds.
- Run available automated and built-artifact checks before asking the user to
  test. Automate target-runtime checks where tools allow; request only the
  remaining scoped observations. Recheck previously passed behaviour only when
  a concrete shared dependency/change could affect it.
- Report implemented, verified and accepted separately. A pass count, successful
  compilation or correct model flag does not establish visual correctness.
  List failed, blocked and unrun checks. A sample baseline failure establishes
  only that sample; do not use it to dismiss every failing integration test.
- Update test expectations only for an intentional, authorized behaviour change
  or a demonstrated obsolete assertion, and record why. Do not weaken assertions,
  delete coverage or relabel failures to obtain a green result. Scope UI selectors
  to the owning surface: a resource can appear in Folders, Favorites and Recents
  independently. Verify the current CSS state/placement contract instead of
  obsolete selector spelling. Use bounded diagnostics for DOM presence/absence
  rather than rendering an entire document on assertion failure.
- Preserve the evidence and exact next action in the task ledger. These checks
  supplement the existing completion/merge gate; they confer no commit or merge
  permission and do not require rerunning unrelated historical qualification.

### Stored schema verification

For changes to Structured profile creation, upgrades or stored constraints,
compare the actual fresh and upgraded SQLite schemas, not only `user_version`.
Verify affected column constraints/defaults, foreign keys, indexes and triggers,
retained rows, history and exact operation receipts, and reopen behavior using
synthetic fixtures. Include already-current profiles when their shape may differ.
Use the existing migration/transaction owner; do not introduce a parallel data
path, discard supported development data or manufacture historical timestamps.
Do not remove a data-bearing upgrade without scoped evidence and user approval.
No private profile inspection or real user data is needed for these checks.

### Shared component verification

Applies to any change under `packages/ui/src/components/`, to its stories, and
to a feature that composes one in a new way. The contracts themselves are in
[Shared component contracts](../architecture.md#shared-component-contracts).
Extend the existing stories and specs; do not create a parallel suite.

| Claim | Evidence required |
| --- | --- |
| Variants, sizes and states render | A story using the production component, rendered in light and dark by the catalogue. |
| Keyboard, activation, focus, Escape, outside click, disabled and expanded behavior | A story `play` function using Testing Library through `storybook/test`. |
| Anything that depends on `:hover`, hit-testing or focus-visible modality | A real-pointer test in `tools/playwright/interactions.spec.mjs`. A play function cannot produce it. |
| Accessibility | The catalogue's axe scan of every story in both themes. Fix a violation at the component. |
| "Stays visible" or "does not change" | Wait for running transitions to finish before asserting; an assertion made mid-fade passes by accident. |
| A defect fix | A contract test that fails before the fix and passes after it. Record both results. |
| Product integration | The existing node suite under the pinned Node runtime. Storybook does not replace it. |

- Run `npm run check:boundaries`, `npm run lint:hooks`, `npm run storybook:build`
  and `npm run test:browser` for a component change. A failed or unavailable
  check is a blocker.
- Treat a hook warning as a finding to investigate, not noise. Fix a confirmed
  issue at its owner without suppressing it. If a dependency list is deliberate,
  record why in the ledger and leave the code unchanged.
- There is no pixel-comparison gate. Presentation that must not change is
  proven by an assertion on computed style or layout, taken before and after
  the change, not by inspection.
- Reasons for keeping a check out of the gate (a nondeterministic story, an
  accepted accessibility finding) are recorded beside the exclusion in the
  spec, not only in the ledger.
