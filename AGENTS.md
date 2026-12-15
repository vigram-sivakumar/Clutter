# Clutter — mandatory instructions for all AI agents

Applies to every coding agent and contributor, across tools and sessions. A working feature is insufficient if it makes the system harder to extend. The repository's accepted contracts and actual source, not an agent's memory or assumptions, govern every change.

Reusable copy-and-paste prompts for starting or resuming AI sessions are in [AI chat prompts](docs/engineering/agent-prompts.md). They are convenience entrypoints, not a second instruction owner.

## 1. Discover before recommending or editing

Read the [implementation rulebook](docs/engineering/implementation-workflow.md) in full, especially §7, the applicable [specification](docs/architecture/frozen-specification.md), [architecture rules](ARCHITECTURE_RULES.md), [compliance checklist](docs/engineering/architecture-compliance.md), [decision register](docs/decisions/README.md) and [ADRs](docs/adr/README.md). The [architecture wiki](docs/architecture/README.md) is a review draft; the historical [target](docs/archive/legacy/architecture-target.md) and [assessment](docs/archive/legacy/architecture-assessment.md) provide rationale.

### Engineering judgement

Apply the mandatory [source-discovery and reuse gate](docs/engineering/implementation-workflow.md#source-discovery-and-reuse-gate) before repository-specific advice, design, diagnosis, planning or implementation, including read-only discussions and resumed work.

- **Understand:** question assumptions and distinguish the desired outcome from a suggested implementation. A change may not be necessary.
- **Discover:** pin the revision and trace actual behaviour from its entrypoints to owners, dependencies, consumers and tests. Search by capability, not feature name. Prior plans and ledgers are leads to verify, not conclusions to inherit.
- **Evaluate:** establish what exists, what genuinely needs to change and which existing constraints affect reuse. Prefer no change → reuse → extend → consolidate/remove → replace → create; this is a preference, not a mandate to extend an unsuitable design.
- **Challenge:** compare plausible alternatives, look for contradictory evidence and test the limits of the preferred approach before recommending it. Do not assume a function's name or a prior investigation proves its actual behaviour.
- **Simplify:** minimise duplicated decisions, competing owners, unnecessary state, coupling, synchronisation and special cases, not merely files or changed lines. Share invariants without erasing legitimate semantic differences.
- **Verify:** support material conclusions with actual source and evidence. Distinguish source review, executed results, proposals and unknowns. Keep investigation and reporting proportional; never fabricate facts or verification.

## 2. Protect and evolve the architecture

Accepted contracts and invariants are binding, not a prohibition on improving implementation. Challenge unnecessary complexity; recommend justified changes to architecture, but change accepted contracts only through explicit owner-approved ADR/ODR amendments, coordinated migration, coverage and documentation. Resolve conflicts against binding decisions; source, drafts and green tests do not silently supersede them.

- One authoritative owner per responsibility; an owner may contain multiple cohesive modules. No parallel parsers, selection/state stores, histories, write paths, handlers or renderers that bypass the owner.
- Fix shared root causes and migrate all affected consumers together. Retire superseded paths. No spot fixes, half-migrations, speculative machinery, unconditional forwarding layers or unrelated refactors. Justify new owners, dependencies, persistent state and public contracts against real alternatives.
- Preserve dependency direction, the sole Vault model, Persistence Gate, platform boundary and composition root. Reuse existing design tokens, components and interaction patterns.
- Extend existing mechanical enforcement for recurring, objectively detectable risks. Review ownership, duplication, dependencies, unused paths and complexity; static checks and metrics do not prove semantic equivalence.

## 3. Development checkpoints

Use a dedicated `testing/<task>` branch from an accepted checkpoint. Do not mix unrelated work.

For ongoing multi-step work, maintain branch-local `WORK_IN_PROGRESS.md` under the [handover lifecycle](docs/engineering/implementation-workflow.md#temporary-handover-ledger). Update it at material decisions and checkpoints, verify it against Git/source on resumption, and preserve permanent decisions/evidence before removing the temporary file in a normal pre-acceptance commit. **Respect read-only scope:** ledger maintenance is not permission to edit files, commit or publish. If writing is prohibited, provide the handover in chat instead. Never delete permanent records or rewrite history.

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
- **Markdown editor:** before implementation or resuming architecture Q&A, read the binding [Markdown structure and integrity contract](docs/editor/markdown-structure-and-integrity.md), [editor wiki](docs/editor/README.md), [decision log](docs/decisions/editor-decision-log.md), [crosswalk](docs/decisions/editor-log-crosswalk.md), and relevant contracts. Distinguish Locked/Recommended/Superseded/Open. For new syntax consult the current block integration guide if present on the branch; verify source. Markdown is the sole durable document source; root CodeMirror owns the transaction/history stream. No parallel editor engine or selection owner.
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
3. Collection bodies contribute their intrinsic height (`height: auto`, `flex: 1 0 auto`). **Do not add a local `collection__bottom-spacer` or another vertical scrollport.**
4. Trailing clearance is structural and owned once by the page: `Page.css` generates the in-flow `.page__content::after` tail, and `usePageScrollClearance` measures the real final body, excluding that tail. Preserve the shared 96px stop and the established scrollable collection clearance (`15vh + var(--space-64)`), so the last item clears the bottom fade. Never measure the generated clearance as content or duplicate it in a collection body. Changes to this contract require explicit approval.

`app/layouts/page/body/collectionScrollContract.test.ts` checks the shared scroller, intrinsic body sizing, clearance and absence of local spacers. Add any new `collection__content` body to that inventory. The shared page clearance already existed on the accepted baseline; this rule supersedes the obsolete per-body spacer instruction, not the last-item clearance invariant.

## Markdown editor strikethrough — rendering contract (permanent)

**Read and comply with `apps/app/src/features/markdown/editor/codemirror/highlight/STRIKETHROUGH.md` before modifying strikethrough behavior in the CodeMirror editor, or before adding any new inline Markdown construct that might be struck.**

The one rule that explains the whole contract: **a `tok-strike` element must never contain another `tok-strike` element.** CodeMirror decorations are range-based, not a real nested DOM tree, so a generic strikethrough range can silently overlap a semantic inline renderer (Tag, Date, Link, WikiLink, InlineCode, Emphasis, StrongEmphasis, Highlight) that independently composes `tok-strike` onto its own element — producing two independent `text-decoration-line` painters over the same characters, visible as a double strikethrough line, often in two different colors (each painter's line color follows whichever element declares it, never the content it happens to cross).

This was found and fixed twice for the same underlying cause before the full rule was written down (Link/Autolink/URL/WikiLink, then InlineCode/Tag/Date/Emphasis/StrongEmphasis/Highlight) — treat a new report of "double strikethrough line" or "wrong strikethrough color" as this exact bug class, not a CSS problem: fix range ownership (`STRIKETHROUGH_PROTECTED_NODE_NAMES` in `inlineLivePreviewParticipants.ts`), never `text-decoration-color`, `z-index`, opacity, or a pseudo-element. The full contract document has the ownership model, the required regression cases, and a debugging checklist — read it rather than re-deriving any of this from scratch.

## Project ownership (permanent)

Clutter is a personal project of Vigram Sivakumar. It is not any employer's or company's project. Never name an employer or company anywhere in the repository (code, comments, tests, sample data, docs, UI copy, commit messages, metadata), and never attribute copyright or authorship to one. The copyright line is "© 2026 Vigram Sivakumar" and the licence is proprietary (no open-source licence).
