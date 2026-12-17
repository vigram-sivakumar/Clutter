# Stage 3E — preset tables

Current continuation: upstream cell-range selection and clearing are implemented;
see [library integration](#library-cell-selection-and-clearing--2026-12-16).
Earlier verification counts and representation descriptions below are checkpoints
for the original slice, not the final current status.

The approved 2×2, 3×3 and 4×4 presets appear directly in the shared slash menu
(`/table`; `/table2`, `/table3`, `/table4` filter individually).
Selecting a preset converts an empty source or preserves filled source text and
inserts below its explicit descendants. The first cell receives a caret.
This uses the existing definition-driven insertion executor.

## Representation and authority

A table, its rows, cells and text containers each have stable block identities.
They live in the existing PM/Y title/body document. One parent EditorView owns
the real HTML table's editable content; its NodeView owns only wrapper/axis-button
chrome. There are no React cell mirrors, per-cell save pipelines or native
semantic implementations. The same note/task-page schema is validated by Core
for UI editor updates and CLI/MCP page writes.

The canonical shape is `table → table_row → table_cell → table_text+`, with the
existing inline schema inside each text container. Tables must be nonempty and
rectangular. Unknown attributes, duplicate identities, unsupported nesting,
invalid inline content and malformed raw Y structures are rejected. No merged
cells, axis deletion/menu, resizing or specialized multi-cell operations are
introduced in this slice.

The [table contract](../table-interaction-contract.md) remains authoritative:

- Enter moves down the same column; the last row stays unchanged.
- Shift+Enter inserts a hard break. Tab/Shift+Tab visit existing cells and
  arrive at their text end. Final Tab stays in place and never adds a row.
- Escape uses view-local cell NodeSelection, retaining highlight without a
  text caret. Tab moves the highlight; Enter resumes editing that cell.
- Triple-click selects the cell's full text range. Mod+A is scoped to that
  cell's text while inside a table.
- Explicit append-row/bottom and append-column/right buttons add one axis.
  Pointer or keyboard activation restores editor focus and preserves the
  original active cell and mapped selection.
- First-cell Shift+Tab stays in that cell in this implementation. Editing-mode
  backward focus escape was only an old prototype choice, not a confirmed rule.

Pure axis transforms are shared with headless callers; all accepted content still
uses Core/SQLite. The existing context history orders table and other body edits.
Before a structural inverse, it checks only table subtrees that inverse would
remove against the recorded own-action state. Peer-edited subtrees refuse the
inverse with status feedback; edits in retained cells can survive undo of an
independent newly added row. Recursive Core rebase guards also reject stale
row/cell removals that would consume peer edits. Table reordering uses the same
body-block mechanism and identity/foreign-work protection.

## Scoped verification

Five focused table tests passed on pinned Node 24.22.1:

- Production PM views: slash 2×2, Enter/Tab/Shift+Tab boundaries, Shift+Enter,
  Escape/selected-mode navigation, axis focus/selection, triple-click text,
  peer synchronization, accepted persistence and ordered Undo/Redo.
- Structural history permits a peer edit in a retained cell but refuses removal
  of a new row after a peer edits one of its cells.
- Undoing table creation refuses after peer text; stale row removal cannot
  overwrite a peer's accepted cell edit.
- Real CLI/MCP process writes exercise all three presets, shared append
  transforms, rectangularity/duplicate-ID rejection and SQLite reopen.
- Moving a table past a paragraph cannot be undone after peer cell text was
  added; both the text paragraph and the peer's table content are preserved.

The full run initially passed 233/250 tests with the 16 existing local-owner
connection failures and one obsolete slash-menu count expectation (10 choices
became 13 with presets). The expectation was corrected. The final editor/runtime
run passed **175/175**, including all five table checks and the slash-menu case.
Those local-owner failures were unresolved at that checkpoint. They were later
fixed at the launcher entry boundary: the full suite now passes **254/254**.
See [root cause and evidence](../../development.md#launcher-entry-regression--2026-12-16).
Strict TypeScript, package-boundary (68 shared files) and diff checks passed.
The final Mac bundle compiled/ad-hoc signed, passed signature verification and
reported `native-window-launched-not-qualified`. Actual Mac table interaction
acceptance remains pending. These automated checks do not establish macOS
caret paint, OS gestures or accessibility.

## Mac acceptance

On 2026-12-16, after the scoped selection correction pass, the user answered
“All of these passed” to the remaining presets/navigation, axis addition with
Undo/Redo and active-cell preservation, peer-view edits and quit/reopen checks.
Together these observations complete the scoped checklist below. Preserve them;
they do not establish broader installed-data or release qualification.

## Integrated Stage 3 review — 2026-12-16

The mixed-content regression in `editor.test.mjs` exercises a real EditorWorkspace
with two mounted views, surrounding text, an independent inline task, an immutable
image and a table. Cell formatting, axis Undo/Redo and a peer text edit preserve
the same parent editor DOMs, table/image NodeViews and nested task-title editor.
The accepted Core root matches both views; task identity/title and image association
remain intact. It passes within **255/255** full-suite tests, without force-exit or
skips. TypeScript, 68-file boundaries and diff checks pass.

Source review confirms the existing owner boundaries: table key handling precedes
generic body handlers; modified shortcuts still reach shared formatting/history;
axis edits use the existing document dispatcher; Core/codecs validate the same
nested structure and guard foreign-work removal. The framework stylesheet is
included in the emitted app and covered by its existing packaging regression.
No product code, dependency, native configuration or build output changed for
this review, so the prior production build and scoped native observations remain
applicable. This new regression establishes DOM/semantic integration, not native
caret pixels, IME or complete release qualification.

The table checklist is complete. Earlier marquee and Control+click native entries
remain separate unless user evidence confirms them; this table pass must not
silently mark all of Stage 3 accepted.

## Completed Mac checklist

Use the fresh synthetic Space opened by the new build. If needed, run
`npm run desktop:reopen` from the active checkout.

1. Type `/table` in a body paragraph and choose 2×2. Confirm a real table appears
   and typing begins in the first cell. Repeat with 3×3/4×4 when convenient.
2. Enter moves down the current column. At the bottom Enter does nothing.
   Tab/Shift+Tab move in row order with a collapsed caret at the end of the
   destination's existing text. Final Tab does not grow the table.
3. Shift+Enter inserts a line break. Escape retains the same highlighted cell
   without a caret; Tab moves the highlight and Enter begins editing it.
   Triple-click selects the cell text so typing replaces only that text.
4. From row 2, cell 2, add a row with the bottom + and a column with the right +.
   The same cell, caret offset and editor focus should stay active. Undo/Redo
   the additions. No navigation key should create an axis.
5. Open the note in another view and edit a cell; confirm synchronization.
   Close/reopen and check cells/text/dimensions. Existing text around the table
   must stay intact. These scoped observations do not qualify shipping/durability.

## Modifier-click correction — 2026-12-16

After the original checklist pass, the user reported an inner light-blue rectangle
and no caret on Cmd+click in an empty cell. This is a different selection path from
the earlier missing-CSS defect. ProseMirror's default modifier-click fallback
(`selectClickedNode` in the pinned view dependency) selects the nested `table_text`
paragraph. Its upstream `.ProseMirror-selectednode` outline matches the inner
rectangle. The adapter also classified every NodeSelection inside a cell as
cell-selection mode, so it added the outer cell highlight and suppressed editing.
The screenshot alone did not establish an OS focus-ring defect.

The table adapter now handles the shared platform selection modifier on cell
single-clicks through public `handleClickOn`, placing a collapsed TextSelection at
the clicked text position. It handles filled and empty cells and prevents the
framework fallback from selecting inner paragraphs or climbing to rows/tables.
Only an actual NodeSelection of `table_cell` is classified as cell-selection mode.
Ordinary text dragging, triple-click, Escape/Enter, table handles and body-block
modifier selection retain their existing owners. No CSS masking, schema changes,
focus timers, dependency forks or persistence/CLI/MCP changes are introduced.

The production PM mouse-down/up regression failed before correction on the Mac
modifier path. It now covers filled/empty cells, exact caret position, absent inner
node outline, intentional Escape/Enter, unchanged accepted root and no dirty edit.
It also exercises the shared Ctrl policy with synthetic navigator/click inputs;
this is not native Windows qualification. Framework platform detection is cached
at import, so synthetic clicks are spaced to keep those policy cases single clicks.
The existing hidden-selection and Mac Control-click regressions also pass.
Final `npm test`: **256/256**, no failures/skips/force-exit; TypeScript, 68-file
boundaries and diff checks pass. The corrected Mac bundle compiled, was ad-hoc
signed, passed signature verification and reported a launched native window.
The user subsequently reported “cmd+click works”, supplying scoped Mac confirmation
of that correction. This is user observation, not a pixel/input pass inferred from
the build or jsdom regression; no native Windows qualification is implied.

The user separately confirmed marquee and handle selection delete only the table,
preserving nearby text. Rectangular multi-cell selection and selected-cell
clearing remain unimplemented. The user subsequently approved Delete/Backspace
clearing contents while retaining grid, selection and no-caret mode, and requires
library behavior with no custom replacement. Installed prosemirror-tables1.8.5
provides selection and clearing. The user explicitly chose to retain the existing
triple-click handler selecting all content in the cell as text, rather than the
library's whole-cell selection. This is a specific approved exception; use upstream
behavior for the new range-selection/clearing paths. See the updated table contract.
The requested retest covered Cmd+click on empty/filled cells and existing
Escape/Enter modes. Record the user's response at its stated scope; preserve the
earlier navigation-mode passes without inferring new unrelated acceptance.

## Library cell selection and clearing — 2026-12-16

User approved Delete and Backspace clearing selected-cell contents while retaining
the grid, selected cells and no-caret mode. Use installed prosemirror-tables1.8.5:
its tableNodes configuration supplies roles and geometry defaults; CellSelection
and tableEditing own rectangular dragging/range presentation; deleteCellSelection
owns content clearing. No custom range-selection, drag or deletion algorithm.
The upstream tables stylesheet joins the existing emitted CSS dependency graph.

Application integration keeps the existing Core/identity/history paths. Cell
geometry fields are canonical defaults (colspan1, rowspan1, colwidthnull); shared
JSON/raw-Y admission still rejects merged/resized cells. Existing dispatcher assigns
stable identities to upstream-created empty text containers. The table/cell/row IDs
survive clearing. No new dependencies, native semantic owner or alternate writer.
This changed development table shape requires the newly built disposable Space;
previous synthetic sessions retain their matching old bundles. No migration claim.

Two explicit exceptions/agreements remain: the user retained TB-C11 triple-click
as all cell content selected as text, and approved the minimal sync compatibility
adapter after an actual failing peer-edit regression. y-prosemirror1.3.7 restores
selection types other than node/all as TextSelection. The existing public selection
guard now saves CellSelection anchor/head cell identities around that restore and
reconstructs the upstream selection. If targets disappear, it uses the existing
body fallback. No binding internals, new selection class, timers or fork. Existing
confirmed Enter/Tab/Escape rules remain ahead of the general table plugin.

The new regression uses actual PM mouse listeners for a 2×2 range in a 3×3 table:
Delete/Backspace, selection/no-caret retention, unchanged cell IDs/dimensions,
unselected content, shared save, Undo/Redo, peer edits, safe table removal fallback,
and real CLI/MCP readback. A separate real-client test rejects unsupported geometry
without changing accepted heads. The emitted-CSS regression verifies upstream
selectedCell styling is bundled. Two earlier tests now assert CellSelection instead
of NodeSelection while retaining their visibility/navigation assertions.

Initial full integration verification had252/257 passes: live peer selection failed,
and four keyboard cases exposed editor imports caching host platform before jsdom
globals. The approved adapter fixes the former; establishing synthetic renderer
globals before importing the editor fixes test setup without changing shortcuts.
Wire JSON comparison also normalizes prototypes at the serialization boundary.
Final `npm test` passes **257/257**, with no failures/skips/force-exit. Strict
TypeScript, 68-file boundary and diff checks pass. The corrected Mac build compiled,
was ad-hoc signed, passed signature verification and reported a launched native
window. The user then replied “All works” to the new Mac checklist below, confirming
rectangle selection, clearing/selection retention, Undo/Redo, triple-click text
and selection through a peer edit. This is scoped user-observed native acceptance;
the automated checks alone do not establish WebKit pixels or release qualification.

New Mac checklist (fresh build/Space): create a 3×3 table with text in several
cells. Drag across a 2×2 area; confirm the rectangular highlight. Delete and
Backspace should clear only selected contents and retain that highlight without
a caret; Undo/Redo should restore/clear contents. Triple-click should select all
text in one cell. Edit an unselected cell from another view and confirm the range
and peer text survive. Existing broad release/accessibility gates remain separate.

## Deferred selection-extension handles — 2026-12-16

The user explored selection-extension dots and initially approved thin chrome
around library selection APIs. After reviewing the prototype, the user explicitly
requested removing the feature and revisiting later. All dot UI, gesture handlers,
CSS and dot-only tests are removed; the library selection/clearing, approved sync
adapter, triple-click text behavior, gutter block handles and + axis controls remain.
The prototype's258-test run is historical evidence, not feature acceptance or the
current test count. Packaging verifies the removed module/CSS are absent.
After removal, `npm test` passed257/257 without failures/skips/force-exit;
TypeScript,68-file boundaries,diff checks and dot-free Mac compilation/signature/
launch passed. No new native interaction acceptance is inferred from removal.

Retain only this future design note: one dot, at bottom-right for cell ranges,
bottom-center for rows and right-center for columns. It can extend/shrink the
library selection. Final visuals belong to future reusable-component work; no
continuation is authorized until the user returns to this feature. The separate
native ordinary-drag observation remains unqualified; no custom drag replacement.

## Selection-presentation correction — 2026-12-16

The user reported an extra blue rectangle after Escape and a black vertical
cursor at the left of a handle-selected table. Both modes intentionally keep
editor focus with `selection.visible=false`: Escape uses a cell NodeSelection,
while the handle uses the shared BodyBlockSelection. ProseMirror may retain or
normalize a native DOM selection for these model selections and applies
`ProseMirror-hideselection` to suppress its native presentation.

The app had omitted the framework base CSS: packaging copied only raw UI CSS.
Its partial cell/body `::selection` overrides did not implement the editor-root
caret contract or cover every native range boundary. Thus the framework's hidden
selection state was missing its required presentation rules. This is a shared
editor/style integration defect; the two screenshots are native failures, not
accepted table selection behaviour.

The editor now exports the pinned upstream base stylesheet, the UI imports it,
and the desktop packer bundles the CSS graph into the existing served style.css.
The superseded partial masks are removed. No new selection owner, caret timer,
blur/refocus trick, native-specific handler or persistence path is added.

The regression uses actual editor states for Escape, block-handle selection and
return to editing, with an explicit normal caret fixture to avoid jsdom's unset
caret-colour behaviour. It failed against the old stylesheet and passes against
the bundled correction. A separate packer test verifies the served CSS includes
the upstream hidden-selection rules and no unresolved imports. These verify
model/style integration; they do not reproduce WebKit pixels.

Mac acceptance for this correction: Escape should leave only the cell highlight,
and the table handle should leave only the whole-block highlight. Neither should
show an extra blue native range or black cursor. Enter/click into text must restore
a normal caret. Also check the task-title caret and the prior first-click caret
after deleting the body, because the restored framework stylesheet is shared.

Correction verification: editor/runtime regression 176/176 passed; the separate
served-CSS integration test passed. Strict TypeScript, 68-file package boundaries,
diff checks, final native compilation and signature verification passed; the
launcher reported a native window. On 2026-12-16 the user then reported “Manual
test passed” for the scoped correction checklist (both original artifacts and
normal/shared-caret re-entry). This supplies user-observed native confirmation
for that correction. The previously recorded 16 local-owner integration failures
were subsequently resolved by the launcher correction linked above. Neither scoped
pass establishes broader release qualification.

Why the defect escaped review: Git history locates the raw-CSS copy in the original
structured-entry commit a74ea8c8. Table implementation reused the selection model
without auditing its stylesheet dependency. The original table regressions
checked model selection, navigation and persistence in jsdom, not the emitted CSS
or native paint. The integration review therefore missed a non-JavaScript runtime
asset dependency. Future renderer changes must verify required assets in the
served bundle as well as model semantics; native paint needs its own evidence.
