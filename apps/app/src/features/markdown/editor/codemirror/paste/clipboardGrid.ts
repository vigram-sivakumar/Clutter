import { TableEngineError } from '../table/engine/tableModel';
import { clipboardLimits } from '@shared/clipboard/clipboardLimits';

const MAX_CELLS = clipboardLimits.gridCells;

export function checkSize(rows: number, cols: number): void {
  if (rows < 1 || cols < 1 || rows * cols > MAX_CELLS) throw new TableEngineError('Invalid or oversized clipboard grid');
}

export function rectangular(raw: unknown): string[][] {
  if (!Array.isArray(raw) || !raw.every(row => Array.isArray(row) && row.every(cell => typeof cell === 'string'))) {
    throw new TableEngineError('Malformed clipboard grid');
  }
  const rows = raw as string[][];
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  checkSize(rows.length, width);
  return rows.map(row => Array.from({ length: width }, (_, col) => row[col] ?? ''));
}
