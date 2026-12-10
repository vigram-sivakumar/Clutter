# Markdown block architecture — consolidation ledger

**Date:** 2026-12-10  
**Branch:** testing/markdown-block-architecture  
**Pinned main baseline:** e87ed639a11fe9b897df3e6311dfd8db14cc6286  
**Status:** Phase 1 source inventory recorded; detailed consumer/contract crosswalk remains open. No runtime changes or acceptance claims.

## Purpose and governance

Owner authorised a staged simplification of the existing Markdown editor before adding callouts or other syntax. The goal is low-friction extensions of proven shared mechanisms, not a third-party plugin system, second parser, persisted block model or rewrite. Preserve existing UX, source bytes and accepted behavioural contracts. This ledger is a proposal and audit record, not an amendment of any locked decision.

Follow AGENTS.md, implementation-workflow §7, frozen specification, architecture rules, editor README, decision log and crosswalk. In particular preserve the selection UX refinements, structural block boundaries, clipboard, media lifecycle, list-item contract and ADR-034. Historical wiki drafts are not authority over approved amendments. Full regression is planned on main at owner request; the mandatory verification/promotion gate still applies. A candidate on this isolated branch is not verified or approved for promotion. No runtime implementation is authorised by this ledger alone to alter behaviour.

## Phase 1 — inventory and initial ownership crosswalk

Paths below are relative to apps/app/src/features/markdown/editor/codemirror unless prefixed core/ (apps/app/src/core), render/ (apps/app/src/features/markdown/render), or collection/ (apps/app/src/features/collection). The recursive tree (3536 entries) was inventoried at the pinned baseline; selected source files were inspected. Some feature owners below are identified by tree paths and existing contracts, not a complete body-level review of each file. Syntax recognition is not a guarantee of user-facing support.

| Family | Grammar/source ownership | Presentation / editing owners | Audit status |
|---|---|---|---|
| Paragraph, blank line, hard break | Paragraph, BlankLine (derived); sourceBlockPartition, sourceLineBoundaries, parsedHardBreak | hardBreakMarkerDecoration, leadingIndentDecoration, markdownEnterKeymap, native CM6 | Core partition read; editing fixtures pending |
| ATX H1–6 / Setext H1–2 | native heading nodes; whole source unit | headingMarkerDecoration, foldSemantics, format shortcuts | Classification and fold source read; marker/format crosswalk pending |
| Bullet/ordered lists | BulletList/OrderedList -> top-level ListItem; listMarkerSource, ownedListEndLine | listMarkerDecoration, listLineDecoration, orderedListStructuralNormalization, markdownEnterKeymap, markdownIndentKeymap | Core owners read; nested/renumbering cases pending |
| Task lists | TaskList extension, Task inside ListItem; not independent root unit | taskCheckboxDecoration, taskMarkerCreation, taskEngagement, task completion metadata | Inventory; ingestion and checkbox mutation crosswalk pending |
| Emoji lists | emojiListSyntax, preference-specific editor grammar; same ListItem ownership | shared list engine and marker presentation | Shared grammar read; preference parity pending |
| Standard and Clutter quotes | Blockquote/ClutterQuote, quoteNodes, clutterQuoteSyntax | quotePresentation, blockquoteMarkerDecoration, blockquoteLineDecoration, markdownEnterKeymap, pasteContext | Core paths read; lazy continuation/nested ownership crosswalk pending |
| Dividers | HorizontalRule, LabeledHorizontalRule, WavyHorizontalRule, DoubleHorizontalRule, DottedHorizontalRule | horizontalRuleDecoration, separatorScope, compact label projection | Classification and compact owner read; marker input/presentation pending |
| Fenced code | FencedCode; native nested language parsing | fencedCode/*, fencedCode*Decoration, foldSemantics, caretNavigation | Core policies read; command/control/history review pending |
| Indented code | native CodeBlock, not FencedCode | indentedCodeLineDecoration, native editing, pasteContext | Source and presentation owner identified; no assumption of identical fenced UX |
| Tables | GFM Table, tableLazyAbsorptionGuard, shared structural separator roles | table-engine/*, table/*, tableBoundaryNavigation; one nested inline-only cell editor | Core ownership/selection composition read; detailed cell, history and native coverage pending |
| Standard Markdown image | Image; standaloneMediaSource distinguishes mixed inline from root atomic | imageLivePreview, ImageWidget, imageResizeHandle | Selection/resize interfaces read; lifecycle review pending |
| Wiki image embed | Embed; resolution decides target, not root block kind | embedLivePreview, ImageWidget, mediaPresentation | Core paths read; nested/invalid parity pending |
| PDF embed | Embed; resolved PDF target | PdfEmbedWidget, pdfResizeHandle, pdfDocumentCache | Shared resize imports read; lifetime/undo parity pending |
| Note embed | Embed; resolved note target | NoteEmbedWidget, noteEmbedAncestry, nested read-only buildEditorExtensions, collapse state | Composition read; ancestry/resource/focus coverage pending |
| Unknown/other asset embed | Embed; unsupported or unresolved rendering must preserve source | embedTargetKind, UnknownEmbedWidget, invalidEmbedCard | Inventory only; no claim every asset format is supported |
| Link-reference definitions / HTML blocks | LinkReference / HTMLBlock recognised as whole source units | explicit rendering/activation not established | Recognition only; test safe fallback and do not enable arbitrary HTML |

Cross-cutting inline features: emphasis, strong, strikethrough, inline code, standard links/autolinks/URLs, WikiLink, tags, dates, highlight, task metadata and inline media. Their source boundaries, precedence, table-cell applicability, extraction and source reveal must survive any block refactor. Frontmatter and page properties are not editor block kinds.

## Source-confirmed findings

1. **Retain the shared grammar.** core/vault/ingest/grammar/markdownGrammarExtensions.ts:39–104 distinguishes shared inline grammar, root extensions and inline-only cells; markdownLanguage.ts:70–85 uses it. No second parser. Emoji-list preference divergence is intentional; persisted grammar remains stable.
2. **Retain canonical block ownership.** blockOwnership/sourceBlockPartition.ts:11–133 derives disposable, ordered source units from complete published syntax and immutable CM6 Text. Unknown/incomplete partition fails closed; physical-line ownership is not the same as parse ancestry. semanticBlockRanges.ts:3–10 uses the partition. blockOwnershipArchitecture.test.ts:9–34 enforces separation and shared list endpoints. No duplicate state or persistent block IDs.
3. **Distributed block classifications are an extension friction point.** sourceBlockPartition.ts:17–24,153–183; semanticBlockRanges.ts:99–109; semanticBlockGeometry.ts:10–19; semanticBlockSelection.ts:77–97,105–149,156–223; separatorScope.ts:50–65,367–444. Different capability sets are legitimate (widget replacement, caret entry, terminal writing line, selection promotion and spacing are not synonyms). Reconcile exact sets before extracting the smallest useful typed queries. Do not collapse all into a single atomic flag.
4. **Boundary policies are partly table-specific.** sourceBlockPartition.ts:177–227 shares structuralSeparatorSide and derived roles. blockInsertionBoundaries.ts:50–132 still has table-specific editable-line and exit-edit planners. logicalBlockSequence.ts:27–111 preserves intentional whitespace and changed-gap structural separators. Generalisation must retain the accepted asymmetry, compact imported unchanged gaps and edge exclusions; it must not automatically add blank lines to every block or on open.
5. **Terminal writing line is shared but eligibility is enumerated.** sourceBlockPartition.ts:153–163 and 218–227; terminalEditableLine.ts:22–86; nativeTerminalLineAdmission.ts:29–60. Only existing complete eligible owners trigger mutation-scoped admission. Preserve unfinished fence exclusion, legacy EOF open/read-only behaviour and undo/redo. Do not make an editable text container equivalent to a concealed widget.
6. **Structural operation paths diverge.** semanticBlockOperations.ts:135–194,195–433,433–531 has normal operations and table-boundary paths using planLogicalBlockSequence. Determine whether one planner can express both while preserving all neighbour, source, fold, occurrence relocation, selection, history and refused-edit checks. Not yet proven safe to retire a path.
7. **Keyboard cohesion issue.** markdownEnterKeymap.ts (1878 lines) imports marker helpers from listMarkerDecoration at 32; handles list, quote, tasks, hard breaks, table shortcut and deletion. Map command ordering, fallthrough and native commands first. Move shared pure facts to existing source owner where justified; splitting files alone is not simplification. caretNavigation.ts:13–44 already has a Facet contribution model worth retaining.
8. **Quote ownership needs reconciliation.** sourceBlockPartition.ts:83–91 retains entire parsed quote; separatorScope.ts:145–235 separately checks genuine grouping; quotePresentation.ts:13–32 owns visual activation; pasteContext.ts:29–37 uses shared isQuoteNodeName. The old ledger's missing ClutterQuote paste mapping is superseded in current source. Lazy quote cases are a test question, not a confirmed runtime defect. Preserve accepted one-press quote exit and pending bare marker.
9. **Generic geometry imports specialised helper.** semanticBlockGeometry.ts:2 imports textBlock from fencedCodeBlockGeometry; inspect all callers before neutral ownership move. Distinguish source unit geometry from line/widget geometry.
10. **Composition is explicit.** buildEditorExtensions.ts:240–285,306–397 has shared rendering and mode-specific groups; table filter ordering explicitly documented at 386–389. Explicit static composition is appropriate; not a reason for dynamic runtime registry. Retain root/nested/passive distinctions and reverse filter execution order.
11. **Media reuse already exists.** imageResizeHandle.ts:9–10 and pdfResizeHandle.ts:5–6 use shared mediaPresentationCommit and mediaResizeGesture; embedLivePreview.ts owns resolution/presentation orchestration. Do not restart the completed media programme or unify different resource lifetimes without evidence.
12. **Surface parity is intentional, not identical rendering.** core/presentation/selectCompactBlock.ts:51–67,170–218 has its own compact selection policy; render/renderMarkdownBlocks.tsx:260–322 browser rich projection dispatches separately; collection/snapshots/snapshotRendererEntry.ts:9–12,91–104 uses isolated SnapshotRenderSurface. The desktop snapshot contract and compact/reference projections are distinct. Need verify actual consumers, fallback and ingestion before claiming end-to-end extensibility.

## Required invariants and acceptance matrix for next phases

- Source: exact ranges, all non-whitespace covered once, parse completeness/fail-closed, protect cross-line inline syntax; source bytes and Markdown interoperability unchanged except approved operation-specific changes.
- Boundary: visual spacing independent of source separators and editable blanks; no CM6-managed margins; table gap ownership, unchanged compact boundaries, no open-time normalization; terminal line mutation-only and closed-fence guard.
- Selection: native text vs semantic root mode, single/disjoint selection, direction, marquee, progression, Escape neutral focus/scroll, widget controls, nested read-only and table cell ownership; no DOM-owned logical selection.
- Commands: Enter/Backspace/Delete, arrows, Alt+Arrow, Tab, folding, marker creation, formatting, copy/cut/paste and duplicate/move/delete; native fallback and precedence; verify selection, caret, scroll and source before/after.
- History: one root CM6 history, undo/redo round-trip source plus selection/fold/occurrence intent; rejected edits produce no second mutation, no history from read-only/passive surfaces.
- Rendering: marker reveal, native wrapping, measured geometry, selection paint, theme and accessibility; table cell inline grammar; reference embed-as-WikiLink; nested note ancestry, media teardown and cancellation; desktop snapshot vs browser harness and compact intentional projection.
- Fixtures: each family above alone, first/last, adjacent to itself and every relevant different family, nested in list/quote where valid, malformed/unclosed/partial, hard breaks, whitespace, multi-range and undo/redo. Use existing full-stack suites and portable tests; native WebKit for geometry/focus/IME/pointer/clipboard where required. Preserve existing expectations.

## Implementation programme and checkpoint

| Phase | Scope | Status |
|---|---|---|
| 1 | Complete inventory, evidence and clause/consumer crosswalk | Initial inventory recorded; deeper per-family trace and contracts pending |
| 2 | Consolidate proven static block classifications into typed facts in existing owners | Pending |
| 3 | Generalise structural separator policy only where existing behaviour can be preserved | Pending |
| 4 | Generalise terminal writing-line eligibility and existing admission | Pending |
| 5 | Reconcile structural operation planners; remove redundant paths if equivalence proven | Pending |
| 6 | Separate keyboard responsibilities; retain native commands, ordering and fallthrough | Pending |
| 7 | Consolidate selection and geometry capabilities without conflating ownership and presentation | Pending |
| 8 | Simplify feature composition and surface projections where evidence warrants | Pending |
| 9 | Remove superseded consumers and architecture-test remaining boundaries | Pending |
| 10 | Document extension workflow; dry-run callout, display math and Mermaid without shipping them | Pending |

For every phase: pin baseline, read applicable binding contracts, inventory every affected consumer, state exact non-changes and positive/negative behavioural preservation assertions, decide whether an approved amendment is needed, migrate actual consumers together, verify diff and applicable tests, record results and commit. Stop at any contract conflict. No unrelated persistence, sync, vault model, table feature or media feature changes. No speculative plugin runtime.

## Extension stress test (design only)

Callout example: a quote beginning with `> [!NOTE]`. Determine whether this is a quote subtype/presentation or a distinct syntax node before implementing. A distinct root node currently needs partition admission; it may also affect quote membership, spacing, paste context, keyboard, compact projection and browser painter. A quote subtype might inherit most behaviour. Test recognition with standard and Clutter quotes, lists, escaped brackets, fenced code and inline-only cells. Decide title, allowed nesting, invalid marker fallback, continuation and exit separately. Structural blank lines and terminal line should be requirements only if needed for grammar or approved UX, not inherited indiscriminately from tables. Display math and Mermaid exercise different capabilities (rendered atom vs fenced-code variant).

## Verification and resumption

No production code, tests, runtime behaviour or main changed in this checkpoint. Source inventory and selected file inspection only, no execution/typecheck/regression/native claims. Repository connector supports pinned reads and documentation commits; no local checkout or execution was established. Remaining Phase 1 work: complete clause-level crosswalk of editor decision log and recent amendments, per-family source/edit/render/clipboard/ingest/test traces (including actual snapshot/reference consumers), and establish exact behaviour table before Phase 2. Do not treat this initial inventory as exhaustive validation or start changing production code solely from this document. Follow-up must read AGENTS.md and the full relevant governance and binding records before implementation.


## Phase 1B — policy and consumer crosswalk (2026-12-10)

Source baseline remains e87ed639a11fe9b897df3e6311dfd8db14cc6286. Initial inventory commit aa0e0f162d79228db079879319650fe156382330. This checkpoint is documentation only. Selected source and existing test assertions read, not executed. The table below describes current source policies rather than a proposed redesign; distinctions are deliberate until an approved contract says otherwise.

### Current root-kind capability truth table

| Canonical unit / syntax family | Root ownership | Structural interior separator | Terminal writing line eligibility | Outer caret / text | Boundary selection protection | Replacement geometry / painter | Fold |
|---|---|---|---|---|---|---|---|
| Paragraph | Physical lines; protected cross-line joins | No | No | Native | Ordinary | Native lines | No |
| BlankLine | Actual unowned physical whitespace; role derived | Only reserved table-adjacent gap | Can itself be required writing line | Editable unless structural | Selectable unless reserved or terminal | Native line, no fake source | No |
| ATX/Setext heading | Whole parsed heading, including underline | No | No | Native | Ordinary | Native decorated lines | Yes, eligible heading extent only |
| ListItem (bullet/ordered/task/emoji) | Top-level owned item incl. genuine descendants; detached suffix separate | No | No | Native contextual commands | Ordinary root item | Native lines; nested widget tint excluded | No |
| Blockquote / ClutterQuote | Whole parsed quote | No | No | Native contextual commands | Ordinary root unit | Native decorated lines | No |
| Five horizontal-rule forms | Whole parsed rule | No | No | Existing marker/native handling; no shared caret-skip contribution established | Ordinary root unit | Decoration; not replacement-kind set | No |
| FencedCode | Whole parsed fence, incl. unfinished fence | No | Yes for completed terminal fence | Skip externally, native internally | Yes; crossing edge promotes; inside native | Native line geometry | Yes, eligible fence extent |
| CodeBlock (indented) | Whole parsed block | No | No | Native | Not in atomic-boundary set | Native decorated lines | No |
| Table | Whole parsed table | Yes, interior only | Yes | Cell entry via feature facet | Yes when projected | Replacement widget | No |
| Embed (note/image/PDF/invalid etc.) | Standalone physical line only; mixed/nested remains in owner | No | Yes when canonical root Embed | Skip if concealed standalone; revealed source native | Yes when rendered and canonical | Replacement candidate, actual widget proof | Note collapse separate, not root fold |
| Image (standard Markdown) | Standalone physical line only; mixed/nested remains in owner | No | Yes when canonical root Image | Same media policy | Same media policy | Replacement candidate, actual widget proof | No |
| HTMLBlock / LinkReference | Whole parsed recognised unit | No | No | No special shared caret policy established | Ordinary canonical unit | No special replacement-kind policy established | No |

The table describes source-level capabilities; current renderability, read-only mode, source reveal, folds, completeness and actual occurrence proof remain stateful checks. Do not derive source ownership from DOM. Do not infer full HTML/reference-link support from grammar recognition. No assumption that divider caret UX should change.

### Static classification consumers (Phase 2 input)

| Fact | Current definition and consumers | Consolidation decision |
|---|---|---|
| Root ownership kind | sourceBlockPartition.ts:11–24,83–112; string kind also flows through ownership/mutation and history checks | Type admitted canonical kinds, retain explicit parser-to-root mapping and fail-closed admission; no unsafe cast or fallback for unknown root nodes |
| Syntax families | core/vault/ingest/grammar/quoteNodes.ts already shared; list names in sourceBlockPartition.ts:102, sourceLineBoundaries.ts:34–35, separatorScope.ts:50, embedBlockBoundaries.ts:28, core/presentation/selectCompactBlock.ts:64 and render/renderMarkdownBlocks.tsx:64; heading/divider families repeated in fold/marker/spacing/compact renderers | Reuse existing pure grammar facts where semantics truly match; preserve subset distinctions such as ATX-only presentation. Core must not import feature modules |
| Replacement widget geometry/tint | semanticBlockGeometry.ts:10–19; semanticBlockPaint.ts:10,25–45; semanticBlockMouseSelection.ts:17,164–175 | Identical three-kind sets (Table, Embed, Image) are a concrete consolidation candidate. Keep runtime replacement/DOM proof and nested-widget tint exclusion in presentation owner |
| Exact atomic source admission | semanticBlockRanges.ts:99–109; semanticBlockSelection.ts:177–184; semanticBlockOperations.ts:73; ownedBlockMutation.ts:28–34; targetedBlockRemoval.ts:21–26 | Same four kinds currently, but proof of exact source ownership and ability to arm deletion are different capabilities from renderability. Keep exact whitespace/occurrence checks |
| Required EOF line | sourceBlockPartition.ts:153–163,218–227; terminalEditableLine.ts; nativeTerminalLineAdmission.ts; paste/pasteTerminalLineAdmission.ts | Preserve mutation-only qualification and open-fence exclusion. Do not tie to replacement geometry |
| Safe post-deletion root landing | semanticDeletionLanding.ts:10–18 currently reuses isTerminalAtomicKind, explicitly disallowing even revealed media and fence interior | Current equality with EOF set is not evidence of a permanent equivalence; name the landing policy independently if later requirement diverges. Preserve native vs deliberate nested entry |
| Structural gap policy | sourceBlockPartition.ts:180–183,195–213; logicalBlockSequence.ts:83–105; blockInsertionBoundaries.ts:50–132; paste/pasteTableBoundaries.ts:19–105; semanticBlockOperations.ts:195–433 | Retain one boundary-role authority; generalise table-specific planners only after exact operation equivalence. Existing paste repair and native exit admission need coordinated review |
| Caret and range admission | caretNavigation.ts:13–53; tableBoundaryNavigation.ts:18–65; rootCaretAdmission.ts:14–68; blockRangeSelection.ts:15–44 | Facet plus actual concealment/fold/structural source proof already works as an internal extension point. Keep distinct from static block capability, no replacement walker |
| Paste context | pasteContext.ts:13–39; rootPasteTransaction.ts:22–83; embedBlockBoundaries.ts:34–114,197–337 | Innermost code/list/quote context; semantic selection is root replacement; list endpoint shared. Preserve content type and refusal. Audit isBlockMarkdown separately; no automatic quote/table policy transfer |
| Visual spacing | separatorScope.ts:50–65,199–235,347–494; blockSpacingParticipants.ts:24–30; blockSeparatorDecoration.ts:107–199 | Spacing has deliberate visual scopes (including indented code), not equivalent to destructive selection. Keep token values and measured widgets; do not use blank-line policy as visual spacing |
| Visible structural scan | visibleStructuralNodes.ts:26–49 caches FencedCode, ListItem, TaskCompletionMetadata for specific viewport consumers | A narrow performance optimisation, not a root block registry; do not mechanically add all blocks |
| Fold | foldSemantics.ts:17–89; foldSemanticsKeymap tests | Positive heading/fence allowlist and exact eligible range; note widget collapse separate. Do not reintroduce retired list/paragraph folds |
| Surface projection | core/presentation/selectCompactBlock.ts:51–67,170–218; render/renderMarkdownBlocks.tsx:260–322; collection/snapshots/SnapshotRenderSurface.ts:139–147 | Actual native snapshot mounts read-only createEditorView with buildEditorExtensions. Browser rich painter and compact policy have intentional distinct output. Audit references and ingestion before claiming full parity |

### Binding contract crosswalk — priority clauses

- Editor decision log: 50–104 (foundations/precedence); 193–221 and 967–997 (native geometry/no margin, wrapper removal); 545–553 (DOM agreement); 553–604 (native history); 683–730 (image/nested embed); 1085–1153 (external sync, refused edits and history); 1154–1288 (hard breaks, task/quote/list/indent decisions); 1289–1328 (fold retirement, quote spacing, start alignment). Later accepted amendments supersede old wiring. These are routed clause ranges, not a certification of all 1328 lines.
- structural-block-boundaries.md:7,25–90,96–137 — one interior table separator, intentional blanks retained, no read-time normalisation, shared caret/selection/operation admission and measured presentation.
- selection-ux-refinements.md:28–47,210–273 — terminal editable source line, safe deletion, exact semantic replay, final-line selection simplification and neutral Escape refinement at baseline. Do not add history-only cleanup.
- semantic-selection-lifecycle.md:5–9,46–52 and subsequent milestones — native selection + intent; exact owned transaction admission, no guessed remap or parallel source/history.
- keyboard-and-folding.md:17–29 — Shift+Enter follows ordinary Enter in editable text; no edit/fallthrough during IME; protected embed no-op and independent cells; existing hard-break source still meaningful; fold allowlist.
- fenced-code.md:16–18 — all four arrows skip standalone fence from outside; native editing inside.
- media-widgets.md:9–24 — permanent atomicity and passive nested chrome, canonical selection paint. Do not conflate source reveal with normal caret entry.
- tables.md:21–49 and ADR-034 — exact root transaction validation, single live inline-only cell, static read-only cells, table grid intent separate from root selection.
- clipboard-architecture.md:43–68,116–118 and subsequent checkpoints — choose faithful representation, literal code and safe context, no unsafe HTML or competing paste writer.
- list-item-contract.md (5688 lines), later approved amendments and editor-log-crosswalk.md remain binding as applicable. Full clause-by-clause list keyboard/indent/marker review remains open; do not start rewriting command chain from this routing summary.

### Existing test assertions read (not executed)

- semanticBlockRanges.test.ts:22–199 — physical text, lazy suffix vs owned list descendants, protected joins, quote/heading/code ranges, atomic provenance, folds, unknown grammar and structural/intentional whitespace.
- sourceBoundaryRoles.test.ts:22–161 — exact table gap, adjacent tables, document edges, intentional blanks, caret skip, insertion and EOF writing role (including note/PDF/standard image/table/fence, absent blank and unfinished fence).
- logicalBlockSequence.test.ts:31–70 — unchanged imported bytes, table movement, table-to-table gap, deletion, duplicate, placement and rejection of structural members.
- blockSeparatorDecoration.test.ts:51–186 — 12px ordinary, 6px list interior, nested/detached continuation and empty line stability; further cases in same suite require phase-specific review.
- foldSemanticsKeymap.test.ts:64–167 — no list/task folds, native headings, foldAll exclusion and unfold.
- semanticBlockLiveWiring.test.ts:98–414 — actual root wiring, replay, passive vs native selection, host refusal, rich paste and atomic selection provenance; file contains 4342 lines and must be reviewed for each touched capability, not just these cases.
- blockOwnershipArchitecture.test.ts:9–34 — source facts independent of view/selection/mutation, shared partition and geometry, list endpoints.

### Phase 2 proposed first migration (not implemented)

Start with the small identical replacement-kind classifications and typed canonical kind admission, not a general registry of optional callbacks. Inventory imports and all consumers of each changed predicate, preserve distinct syntax names, root kinds and runtime predicates, add exhaustive positive/negative fixtures for current sets and unknown names, keep TypeScript type checking strict. The existing partition is the canonical owner; a pure static capability helper may be extracted beside it only if it replaces real duplicate logic. Do not include new syntax, change fold/spacing/terminal eligibility, change selection/caret behaviour, or touch transaction order. Do not make the static helper import editor view, renderer or feature-specific state. A full block capability map is a possible later result, not a prerequisite.

**Checkpoint decision:** Phase 1B completes the initial static policy crosswalk and confirms a narrow candidate for Phase 2. Remaining Phase 1 closure: repository-wide consumer search for the exact repeated predicates, detailed list/quote and clipboard clause reconciliation, references/ingestion trace and affected test mapping. Review governance and complete that closure before production edits. No full regression, typecheck or native checks run; no verified runtime milestone claimed.


## Phase 1C — focused consumer closure and Phase 2A pre-edit contract

Baseline main remains e87ed639a11fe9b897df3e6311dfd8db14cc6286; branch parent 38f2d0d0389202e0ccf6e7a47dc336be1601e8c9. Default-branch search found 43 SemanticBlockRange results (including docs/tests), five isTerminalAtomicKind definitions/consumers, three atomicBlockOwnsSource results, seven semanticBlockBounds results and the sole named WIDGET_KINDS/REPLACED_KINDS definitions. Broad three-token searches are capped and not an exhaustive grep. Exact pinned reads confirm the three repeated replacement-kind sets in semanticBlockGeometry, semanticBlockPaint and semanticBlockMouseSelection. The many other SemanticBlockRange consumers make a global kind type narrowing a separate step, not part of this change.

Additional source traces:
- ReferencePreview.tsx:40–89,159–162 uses read-only shared editor extensions for block references and the cell-specific inline path; embed-as-WikiLink is a deliberate policy.
- SnapshotRenderSurface.ts:139–147 uses read-only shared editor composition; no independent desktop block painter.
- clipboardMarkdown.ts:213–229,320–323 normalises external paste with shared parser table edges but uses textual BLOCK_START/TABLE_ROW detection to classify pasted blocks. This is a separate future extension seam: assess compatibility before generalising, not a second canonical parser. rootPasteTransaction and pasteContext preserve contextual insertion.
- MarkdownAnalyzer.ts:2–23 dispatches extractors; LinkExtractor.ts:38–40 traverses tagParser syntax for WikiLink; heading, task, tag, embed and block-reference extractors retain their own extraction semantics. parserFingerprint.ts identifies persisted parse output. A presentation-only classification refactor has no effect on ingestion/cache, but genuinely new grammar requires extraction and golden-cache review.
- Binding list, quote and clipboard records mapped in 1B are retained; full clause-level review of their specialised commands will be performed before changing those commands. Phase 1 inventory is sufficient to scope the first narrow migration, not an exhaustive all-subsystem acceptance.

### Phase 2A: shared replacement-block-kind predicate

Post-migration UI/Features internal refactor (frozen specification §12, no subsystem public API changes); no concrete application imports, no new source writer, no changes to DocumentEditing, ingest, persistence, sync, platform, composition, facade or workspace contracts. Workflow §2 rules 4–8 and 11, architecture compliance dependency/ownership/UI rules, and ADR-034 remain applicable. One static predicate in existing blockOwnership source owner, used by all three proven duplicates. The predicate identifies *potential root replacement widget kinds*, not a promise that a widget exists or that content cannot be edited. No new registry or state. Do not change SemanticBlockRange.kind, terminal eligibility, folds, block operations, grammar, geometry helpers, source reveal, actual DOM checks or filter ordering in this checkpoint.

| Binding contract / source | Owner and operation | Preserve and prohibit | Assertions and evidence |
|---|---|---|---|
| semantic-block-selection.md; structural-block-boundaries.md; semantic-selection-lifecycle.md | semanticBlockGeometry ownedPart / semanticBlockBounds, paint and sweep | Only Table/Embed/Image prefer actual nonempty replacement part; zero-width spacers never enlarge block; ordinary and fence text geometry unchanged | Existing semanticBlockGeometry.test.ts assertions unchanged; extend actual geometry fixture to image/embed and negative fence/prose coverage; portable unexecuted |
| media-widgets.md root halo and passive projection; ADR-034 | semanticBlockPaint markers | Existing widget overlap proof required; avoid stacked tint, preserve nested widget exclusion and root-native paint fallback | Existing semanticBlockLiveWiring.test.ts and semanticBlockGeometry tests; native mixed widget/ordinary range selection required, unexecuted |
| embed-block-boundaries.md atomicity, table selection/clipboard contract | semanticBlockMouseSelection surface hit, actual concealed media and table owner | Preserve click/sweep admission and focus dismissal; no change to control hit targets or table entry; fenced code native | Existing full-stack semanticBlockLiveWiring and geometry tests; native pointer/caret checks pending |
| blockOwnershipArchitecture.test.ts, parser/source ownership | sourceBlockPartition static predicate | Unknown names false; no view or mutation dependency; all three consumers use same fact | Add exhaustive positive and negative predicate tests for supported kinds and unknown; add architecture guard on three consumers; do not weaken any existing expectation |

No behavioural amendment needed. No changes to concurrency surface or public facade API. Before publication inspect complete diff and retain all existing tests; typecheck, affected editor suite, full app, build and native checks remain required and unavailable in connector-only session. Only isolated candidate publication under workflow §7 is permitted; no promotion without required evidence. Next separate classification step: type the canonical kind safely after its 43 search results and producer signatures are reviewed.

### Phase 2A implementation candidate

Three duplicate static sets (REPLACED_KINDS, WIDGET_KINDS and ATOMIC in geometry, paint and mouse selection) replaced by the existing source owner's typed isReplacementBlockKind predicate. The exact set is Table/Embed/Image; no other classification or conditional branch changed. Actual widget/nonempty range, overlap, nested painter exclusion, concealed source and table control proofs remain unchanged. Geometry retains native text fallback. Added portable eligibility positives/negatives, geometry cases and architecture guard; existing table/prose assertions retained. No change to public API, persistence or source mutations. Source substitution review performed; no TypeScript, Vitest, build or native execution available in this session. Candidate not accepted. Required exact-candidate verification: typecheck; blockOwnershipArchitecture, semanticBlockGeometry, semanticBlockLiveWiring and full affected editor/table suites; full app regression/build and native pointer/caret/paint/read-only smoke at batch acceptance. Phase 2B (canonical kind admission typing) remains pending and depends on review of all producers/consumers and applicable gate. No unrelated runtime work while required gate blocked.


### Phase 2B — canonical kind admission preflight (read-only checkpoint)

Previous runtime candidate b9b33927bd00aa1dc796bcdae3fb0784aa9ce55e remains unverified. GitHub Clutter verification run [48570416024](https://github.com/vigram-sivakumar/Clutter/actions/runs/48570416024) returned queued, conclusion null, exact candidate head. No local execution established. Under the mandatory workflow §7 and Phase 2A checkpoint, do not stack runtime changes while the required gate is blocked. This checkpoint changes documentation only.

Source inspection pinned to the candidate; default-branch search for SemanticBlockRange returned 42 TS/TSX paths plus the existing audit document (search is not a complete local grep; some results are indirect or false positives). Read producer and consumer signatures and relevant test excerpts; no execution. The exact type boundary is smaller than the broad search suggests:

- **Parser node admission:** sourceBlockPartition.ts:24–31 ROOT_KINDS has 22 names (retain every current member, including EmojiList even though normal traversal unwraps list containers). wholeLines at :38–45 receives arbitrary SyntaxNode.name; append at :90–106 currently admits only the allowlist before wholeLines. Proposed: one literal tuple of existing names, derive ParsedRootBlockKind from tuple, private ReadonlySet<string> for runtime membership and a type guard. Pass the proven kind to wholeLines; do not cast node.name or accept unknown syntax by default.
- **Derived canonical kinds:** appendText at :77–87 receives a typed ReadonlyMap<number, 'Embed' | 'Image'> from sourceLineBoundaries.ts:15,26,45; blank coverage at :120–139 emits BlankLine. CanonicalBlockKind should be ParsedRootBlockKind | 'Embed' | 'Image' | 'BlankLine'. Existing list handling, line grouping, empty document and failure paths remain byte-for-byte equivalent. There is no need for a second root parser or registry.
- **Actual source unit:** SemanticBlockRange.kind becomes CanonicalBlockKind. Exact shape, source offsets, parser-completeness check, cache and null contract remain unchanged. Unknown parser nodes fail closed. List containers remain traversed through ListItem; Task is not a new root unit.
- **Consumer boundaries:** logicalBlockSequence, terminalEditableLine, pasteTableBoundaries, semanticPasteSelection, semanticSelectionReconciliation, semanticBlockOperations, semanticBlockRanges and geometry consume existing ranges or construct literal BlankLine expectations. Selection commands and indent use contextual allowlists, not producers. OwnedBlockMutationIntent.kind and ownedBlockTransaction candidate.kind currently accept strings for comparison/admission; semanticHistoryIntent stores a string kind in its bookmark. Do not automatically narrow these separate intent inputs or replay data without checking callers and validation; typing the canonical output is the goal. No change to transition validation, history equality, clipboard, rendering or transaction annotations.
- **Tests:** Phase 2A parameterised geometry fixtures currently infer string from it.each arrays; narrow the literal arrays with const assertions when changing the canonical type (do not cast unknown inputs into the union). Existing predicate test deliberately accepts unknown names and must continue to do so. semanticBlockRanges.test.ts:138–145 explicitly rejects unsupported grammar and folded ranges; preserve all expectations. Add direct parser-admission positive/negative fixtures and a test confirming existing parsed and derived kinds remain covered; avoid broad test rewrites. Verify actual TypeScript diagnostics before widening any scope. The first new kind should require explicit admission rather than a permissive string.

Proposed Phase 2B scope remains source ownership typing and the minimum necessary test/call-site type adaptations, no UX changes. Continue only after the applicable Phase 2A checks are available and satisfied; run the Phase 2B pre-edit behavioural matrix and complete source/test review before any candidate publication. Full app/build/native gate remains necessary for promotion. No claim of exact full-repository coverage from remote search or of successful runtime verification.


### Architecture batch verification direction — owner clarification, 2026-12-10

Owner clarified that the current regression may run separately and that the remaining architecture work should proceed as one coherent batch, with full regression at the end **before** merge. This supersedes the previous checkpoint's scheduling hold while CI is pending (not its acceptance or preservation requirements). Work remains isolated on testing/markdown-block-architecture. Do not manually start intermediate full regression runs; existing automatic CI may execute independently. Do not alter workflow configuration, suppress or weaken required checks, or overlook a reported failure. A known failed check blocks further dependent work until resolved. Focused typechecking and verification are required where available; connector-only execution is unavailable, so intermediate candidates remain explicitly unverified. Complete all applicable final gates on the exact candidate, including full app regression, build/typecheck, dependency/security and native behavioural checks, before owner-approved promotion. No merge to main authorised by this instruction.

### Phase 2B pre-edit preservation matrix

Post-migration editor-internal source-ownership refactor. Frozen specification §12, workflow §2 and §7, ADR-034, block ownership and selection contracts apply. No subsystem public API, persistence, sync, session or grammar changes. Use the existing sourceBlockPartition owner. Its exact existing parser allowlist contains 23 names (correcting the preceding preflight count of 22). The literal tuple and membership guard will derive the parser-kind union, and the canonical kind union additionally includes the three existing derived kinds Embed, Image and BlankLine. No new parser, registry, block representation or state. Retain string inputs at external comparison/admission boundaries where unknown names must be rejected.

| Existing contract | Actual owner/consumers | Preservation assertions / evidence |
|---|---|---|
| Sole canonical source ownership; unsupported parse fails closed | sourceBlockPartition append / wholeLines / sourceLineBoundaries | Same membership set and check before wholeLines; same source ranges, blank coverage, media detection and list traversal. Test all previously admitted names and rejected unknown/container/derived names at parser admission; test parsed/derived source ranges through actual parser. |
| Semantic selection, structural boundaries and exact transactions | SemanticBlockRange consumers in semanticBlockRanges, semanticBlockOperations, logicalBlockSequence, terminalEditableLine, selection reconciliation and owned mutations | Only canonical output type narrows; exact offsets, roles, history, mutation proof and fallback unchanged. Preserve all existing test assertions. |
| Geometry, pointer and paint | Phase 2A shared predicate / geometry test fixtures | Keep predicate unchanged; literal fixture typing only, retain all positive/negative geometry expectations. |
| Architecture boundaries | source owner; no view or app-layer import | Existing architecture guards remain; no new source writer, no new concurrency path. |

Affected verification: TypeScript, canonical range and architecture tests, geometry and full affected editor/transaction suites; complete batch gates above. Source-reviewed candidate only. Previous CI jobs at this checkpoint: Native regression (macos-15) — success; Native regression (macos-15-intel) — in_progress; npm dependency advisories (Apple Silicon) — success; Portable regression (macos-15) — in_progress. No manual test execution.

### Phase 2B implementation candidate — typed canonical block kinds

Changed the existing partition's 23-name parser admission list into a literal tuple with a derived ParsedRootBlockKind and CanonicalBlockKind union; all names and membership checks are retained. The canonical range's kind no longer accepts arbitrary strings. Derived Embed/Image/BlankLine are distinguished from parser root admission. wholeLines accepts the proved parser kind without a cast. The actual parser tree, traversal, document/selection/transaction state and every boundary/geometry/navigation policy remain unchanged. Existing geometry fixture values now preserve literal types; no expectation was altered. Added tests for the exact previously admitted root names, rejected derived/container/unknown names, and the real parser's physical prose/blank/media source output. Source review only, no local typecheck or test execution; final batch verification required. No unrelated source edits. Next: review remaining shared classification and boundary policies before Phase 3; do not collapse distinct capability sets. Automatic CI can run independently; known failures must be corrected.


### Phase 2C — atomic source admission consolidation (pre-edit)

Pinned candidate e558dd481fb0be55fccc4f391c00fe1a05d9751e. Prior run 48570416024 completed three jobs successfully (Apple Silicon and Intel native regression and security); portable job cancelled, not a pass. Successor run 48572856967 queued at inspection. No known failed check, no additional manual regression initiated. Owner-approved batch direction applies; final exact-candidate checks remain required.

The same four-kind source admission list occurs in atomicBlockOwnsSource (semanticBlockRanges.ts:101), deleteAtBlockBoundary (semanticBlockSelection.ts:177) and planBoundaryBlankRemoval (semanticBlockOperations.ts:73); targetedBlockRemoval.ts:22,98 repeats the identical type union. Confirmed callers of exact source admission are ownedBlockMutation and semanticBlockSelection; callers of targeted removal are the existing media, fence and table commands. Introduce a typed isAtomicSourceBlockKind predicate and AtomicSourceBlockKind type in the existing source owner, replacing those three repeated runtime lists and two redundant signatures. This is eligibility for whole-source atom admission, not proof of rendering, successful mutation, or lack of text editing inside. Keep EOF eligibility, safe deletion landing and replacement-widget eligibility separate; same current members do not make those policies identical. No new registry or second source owner.

Post-migration UI/Features internal refactor; frozen specification §12, workflow §2 and §7, ADR-034, architecture ownership/dependency rules. No changes to facade/public subsystem API, DocumentEditing, ingest, persistence, sync, composition, workspace, platform, transaction scheduling or concurrency. No behavioural amendment required.

| Binding contract | Owner and consumers | Preserve and assert |
|---|---|---|
| Canonical ownership and embed atomicity (embed-block-boundaries.md; semantic-block-selection.md) | atomicBlockOwnsSource, atomicBlockForSource, selectionForAtomicSources, ownedBlockMutation | Only Embed/Image/Table/FencedCode candidates; exact nonempty integer and whitespace proof unchanged; no widening mixed or nested media. Existing range tests retained; add positive/negative predicate and exact-source coverage. |
| Structural boundaries and selection UX | deleteAtBlockBoundary, planBoundaryBlankRemoval | Same rendered media/table checks, native fence interior, safe fold and host refusal, terminal and structural blanks preserved. Existing semanticBlockLiveWiring.test.ts:1347–1500 includes both directions, intentional blank, required table separator, refusal and folded fence. |
| Targeted mutation and root history (semantic-selection-lifecycle.md) | targetedBlockRemoval, media/fence/table consumers | Same argument union and exact target admission; only the chosen object removed, surviving selection and Undo preserved. Existing live wiring :3014–3081. |
| Static owner independence | sourceBlockPartition, existing architecture tests | No view/mutation imports; replacement and terminal facts unchanged. Add architecture assertion for the three migrated predicates. |

Required checks: typecheck, ranges/ownership/geometry and semantic live wiring, full editor/table, final full app/build/native interaction gates. Unexecuted in connector session. Preserve all existing assertions and actual render/transaction/fold checks. This closes the first canonical classification migration; broader parser-family, visual and keyboard-specific policies belong in their respective phases, not indiscriminate consolidation.

### Phase 2C implementation candidate

Shared typed atomic-source eligibility replaces the three repeated four-kind lists in source admission, keyboard boundary selection and adjacent blank removal, and the repeated targeted-removal argument union. Existing source proof, renderer proof, folding, native text editing within fences, source gap/terminal rules, host refusal and history remain unchanged. Replacement-widget and EOF policies remain separate. Added positive/negative kind coverage, exact-source fixtures and architecture guard; no existing assertions removed. Source-diff reviewed; no local typecheck or test execution. Phase 2 canonical classification migration is implementation-complete as an unverified candidate, not accepted. Phase 3 next: trace structural gap policy through boundary planners, paste, native edits and semantic operations; generalise only proven shared rules, keeping table-specific grammar validation and unchanged imported bytes. Full verification remains batched before merge.
