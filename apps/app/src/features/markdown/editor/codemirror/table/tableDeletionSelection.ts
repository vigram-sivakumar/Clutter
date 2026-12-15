import { selectAtomicBlock, setSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { intersectsSemanticFold } from '../semanticBlockSelection/semanticBlockRanges';
import { foldState, syntaxTree } from '@codemirror/language';
import { Prec, StateEffect, StateField, type EditorState, type Extension, type SelectionRange } from '@codemirror/state';
import { keymap, type Command, type EditorView, type KeyBinding } from '@codemirror/view';

import { deleteProjectedTable } from '../table-engine/tableTransaction';
import { projectableTableSnapshot } from '../table-engine/tableModel';
import { findAllTables, type TableInfo } from './tableGeometry';

/** Compatibility intent for isolated table consumers and a genuinely
 * noncanonical projected table. The mounted document's semantic block
 * selection gets first refusal; a canonical selection clears this field.
 * Backspace approaches from below, Delete from above. Once armed, either
 * key completes the same validated source removal. Paint is derived by
 * tableWidgetField; activation of a cell explicitly clears the intent.
 */

/** The armed table's source start, or null when no deletion is pending. */
export const tableDeletionSelectionChanged = StateEffect.define<number | null>();

export const tableDeletionSelectionField = StateField.define<number | null>({
  create() {
    return null;
  },
  update(value, tr) {
    if (tr.state.readOnly || tr.docChanged ||
        tr.effects.some(effect => effect.is(setSemanticBlockMode) && effect.value)) return null;
    const previous = value;
    for (const effect of tr.effects) {
      if (effect.is(tableDeletionSelectionChanged)) {
        value = effect.value;
      }
    }
    if (value === null) {
      return null;
    }
    // Explicit arming and subsequent selection/parse/fold changes use the
    // same live eligibility check. A stale or protected target never owns
    // deletion intent, even if a caller dispatches the effect directly.
    if (value !== previous || tr.selection ||
        syntaxTree(tr.startState) !== syntaxTree(tr.state) ||
        tr.startState.field(foldState, false) !== tr.state.field(foldState, false)) {
      if (!resolveArmedTable(tr.state, value)) return null;
    }
    return value;
  },
});

/** The physical boundary approached by the requested deletion key.
 * Reuse this exact predicate for arming and subsequent revalidation.
 */
function isCaretAtTableBoundary(state: EditorState, range: SelectionRange, table: TableInfo,
  direction: -1 | 1): boolean {
  if (!range.empty) return false;
  const line = state.doc.lineAt(range.head);
  const tableEdge = state.doc.lineAt(direction < 0 ? table.to : table.from);
  return range.head === (direction < 0 ? line.from : line.to) &&
    tableEdge.number === line.number + direction;
}

/** Resolve only an eligible, unprotected projected table at the exact
 * armed start, while a single caret still owns its adjacent boundary. */
function resolveArmedTable(state: EditorState, from: number): TableInfo | null {
  if (state.readOnly || state.selection.ranges.length !== 1) return null;
  const table = findAllTables(state).find(candidate => candidate.from === from);
  const caret = state.selection.main;
  if (!table || (!isCaretAtTableBoundary(state, caret, table, -1) &&
      !isCaretAtTableBoundary(state, caret, table, 1))) return null;
  const snapshot = projectableTableSnapshot(state.doc.toString(), table.node);
  return snapshot && !intersectsSemanticFold(state, snapshot.from, snapshot.to) ? table : null;
}

/** Only the nearest physical line in the requested direction is
 * eligible. The shared model decides whether the table is projected.
 * Canonical separator-aware navigation remains with the semantic owner.
 */
function findTableAtBoundary(state: EditorState, range: SelectionRange, direction: -1 | 1): TableInfo | null {
  if (!range.empty) return null;
  const line = state.doc.lineAt(range.head);
  if (range.head !== (direction < 0 ? line.from : line.to)) return null;
  return findAllTables(state).find(table =>
    isCaretAtTableBoundary(state, range, table, direction) &&
    projectableTableSnapshot(state.doc.toString(), table.node) !== null) ?? null;
}

/** Same precedence as the canonical semantic boundary handler; root
 * composition registers that handler first. Nested cell editors own
 * their own bounded keymaps.
 */
export function tableWholeDeletionKeymap(): Extension {
  /**
   * Shared by both commands' first branch: if a table is already armed
   * and the caret is still adjacent to it (below *or* above — whichever
   * side it was armed from), either key completes the deletion. Returns
   * `null` (not `false`) when there's nothing pending, so each caller can
   * fall through to its own direction-specific *arming* trigger instead.
   */
  function completePendingDeletion(view: EditorView): boolean | null {
    const pending = view.state.field(tableDeletionSelectionField, false) ?? null;
    if (pending === null) {
      return null;
    }
    const table = resolveArmedTable(view.state, pending);
    if (!table) {
      view.dispatch({ effects: tableDeletionSelectionChanged.of(null) });
      return true;
    }
    deleteProjectedTable(view, table, tableDeletionSelectionChanged.of(null));
    // Consume the armed gesture even if a root filter refuses the edit.
    return true;
  }

  const deleteOrArm = (direction: -1 | 1): Command => view => {
    const { state } = view;
    const sel = state.selection.main;
    if (state.readOnly || state.selection.ranges.length !== 1 || !sel.empty) return false;
    // Do not complete or cancel an already armed gesture on a composing
    // key delivered to the keymap. Unarmed composition stays native.
    if (view.composing) return state.field(tableDeletionSelectionField, false) != null;
    const completed = completePendingDeletion(view);
    if (completed !== null) return completed;

    const table = findTableAtBoundary(state, sel, direction);
    if (!table) return false;
    if (selectAtomicBlock(view, table.from, table.to)) return true;
    if (resolveArmedTable(view.state, table.from)) {
      view.dispatch({ effects: tableDeletionSelectionChanged.of(table.from) });
    }
    // Never fall through to native deletion on a projected boundary,
    // including when a fold or the current source proof refuses arming.
    return true;
  };

  const cancelPending: Command = view => {
    if (view.state.field(tableDeletionSelectionField, false) == null) return false;
    if (view.composing) return true;
    view.dispatch({ effects: tableDeletionSelectionChanged.of(null) });
    return true;
  };

  const bindings: readonly KeyBinding[] = [
    { key: 'Escape', run: cancelPending },
    { key: 'Backspace', run: deleteOrArm(-1) },
    { key: 'Delete', run: deleteOrArm(1) },
  ];

  return Prec.highest(keymap.of(bindings));
}
