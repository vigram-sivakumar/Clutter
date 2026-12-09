import { Prec, type Extension } from '@codemirror/state';
import { caretBlockNavigation, caretNavigation } from '../caretNavigation';
import { keymap, type Command, type EditorView, type KeyBinding } from '@codemirror/view';
import { tableCellEditor } from '../table-engine/tableCellEditor';
import { projectableTableSnapshot } from '../table-engine/tableModel';
import { findAllTables, type TableInfo } from './tableGeometry';
import { tableDeletionSelectionField } from './tableDeletionSelection';

function enterCellOf(view: EditorView, table: TableInfo, row: number, col: number, cursorAt: 'start' | 'end'): boolean {
  return view.plugin(tableCellEditor)?.enterCell(table.from, { row, col }, cursorAt) ?? false;
}

/** The table contributes entry at its real source boundary; the shared
 * caret owner decides when that boundary has been reached. */ 
export function tableBoundaryNavigation(): Extension {
  const entry = caretBlockNavigation.of((view, line, direction) => {
    const forward = direction === 'right' || direction === 'down';
    const table = findAllTables(view.state).find(candidate =>
      view.state.doc.lineAt(forward ? candidate.from : candidate.to).number === line.number);
    if (!table) return null;
    const snapshot = projectableTableSnapshot(view.state.doc.toString(), table.node);
    if (!snapshot) return null;
    return { kind: 'enter', enter: current => enterCellOf(current, table,
      forward ? 0 : snapshot.model.rows.length,
      direction === 'left' ? snapshot.model.header.length - 1 : 0,
      direction === 'left' ? 'end' : 'start') };
  });

  const enterSelectedTable: Command = view => {
    if (view.state.readOnly) return false;
    const sel = view.state.selection.main;
    const armed = view.state.field(tableDeletionSelectionField, false) ?? null;
    for (const table of findAllTables(view.state)) {
      const snapshot = projectableTableSnapshot(view.state.doc.toString(), table.node);
      if (!snapshot) continue;
      if ((!sel.empty && sel.from === snapshot.from && sel.to === snapshot.to) ||
          (sel.empty && armed === snapshot.from)) {
        return enterCellOf(view, table, 0, 0, 'start');
      }
    }
    return false;
  };

  const bindings: readonly KeyBinding[] = [
    { key: 'Enter', run: enterSelectedTable },
  ];

  return [caretNavigation, entry, Prec.highest(keymap.of(bindings))];
}
