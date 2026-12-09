import { selectionBounds, type TableInteraction } from './tableInteraction';
import type { TableModel } from './tableModel';
import type { TableCommand } from './tableCommands';
import { decodeClipboardHtml, type ClipboardHtml } from '../paste/htmlToMarkdown';
import { recordClipboardText } from '@shared/helpers/clipboardProvenance';
import { traceClipboard } from '@shared/helpers/clipboardDiagnostics';
import { decodeClipboardRepresentations, type ClipboardGrid } from '../paste/clipboardRepresentations';
export type { ClipboardGrid } from '../paste/clipboardRepresentations';

/** Clutter's current raw-Markdown clipboard format. */
export { CLUTTER_TABLE_MIME as TABLE_MIME } from '@shared/helpers/clipboardSnapshot';
import { CLUTTER_TABLE_MIME as TABLE_MIME } from '@shared/helpers/clipboardSnapshot';
export type Grid = readonly (readonly string[])[];
type ClipboardReader = Pick<DataTransfer, 'getData'>;
type ClipboardWriter = Pick<DataTransfer, 'setData'>;
import { checkSize, rectangular } from '../paste/clipboardTextTables';
export { externalCell, parseTsv } from '../paste/clipboardTextTables';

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

/** Compatibility wrapper; event adapters reuse a representation set. */
export function readScalarCell(data: ClipboardReader, trim = true, html?: ClipboardHtml) {
  return decodeClipboardRepresentations(data, html).scalar(trim);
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
  try { data.setData('text/plain', text); }
  catch { return false; }
  const omitted: string[] = [];
  for (const [type, value] of [['text/html', html], [TABLE_MIME, internal]] as const) {
    try { data.setData(type, value); }
    catch { omitted.push(type); }
  }
  recordClipboardText(text, 'grid');
  traceClipboard('table.write', () => ({ omitted, rows: grid.length, columns: grid[0]?.length ?? 0 }));
  return true;
}

/** Compatibility API: admission and conversion live in the HTML decoder. */
export function readHtmlGrid(html: string): string[][] | null {
  return decodeClipboardHtml(html).standaloneGrid();
}

/** Compatibility wrapper for non-event callers and tests. */
export function readClipboardGrid(data: ClipboardReader, allowScalar: boolean, root = false,
  html?: ClipboardHtml): ClipboardGrid | null {
  const input = decodeClipboardRepresentations(data, html);
  const grid = input.grid(root ? 'document' : 'cell');
  if (grid || !allowScalar) return grid;
  const scalar = input.scalar();
  return scalar ? { source: scalar.source, grid: [[scalar.markdown]] } : null;
}

export function readGrid(data: ClipboardReader, allowScalar: boolean, html?: ClipboardHtml): string[][] | null {
  return readClipboardGrid(data, allowScalar, false, html)?.grid ?? null;
}

export function pasteSelectedCommand(model: TableModel, interaction: TableInteraction, grid: Grid): TableCommand | null {
  const bounds = selectionBounds(interaction, { rows: model.rows.length + 1, cols: model.header.length });
  const at = interaction.kind === 'editing' ? interaction.cell : bounds && { row: bounds.top, col: bounds.left };
  if (!at) return null;
  const normalized = rectangular(grid);
  const width = normalized[0]!.length;
  checkSize(Math.max(model.rows.length + 1, at.row + normalized.length), Math.max(model.header.length, at.col + width));
  return { kind: 'paste', ...at, grid: normalized };
}
