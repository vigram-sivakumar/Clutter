import { selectionBounds, type TableInteraction } from './tableInteraction';
import type { TableModel } from './tableModel';
import type { TableCommand } from './tableCommands';
import { writeClipboardEventText } from '@shared/clipboard/clipboardEventWrite';
import { CLUTTER_TABLE_MIME } from '@shared/clipboard/clipboardSnapshot';
import { checkSize, rectangular } from '../../paste/clipboardGrid';

export type Grid = readonly (readonly string[])[];
type ClipboardWriter = Pick<DataTransfer, 'setData'>;

export function selectedGrid(model: TableModel, interaction: TableInteraction): string[][] | null {
  const rows = [model.header, ...model.rows];
  const bounds = selectionBounds(interaction, { rows: rows.length, cols: model.header.length });
  if (!bounds) return null;
  return rows.slice(bounds.top, bounds.bottom + 1).map(row => row.slice(bounds.left, bounds.right + 1));
}

export function clearSelectedCommand(model: TableModel, interaction: TableInteraction): TableCommand | null {
  const bounds = selectionBounds(interaction, { rows: model.rows.length + 1, cols: model.header.length });
  if (!bounds) return null;
  return { kind: 'paste', row: bounds.top, col: bounds.left,
    grid: Array.from({ length: bounds.bottom - bounds.top + 1 }, () => Array<string>(bounds.right - bounds.left + 1).fill('')) };
}

function tsvField(value: string): string {
  return /["\t\r\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
}
export function toTsv(grid: Grid): string {
  return grid.map(row => row.map(tsvField).join('\t')).join('\n');
}

/** HTML may be supplied by an existing sanitized inline renderer. No raw
 * clipboard HTML is ever attached to the live document. */
export function writeGrid(data: ClipboardWriter, grid: Grid, renderCell: (markdown: string) => string): boolean {
  const text = toTsv(grid);
  // Prepare alternatives before the primary write. If the platform
  // rejects a custom flavor, keep the interoperable plain-text copy.
  const html = '<table>' + grid.map(row => '<tr>' + row.map(cell => '<td>' + renderCell(cell) + '</td>').join('') + '</tr>').join('') + '</table>';
  const internal = JSON.stringify({ kind: 'clutter-table-range', version: 1, rows: grid });
  return writeClipboardEventText(data, text, 'grid', [['text/html', html], [CLUTTER_TABLE_MIME, internal]]);
}

export function pasteSelectedCommand(model: TableModel, interaction: TableInteraction, grid: Grid): Extract<TableCommand, { kind: 'paste' }> | null {
  const bounds = selectionBounds(interaction, { rows: model.rows.length + 1, cols: model.header.length });
  const at = interaction.kind === 'editing' ? interaction.cell : bounds && { row: bounds.top, col: bounds.left };
  if (!at) return null;
  const normalized = rectangular(grid);
  const width = normalized[0]!.length;
  checkSize(Math.max(model.rows.length + 1, at.row + normalized.length), Math.max(model.header.length, at.col + width));
  return { kind: 'paste', ...at, grid: normalized };
}

/** The admitted multi-cell paste rectangle becomes the actual grid selection.
 * Its coordinates come from the same command that writes the table; the
 * previous selection remains the undo bookmark. Ordinary scalar replacement
 * keeps the previous caret-free selection contract. */
export function pastedGridInteraction(previous: TableInteraction, command: Extract<TableCommand, { kind: 'paste' }>, wholeTable = false): TableInteraction {
  const anchor = { row: command.row, col: command.col };
  const head = { row: command.row + command.grid.length - 1, col: command.col + command.grid[0]!.length - 1 };
  if (anchor.row === head.row && anchor.col === head.col) {
    return previous.kind === 'editing' || wholeTable ? { kind: 'cell', cell: anchor } : previous;
  }
  return { kind: 'range', anchor, head };
}
