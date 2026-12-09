import { TableEngineError, serializeTable, readTable, modelsEqual, type TableModel } from '../table-engine/tableModel';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { recoverMultilineMarkdownTable } from './tableMarkdownImport';

const MAX_CELLS = 100_000;
const MAX_RECOVERY_LINES = 2000;
const MAX_RECOVERY_LENGTH = 1_000_000;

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

/** Escape only unescaped pipes; keep existing Markdown escapes intact.
 * Actual line breaks become BR tags at the single-line storage boundary.
 */
export function externalCell(text: string, trim = true): string {
  const escaped = text.replace(/\r\n?|\n/g, '<br>').replace(/(\\*)\|/g,
    (_match, slash: string) => slash + (slash.length % 2 === 0 ? '\\|' : '|'));
  return trim ? escaped.trim() : escaped;
}

/** Quoted spreadsheet TSV. Preserve empty edge cells and quoted tabs/newlines;
 * a final record separator is not an extra row.
 */
function parseTsvRows(text: string): string[][] {
  const input = text.replace(/\r\n?/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else value += ch;
    } else if (ch === '\t' || ch === '\n') {
      row.push(value); value = ''; closed = false;
      if (ch === '\n') { rows.push(row); row = []; }
    } else if (ch === '"' && value === '' && !closed) quoted = true;
    else {
      if (closed) throw new TableEngineError('Malformed quoted TSV field');
      value += ch;
    }
  }
  if (quoted) throw new TableEngineError('Unclosed quoted TSV field');
  if (row.length || value !== '' || closed || !input.endsWith('\n')) {
    row.push(value); rows.push(row);
  }
  return rows;
}


/** Keep the public quoted/ragged grid contract. Admission is separate
 * from decoding and no reader has a second delimiter parser. */
export function parseTsv(text: string): string[][] {
  return rectangular(parseTsvRows(text));
}

export interface TextTableSegment {
  readonly kind: 'table';
  readonly format: 'tsv';
  readonly grid: string[][];
  readonly markdown: string;
  readonly consumed: number;
}

const blockStart = /^(?: {0,3}(?:\||`{3,}|~{3,}|#{1,6}[ \t]|>|[-*+][ \t]|\d+[.)][ \t])| {4})/;
function candidateRow(line: string): string[] | null {
  try {
    const rows = parseTsvRows(line);
    return rows.length === 1 ? rows[0]! : null;
  } catch (error) {
    if (error instanceof TableEngineError) return null;
    throw error;
  }
}

/** Admit quoted records using the shared parser, including physical
 * blank lines inside an open quote. Bound the amount of speculative
 * recovery. A malformed or oversized candidate stays ordinary text. */
function readRecord(lines: readonly string[], start: number):
  { row: string[]; consumed: number } | null {
  let input = lines[start] ?? '';
  if (input.length > MAX_RECOVERY_LENGTH) return null;
  for (let i = start; i < lines.length && i - start < MAX_RECOVERY_LINES; i++) {
    if (i !== start) input += '\n' + lines[i]!;
    if (input.length > MAX_RECOVERY_LENGTH) return null;
    try {
      const rows = parseTsvRows(input);
      return rows.length === 1 ? { row: rows[0]!, consumed: i - start + 1 } : null;
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      if (error.message !== 'Unclosed quoted TSV field') return null;
    }
  }
  return null;
}

/** Recognise a rectangular TSV run at an explicit block boundary. Two
 * established equal-width records are required for mixed payloads and
 * unquoted multiline recovery. Never fill ambiguous prose into a cell.
 * An incomplete record may absorb a blank-containing continuation only
 * when a closing tab-bearing fragment restores exactly the known width.
 * This is format evidence, not exporter-specific detection. */
export function recognizeTsvAt(lines: readonly string[], start: number, allowSingle = false): TextTableSegment | null {
  const firstLine = lines[start] ?? '';
  if (!firstLine.includes('\t') || blockStart.test(firstLine) || firstLine.trim() === '') return null;
  const first = readRecord(lines, start);
  if (!first || first.row.length < 2) return null;
  const width = first.row.length;
  const rows = [first.row];
  let i = start + first.consumed;
  let chars = firstLine.length;
  let nonIndented = !firstLine.startsWith('\t');
  while (i < lines.length && i - start < MAX_RECOVERY_LINES) {
    const line = lines[i]!;
    if (!line.trim() && !line.includes('\t')) break;
    if (blockStart.test(line) || !line.includes('\t')) return null;
    const record = readRecord(lines, i);
    if (!record) return null;
    let row = record.row;
    let consumed = record.consumed;
    if (row.length !== width) {
      if (rows.length < 2 || row.length >= width || consumed !== 1) return null;
      let blank = false, complete = false;
      // Require explicit evidence of a multiline field, not a ragged row
      // followed by another independent record.
      row = [...row];
      for (let j = i + 1; j < lines.length && j - start < MAX_RECOVERY_LINES; j++) {
        const part = lines[j]!;
        if (blockStart.test(part)) break;
        const tail = candidateRow(part);
        if (!tail || row.length + tail.length - 1 > width) break;
        if (!part.trim() && !part.includes('\t')) blank = true;
        row[row.length - 1] += '\n' + tail[0]!;
        row.push(...tail.slice(1));
        if (row.length === width) {
          if (blank && tail.length > 1) { consumed = j - i + 1; complete = true; }
          break;
        }
      }
      if (!complete) return null;
    }
    for (let n = i; n < i + consumed; n++) chars += lines[n]!.length + 1;
    if (chars > MAX_RECOVERY_LENGTH || (rows.length + 1) * width > MAX_CELLS) return null;
    nonIndented ||= !line.startsWith('\t');
    rows.push(row);
    i += consumed;
  }
  if (!nonIndented || (!allowSingle && rows.length < 2) ||
      (i < lines.length && lines[i]!.trim() !== '')) return null;
  try {
    const grid = rectangular(rows).map(row => row.map(cell => externalCell(cell)));
    const model: TableModel = { header: grid[0]!, rows: grid.slice(1), alignments: grid[0]!.map(() => 'none') };
    const markdown = serializeTable(model);
    const parsed = readTable(markdown, 0, source => sharedMarkdownParser.parse(source));
    if (parsed.to !== markdown.length || !modelsEqual(model, parsed.model)) return null;
    return { kind: 'table', format: 'tsv', grid, markdown, consumed: i - start };
  } catch (error) {
    if (error instanceof TableEngineError) return null;
    throw error;
  }
}

/** Whole-payload grid admission uses the very same segment reader as
 * mixed document normalization. Preserve the previous ragged TSV
 * compatibility for a complete all-tab record stream. */
export function readStandaloneTsv(text: string): string[][] | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const candidate = recognizeTsvAt(lines, 0, true);
  if (candidate && lines.slice(candidate.consumed).every(line => line.trim() === '')) return candidate.grid;
  const physical = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  if (!physical.every(line => line.includes('\t') && !blockStart.test(line)) ||
      physical.every(line => line.startsWith('\t'))) return null;
  return parseTsv(text).map(row => row.map(cell => externalCell(cell)));
}

/** Exact standalone pipe source may be a richer representation than
 * HTML that merely wraps its characters in paragraphs. Preserve the
 * original Markdown and its alignment row, including admitted repairs. */
export function standaloneMarkdownTable(text: string): boolean {
  const source = text.replace(/\r\n?/g, '\n').trim();
  const lines = source.split('\n');
  if (!/^\|.*\|[ \t]*$/.test(lines[0] ?? '') ||
      !/^\|(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*$/.test(lines[1] ?? '')) return false;
  const recovered = recoverMultilineMarkdownTable(lines, 0);
  if (recovered && recovered.consumed !== lines.length) return false;
  const candidate = recovered ? recovered.lines.join('\n') : source;
  try {
    const table = readTable(candidate, 0, value => sharedMarkdownParser.parse(value));
    return table.to === candidate.length;
  } catch (error) {
    if (error instanceof TableEngineError) return false;
    throw error;
  }
}
