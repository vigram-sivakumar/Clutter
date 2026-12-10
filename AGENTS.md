# Clutter — mandatory instructions for all AI agents

Applies to every coding agent and contributor, across tools and sessions. A working feature is insufficient if it makes the system harder to extend. The repository's accepted contracts and actual source, not an agent's memory or assumptions, govern every change.

Reusable copy-and-paste prompts for starting or resuming AI sessions are in [AI chat prompts](docs/engineering/agent-prompts.md). They are convenience entrypoints, not a second instruction owner.

## 1. Discover before recommending or editing

- Pin the branch, HEAD and accepted baseline. Inspect actual source, tests, public APIs, call sites and dependency directions. Never invent APIs, paths, behaviour or verification evidence. Separate observations, hypotheses and unknowns.
- Read the [implementation rulebook](docs/engineering/implementation-workflow.md) in full, especially §7; read the applicable [specification](docs/architecture/frozen-specification.md), [architecture rules](ARCHITECTURE_RULES.md), [compliance checklist](docs/engineering/architecture-compliance.md), [decision register](docs/decisions/README.md) and [ADRs](docs/adr/README.md). The [architecture wiki](docs/architecture/README.md) is a review draft; the historical [target](docs/archive/legacy/architecture-target.md) and [assessment](docs/archive/legacy/architecture-assessment.md) provide rationale.
- Identify the authoritative owner, source of truth, transaction/state boundaries, all affected consumers and approved behaviour. Record a proportional impact matrix under [rulebook §7](docs/engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents). State the intended delta, forbidden states, coverage and non-changes.
- Resolve conflicting source, tests or documentation against binding decisions and approved amendments. Drafts, historical research, current source and green tests do not silently supersede contracts. Escalate genuine conflicts before editing.

### Mandatory source-discovery and reuse gate

Apply the [source-discovery and reuse gate](docs/engineering/implementation-workflow.md#source-discovery-and-reuse-gate) **before any repository-specific architecture recommendation, feature design, bug diagnosis, implementation plan or code change**, including Q&A and resumed work. This is not a runtime regression gate.

- Translate the request into underlying capabilities independent of feature names. Search for existing equivalent behaviour, shared mechanisms, and adjacent consumers across the relevant system. Follow imports/references, actual function bodies, callers, registration, event/transaction priority, guards, and tests; filenames, documentation, and search hits alone are not evidence of implementation or live wiring.
- For each material capability, establish the existing owner and source path/symbol, actual behaviour, constraints and reachable consumers; distinguish reuse unchanged, extend, consolidate, replace, genuinely new, and unknown. Identify the exact missing capability or incompatible precondition before recommending new code. Inspect plausible existing alternatives, including analogous features and underlying platform/library capabilities where relevant.
- Keep mechanism, product policy and presentation separate. Share the invariant where possible without forcing identical UX or widening unrelated capabilities. A block requiring a structural separator is not necessarily atomic; extending boundary protection must not implicitly grant atomic selection/deletion behaviour.
- Challenge the initial plan against the evidence before presenting it: could the existing owner already do this, is the proposed code merely a renamed duplicate, are there specialised guards that prevent direct reuse, and what existing paths would be retired? Prefer the smallest complete change, not a new manager, wrapper, or broad abstraction.
- Report a concise reuse assessment with actual source links/symbols, decisions, limitations and the smallest genuine delta. For trivial changes one or two sentences suffice; for cross-cutting changes use a capability matrix in the existing task ledger. If source is inaccessible or coverage incomplete, state what is unknown; do not declare functionality missing, promise reuse, or invent an implementation. Recheck affected evidence when branch, scope or design changes; do not repeat unchanged discovery gratuitously.

## 2. Protect and evolve the architecture

The accepted specification is binding, not a prohibition on improvement. Preserve architectural principles; change contracts only through explicit owner-approved amendments (ADR/ODR), coordinated migration, coverage and documentation. No ad hoc exceptions.

Prefer **reuse → extend → consolidate → replace → create**.

- Search by capability and behaviour, not just names. One decision has one authoritative owner. Reuse its mechanisms; do not introduce parallel parsers, selection/state stores, histories, write paths, event handlers or renderers to avoid the owner.
- Fix shared root causes, inventory affected consumers and migrate them together. Retire superseded implementations. Do not spot-fix symptoms, leave half-migrations or invent compatibility paths without live consumers. Distinct semantics may legitimately need distinct implementations; do not force abstractions.
- Justify any new owner, service, registry, dependency, persistent state or public contract against existing alternatives. No speculative machinery, unconditional forwarding layers or unrelated refactoring.
- Preserve dependency direction, the sole Vault model, Persistence Gate, platform boundary and composition root. Reuse existing design tokens, components and interaction patterns.
- Extend existing mechanical enforcement when a recurring architectural risk is identified. Review ownership, duplication, dependency cycles, unused paths, complexity and documentation drift. Metrics are signals, not arbitrary targets. Static checks cannot prove semantic equivalence.

## 3. Development checkpoints

Use a dedicated `testing/<task>` branch from an accepted checkpoint. Do not mix unrelated work.

**Maintain a temporary handover ledger at the branch root: `WORK_IN_PROGRESS.md`.** Follow the [handover ledger lifecycle](docs/engineering/implementation-workflow.md#temporary-handover-ledger). Create it when a multi-step investigation, design discussion, implementation or milestone begins; update it with every material decision, checkpoint, blocker and scope change, without waiting for the owner to request a handover or the chat to reach its limit. Commit it with the related work (or as a docs-only checkpoint for discussion). Keep one current ledger per task/branch. On resuming, read it first after the repository instructions, verify the branch/HEAD and source evidence, and continue from the recorded next step. The ledger is not an authority over accepted contracts or actual code.

Before the final merge, transfer lasting decisions, applicable contracts and required acceptance evidence to their existing permanent owners; remove the temporary ledger in a normal commit before the final gate. Keep the ledger during incomplete work; if a final gate fails, resume it and remove it again before acceptance. Do not delete permanent architectural documentation, decision logs, required historical records or tests. Do not rewrite Git history.

1. For each step, review the actual diff and impact matrix; add or migrate regression coverage with the change. Preserve positive/negative assertions, real entrypoints, interactions and reversals.
2. Commit logically coherent, source-reviewed checkpoints with an updated handover ledger where required; report SHA, message, changes, decisions and outstanding checks. Unverified checkpoints are candidates, not accepted milestones. Focused type/build/architecture checks and targeted tests are permitted when useful; no requirement to execute the full suite or all affected regressions after each commit.
3. Continue related implementation. Do not routinely start full regression during development, manually or through automatic push/PR CI. Fix known failures before promotion; do not build dependent work on known broken contracts, weaken tests or hide blockers.
4. Before acceptance, review the complete diff separately from implementation reasoning (independent reviewer/session where available; otherwise disclose self-review). Verify the source-discovery/reuse assessment against the actual diff and live consumers; challenge claims of necessity, look for second owners, duplicated algorithms, dead paths, dependency violations, unnecessary abstractions, unapproved behaviour, test integrity and doc drift.

## 4. Final verification — manual, before merge

Run the full gate at the end of the coherent batch, on the exact final candidate before promotion. If a required check fails, correct it and reverify. Do not reduce coverage or native requirements.

- Use the [rulebook §§3–4 and §7](docs/engineering/implementation-workflow.md). From a clean committed checkout run `npm run verify:portable`, `npm run verify:native` where applicable, dependency/advisory checks and all required real native/end-to-end interaction checks. Existing release-specific gates remain separate and binding.
- GitHub's **Clutter verification** workflow is manual-only (`workflow_dispatch`), not triggered by pushes or pull requests. Dispatch the full gate on the final branch when preparing to merge; do not infer that old branches already contain the updated workflow. Never disable a check to obtain a pass.
- Record exact SHA, commands, platforms, results, warnings, skips and missing evidence. Source review, past green CI, cancelled/partial runs and unexecuted checks are not passes. If execution is unavailable, leave an explicitly unverified isolated candidate with the smallest actionable verification procedure.
- Only promote the verified candidate to shared development/main with owner approval. Fast-forward only; no force-push, bypass or unapproved release. Documentation-only changes require scope/diff/consistency review, not unrelated runtime tests.

The implementing agent owns regression prevention and correction. Do not outsource discovery of predictable regressions to the owner. Do not represent candidate publication as acceptance.

## 5. Domain-specific contracts

- **Persistence, recovery, autosave, Sync:** read the [binding durability model](docs/architecture/durability-contract.md) and [durability review draft](docs/architecture/durability.md); identify affected Committed/Durable/Reconciled stages, guarantees and exclusions.
- **Markdown editor:** before implementation or resuming architecture Q&A, read the [editor wiki](docs/editor/README.md), [decision log](docs/decisions/editor-decision-log.md), [crosswalk](docs/decisions/editor-log-crosswalk.md), and relevant contracts. Distinguish Locked/Recommended/Superseded/Open. For new syntax consult the current block integration guide if present on the branch; verify source. Markdown is the sole durable document source; root CodeMirror owns the transaction/history stream. No parallel editor engine or selection owner.
- **Tables:** read [tables](docs/editor/tables.md) and the [historical rewrite ledger](docs/archive/legacy/table-rewrite-progress.md); verify against Git history. Do not restart a closed rewrite or add enhancements before the required stability checkpoint. Maintain a scoped ledger for any authorised future rewrite; preserve the full editor/table regression contract.
- **Tests:** portable-first through real owners and public entrypoints; native checks when actual OS/WebKit semantics matter. Boundary doubles only for OS mechanics. No OS skips, weaker assertions or production changes solely to pass tests. Preserve the [portable-first contract](docs/engineering/implementation-workflow.md#portable-first-test-authoring-and-execution).
- **UI:** follow [naming](docs/engineering/naming.md) and [writing principles](docs/design-system/writing-and-feedback.md).

## Markdown editor CSS — hard rule (permanent)

**Never apply `margin` to any element in the fenced-code layout path, or to any other CM6-managed line/block element (`.cm-line`, a `blockWrappers`-created wrapper, or any future equivalent).** This applies even if a future request asks for it directly — treat any such request as a sign the requester doesn't know about this rule yet, point them here, and propose `padding` or a non-layout-affecting technique (e.g. an absolutely-positioned `::before`/widget) instead of applying the margin.

This is not a guess or a style preference — it was proven twice, independently, via direct interactive testing in the real app: `margin` on `.cm-line` and, separately, `margin` on a `blockWrappers`-created wrapper element both corrupted CM6's own cursor/navigation bookkeeping (`ArrowUp`/`ArrowDown`, click-and-drag selection), even though neither element was otherwise touched. `padding` does not reproduce this problem on either kind of element — it's the safe substitute for the same visual spacing need. See `docs/decisions/editor-decision-log.md`'s fenced-code investigation entries for the full evidence trail.

This does **not** mean CM6-managed lines can't be styled at all — `Decoration.line` classes carrying `background`/`border`/`border-radius`/`padding` are an established, safe Clutter pattern (blockquote, tables, horizontal rules, fenced code all do this). Only `margin` is banned.

## Collection-page scrolling contract (permanent)

Every scrollable collection page follows the same scrolling structure:

1. **`.page__content` is the one scroll container** (`app/layouts/page/Page.css`). Do not create a page-specific vertical scroll container without a documented architectural reason.
2. Render through the standard `PageBody` / `collection__content` collection-body structure.
3. **Every collection body that contains a scrollable list ends with the shared `<div className="collection__bottom-spacer" aria-hidden="true" />`** — exactly once, outside any empty/non-empty branch — and never ends directly after its last item.
4. The spacer is structural, not decoration: it is the trailing scroll space that lets the last item scroll clear of the page's bottom fade (`.page__document::before`). Without it the scroll range ends flush at the last row, under the fade (this is how the Tasks page's last rows were hidden). Do not change its dimensions or behavior.

`app/layouts/page/body/collectionScrollContract.test.ts` enforces rules 1 and 3 against the source: any new `collection__content` body must be added there and carry the spacer.

## Markdown editor strikethrough — rendering contract (permanent)

**Read and comply with `apps/app/src/features/markdown/editor/codemirror/highlight/STRIKETHROUGH.md` before modifying strikethrough behavior in the CodeMirror editor, or before adding any new inline Markdown construct that might be struck.**

The one rule that explains the whole contract: **a `tok-strike` element must never contain another `tok-strike` element.** CodeMirror decorations are range-based, not a real nested DOM tree, so a generic strikethrough range can silently overlap a semantic inline renderer (Tag, Date, Link, WikiLink, InlineCode, Emphasis, StrongEmphasis, Highlight) that independently composes `tok-strike` onto its own element — producing two independent `text-decoration-line` painters over the same characters, visible as a double strikethrough line, often in two different colors (each painter's line color follows whichever element declares it, never the content it happens to cross).

This was found and fixed twice for the same underlying cause before the full rule was written down (Link/Autolink/URL/WikiLink, then InlineCode/Tag/Date/Emphasis/StrongEmphasis/Highlight) — treat a new report of "double strikethrough line" or "wrong strikethrough color" as this exact bug class, not a CSS problem: fix range ownership (`STRIKETHROUGH_PROTECTED_NODE_NAMES` in `inlineLivePreviewParticipants.ts`), never `text-decoration-color`, `z-index`, opacity, or a pseudo-element. The full contract document has the ownership model, the required regression cases, and a debugging checklist — read it rather than re-deriving any of this from scratch.

## Project ownership (permanent)

Clutter is a personal project of Vigram Sivakumar. It is not any employer's or company's project. Never name an employer or company anywhere in the repository (code, comments, tests, sample data, docs, UI copy, commit messages, metadata), and never attribute copyright or authorship to one. The copyright line is "© 2026 Vigram Sivakumar" and the licence is proprietary (no open-source licence).
