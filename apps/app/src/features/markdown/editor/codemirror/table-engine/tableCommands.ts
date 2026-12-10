import {
  modelsEqual, readTable, serializeTable, serializeFormattedTable, TableEngineError, validateModel,
  type Alignment, type ParseMarkdown, type TableModel, type TableSnapshot,
} from './tableModel';

/** Row 0 is the structural header. Inserting at 0 promotes a blank header and demotes the old header to a body row. */
export type TableCommand =
  | { readonly kind: 'insertRow'; readonly index: number; readonly count?: number }
  | { readonly kind: 'deleteRow'; readonly index: number; readonly count?: number }
  | { readonly kind: 'duplicateRow'; readonly index: number; readonly count?: number }
  | { readonly kind: 'moveRow'; readonly from: number; readonly to: number; readonly count?: number }
  | { readonly kind: 'insertColumn'; readonly index: number; readonly count?: number }
  | { readonly kind: 'deleteColumn'; readonly index: number; readonly count?: number }
  | { readonly kind: 'duplicateColumn'; readonly index: number; readonly count?: number }
  | { readonly kind: 'moveColumn'; readonly from: number; readonly to: number; readonly count?: number }
  | { readonly kind: 'setCell'; readonly row: number; readonly col: number; readonly markdown: string }
  | { readonly kind: 'setAlignment'; readonly col: number; readonly alignment: Alignment; readonly count?: number }
  | { readonly kind: 'paste'; readonly row: number; readonly col: number; readonly grid: readonly (readonly string[])[] }
  | { readonly kind: 'materialize' }
  | { readonly kind: 'format' };

function requireIndex(value: number, min: number, max: number): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new TableEngineError('Invalid table index');
}
/** Count is bounded by the existing axis, including for insertion. */
function axisCount(count: number | undefined, size: number): number {
  const n = count ?? 1;
  requireIndex(n, 1, size);
  return n;
}
function requireSpan(index: number, count: number, size: number): void {
  requireIndex(index, 0, size - count);
}
function insertItems<T>(items: T[], index: number, values: readonly T[]): T[] {
  return items.slice(0, index).concat(values, items.slice(index));
}
/** to is the final start index after removal, as for a single-axis move. */
function move<T>(items: T[], from: number, to: number, count: number): T[] {
  requireSpan(from, count, items.length);
  requireSpan(to, count, items.length);
  const group = items.slice(from, from + count);
  const rest = items.slice(0, from).concat(items.slice(from + count));
  return insertItems(rest, to, group);
}

/** Pure command reducer: no DOM, selection, CodeMirror or disk access.
 * All column-indexed state changes in the same operation.
 */
export function applyTableCommand(model: TableModel, command: TableCommand): TableModel {
  validateModel(model);
  let rows = [model.header.slice(), ...model.rows.map((row) => row.slice())];
  let alignments = model.alignments.slice();
  const cols = () => alignments.length;
  const blank = () => Array<string>(cols()).fill('');
  function insertColumn(index: number): void {
    requireIndex(index, 0, cols());
    for (const row of rows) row.splice(index, 0, '');
    alignments.splice(index, 0, 'none');
  }
  switch (command.kind) {
    case 'insertRow': {
      const n = axisCount(command.count, rows.length);
      requireIndex(command.index, 0, rows.length);
      rows = insertItems(rows, command.index, Array.from({ length: n }, blank));
      break;
    }
    case 'deleteRow': {
      const n = axisCount(command.count, rows.length);
      requireSpan(command.index, n, rows.length);
      if (n === rows.length) throw new TableEngineError('Use an explicit whole-table removal command');
      rows.splice(command.index, n);
      break;
    }
    case 'duplicateRow': {
      const n = axisCount(command.count, rows.length);
      requireSpan(command.index, n, rows.length);
      rows = insertItems(rows, command.index + n, rows.slice(command.index, command.index + n).map(row => row.slice()));
      break;
    }
    case 'moveRow':
      rows = move(rows, command.from, command.to, axisCount(command.count, rows.length));
      break;
    case 'insertColumn': {
      const n = axisCount(command.count, cols());
      requireIndex(command.index, 0, cols());
      rows = rows.map(row => insertItems(row, command.index, Array<string>(n).fill('')));
      alignments = insertItems(alignments, command.index, Array<Alignment>(n).fill('none'));
      break;
    }
    case 'deleteColumn': {
      const n = axisCount(command.count, cols());
      requireSpan(command.index, n, cols());
      if (n === cols()) throw new TableEngineError('Use an explicit whole-table removal command');
      for (const row of rows) row.splice(command.index, n);
      alignments.splice(command.index, n);
      break;
    }
    case 'duplicateColumn': {
      const n = axisCount(command.count, cols());
      requireSpan(command.index, n, cols());
      rows = rows.map(row => insertItems(row, command.index + n, row.slice(command.index, command.index + n)));
      alignments = insertItems(alignments, command.index + n, alignments.slice(command.index, command.index + n));
      break;
    }
    case 'moveColumn': {
      const n = axisCount(command.count, cols());
      rows = rows.map(row => move(row, command.from, command.to, n));
      alignments = move(alignments, command.from, command.to, n);
      break;
    }
    case 'setCell':
      requireIndex(command.row, 0, rows.length - 1);
      requireIndex(command.col, 0, cols() - 1);
      rows[command.row]![command.col] = command.markdown.trim();
      break;
    case 'setAlignment': {
      const n = axisCount(command.count, cols());
      requireSpan(command.col, n, cols());
      alignments.fill(command.alignment, command.col, command.col + n);
      break;
    }
    case 'paste': {
      requireIndex(command.row, 0, rows.length - 1);
      requireIndex(command.col, 0, cols() - 1);
      const count = command.grid[0]?.length ?? 0;
      if (!count || command.grid.some((row) => row.length !== count)) throw new TableEngineError('Paste must be a nonempty rectangular grid');
      while (cols() < command.col + count) insertColumn(cols());
      while (rows.length < command.row + command.grid.length) rows.push(blank());
      command.grid.forEach((row, r) => row.forEach((cell, c) => {
        rows[command.row + r]![command.col + c] = cell.trim();
      }));
      break;
    }
    case 'materialize':
    case 'format':
      break;
  }
  const next: TableModel = { header: rows[0]!, rows: rows.slice(1), alignments };
  validateModel(next);
  return next;
}

export interface TableEdit {
  readonly before: TableSnapshot;
  readonly after: TableSnapshot;
  readonly change: { readonly from: number; readonly to: number; readonly insert: string };
  readonly expectedDocument: string;
}

/** One preflight gate for all model commands. Reparse the FULL prospective
 * Markdown, not an isolated row, to detect accidental structure changes.
 * Never dispatch a change when the parser cannot recover the intended model.
 */
export function planTableEdit(source: string, tableFrom: number, command: TableCommand, parse: ParseMarkdown): TableEdit | null {
  const before = readTable(source, tableFrom, parse);
  const next = applyTableCommand(before.model, command);
  if (command.kind === 'materialize' && before.cells.every(row => row.every(cell => cell !== null))) return null;
  if (command.kind !== 'format' && command.kind !== 'materialize' && modelsEqual(before.model, next)) return null;
  const from = before.from;
  const insert = command.kind === 'format' ? serializeFormattedTable(next) : serializeTable(next);
  if (insert === source.slice(from, before.to)) return null;
  const expectedDocument = source.slice(0, from) + insert + source.slice(before.to);
  const after = readTable(expectedDocument, before.from, parse);
  if (after.to !== from + insert.length || !modelsEqual(next, after.model)) {
    throw new TableEngineError('Serialized table failed round-trip validation');
  }
  return { before, after, change: { from, to: before.to, insert }, expectedDocument };
}
