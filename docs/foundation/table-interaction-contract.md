# Table interaction contract

Revision 0.27, confirmed by the user on 2026-11-14 during the native R07 trial.
This is the authority for the agreed table navigation/addition behaviour. It
supersedes the earlier Q-04/EI-068/EI-069 exploratory defaults. Representation,
editor engine and final handle styling remain implementation choices.

| ID     | Confirmed behaviour                                                                                                                                                                                            |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TB-C01 | While editing, Enter moves to the next cell below in the same column. A destination uses a collapsed caret at its text end, consistent with Tab.                                                               |
| TB-C02 | While editing, Enter on the bottom row does nothing: no newline, row/column insertion or table exit.                                                                                                           |
| TB-C03 | While editing, Shift+Enter inserts a hard line break inside the current cell, not another cell or paragraph split.                                                                                             |
| TB-C04 | While editing, Tab/Shift+Tab move forward/backward through existing cells in row-major order. Arrival places the caret at the destination text end; it does not select all cell text.                          |
| TB-C05 | Tab in the final cell stays there. It does not change content, caret, focus or dimensions.                                                                                                                     |
| TB-C06 | New rows and columns require explicit row/column handles. No navigation key creates them. Keyboard activation of a focused handle is an explicit handle action.                                                |
| TB-C09 | Clicking a cell highlights it and places a text caret. Escape hides the caret and keeps that same cell selected/highlighted; editor focus does not move to a handle.                                           |
| TB-C10 | In cell-selection mode, Tab/Shift+Tab move the cell highlight through existing cells without a caret. Enter begins editing the selected cell.                                                                  |
| TB-C08 | Adding either axis preserves the original active cell, caret/selection and editor focus. Row 2, cell 2 remains active when a row or column is added.                                                           |
| TB-C11 | Triple-click within cell text selects all text inside that cell (including multiple paragraphs), using a text range rather than selecting the cell. Typing replaces text without replacing the cell structure. |
| TB-C07 | All operations use the same document authority, update other views and preserve unrelated content. Unsafe undo must not delete another context's work.                                                         |

This is an editor navigation rule, not a requirement for DOM handles in headless
automation. Explicit API/CLI/MCP table-add operations must share the same operation
semantics rather than implement independent storage writes.

The user supplied Craft/Notion images as handle references, not a requirement to
copy their entire editor. The prototype uses an append-row handle below the table
and append-column handle on its right. Each adds one axis while preserving the
original active cell, caret/selection and editor focus. Fine-grained row/column menus, dragging, resizing, deletion and merged-cell
behaviour are not settled by this navigation decision. Do not invent them as
confirmed product scope.

There are two view-local modes: editing (cell highlight plus caret) and cell
selection (cell highlight without caret). Escape changes editing to selection;
Enter from selection resumes editing that cell. It does not move down until a
subsequent Enter while editing. The old Escape-to-handle shortcut was introduced
by the prototype and explicitly rejected by the user. Do not restore it.

The prototype enters text at the selected cell's end, consistent with earlier
navigation. Exact caret restoration within a cell is not a separately ratified
rule. Final Tab stays on the final cell in either mode. First-cell Shift+Tab stays
on the first cell in selection mode; editing-mode backward native focus escape is
retained as a prototype choice. Keyboard access to handles and the surrounding UI
still requires native accessibility qualification; do not invent another shortcut
and present it as a user requirement. Arrow keys, typing/deletion in selection
mode and multi-cell ranges are not qualified by this bounded change.

## Evidence and qualification

### Approved cell clearing and library constraint — 2026-12-16

With a cell selected and no caret, both Delete and Backspace clear its contents,
preserve the table grid and retain the cell selection without a caret. The user
confirmed this behavior. It is now implemented with upstream CellSelection,
tableEditing and deleteCellSelection. The user replied “All works” to the scoped
Mac range/clear/history/triple-click/peer-retention checklist on2026-12-16.

The user requires library-provided behavior and a pause for any missing behavior.
The installed prosemirror-tables1.8.5 provides CellSelection, tableEditing and
deleteCellSelection, including Delete/Backspace bindings. Its stock triple-click
handler selects a cell. After reviewing that difference, the user explicitly
chose to retain TB-C11: triple-click selects all content inside the cell using a
text selection. Keep the existing handler as this specific approved exception;
do not replace it with upstream whole-cell selection. The library-first rule
remains in force for other behavior, including new range selection and clearing.

The user also explicitly approved a compatibility adapter after a failing
peer-edit regression showed y-prosemirror1.3.7 restored CellSelection as text.
The existing selection guard now preserves upstream selection endpoints through
that restore using stable cell identities and public APIs, with existing body
fallback on removal. The library continues to own selection/drag/clear semantics.

### Deferred selection handles — 2026-12-16

The user explicitly withdrew the selection-dot feature after reviewing it and
asked to remove it and revisit later. Dot UI is removed. The library's selection,
clearing, triple-click text exception and approved sync adapter remain.
For future discussion only: one dot (cell range bottom-right, row bottom-center,
column right-center), with final CSS/UI in reusable-component work. Do not resume
implementation without a new user request.

- The earlier Mac observation that final Tab created one new row is a successful
  trial of the old proposal, **not** acceptance of that behaviour. It is superseded.
- The reported whole-cell text selection is a UX failure against TB-C04, not an
  intended default to preserve for compatibility.
- Table test source (historical proof source retired to Git history) exercises both
  candidates. [Native progress](NATIVE-TEST-PROGRESS.md) separates observed native
  facts from unrun cases. R2 table components must be checked against this contract after they exist; do not replay an old host suite now.
- Original raw controls keep an explicitly archived table profile for reproducibility;
  never treat their row-growth result as the target contract.
- The origin candidate's raw structural undo can erase foreign cell content. The
  normal prototype now conservatively refuses table-handle undo/redo after another
  context changes the document. This may also refuse safe disjoint inverses. It is
  a safety boundary for exploration, not a final semantic undo solution or an
  accepted architecture. Raw failure probes remain recorded separately.

Only the behaviours in the matrix are product requirements. A local test pass
proves the observed fixture/profile, not complete keyboard, IME, durability,
interchange or native accessibility qualification.


Current implementation status is recorded in
[table insertion](rebuild/table-insertion.md) and the branch ledger. The Stage 3E
implementation uses the new structured editor/schema and this contract. Historical
prototype passes do not establish native acceptance of the new components.
