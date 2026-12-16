# Adding a Markdown block in Clutter

**Status:** implementation guide, updated for the source-reviewed structural extensibility candidate `b9dbe226ef39e09d968f0bac848d89c60866f9fa`. Not a new product decision, plugin API or verified stability claim. Follow the accepted editor decisions, [implementation workflow](../engineering/implementation-workflow.md), [parser contract](parser.md), [structural boundaries](structural-block-boundaries.md), [selection lifecycle](semantic-selection-lifecycle.md), [clipboard architecture](clipboard-architecture.md), [presentation contract](presentation.md) and ADR-034. The architecture batch must be accepted before implementing deferred features.

## 1. Establish the contract first

A new block is not simply a renderer. Establish source syntax, precedence, portable fallback, root versus nested ownership, editing affordances and invalid/incomplete syntax. Specify which behaviours are intentionally different from existing blocks. Keep Markdown as the only durable source. CodeMirror's root state owns source transactions and history; parser ranges and rendered projections are derived, disposable evidence.

Use the smallest extension of existing owners that expresses the approved behaviour. Do not start with a registry, new document engine, independent parser, extra selection store or a generic plugin framework.

## 2. Choose capabilities independently

These are decision questions, not a requirement to enable every capability for every block.

| Capability | Question to answer | Existing owner |
| --- | --- | --- |
| Grammar identity | What exact parser node represents the syntax? Does it have nested content? | `core/vault/ingest/grammar/markdownGrammarExtensions.ts`; grammar identity helpers |
| Canonical selection unit | Is the entire block one unit, or are its physical lines independently editable? | `block-ownership/structuralBlockPolicy.ts`, `sourceBlockPartition.ts`, `sourceLineBoundaries.ts` |
| Exact source atom | Must a destructive action prove the complete parsed source span? | `isAtomicSourceBlockKind`, `atomicBlockForSource` |
| Replacement geometry | Is content replaced by a measured widget rather than an editable text projection? | `isReplacementBlockKind`, `semanticBlockGeometry.ts`, `blockRangeSelection.ts` |
| Indentation destination | Can this source owner precede a document-level Tab operation (indentDestination), independently of whether it is directly editable? Actual destination, target identity and source admission still decide the edit. | `structuralBlockPolicy.ts`, `markdownIndentAdmission.ts`, existing root indentation command |
| Boundary editing | Is this kind eligible for bidirectional external text joins (textMerge), or must its external boundary remain protected? Internal literal editing and atomic selection are independent. | `structuralBlockPolicy.ts`, `planStructuralBoundaryMerge`, existing boundary deletion controller |
| Structural separators | Does valid independent syntax require a blank line before and/or after, and which interior blank is non-editable? | `requiresStructuralSeparator`, `sourceBoundaryRoles`, `planLogicalBlockSequence` |
| Terminal writing line | Must a new terminal occurrence leave an editable paragraph below? | `requiresTerminalEditableLine`, `terminalEditableLine.ts` |
| Caret entry | Can the caret enter editable text, enter a nested editor, or skip a concealed atom? | `caretNavigation.ts`, existing caret provider facet and root admission |
| Fold | Is there an independently approved fold target and exact restorable range? | `fold/foldSemantics.ts` |
| Visual grouping | How should content and surrounding paragraphs be spaced? | `highlight/separatorScope.ts`, `blockSpacingParticipants.ts`, `blockSeparatorDecoration.ts` |
| Rendering | How does the same syntax appear in all document interaction modes? | `buildDocumentRenderingExtensions.ts`, existing feature renderer |

Declare canonical identity and applicable source capabilities together in `block-ownership/structuralBlockPolicy.ts`. For example, the existing Table definition declares atomic source, replacement geometry, terminal writing line and before/after separators independently. Omitted capabilities are false. The closed kind and eligibility unions derive from the definitions; a renderer, grammar registration, and feature-specific interaction/validation remain separately owned. Do not infer one capability from another. A fence has editable source internally but a terminal writing-line requirement; a table has an independent nested cell context and structural separator policy; an ordinary quote is editable text and grouped visually. An embed may be concealed or revealed depending on presentation, without changing its canonical source ownership.

## 3. Implementation sequence

Paths below are relative to `apps/app/src/features/markdown/editor/codemirror/` unless prefixed with `core/`.

1. **Grammar.** Extend the shared grammar once in core. Preserve CommonMark/GFM precedence, incremental parse safety and protected syntax (code, escape, link destinations, HTML and existing custom constructs). Add parser positive/negative cases, including incomplete source and adjacent blocks. Keep the inline-only table-cell grammar free of block syntax unless explicitly approved. Review persisted parser fingerprint and extraction/index compatibility when grammar actually changes.
2. **Ownership.** Establish exact root/descendant ranges using the existing complete-tree partition. Add one static block definition with its source identity and only the applicable capabilities. Preserve source bytes and refuse incomplete/ambiguous parse. Never use DOM as authority for durable ownership.
3. **Boundary operations.** If separators are required, declare before/after policy in the existing structural owner; validate whether each insertion, duplication, paste, removal and logical recomposition path admits the new kind. A capability declaration alone is not proof that all specialised table paths support a new block. For editable containers that detach a line into root text, prove the syntax and intended prefix removal in the relevant grammar adapter, then extend/reuse the structural line split planner in `blockInsertionBoundaries.ts`. The planner owns directional gap reconciliation, preservation of intentional blanks and exact parsed fragments; keyboard commands request the same structural mutation rather than counting newlines. The quote adapter is the existing example, not a callout implementation. Reuse existing planners where their preconditions match; keep specialised validators where needed. Preserve intentional blanks and external source unless an explicitly approved incoming-source normalisation is admitted through the existing root edit and history path. Raw sync, protected source and read-only projections do not grant edit permission.
4. **Keyboard.** Define Enter, Shift+Enter, Backspace/Delete, Tab, directional navigation, creation and exit. Extend the relevant command owner; the root `enter/markdownEnterKeymap.ts` coordinates commands. Keep IME, read-only, selection, fold, native fallback and priority contracts. Do not duplicate a keymap or intercept unrelated input.
5. **Selection and history.** Use canonical selection and existing semantic operations. Verify click, independent child and parent-subtree selection, text-to-block promotion, contiguous extension, select-all levels, duplicate/delete, cut/paste, Escape and focus. Preserve internal native multi-range source projection where required, not a user Cmd/Ctrl-click toggle. Document block movement is retired; cut/paste is the existing relocation path. Any source-changing operation uses an admitted root transaction, with exact target and surviving-member proof and a single undo/redo stream. A widget publishes the exact current source span via `markBlockRange`; actual destructive actions still require parser proof.
6. **Presentation.** Implement the renderer and register it once in the shared stable rendering factory. Distinguish editable root, selectable read-only root and passive document. Preserve nested note depth/cycle rules, references' embed-as-WikiLink exception, static table cells, and stable rendering during mode switches. Use measured geometry and existing spacing, not a CSS-only hidden source line or independent paint model.
7. **Other consumers.** Review ingestion (tags/tasks/links/headings/references), compact selection, external/paste/export conversions, indexing/search, snapshots and browser harness where relevant. An intentional difference in compact summaries is acceptable; a separate production Markdown engine is not. Check local/offline, accessibility, malformed input and security where new renderers introduce resources or external content.
8. **Acceptance.** Record the impact matrix and exact candidate. Add tests for positive and negative behaviour, interactions and reversals. Verify architecture/import graph, TypeScript/build, full affected and cross-system regression, actual native WKWebView input/geometry/clipboard/focus where applicable. The final exact-candidate gate and separate owner approval remain mandatory.

## 4. Example design exercise: callouts (not an approved implementation)

Illustrative syntax:

```markdown
> [!NOTE]
> This is a callout.
```

[Deferred feature backlog](deferred-markdown-features.md) records callouts as a candidate. Decide the dialect, title syntax, variants, nesting, blank continuation, marker reveal, collapse/expand and fallback first. A callout is not necessarily a replacement widget.

Start by asking whether it is a specialised quote with editable body content, or a distinct parsed root. For an editable quote-derived approach, investigate shared quote grammar/prefix ownership and quote continuation/exit. Do not simply turn every quote into a callout or make the whole body atomic. If it becomes a distinct parsed node, explicitly decide canonical range ownership and every capability above. Only declare structural separator and terminal-writing policies if the approved grammar and UX require them; do not inherit table requirements because the visual design resembles a card. A separate fold or collapse control requires an approved source/presentation contract and must not misuse semantic selection.

| Scenario | Decision/fixture required |
| --- | --- |
| Valid callout, ordinary quote and incomplete marker | Exact parse/source ownership, fallback, no accidental conversion |
| Text inside and outside | Cursor placement, Enter/exit, Backspace, Shift+Enter, Tab and arrows |
| At first/last block, beside table/fence/media, consecutive callouts | Intentional versus structural blanks, writing line and caret navigation |
| Select, duplicate, delete, copy/cut/paste, undo/redo | Source locality, selection/focus and one history stream |
| Nested quote/list, code literal, table cell | Precedence, protected source, explicit nesting/inline exclusions |
| Root, read-only, nested embed, reference, snapshot | Shared display and appropriate interaction, no accidental mutation |
| Optional collapse and title | Source-preserving state, accessibility, native focus and fold/collapse policy |

This exercise is a contract checklist, not proof that callouts currently exist or can be added by changing a single flag. Existing specialisations must be reviewed against the chosen design.

## 5. Stop conditions

Do not ship a renderer without source/interaction ownership, add hidden persisted metadata for a presentation-only effect, normalise imported source or change old syntax meaning without an explicit approved contract. Do not bypass a failed architecture or acceptance check. The [structural boundary acceptance record](structural-block-boundaries.md#fourth-regression-investigation-and-fifth-verification-candidate-2026-12-11) records the current candidate, limitations and outstanding verification. The [architecture programme record](markdown-block-architecture.md) retains prior evidence.
