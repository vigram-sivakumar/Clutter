# Clutter — mandatory instructions for all AI agents

These instructions apply across this repository, including ChatGPT, Codex, Claude, Cursor, Copilot and any other coding agent. They are standing project rules, not optional guidance. More specific instructions may add constraints but must not weaken the regression gate.

## Mandatory reading and architecture governance

Clutter's architecture is frozen. Before any implementation read [the implementation workflow](docs/engineering/implementation-workflow.md) in full, especially [§7](docs/engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents); read it first every time. Read the relevant [frozen architecture specification](docs/architecture/frozen-specification.md) and [architecture wiki review drafts](docs/architecture/README.md), [ARCHITECTURE_RULES.md](ARCHITECTURE_RULES.md) and [compliance checklist](docs/engineering/architecture-compliance.md). Consult the [decision register](docs/decisions/README.md) and applicable [original ADRs](docs/adr/README.md) before questioning or changing settled decisions. Read the [architecture target](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-target.md) and [independent assessment](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-assessment.md) for rationale and history. When modifying a capability, public API, persistence/write path or subsystem layout, explicitly state the applicable rules/checklist items and non-changes before coding; stop and escalate exceptions rather than improvise. Run post-implementation verification and report any divergence explicitly.

For persistence, autosave, recovery or Sync, read the [binding durability model](docs/architecture/durability-contract.md) and [durability review draft](docs/architecture/durability.md) and state affected Committed/Durable/Reconciled stage(s) and changed guarantees, including explicit exclusions. For Markdown editor implementation and before continuing or resuming editor architecture Q&A, read the [editor wiki](docs/editor/README.md) and [original editor decision log](docs/decisions/editor-decision-log.md) and the [section crosswalk](docs/decisions/editor-log-crosswalk.md); distinguish Locked/Recommended/Superseded/Open. For tables, read [tables](docs/editor/tables.md), the [original rewrite ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-rewrite-progress.md) and verify its historical baseline against current Git history. During any future authorised production table rewrite update a new scoped ledger in each verified milestone (the closed archived ledger remains immutable) and use the dedicated development branch with owner approval before main. Do not restart a closed rewrite or add enhancements before the required stability gate.

The frozen specification, its approved amendments and still-binding original editor/durability records govern until their individual replacement is verified. A wiki review draft does not override them. Follow the [naming conventions](docs/engineering/naming.md) and [writing principles](docs/design-system/writing-and-feedback.md) where applicable. Architectural review depth may be proportional for genuinely isolated work; the mandatory gate applies without exception.

## Non-negotiable workflow

1. Identify the root cause and record the baseline.
2. Check the owning subsystem, architecture contracts, interaction dependencies and existing behaviour. State what will not change.
3. Resolve the shared root cause in the existing owner, inventory all affected consumers and migrate them together; add regression coverage. Do not spot-fix individual consumers while leaving the same defective architecture in place.
4. Review the diff, run type checking and all affected subsystem/dependent integration tests for each internal step. Group related steps into bounded verification batches under §7. Run the full app suite (`npm run test:run`) at the required batch, high-risk and promotion/release gates; editor/table runtime work still requires the complete editor/native contract.
5. Verify actual native WebKit/Tauri behaviour when layout, focus, pointer, keyboard, clipboard, IME or selection rendering is affected.
6. Only after all required checks pass, commit/push the verified milestone and report actual evidence and commit hash. Internal testing-branch checkpoints are not accepted milestones; retain the complete test suite and never defer a known failing check.

A failed or unavailable check is a blocker. Do not commit or push an unverified runtime candidate to shared development or main, falsely report a pass, skip tests, weaken tests, or bypass verification. If local execution is unavailable, the owner-approved isolated `testing/<task>` branch exception in §7 allows publishing an explicitly unverified candidate for local/CI validation. Report its SHA and missing checks; do not promote it until all required checks pass and the owner approves. The same rule applies to CSS and small fixes. Documentation-only changes require a reviewed, consistent diff but not unrelated runtime tests.

Do not start new table enhancements until the stability checkpoint required by §7 is verified. Preserve the existing architecture rather than adding a new engine or selection owner. Follow the owner's branch and release instructions; merging to main requires the owner's approval.

## Behavioural contract preservation — hard rule (permanent)

Architecture compliance alone is not acceptance. Every approved product behaviour and subsystem invariant remains binding, including those outside the immediate request. A new requirement, broad instruction to proceed, source behaviour or green test count does not implicitly supersede an existing contract. Only an explicit owner-approved amendment identifying the affected clause can do so. If requirements genuinely conflict, resolve them within the existing contract or escalate under §5 before implementation.

For every runtime change, complete the [behavioural preservation gate](docs/engineering/implementation-workflow.md#behavioural-preservation-gate-owner-approved-2026-12-01) before publishing even an isolated testing candidate. Record the affected contracts, their owning code and dependent operations, preserved and explicitly changed behaviours, applicable positive and negative assertions, and actual verification evidence. Review all changed test expectations against the previously accepted baseline; never encode a regression in a newly written test or make an existing test pass by changing the expectation without a recorded approved behavioural change. Exercise interacting operations and reversals through the real owner and public entrypoints, not just individual functions. Check logical, source, visible and side-effect state as applicable.

The implementing agent owns regression detection and correction. Run available automated and native/end-to-end verification rather than outsourcing discovery of preventable regressions to the owner. A full suite passing is insufficient if it does not assert an affected invariant. When execution is unavailable, distinguish source-reviewed, unexecuted and verified evidence; the isolated testing-branch exception permits reviewable candidates only after the contract/test review, never acceptance or a waiver. Do not represent a candidate as complete or ask for repeated broad manual acceptance while known defects or coverage gaps remain.

## Portable-first test authoring — hard rule (permanent)

Follow the [portable-first verification contract](docs/engineering/implementation-workflow.md#portable-first-test-authoring-and-execution) for every new or modified test. Default to Linux/macOS-compatible Node/Vitest/jsdom tests against real owning logic, using existing platform-boundary doubles only for OS mechanics. Native tests are necessary when the claim depends on real native semantics; justify each new native-only test and retain mandatory native/editor/durability gates. Do not introduce OS skips, weaker assertions, or production architecture changes just to pass on Linux. Use `npm run verify:portable` and, when applicable, `npm run verify:native`; native application automation and attended acceptance remain separately required. Record actual results; portable execution does not imply native acceptance.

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

## Git commit workflow (permanent)

Every logically complete implementation milestone must satisfy the mandatory regression gate in `docs/engineering/implementation-workflow.md` §7 before being committed or pushed. Then:

1. Run the relevant verification (`tsc`, targeted tests, or the full suite, as appropriate for what changed).
2. Report the verification results.
3. If verification passes, create a Git commit with a clear, descriptive message.
4. Report the commit hash and message before starting the next milestone.

Do not accumulate multiple completed milestones into one uncommitted change unless explicitly told to. If verification fails, do not commit to a shared development branch or main — explain the failure first and fix it before proceeding. Only the isolated testing candidate exception in §7 permits unverified candidate commits.
