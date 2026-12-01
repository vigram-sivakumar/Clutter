# Agent discovery and governance consolidation — cutover draft

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing authority remains in force. Proposed destinations are a migration plan, not permission to discard evidence or silently resolve substantive decisions.

## One discovery hierarchy

The root [AGENTS.md](../../AGENTS.md) is the universal mandatory entry for every coding agent. Preserve it. [CLAUDE.md](../../CLAUDE.md) and [Copilot instructions](../../.github/copilot-instructions.md) are required discovery entrypoints, not separate architecture authorities. At cutover, keep the actual discovery filenames; route each to the same canonical rules and relevant owning contracts. The pinned repository has no tracked agent SKILL.md definitions; no new tool-specific skill or configuration is implied by this documentation task.

The current [implementation rulebook](../implementation-rules.md), [architecture rules](../../ARCHITECTURE_RULES.md), [compliance checklist](../architecture-compliance-checklist.md), [frozen spec](../architecture-specification.md), and applicable editor/decision records remain mandatory. Proposed wiki navigation does not weaken them. [Migration map](documentation-migration.md) covers their planned owners. A new document becomes authority only after complete clause, source and reference reconciliation and coordinated cutover.

## Permanent clause preservation register

| Existing instruction | Candidate governing owner / preservation |
| --- | --- |
| AGENTS: read rules, frozen specification, compliance, CLAUDE and applicable editor/table decisions before implementation | Universal discovery plus engineering workflow and relevant subsystem; keep mandatory scope and reading order |
| AGENTS: root cause, baseline, owner, interaction dependencies, invariant and non-change inventory; migrate all consumers together | Engineering workflow; no spot fixes, parallel owners or independent undocumented writes |
| AGENTS / CLAUDE: verification cadence, full affected test suites, required full/native gates, no weakened tests, no bypasses | Existing implementation rulebook §§1–7 and operational contract; preserve complete text and semantics through cutover |
| AGENTS / CLAUDE / Copilot: testing branch exception only | Exact isolated testing candidate constraints, missing evidence disclosure, no unverified shared promotion |
| CLAUDE: architecture frozen; consult ADR rationale and historical assessment, escalate contradictions before implementation | Architecture wiki and decision catalogue; accepted amendment required for changed contract, source is evidence not approval |
| CLAUDE: Committed/Durable/Reconciled | Architecture durability and persistence; preserve distinctions and explicit limits |
| CLAUDE: read editor decisions even during editor architecture Q&A | Editor wiki and decision catalogue; preserve Locked/Recommended/Open/Superseded distinctions |
| CLAUDE: table baseline and ledger | Editor tables and testing; do not restart closed rewrite or enhance without verified current stability; maintain evidence and acceptance |
| CLAUDE: no margin on any CM6-managed line/block wrapper | Editor inline preview and geometry; preserve prohibition, tested reason and safe padding alternatives |
| CLAUDE: collection scroll contract | UI features / design system; .page__content only vertical container, standard PageBody and collection__content, exactly one collection__bottom-spacer outside conditional branches; preserve [source enforcement test](../../apps/app/src/app/layouts/page/body/collectionScrollContract.test.ts) |
| CLAUDE: mandatory strikethrough ownership | [Colocated contract](../../apps/app/src/features/markdown/editor/codemirror/highlight/STRIKETHROUGH.md); no nested tok-strike, fix protected range ownership, preserve styling independence and regression matrix |
| CLAUDE: project ownership | Universal discovery; personal proprietary project, © 2026 Vigram Sivakumar, never attribute to an employer; keep restrictions on repository text, metadata and commit authorship attribution |
| CLAUDE: Git milestone verification and reporting | Engineering workflow; coherent verified commits, report exact evidence and SHA, no force, separate main and release approval |
| Copilot: no weaker gate | Same universal mandatory entry, including CSS, small changes and unverified candidate exception |

This is a crosswalk, not replacement agent instructions. Before modifying root discovery files, compare every original clause with the complete replacement; include rulebook §7 verbatim or an equivalently binding complete contract, not a shortened checklist. Confirm actual tool discovery/links and relevant native acceptance criteria. Agent skill templates outside the repository are not part of this migration unless separately identified. No root discovery file, rulebook, source or tool configuration is modified in preparation.

## Full-fidelity governance candidates

The [governance preservation check](governance-preservation.md) records exact text preservation of the staged rulebook, checklist, naming and writing documents and retains all original rules. Root discovery remains unchanged until the final reference and authority cutover. No shortened rule summary is used as a replacement.


## Proposed final root discovery text (inactive until cutover)

This is a source-derived **candidate**, not an instruction to execute now. The existing root files remain authoritative. Keep AGENTS as the one universal owner and CLAUDE/Copilot as discovery wrappers. The candidate retains the entire AGENTS non-negotiable workflow, changes the mandatory reading paths, incorporates the architecture operational contract and retains every permanent Claude section from Markdown editor CSS through Git commit workflow with only two document path substitutions. The original permanent section text is exactly recovered by reversing those substitutions. The original table rewrite obligation is retained and explicitly scoped to actual rewrite work. Historical decision log/ledger links are proposed final archive paths; they must exist before activation. Re-evaluate whether the old ledger link should instead be an immutable historical snapshot during cutover; no new rewrite is authorized.

### Candidate AGENTS.md

```markdown
# Clutter — mandatory instructions for all AI agents

These instructions apply across this repository, including ChatGPT, Codex, Claude, Cursor, Copilot and any other coding agent. They are standing project rules, not optional guidance. More specific instructions may add constraints but must not weaken the regression gate.

## Mandatory reading and architecture governance

Clutter's architecture is frozen. Before any implementation read [the implementation workflow](docs/engineering/implementation-workflow.md) in full, especially [§7](docs/engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents); read it first every time. Read the relevant [architecture contracts](docs/architecture/README.md), [ARCHITECTURE_RULES.md](ARCHITECTURE_RULES.md) and [compliance checklist](docs/engineering/architecture-compliance.md). Consult the [decision register](docs/decisions/README.md) and applicable original ADRs before questioning or changing settled decisions. If rationale is unclear, read the historical target and independent assessment at their archive paths. When modifying a capability, public API, persistence/write path or subsystem layout, explicitly state the applicable rules/checklist items and non-changes before coding; stop and escalate exceptions rather than improvise. Run post-implementation verification and report any divergence explicitly.

For persistence, autosave, recovery or Sync, read [durability](docs/architecture/durability.md) and state affected Committed/Durable/Reconciled stage(s) and changed guarantees, including explicit exclusions. For Markdown editor implementation and before continuing or resuming editor architecture Q&A, read the [editor wiki](docs/editor/README.md) and [original editor decision log](docs/archive/legacy/editor-architecture-decisions.md) through its [section crosswalk](docs/decisions/editor-log-crosswalk.md); distinguish Locked/Recommended/Superseded/Open. For tables, read [tables](docs/editor/tables.md), the [original rewrite ledger](docs/archive/legacy/table-rewrite-progress.md) and verify its historical baseline against current Git history. During any production table rewrite update the ledger in each verified milestone and use the dedicated development branch with owner approval before main. Do not restart a closed rewrite or add enhancements before the required stability gate.

## Non-negotiable workflow

1. Identify the root cause and record the baseline.
2. Check the owning subsystem, architecture contracts, interaction dependencies and existing behaviour. State what will not change.
3. Resolve the shared root cause in the existing owner, inventory all affected consumers and migrate them together; add regression coverage. Do not spot-fix individual consumers while leaving the same defective architecture in place.
4. Review the diff, run type checking and all affected subsystem/dependent integration tests for each internal step. Group related steps into bounded verification batches under §7. Run the full app suite (`npm run test:run`) at the required batch, high-risk and promotion/release gates; editor/table runtime work still requires the complete editor/native contract.
5. Verify actual native WebKit/Tauri behaviour when layout, focus, pointer, keyboard, clipboard, IME or selection rendering is affected.
6. Only after all required checks pass, commit/push the verified milestone and report actual evidence and commit hash. Internal testing-branch checkpoints are not accepted milestones; retain the complete test suite and never defer a known failing check.

A failed or unavailable check is a blocker. Do not commit or push an unverified runtime candidate to shared development or main, falsely report a pass, skip tests, weaken tests, or bypass verification. If local execution is unavailable, the owner-approved isolated `testing/<task>` branch exception in §7 allows publishing an explicitly unverified candidate for local/CI validation. Report its SHA and missing checks; do not promote it until all required checks pass and the owner approves. The same rule applies to CSS and small fixes. Documentation-only changes require a reviewed, consistent diff but not unrelated runtime tests.

Do not start new table enhancements until the stability checkpoint required by §7 is verified. Preserve the existing architecture rather than adding a new engine or selection owner. Follow the owner's branch and release instructions; merging to main requires the owner's approval.

## Markdown editor CSS — hard rule (permanent)

**Never apply `margin` to any element in the fenced-code layout path, or to any other CM6-managed line/block element (`.cm-line`, a `blockWrappers`-created wrapper, or any future equivalent).** This applies even if a future request asks for it directly — treat any such request as a sign the requester doesn't know about this rule yet, point them here, and propose `padding` or a non-layout-affecting technique (e.g. an absolutely-positioned `::before`/widget) instead of applying the margin.

This is not a guess or a style preference — it was proven twice, independently, via direct interactive testing in the real app: `margin` on `.cm-line` and, separately, `margin` on a `blockWrappers`-created wrapper element both corrupted CM6's own cursor/navigation bookkeeping (`ArrowUp`/`ArrowDown`, click-and-drag selection), even though neither element was otherwise touched. `padding` does not reproduce this problem on either kind of element — it's the safe substitute for the same visual spacing need. See `docs/archive/legacy/editor-architecture-decisions.md`'s fenced-code investigation entries for the full evidence trail.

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

## Git commit workflow (permanent)

Every logically complete implementation milestone must satisfy the mandatory regression gate in `docs/engineering/implementation-workflow.md` §7 before being committed or pushed. Then:

1. Run the relevant verification (`tsc`, targeted tests, or the full suite, as appropriate for what changed).
2. Report the verification results.
3. If verification passes, create a Git commit with a clear, descriptive message.
4. Report the commit hash and message before starting the next milestone.

Do not accumulate multiple completed milestones into one uncommitted change unless explicitly told to. If verification fails, do not commit to a shared development branch or main — explain the failure first and fix it before proceeding. Only the isolated testing candidate exception in §7 permits unverified candidate commits.
```

### Candidate CLAUDE.md

```markdown
# Clutter — Instructions for Claude

Read and comply with [AGENTS.md](AGENTS.md) in full before implementation. Its mandatory workflow, architecture reading path, permanent project constraints, verification and isolated testing-branch exception apply without weakening. Read [implementation workflow §7](docs/engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents). Before editor architecture Q&A follow the editor reading requirement in AGENTS.md. Failed or unavailable checks are blockers; no unverified promotion.
```

### Candidate .github/copilot-instructions.md

```markdown
# Clutter repository instructions

Follow [AGENTS.md](../AGENTS.md) in full and the mandatory [implementation workflow §7](../docs/engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents) for every implementation task, including CSS, small fixes and direct-branch changes. All permanent constraints apply. The isolated testing candidate exception is for verification only, not promotion. Stop and report unavailable or failed checks; do not weaken tests or publish unverified runtime work to shared development or main.
```

Before promotion compare original and candidate instruction clauses once more, verify the actual discovery files/reading order, references and final §7 anchor. In particular, do not activate these wrappers while any required archival path or current authority is missing. Update root ARCHITECTURE_RULES' document references and staged rulebook/checklist/naming/writing paths as part of the same cutover without altering rules or enforcement. No tool-specific skill is added because no tracked skill exists.
