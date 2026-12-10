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
