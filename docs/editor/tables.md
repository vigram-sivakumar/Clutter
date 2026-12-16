# Production table engine

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Authority and acceptance boundary

[ADR-034](../adr/034-table-architecture-html-projection-active-cell-editor.md) selected real HTML table projection plus an active nested CM6 editor, with root CM6 owning the sole Markdown document, transaction stream and undo/redo history. The [production ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-rewrite-progress.md) records M1–M13 closure, legacy retirement, shared-editor parity, native IME/CSP verification and controlled release 0.0.17 on 28 November. Its historical staged/flagged, compatibility, manual column resize and pending-milestone text is not the current engine contract. [Final source audit](../archive/legacy/table-final-source-audit.md) is dated evidence, not a new acceptance report.

## Ownership and exact-source edits

**Source organisation (16 December 2026):** the CodeMirror `table/engine/` and `table/integration/` directories hold the existing model/controller and widget/root integration responsibilities respectively. This location-only migration does not change their contracts or historical verification.

| Existing owner | Contract |
| --- | --- |
| [tableModel.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableModel.ts) | Parse/snapshot, rectangular Markdown model, alignment validation, cell source bounds; null source for an absent ragged cell |
| [tableCommands.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableCommands.ts) | Pure structural/content commands; plan, serialize, reparse and validate expected model and range |
| [tableCellTransaction.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableCellTransaction.ts) | Map active-cell changes into exact root source, reject stale/read-only/out-of-range/structurally invalid changes |
| [tableInteraction.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableInteraction.ts) | Logical editing/cell/range/row/column/table/none state, bounds and focus |
| [tableCellEditor.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableCellEditor.ts) | Active view, root transaction and history routing, navigation, clipboard/event interaction |
| [tableProjection.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableProjection.ts) | Stable HTML cell hosts, scrollport, handle and selection visuals; no second source model |
| [tableSavePolicy.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableSavePolicy.ts) | Identity save policy: persist exact committed editor Markdown, no automatic formatting |

A table model has a nonempty header, same-width body rows, one alignment per column, trimmed single-line raw Markdown cells. Reading source and displaying an absent cell do not materialise it. Editing materialises when needed through a root operation. A validated cell edit compares exact previous bytes and mapped bounds; applies minimal changes; rejects physical newlines; reparses and checks the expected model, table end and target cell. A structural command validates the serialized round trip and preserves surrounding Markdown. Explicit Format table is separate from ordinary compact serialization. At most one active nested view per editable root; inactive and read-only cells use static presentation. Read-only embeds must never mount an editable nested cell.

## Navigation and selection

The pinned [tableLiveWiring.test.ts](../../apps/app/src/features/markdown/editor/codemirror/table/integration/tableLiveWiring.test.ts) and controller implement the following current behaviour, replacing the earlier prototype comparison in the [range/clipboard UX contract](table-selection-and-clipboard.md).

| Interaction | Current contract |
| --- | --- |
| Tab / Shift-Tab | Row-major next/previous cell, editing destination at end; transfer to surrounding root at boundary when available |
| Enter while editing | Next row, same column, editing at end; at final row consume without appending, preserve active editor, source and caret |
| Enter from cell range (including full-grid drag) | Collapse to the range head (drag endpoint), edit at end; no content/history change |
| Enter from whole-table block selection | Edit first cell at start |
| Shift-Enter while editing | Insert visual cell line break through root history; not a physical newline |
| Shift-Enter from whole-table document block selection | Consume without changing source or selection |
| Shift-Enter on caret-free grid selection | Navigate upward from the focused cell/head in the same column, edit destination at end; at the top boundary consume without changing selection |
| Escape from editing | Select cell without editing |
| Range navigation | Anchor and head remain distinct; ordinary navigation collapses from head, shift extends |
| Single selected-cell typing | Replace selected cell |
| Range Delete/Cut | Clear selected cells without shifting neighbours; retain range |
| Range grid paste | Start at geometric top-left, independent of drag direction |

Arrows within the live text editor preserve ordinary caret movement, including visual multiline movement; crossing the supported cell boundary changes focus. Root document selection and cell/object/axis selection remain distinct. A whole-table or root document range must not be implemented as a parallel editable selection owner. Native text drag hands off to rectangle selection when crossing a cell, preserving reverse drag and horizontal auto-scroll. CSS/rendered outlines derive from logical selection and do not write source or create history. Keep the current automatic width/overflow gradients and stable scrollport; manual column resize was retired. See [boundary navigation tests](../../apps/app/src/features/markdown/editor/codemirror/table/integration/tableBoundaryNavigation.test.ts).

## Clipboard, transport and history

[tableClipboard.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableClipboard.ts) owns grid validation, internal MIME (application/x-clutter-table), TSV/HTML grid reading and external pipe escaping. It rejects malformed or oversized grids. Root paste classification runs once; an actual table projection intercepts its own cell/selection events. Do not invoke legacy writers or classify ordinary tab-indented prose as a grid. Compatible scalar rich HTML uses the shared inline conversion with a single-line restriction; incompatible content uses the documented fallback. Active-cell scalar paste inserts at caret or replaces selection; a scalar caret-free range changes its top-left cell, not every selected cell. Clipboard provenance is shared with prose; preserve internal Markdown, plain external text and exact source/history rules.

[tableCellTransport.ts](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableCellTransport.ts) uses the shared grammar-backed source projection for WikiLink transport and visual cell breaks. Preserve syntax and alias pipes, conceal transport where required and decode logical clipboard text; do not introduce a second string/document. Shift-Enter cell break is source-backed and single-line, unlike prose hard-break insertion. For exact clipboard priorities and regression inventory use [current paste matrix](../../apps/app/src/features/markdown/editor/codemirror/table/integration/PASTE_TEST_MATRIX.md). Undo/redo always uses root history; refused root edits cannot leave a different nested revision or trigger insertion-dependent side effects.

## Verification

The pinned test sources include [engine](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableEngine.test.ts), [cell transactions](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableCellTransaction.test.ts), [transport](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableCellTransport.test.ts), [clipboard](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableClipboard.test.ts), [interaction](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableInteraction.test.ts), [history/creation](../../apps/app/src/features/markdown/editor/codemirror/table/engine/tableHistoryAndCreation.test.ts) and live wiring. The [mandatory editor/table gate](../engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents) remains unchanged. Native WebKit geometry, pointer, caret, selection, IME and clipboard require actual native evidence.

This draft reconciles current major owner boundaries and representative behaviour, not every table/clipboard/source edge or historical decision. No tests were executed in this documentation pass. Full detailed range/axis/object interactions, exact syntax/format restrictions, shared inline parity and native regression crosswalk must be retained before retiring older contracts.

## Production decision and historical plan disposition

The [ADR-034 implementation plan](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-implementation-plan.md) is historical: its old modules, milestones, pending cutover and migration preparation do not prescribe further implementation. The [closed production ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-rewrite-progress.md) records the final accepted baseline, exact history, subsequent refinements, limitations and owner approvals; older staged and compatibility states are superseded. The released 0.0.17 baseline was 560e07ad (17,949/17,949 tests, 967 files, 196.44s; native acceptance owner-reported). Main integration and controlled direct release were accepted, not independent public signing/Intel/CI verification. Do not reopen M1–M13 or restore legacy compatibility/resize based on the ledger. Later architecture acceptance must be checked against the actual current Git tree.

The [detailed selection and clipboard decision record](table-selection-and-clipboard.md) preserves the original clauses and explicit production amendments: navigation uses the head, not drag anchor; printable input for a multi-cell range is ignored, single-cell selection typing replaces; grid paste starts at geometric top-left; clear/cut retains valid range; rectangular presentation does not imply rewriting ragged source on read. Preserve copy representations, no-shift overwrite, fit expansion and empty-cell handling under current validation; use the actual paste matrix and controller for exact edge conditions. No new behavior or verification is inferred from historical plans.

## Content-responsive automatic column sizing — 2026-12-03

Owner-approved presentation refinement of the existing production projection (base `af8d28cf2252ab6df123e46b7f4ebc88ead64486`, prior full app regression owner-confirmed passed). The fixed equal-division rule ignored intrinsic content: adding columns forced long cells down to the minimum even when horizontal overflow was available. Preserve 110px–420px column bounds including cell chrome, fill prose width where capacity remains, measure each column's widest rendered content, share surplus equally among unsaturated columns, and scroll rather than compress a preferred column. A single column stops at the maximum.

| Affected contract / owner | Preserve or approved change | Verification |
| --- | --- | --- |
| Projection + stylesheet sizing | Replace equal distribution with bounded rendered-content preference; retain real HTML fixed layout, stable cell addresses, scrollport, centre breakout and control gutters | Allocator unit tests, CSS contract tests, live projection edit/undo test; isolated Chromium fixture measured two/three empty columns, long+empty, six mixed/full columns, narrow pane and one-column cap |
| Active-cell/root source, undo, read-only | Same static inline renderer for measurements; temporary inert probe is removed, no additional editor or source/width metadata; viewport resize reuses derived preferences | Existing live engine, history, clipboard and read-only tests retained; full regression pending |
| Selection, handles and overflow | Same overlay and cell geometry owners; repaint the existing outline after redistribution even if table outer dimensions are unchanged; use existing overflow resize observer | Geometry callback regression and existing table interactions; native Tauri/WebKit selection, resize, scrolling, reordering, keyboard and IME checks pending |

The isolated browser fixture is not the full app or native acceptance. A bare CSS auto table with a width-fill constraint was experimentally rejected because it can distribute surplus beyond the 420px column cap. Measurements and derived CSS custom properties live only in the mounted projection. No persistence, interaction controller, commands, manual resizing, public API, or release changes. Follow workflow §7; isolated testing candidate only, no promotion until full build/regression and native gate.

**Acceptance:** Owner confirmed the final full regression passed on the test-only correction `1e8e9abb` (expected 18,699 tests across 984 files; final raw log not supplied). Previous run recorded 18,698 passing and one stale typography assertion, 224.69s; production build passed in the chained command. The correction changed only the typography test; runtime tree unchanged from `409115bf`. Native visual acceptance owner-reported. Owner approved main promotion. No release authorised.


## Shared block radius — owner-approved paint refinement (2026-12-06)

The table perimeter and the existing single structural selection overlay use `--md-block-radius` (8px); cell/range/row/column selection and drag ghost continue to use the existing 2px accent border. The inner root-range tint follows the table radius; only the four outer corner cells round their background paint (including the header-only case). No clipping is added to the table, cells or wrapper, preserving protruding handles, scrollport clearance, quick-add tracks, pointer geometry and source transactions. The drag ghost retains its existing opacity/shadow and clips only its own content, with the inner corner derived from the shared radius minus its border. No new selection state or engine work. Native WebKit checks of header fills, header-only/one-column tables, edge selections, scroll, resize and drag handles remain pending; CSS contract tests added, not executed.


### Extra-small table corners (2026-12-07)

Supersedes the table portion of the previous shared-radius entry: table and cell/range/row/column blue selection outline use `--md-block-radius-xs` (4px), as does the semantic table halo. Corner-cell paint and drag-ghost inner clipping derive from that same token minus their existing border thickness. Other Markdown blocks retain the regular radius; quick-add and other controls are unchanged. No drag/reorder behaviour change. Source-only candidate, no tests executed.


### Range Enter refinement (2026-12-07)

Owner-approved: plain Enter on a rectangular cell range activates its existing head (the final drag or Shift-arrow endpoint), with a collapsed caret at the end of that cell. This includes reverse ranges, ranges on the last row and a range covering the entire grid. It does not move down one row, clear contents or create a history entry. Explicit whole-table block selection still opens the first cell at its start; ordinary editing and caret-free single-cell navigation, Shift-Enter and row/column selections retain their previous behavior. Reuse the existing enterCell path, no new interaction state. Source reviewed and portable range assertions added; tests and native verification deferred.


### Shared rich-block table width (2026-12-07)

Owner-approved: editable root table projection wrapper expands by `--md-block-card-overhang` on each inline side, aligning its leading edge with the permanent rich-block surface. The wrapper is widget-owned, not a CM6-managed line/block; the existing column allocator already measures it, so no second width calculation or selection painter is introduced. For 720px prose, a capacity-sufficient table fills 728px including its two border pixels, and the existing 2px semantic halo reaches 732px. A capped one-column grid remains 422px including border; a narrow grid uses the same rich-block leading edge, not a forced full-width rectangle. Wide intrinsic tables keep the existing centred overflow and page cap. The existing scrollport/handle/add-control geometry and ResizeObserver remain authoritative; nested/read-only tables retain prior width. XS corners, blue structural outline, text wrapping policy, source, history, and interactions unchanged. CSS contract and measured-width allocation fixtures added but not executed. Native WebKit alignment, overflow clipping, resize, header/one-column tables, handles and cell selection require manual verification; regressions deferred by owner.


### 9 December 2026 — shared caret boundary and keyboard reveal correction

Ordinary arrow exit from a live cell uses the same directional skip/enter walker as the root editor, starting at the table's actual source boundary rather than its parked root caret. Skip adjacent concealed media and external fences; retain editable blank-line stops and existing native cell motion. A run ending at the document edge keeps the current cell; the direct table-at-EOF exit retains its separately approved validated new-line behaviour. Keyboard activation requests CM6 scrollIntoView for the nested caret; pointer activation and history focus repair retain their own scroll policy. No custom scroll manager or change to table source/selection ownership. See the combined [editor interaction ledger](semantic-block-selection.md#2026-12-09--table-boundary-integration-correction-owner-reported-native-defects). Native visual scrolling and automated regression remain unverified.


### 9 December 2026 — binding directional keyboard reveal agreement (owner-approved)

Supersedes caret-only reveal on ordinary arrow entry into a table. The shared caret reveal policy consumes explicit entry direction and actual rendered table bounds in the existing vertical page scrollport; use the same root caret clearance on both edges, not new table-specific constants or the child editor height. Available height means the real client viewport minus those clearances (reduced only if needed for the caret). Never center. If the entire table fits and is already visible, do not move. If it fits but is clipped, downward/forward entry aligns the table bottom; upward/backward entry aligns the table top. If it exceeds available height, downward/forward aligns the top and upward/backward aligns the bottom; the other rows may remain clipped. Already aligned targets do not move. The actual caret must remain visible, so in a row taller than the viewport use the minimum correction if the chosen edge would hide it. Once inside, caret requests use nearest-edge reveal, not whole-table alignment. The table's own horizontal scrollport reveals the active caret only, never tries to fit the full grid. Pointer and history focus behavior remain distinct. No new scroll container, selection/history owner or source edits.

Architecture: the existing root margin facet is the single clearance source. `caretReveal.ts` owns the presentation-only policy for child scroll requests, using CM6's public scrollHandler/requestMeasure seam and the existing vertical scroll ancestor resolver; the root text editor retains native scrolling. Boundary navigation passes transient direction to enterCell; the child transaction remains the reveal request owner. Exactly one coordinated reveal, no follow-up scroll correction, timer, or focus restoration. See the approved amendment to [ADR-034](../adr/034-table-architecture-html-projection-active-cell-editor.md). Candidate only until full portable/native acceptance.


### 9 December 2026 — universal caret handoff (owner-approved)

For root-to-cell, cell-to-cell and cell-to-root arrows, preserve the native horizontal goal on Up/Down and use the last/first visual line respectively, including actual cell line breaks and wrapping. Left enters at end; Right enters at start. Empty source or destination has no special UX branch. The existing cell-address rules and directional table reveal are unchanged. Shared caretHandoff captures the outgoing selection's goal or measured caret coordinate before the nested view is replaced, uses CM6 hit testing in the destination, and returns a native selection range with association and goal retained. Unmeasured views fall back to the appropriate bounded destination line. See the universal caret handoff amendment in ADR-034. Portable and native acceptance pending.


### 9 December 2026 — whole-table clipboard parity (owner-approved)

Whole semantic table copy retains Markdown; cell-range copy retains existing internal/HTML/TSV representations. Destination policy admits a complete Markdown table through the same grid decoder and table transaction owner as cell-range data. The delimiter row is metadata, never pasted as cells. At a document caret create a separate table preserving exact source and alignment; over a whole selected table replace the block and retain the new root selection. In a table, replace from active cell or geometric top-left, grow rows/columns, preserve other contents and select the actual multi-cell pasted rectangle. Undo restores previous cell/range and redo restores the pasted rectangle. Scalar and one-cell range insertion at a text caret remain unchanged; explicit whole one-cell Markdown tables replace the destination cell. Existing destination column alignment is retained; source alignment only applies to new/replacement document tables. Literal targets and unsupported mixed content retain prior contracts. This amendment supersedes the old retained-range rule for multi-cell grid paste only. See clipboard architecture Phase 9. Unverified candidate, no manual regression.

### 14 December 2026 — visual-row boundary admission correction

Reported ArrowDown from before the opening marker of H1–H6 immediately above a table skips the table; ordinary paragraph and interior heading positions work. Shared caretHandoff.atVisualLineEdge formerly equated a horizontal CM6 wrap-boundary hit with the physical source end. Use CM6 caret coordinates on the current and outer visual row, with inward association at physical boundaries; keep native wrap-boundary fallback when coordinates are unavailable. Applies to existing root and cell consumers, not a heading-specific keymap. Preserve table activation, goal column, directional reveal, source separators, folds, Markdown and root history. Boundary-double coverage for single-row heading and wrapped rows; actual native cause/geometry still unverified.
