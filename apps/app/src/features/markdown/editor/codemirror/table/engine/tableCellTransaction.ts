import { validatedRootEdit } from './tableTransaction';
import { ChangeSet, EditorState, type Transaction, type ChangeSpec, type StateEffect } from '@codemirror/state';
import { applyTableCommand, planTableEdit, type TableCommand } from './tableCommands';
import { modelsEqual, readTable, TableEngineError, type ParseMarkdown, type TableSnapshot } from './tableModel';

export interface CellAddress { readonly row: number; readonly col: number }
export interface EditableCell { readonly from: number; readonly to: number; readonly text: string }

/** At activation expose the parser-derived content, not source alignment
 * padding. Markdown cannot distinguish intentional boundary whitespace
 * from formatting padding once a cell is closed. While editing, retain
 * the exact mapped active span, including any newly typed spaces.
 */
export function editableCell(source: string, table: TableSnapshot, address: CellAddress): EditableCell {
  const cell = table.cells[address.row]?.[address.col];
  if (!cell) throw new TableEngineError('Cell needs materialisation before editing');
  // Whitespace-only cells expose an empty editable document. Place the
  // insertion point after one leading padding character when available,
  // leaving the other padding characters outside the active span.
  const from = cell.from === cell.to
    ? cell.rawFrom + (cell.rawTo > cell.rawFrom && /\s/.test(source[cell.rawFrom]!) ? 1 : 0)
    : cell.from;
  const to = cell.from === cell.to ? from : cell.to;
  return { from, to, text: source.slice(from, to) };
}

/** Map the nested ChangeSet to the exact editable source span. Validate
 * before either view accepts the edit. No full-cell or full-table rewrite,
 * no independent history, no normalization after a transaction.
 */
export function createCellTransaction(
  state: EditorState,
  tableFrom: number,
  address: CellAddress,
  previousCellText: string,
  changes: ChangeSet,
  parse: ParseMarkdown,
  userEvent = 'input.type',
  effect?: StateEffect<unknown>,
  activeRange?: EditableCell
): Transaction | null {
  if (state.readOnly) throw new TableEngineError('Read-only document');
  const source = state.doc.toString();
  const before = readTable(source, tableFrom, parse);
  const range = activeRange ?? editableCell(source, before, address);
  const bounds = before.cells[address.row]?.[address.col];
  if (!bounds || range.from < bounds.rawFrom || range.to > bounds.rawTo || range.from > range.to) {
    throw new TableEngineError('Stale editable cell bounds');
  }
  if (source.slice(range.from, range.to) !== previousCellText) throw new TableEngineError('Stale cell revision');
  if (range.text !== previousCellText || changes.length !== range.text.length) {
    throw new TableEngineError('Stale cell revision');
  }
  if (changes.empty) return null;
  const mapped: ChangeSpec[] = [];
  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    mapped.push({ from: range.from + from, to: range.from + to, insert: inserted });
  });
  const expectedDoc = state.changes(mapped).apply(state.doc).toString();
  const nextText = expectedDoc.slice(range.from, range.from + changes.newLength);
  if (/[\r\n]/.test(nextText)) throw new TableEngineError('Cell must stay on one source line');
  const expectedModel = applyTableCommand(before.model, { kind: 'setCell', ...address, markdown: nextText });
  const after = readTable(expectedDoc, tableFrom, parse);
  if (!modelsEqual(expectedModel, after.model) ||
    after.to !== before.to + changes.newLength - changes.length ||
    !after.cells[address.row]?.[address.col]) {
    throw new TableEngineError('Cell edit would alter table structure');
  }
  return validatedRootEdit(state, mapped, expectedDoc, userEvent, userEvent === 'input.type.lineBreak', effect);
}

/** Append-only structural edits preserve the mounted child's exact source
 * span, including transient boundary whitespace that serialization normally
 * trims. Reparse the final document and validate the same planned model. */
export function createActiveCellAppendTransaction(
  state: EditorState, tableFrom: number, command: Extract<TableCommand, { kind: 'insertRow' | 'insertColumn' }>,
  address: CellAddress, activeRange: EditableCell, parse: ParseMarkdown, effect: StateEffect<unknown>,
): { transaction: Transaction; range: EditableCell } | null {
  const source = state.doc.toString();
  const plan = planTableEdit(source, tableFrom, command, parse);
  if (!plan) return null;
  const size = command.kind === 'insertRow' ? plan.before.model.rows.length + 1 : plan.before.model.header.length;
  if (command.index !== size) return null;
  const old = plan.before.cells[address.row]?.[address.col];
  if (!old || activeRange.from < old.rawFrom || activeRange.to > old.rawTo ||
      activeRange.from > activeRange.to || source.slice(activeRange.from, activeRange.to) !== activeRange.text) return null;
  const canonical = editableCell(plan.expectedDocument, plan.after, address);
  const insert = plan.change.insert.slice(0, canonical.from - plan.change.from) + activeRange.text +
    plan.change.insert.slice(canonical.to - plan.change.from);
  const expected = source.slice(0, plan.change.from) + insert + source.slice(plan.change.to);
  const range = { from: canonical.from, to: canonical.from + activeRange.text.length, text: activeRange.text };
  const after = readTable(expected, tableFrom, parse);
  const cell = after.cells[address.row]?.[address.col];
  if (!cell || range.from < cell.rawFrom || range.to > cell.rawTo ||
      after.to !== tableFrom + insert.length || !modelsEqual(plan.after.model, after.model)) return null;
  return {
    transaction: validatedRootEdit(state, { ...plan.change, insert }, expected, 'input.table', true, effect),
    range,
  };
}

/** Compute the minimal contiguous change between two cell strings. */
export function diffCellText(before: string, after: string): ChangeSet {
  let from = 0;
  while (from < before.length && from < after.length && before[from] === after[from]) from++;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > from && newEnd > from && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  return ChangeSet.of({ from, to: oldEnd, insert: after.slice(from, newEnd) }, before.length);
}
