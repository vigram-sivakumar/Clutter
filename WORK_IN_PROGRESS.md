# Work in progress — Markdown structural integrity audit

Updated: 2026-12-10 (IST). Resume: 2026-12-11 or later.
Task: follow-up design/audit after the Markdown block architecture programme.
Reviewed branch: `testing/markdown-block-architecture`.
Reviewed baseline: `e4b23a4ffa045c630836a8b1aafd9e1763454da4`. The actual Git HEAD is authoritative; this handover is a documentation-only checkpoint.
Status: architecture implementation candidate complete; owner stated final acceptance approved, but required execution evidence remains unverified. Governance integrated; no new regression execution or quote implementation.

## Objective

Preserve the user's intended Markdown block structure automatically during editor operations, without displaying source-only separators as extra editable paragraphs. Distinguish syntax-required boundaries, intentionally inserted blank paragraphs, container prefixes/indentation, protected multiline constructs and terminal writing destinations. Keep ordinary Markdown as the sole durable document source and root CodeMirror as the sole transaction/history owner.

The user should not have to understand parser ambiguities to insert, move, duplicate or delete rendered blocks. Do not silently rewrite imported Markdown on opening; do not remove legitimate source whitespace, change existing syntax meaning, add a parallel parser or treat every block as atomic.

## Current branch and dependencies

- Main at original review: `e7f663ed50a7fb07f55b7671425293a4a978f92c`; current accepted governance main: `8784fe45bdec6e23f94685caf95cdc5342f9643c`.
- Architecture candidate: the reviewed baseline above. Phases 1–9 and the integration guide are source-implemented; final acceptance remains to be confirmed. Read [architecture programme](docs/editor/markdown-block-architecture.md) and [new block integration guide](docs/editor/adding-markdown-block.md). Do not implement deferred features on an unaccepted foundation or infer that earlier CI covers a changed runtime.
- Agent governance accepted and merged to main at `8784fe45bdec6e23f94685caf95cdc5342f9643c`. Integrated unchanged governance documents from that revision into this branch (main is a second parent of the integration commit; no runtime changes or history rewrite). See [AI chat prompts](docs/engineering/agent-prompts.md). Archived governance evaluation and related engineering leads: [final handover](https://github.com/vigram-sivakumar/Clutter/blob/6293066f5eb511ff5f08fefa659284f251e9c42f/WORK_IN_PROGRESS.md).
- Read AGENTS.md, the implementation rulebook, accepted decision log, relevant editor contracts and source. Manual final verification before promotion; no intermediate full regression. Keep this temporary ledger current, then transfer lasting decisions/evidence to permanent owners and remove this file before final acceptance. Do not delete the permanent architecture programme record.

## Approved direction — both quote types

The owner agreed to the same structural boundary and editing behaviour for standard Markdown `>` (Blockquote) and Clutter-native ASCII double quote `"` (ClutterQuote). Standard Markdown can lazily absorb an unmarked following paragraph; native Clutter quote grammar already prevents that, but consistent separators make conversion between the syntaxes safe. Native quote syntax is not a curly typographic quote.

Desired source for an independent quote followed by content:

```markdown
> Quoted text

Normal paragraph
```

```markdown
" Quoted text

Normal paragraph
```

- One source-only trailing separator between independent blocks; no extra leading separator solely because a quote begins. Other adjacent blocks may impose their own boundary.
- Hide the required interior separator using the existing measured boundary mechanism; preserve extra intentional blanks and legitimate document-edge writing destinations. At end of document the editable writing destination is not an interior separator; ensure typing outside the quote preserves the required gap.
- Backspace at the start of non-empty ordinary text immediately below the quote: consume the protected boundary operation without merging, moving the caret or selecting the quote. Ordinary editing elsewhere remains native. Backspace on an extra intentional blank may remove that blank while retaining necessary separation. Review the symmetric Delete case, nested quote exit and terminal empty-line policy against existing accepted contracts.
- Preserve ordinary quote continuation and marker editing, one-press empty quote exit, nested quote/list behaviour, source conversion and selection/history. Independent consecutive quotes must stay independent when the editor action intends two blocks, not split a deliberately continuous quote.
- Do not import table-specific select-then-delete UX into editable quotes. Protection of a separator and selection of an atomic block are distinct responsibilities.
- The old one-press quote-exit decision (2026-11-03) explicitly permits Backspace to merge content in standard quotes. Record the owner's new amendment in the permanent editor decision log before implementation. No runtime change is approved for unrelated block families yet.

## Preliminary audit — next candidates, not verified defects

| Block or boundary | Source requirement / ambiguity | Status and next investigation |
| --- | --- | --- |
| Table | Blank before/after an independent table; rows/header/delimiter remain intact | Existing policy. Preserve exact admitted behaviour, compact imported source and all table tests. |
| Standard and native quotes | Trailing separation policy above | Approved direction; not implemented. Trace existing command and source validation first. |
| Plain horizontal divider (`---`) | After prose, dash-only line can be interpreted as a Setext heading underline. `***` / `___` and custom labelled/wavy/double/dotted rules have different precedence. | High priority: inspect actual grammar and divider insertion/move/delete behaviour; protect intentional dividers without preventing intentional Setext headings. |
| Indented code | Four or more columns cannot interrupt an open paragraph; preceding blank may be needed. Blank/indent changes may alter code ownership; literal internal blanks belong to code. | High priority: inspect standard CodeBlock parsing and current keyboard/selection/movement owners. No blanket hide of code blanks. |
| Setext heading | Heading text + underline must remain together; a preceding paragraph may be included without separation. | High priority: inspect canonical ownership and actual operations; conditional separator where needed to preserve intended independent heading. |
| Bullet, numbered, task and emoji lists | Lazy continuation, marker interruption, parent content columns, nesting and tight/loose list semantics. | Existing Clutter grammar/ownership mechanisms; compare actual parsed/rendered structure and exported Markdown. Do not insert a blank between every item, force detachment of intentional continuations or change list looseness. |
| Fenced code | Complete opening/closing fence; normally no extra blank needed at an independent closed fence. Unclosed fence owns remaining source. | Existing terminal writing-line policy excludes unfinished fence. Verify rather than duplicate. |
| ATX headings | Normally interrupt prose with valid marker/spacing; no general extra blank requirement. | Grammar handles ordinary cases. Preserve marker, precedence and actual container context. |
| Image / note / PDF / other standalone embeds | Distinguish inline from standalone and preserve container prefixes and standalone boundaries. | Existing embed boundary normalisation and media ownership; audit remaining gaps only. |
| HTML block / link reference definition | Type/context-dependent paragraph interruption, termination and definition ownership. | Recognised parser nodes do not imply complete feature support. Lower priority: establish actual supported rendering and safe fallback; do not enable arbitrary HTML or invent support. |
| Paragraph / explicit hard break / multiline inline syntax | Physical newline vs parsed paragraph vs visual wrapping; hard-break backslash or spaces and complete syntax must be preserved. | Existing sourceLineBoundaries protects joined lines. Do not treat all paragraph newlines as removable structural blanks. |

Examples to reproduce against Clutter's installed grammar, not just generic CommonMark:

```text
Paragraph
---

Paragraph

---
```

```text
Paragraph
    print("Hello")

Paragraph

    print("Hello")
```

```text
Paragraph
Heading
===

Paragraph

Heading
===
```

```text
- Item one
- Item two
Normal text

- Item one
- Item two

Normal text
```

Each pair contrasts potentially merged/ambiguous syntax with separated syntax; actual Clutter interpretation may differ because of extensions. In particular listMarkerParagraphInterrupt handles certain flush-left marker interruptions, and the existing list source owner distinguishes some lazy parsed continuations from owned descendants. Do not call these confirmed bugs without a reproduction. Generic GFM permits ragged table rows; Clutter has its own tableLazyAbsorptionGuard. Do not conflate a Clutter-specific choice with standard grammar.

## Source discovery / reuse evidence

Paths below are relative to `apps/app/src/features/markdown/editor/codemirror/` unless marked core.

| Capability | Existing owner / evidence | Reuse decision or open question |
| --- | --- | --- |
| Shared grammar | `core/vault/ingest/grammar/markdownGrammarExtensions.ts`; `clutterQuoteSyntax.ts`, `quoteNodes.ts`, `listMarkerParagraphInterrupt.ts`, `emojiListSyntax.ts`, `tableLazyAbsorptionGuard.ts`, divider syntax files | Reuse one parser. Existing extensions handle specific cases; verify grammar before proposing changes. |
| Root ownership and separator policy | `blockOwnership/sourceBlockPartition.ts`: `requiresStructuralSeparator`, `structuralSeparatorSide`, `sourceBoundaryRoles` | Only Table currently declares before/after. Both quote kinds already recognised. Extend existing policy for quotes; investigate conditional neighbouring-block/source-context requirements only when a reproduced need warrants them. |
| Logical source operations | `blockOwnership/logicalBlockSequence.ts`, `semanticBlockSelection/semanticBlockOperations.ts`: `planBoundaryBlankRemoval`, boundary operation/move planning | Reuse source gap planning and validation. Some consumers explicitly require `isAtomicSourceBlockKind`; separate interaction policy from source protection rather than marking quotes atomic. |
| Actual Backspace/Delete path | `semanticBlockSelection/semanticBlockSelection.ts`: `deleteAtBlockBoundary`; `table/tableDeletionSelection.ts`; registration in `buildEditorExtensions.ts` | Canonical command checks atomic eligibility. Trace real keymap precedence, fallback and native deletion. Reuse boundary query/protection; keep table select/delete and quote no-op distinct. No duplicate Backspace handler or second manager. |
| Insertion and exit | `blockOwnership/blockInsertionBoundaries.ts`: `planSeparatedBlockInsertion`, `planEditableLineAtStructuralBoundary`, `planStructuralExitLineEdit`; `blockOwnership/tableExitLineAdmission.ts`: `structuralExitLineAdmission` | Generic shared facts already present; existing planner has narrow blank-transition and parse validation preconditions. Prove relevant coverage before extending. |
| Quote keyboard | `enter/markdownContinuationCommands.ts`: `exitEmptyBlockquoteContinuation`, `continueClutterQuote`, `deleteClutterQuoteMarker`; `enter/markdownEnterKeymap.ts` | Share structural outcome without erasing grammar-specific prefix handling; review nested and mixed prefixes. |
| Paste | `paste/pasteTableBoundaries.ts`: `planPasteTableBoundaryRepair`, `pasteTableBoundaryAdmission` | Already uses shared separator predicates and exact source proof; has context/table-specific exclusions and cannot be assumed to rescue every unparsed/absorbed fragment. Inspect real callers. |
| Measured visibility / caret | `highlight/blockSeparatorDecoration.ts`, `highlight/separatorScope.ts`, `caretNavigation.ts`, canonical semantic range/selection owners | Reuse derived roles and measured projection; never hide an editable source line with CSS alone. Verify bar continuity and spacing for distinct adjacent quotes. |
| Terminal destination | `blockOwnership/terminalEditableLine.ts`, `nativeTerminalLineAdmission.ts`, paste terminal admission | Current eligibility: Embed, Image, Table, FencedCode (with unfinished-fence exclusion). Distinguish terminal writing line from interior hidden blank. Check existing deletion landing assumptions before any eligibility extension. |
| Protected joins / list ownership | `blockOwnership/sourceLineBoundaries.ts`: `sourceLineBoundaries`, `ownedListEndLine`; listLineOwnership; existing list commands | Already protects multiline source and hard breaks. Inspect actual ownership before adding list separator rules. |
| Embed context | `embed/embedBlockBoundaries.ts`, `blockOwnership/standaloneMediaSource.ts` | Existing parse-based prose/list/quote policy. Reuse; preserve protected contexts. |

Relevant contracts: [structural boundaries](docs/editor/structural-block-boundaries.md), [keyboard and folding](docs/editor/keyboard-and-folding.md), [list item contract](docs/editor/list-item-contract.md), [parser](docs/editor/parser.md), [semantic selection lifecycle](docs/editor/semantic-selection-lifecycle.md), [clipboard architecture](docs/editor/clipboard-architecture.md), [editor decision log](docs/decisions/editor-decision-log.md). The existing integration guide expressly separates grammar, atomicity, geometry, separator policy and terminal-line eligibility.

## Next steps in order

- [x] Recover current branches and reconcile accepted governance; final verification still outstanding (see checkpoint below). Do not promote or start deferred implementation before required evidence.
- [ ] Complete a focused source and fixture audit of the quote boundary deletion path (especially deleteAtBlockBoundary and planBoundaryBlankRemoval). Trace keymap registration, guards, raw/structural/editable source roles, source validation, history and all actual consumers. Record what is reused unchanged vs extended, and the exact missing capability. Review table selection vs editable quote no-op independently.
- [ ] Record the approved quote UX amendment in the permanent editor decision log, including nested/EOF/intentional-blank and opposite-direction cases once resolved. Confirm any genuinely unsettled UX rather than inventing approval.
- [ ] Audit divider, indented code and Setext adjacency using the existing parser/test infrastructure and source ownership before proposing conditional policy. Then audit lists and nested contexts, then lower priority HTML/reference definitions. Classify each as already protected, real gap, intentional existing behaviour, or unknown. Keep follow-up proposals separate from approved quote scope.
- [ ] Design the smallest complete extension of the existing shared boundary owner; do not pre-emptively create a context registry, separate parser, generic plugin system or blanket before/after rules. If conditional requirements are needed, derive them from canonical parse/source context and prove unchanged table behaviour.
- [ ] Implement only the approved scope on an appropriate isolated candidate after prerequisite acceptance; add regression fixtures covering before/after, first/last, consecutive blocks, intentional extra blanks, text entry, Backspace/Delete, arrow/navigation, semantic selection, move/duplicate/delete, clipboard, undo/redo, nested context, external source and read-only rendering. Preserve exact source where no edit was requested.
- [ ] Independently review architecture, dependencies, all affected consumers and test integrity; keep the ledger updated at material checkpoints. Transfer durable decisions/evidence to permanent records, remove this temporary ledger before final acceptance, run manual full verification on the exact final candidate, and obtain approval before fast-forward promotion.

## Verification and limits

This is a source-level planning audit, not a reproduction or exhaustive runtime audit. No runtime source changed, no new tests executed, and no full regression initiated for this follow-up. Exact native behaviour, complete caller closure and pending architecture acceptance require rechecking. Existing documented architecture/test evidence must not be reported as a new pass. No feature implementation or merge has been authorised by this handover request.

## Architecture acceptance / governance integration checkpoint — 2026-12-10

Owner stated "Final acceptance approved" after discussion of the pending architecture milestone; no new regression execution requested. This records approval, not proof that checks ran or passed. Prior `dfe7777` is 48 commits ahead of the former shared baseline, and its last full portable result remains unverified. The permanent architecture programme identifies cancelled portable verification and previous native/build evidence on earlier revisions; workflow input changed since those earlier runtime checkpoints. No workflow_dispatch run was found on `dfe7777` in the reviewed history. Integrate the seven non-overlapping governance documents only, preserving existing runtime/config/verification tree. Main must not advance to this runtime candidate until required final evidence is established. No force-push, regression dispatch, release or quote implementation.

**Resume here:** verify exact integrated HEAD, prepare the clean acceptance candidate (preserve follow-up decisions/evidence before temporary ledger removal), obtain actual complete portable/native/advisory/required real-app evidence, then fast-forward main if all gates pass. If the owner has already run the final verification locally, recover its exact revision, commands, platforms and results; check equivalence for documentation-only changes. After architecture acceptance, resume the quote audit from this ledger's preserved revision. Do not restart the architecture programme.
