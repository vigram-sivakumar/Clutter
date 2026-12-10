# Structural block boundaries — implementation ledger

Date: 2026-12-10. Baseline: d4b7a2bdd00319f92d2ae3cbbd4d3b80747f6c29 (main). Dedicated branch: testing/structural-block-boundaries. Image embed refinements remain separate.

## Agreed contract

Markdown remains the sole source. An independent table requires valid source boundaries; an editor-managed separator between content blocks is not an additional editable paragraph. Leading/trailing intentional empty lines remain visible, including Enter from the page title above a first table. Extra blanks remain editable. Preserve external Markdown exactly on read; no custom grammar, hidden characters, provenance database or synthetic document. Derive one separator from the current parse and neighbours, never from whether it was inserted by a command. Do not conceal a blank unless the agreed deterministic rule classifies it as structural.

## Audit

- sourceBlockPartition.ts already provides the one source ownership partition shared by spacing and semantic selection. It currently classifies every unowned physical whitespace line as BlankLine.
- blockSeparatorDecoration.ts and separatorScope.ts measure physical-line spacing using CM6 block widgets; hiding a line via CSS alone would leave the height map, caret, and semantic partition inconsistent.
- caretNavigation.ts already provides a shared directional boundary walker, with table entry and nested exit policies; it needs structural separator admission in both directions, not a new arrow keymap.
- semanticBlockOperations.ts plans source-preserving deletion, duplication, and movement; planMove currently swaps with the immediately adjacent partition member and validates the exact resulting sequence. It must treat structural separators as gap ownership and recalculate gaps, retaining intentional blanks and media relocation.
- foldAwareMoveLineKeymap.ts and native Alt+Arrow must also consume logical boundaries for ordinary caret motion; preserve folds, native wrapped text, and table cell ownership.
- planBoundaryBlankRemoval, emptyLeadingLineDeletion, semantic block Enter/delete, root selection snap, pointer/geometry, title-to-editor entry and bottom-click need a coordinated audit before concealment. Do not remove leading/trailing editable destinations. Clipboard, external sync, history, native selection, and read-only/snapshot rendering must agree on source ranges.
- The shortcut had a broad pipe test for the preceding line and dispatched even when the generated table failed to parse. Grid paste already validates block boundaries and the exact table model.

## Stage 1 — shared source insertion checkpoint

Extracted the existing separated insertion calculation into a source-only planner used by table shortcut and grid paste via one full-document table creation validator. Preserve existing blank runs (including whitespace-only lines) and edge whitespace rather than manufacturing an extra blank at document boundaries. Whole-table replacement retains the existing admitted boundary policy. The shortcut uses the complete canonical source owner to admit an independent paragraph, rejects literal/protected constructs and actual table rows, and narrowly retains protection for an explicitly drafted outer-pipe header rather than any text containing a pipe. No change to accepted table creation bookmark, single root history transaction, or isolated body-cell cursor. Added pure boundary, shortcut and production keymap/history coverage. Source-reviewed only; tests/build/typecheck not manually executed.

## Remaining coordinated implementation stages

1. Derive a deterministic structural separator classification from canonical source ownership and valid adjacent table boundaries; classify at most one blank per qualifying gap, never leading/trailing whitespace. Keep physical source access available to validators; distinguish logical editable iteration from raw partition without a second independent model.
2. Migrate CM6 measured projection and shared spacing together. One standard visual gap, no caret destination on a hidden separator. Define which blank in a longer run is structural and ensure extra blanks are editable, including Enter at a neighbouring block edge.
3. Migrate all boundary consumers in one coherent batch: root/nested caret handoff, title entry, Enter, deletion, ordinary and semantic Alt+Arrow, duplication, paste/cut, marquee, selection mapping, fold handling, external updates and history. Use existing source mutation admission and validate all unaffected units; avoid blanket normalisation on every edit. Preserve exact imported source until an explicit editing operation requires a boundary.
4. Verify native WebKit caret/geometry and every adjacent pair (prose/media/code/table), first/last block, blank runs, both movement directions, mixed selections, external changes, readonly, undo/redo, and full editor regression. Do not promote a visibility-only or navigation-only migration.

Stage 1 fixes the immediate shortcut source issue but does **not** yet hide structural blank lines or change navigation/movement semantics. No claim of native acceptance.
