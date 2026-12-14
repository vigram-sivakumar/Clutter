import { MARKDOWN_INDENT_COLUMNS, leadingIndentColumns } from '@shared/markdownIndentation';
import { TableEngineError, TableGridLimitError, serializeTable, readTable, modelsEqual, type TableModel, type TableSnapshot } from '../table-engine/tableModel';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { recoverMultilineMarkdownTable } from './tableMarkdownImport';
import { rectangular } from './clipboardGrid';

import { clipboardLimits, ClipboardResourceError } from '@shared/helpers/clipboardLimits';

const MAX_CELLS = clipboardLimits.gridCells;
const MAX_RECOVERY_LINES = clipboardLimits.recoveryLines;
const MAX_RECOVERY_LENGTH = clipboardLimits.recoveryChars;

/** Escape only unescaped pipes; keep existing Markdown escapes intact.
 * Actual line breaks become BR tags at the single-line storage boundary.
 */
export function externalCell(text: string, trim = true): string {
  const escaped = text.replace(/\r\n?|\n/g, '<br>').replace(/(\\*)\|/g,
    (_match, slash: string) => slash + (slash.length % 2 === 0 ? '\\|' : '|'));
  return trim ? escaped.trim() : escaped;
}

/** One incremental record decoder shared by whole-grid and segment
 * admission. Physical newlines inside quoted fields are data. Consume
 * each character once instead of retrying a growing record per line. */
class TsvRecordDecoder {
  private row: string[] = [];
  private value = '';
  private quoted = false;
  private closed = false;

  appendLine(line: string): string[] | null {
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (this.quoted) {
        if (ch === '"') {
          if (line[i + 1] === '"') { this.value += '"'; i++; }
          else { this.quoted = false; this.closed = true; }
        } else this.value += ch;
      } else if (ch === '\t') {
        if (this.row.length >= MAX_CELLS - 1) throw new ClipboardResourceError();
        this.row.push(this.value);
        this.value = '';
        this.closed = false;
      } else if (ch === '"' && this.value === '' && !this.closed) this.quoted = true;
      else {
        if (this.closed) throw new TableEngineError('Malformed quoted TSV field');
        this.value += ch;
      }
    }
    if (this.quoted) {
      this.value += '\n';
      return null;
    }
    return [...this.row, this.value];
  }
}

/** Preserve the final-record-separator contract, including empty cells. */
function parseTsvRows(text: string): string[][] {
  const input = text.replace(/\r\n?/g, '\n');
  const lines = input.split('\n');
  if (input.endsWith('\n')) lines.pop();
  const rows: string[][] = [];
  let width = 0;
  let record = new TsvRecordDecoder();
  let pending = false;
  for (const line of lines) {
    const row = record.appendLine(line);
    pending = row === null;
    if (row) {
      width = Math.max(width, row.length);
      if ((rows.length + 1) * width > MAX_CELLS) throw new ClipboardResourceError();
      rows.push(row); record = new TsvRecordDecoder();
    }
  }
  if (pending) throw new TableEngineError('Unclosed quoted TSV field');
  return rows;
}

/** Keep the public quoted/ragged grid contract. Admission is separate
 * from decoding and no reader has a second delimiter parser. */
export function parseTsv(text: string): string[][] {
  if (text.length > clipboardLimits.text) throw new ClipboardResourceError();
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
  const record = new TsvRecordDecoder();
  let chars = 0;
  for (let i = start; i < lines.length && i - start < MAX_RECOVERY_LINES; i++) {
    const line = lines[i]!;
    chars += line.length + 1;
    if (chars > MAX_RECOVERY_LENGTH) return null;
    try {
      const row = record.appendLine(line);
      if (row) return { row, consumed: i - start + 1 };
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return null;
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
export function recognizeTsvAt(lines: readonly string[], start: number, allowSingle = false,
  allowLeadingEmptyColumn = false): TextTableSegment | null {
  const firstLine = lines[start] ?? '';
  if (!firstLine.includes('\t') || blockStart.test(firstLine) || firstLine.trim() === '') return null;
  const first = readRecord(lines, start);
  if (!first || first.row.length < 2) return null;
  const width = first.row.length;
  const rows = [first.row];
  let i = start + first.consumed;
  let chars = 0;
  for (let n = start; n < i; n++) chars += lines[n]!.length + 1;
  if (chars > MAX_RECOVERY_LENGTH || width > MAX_CELLS) return null;
  let nonIndented = leadingIndentColumns(firstLine) < MARKDOWN_INDENT_COLUMNS;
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
    nonIndented ||= leadingIndentColumns(line) < MARKDOWN_INDENT_COLUMNS;
    rows.push(row);
    i += consumed;
  }
  if ((!nonIndented && !allowLeadingEmptyColumn) || (!allowSingle && rows.length < 2) ||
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
export function readStandaloneTsv(text: string, allowLeadingEmptyColumn = false): string[][] | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const candidate = recognizeTsvAt(lines, 0, true, allowLeadingEmptyColumn);
  if (candidate && lines.slice(candidate.consumed).every(line => line.trim() === '')) return candidate.grid;
  const physical = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  if (!physical.every(line => line.includes('\t') && !blockStart.test(line)) ||
      (!allowLeadingEmptyColumn && physical.every(line => leadingIndentColumns(line) >= MARKDOWN_INDENT_COLUMNS))) return null;
  return parseTsv(text).map(row => row.map(cell => externalCell(cell)));
}

/** A standalone Markdown table has one source-backed model, not a
 * delimiter row disguised as cell data. Recognise the complete payload
 * using the same grammar and bounded multiline recovery as root paste.
 * Keep original source for document paste; grid targets use only cells. */
export function readStandaloneMarkdownTable(text: string): { table: TableSnapshot; exact: boolean } | null {
  if (text.length > clipboardLimits.text) throw new ClipboardResourceError();
  const normalized = text.replace(/\r\n?/g, '\n');
  const source = normalized.replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, '');
  const lines = source.split('\n');
  // A cheap format guard only; the shared parser decides real cell boundaries.
  if (!lines[0]?.includes('|') || !lines[1] || !/^[ \t|:-]+$/.test(lines[1]) || !lines[1].includes('-')) return null;
  const canonicalPipeShape = /^\|.*\|[ \t]*$/.test(lines[0]) &&
    /^\|(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*$/.test(lines[1]);
  const recovered = canonicalPipeShape ? recoverMultilineMarkdownTable(lines, 0) : null;
  if (recovered && recovered.consumed !== lines.length) return null;
  const candidate = recovered ? recovered.lines.join('\n') : source;
  try {
    const table = readTable(candidate, 0, value => sharedMarkdownParser.parse(value), MAX_CELLS);
    if (table.to !== candidate.length) return null;
    return { table, exact: candidate === source && (normalized === source || normalized === source + '\n') };
  } catch (error) {
    if (error instanceof TableGridLimitError) throw new ClipboardResourceError();
    if (error instanceof TableEngineError) return null;
    throw error;
  }
}

/** Existing root wrapper arbitration also recognises admitted repairs. */
export function standaloneMarkdownTable(text: string): boolean {
  return readStandaloneMarkdownTable(text) !== null;
}
