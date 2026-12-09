import { captureClipboard, CLUTTER_TABLE_MIME, type ClipboardSnapshot } from '@shared/helpers/clipboardSnapshot';
import { encodeWikiLinkTableSource } from '@core/vault/ingest/grammar/wikiLinkScanner';
import { TableEngineError } from '../table-engine/tableModel';
import { externalCell, rectangular, readStandaloneTsv, standaloneMarkdownTable } from './clipboardTextTables';
import { decodeClipboardHtml, type ClipboardHtml } from './htmlToMarkdown';
import { isBlockMarkdown } from './externalPaste';
import { clipboardLimits, ClipboardResourceError } from '@shared/helpers/clipboardLimits';

export interface ClipboardGrid {
  readonly source: 'internal' | 'html' | 'text';
  readonly grid: string[][];
}
export type ClipboardScalar = { readonly source: 'html' | 'text'; readonly markdown: string };
type ClipboardReader = Pick<DataTransfer, 'getData'> & Partial<Pick<DataTransfer, 'files' | 'types'>>;

function internalGrid(value: string): ClipboardGrid | null {
  if (!value) return null;
  // Bound custom MIME before JSON parsing; it is untrusted even when
  // its type name looks internal. Legacy unversioned grids are v0.
  if (value.length > clipboardLimits.internalTable) throw new ClipboardResourceError();
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { throw new TableEngineError('Malformed Clutter clipboard'); }
  if (!parsed || typeof parsed !== 'object' || !('kind' in parsed) || parsed.kind !== 'clutter-table-range' || !('rows' in parsed)) {
    throw new TableEngineError('Malformed Clutter clipboard');
  }
  if ('version' in parsed && parsed.version !== 1) throw new TableEngineError('Unsupported Clutter clipboard version');
  const grid = rectangular(parsed.rows);
  if ('version' in parsed && (!Array.isArray(parsed.rows) ||
      parsed.rows.some(row => !Array.isArray(row) || row.length !== grid[0]!.length))) {
    throw new TableEngineError('Non-rectangular Clutter clipboard');
  }
  if (grid.some(row => row.some(cell => /[\r\n]/.test(cell)))) throw new TableEngineError('Invalid multiline Markdown clipboard cell');
  return { source: 'internal', grid };
}

export interface ClipboardRepresentations {
  readonly snapshot: ClipboardSnapshot;
  readonly html: ClipboardHtml;
  markdownTable(): boolean;
  grid(target: 'document' | 'cell'): ClipboardGrid | null;
  scalar(trim?: boolean): ClipboardScalar | null;
}

/** One event-scoped, lazy representation set. No view, transactions,
 * feedback or writes. Alternative MIME flavors are never concatenated.
 * Cell targets may admit leading empty columns, but ambiguous prose
 * is never turned into a grid merely because it contains a tab. */
export function decodeClipboardRepresentations(data: ClipboardReader,
  decodedHtml?: ClipboardHtml): ClipboardRepresentations {
  return representationsFromSnapshot(captureClipboard(data), decodedHtml);
}

export function representationsFromSnapshot(snapshot: ClipboardSnapshot,
  decodedHtml?: ClipboardHtml): ClipboardRepresentations {
  let html = decodedHtml;
  let internal: ClipboardGrid | null | undefined;
  let standalone: string[][] | null | undefined;
  let cellGrid: string[][] | null | undefined;
  let markdown: boolean | undefined;
  const representation: ClipboardRepresentations = {
    snapshot,
    get html() { return html ??= decodeClipboardHtml(snapshot.html); },
    markdownTable() { return markdown ??= standaloneMarkdownTable(snapshot.text); },
    grid(target) {
      if (internal === undefined) internal = internalGrid(snapshot.getData(CLUTTER_TABLE_MIME));
      if (internal) return internal;
      const htmlGrid = representation.html.standaloneGrid();
      if (htmlGrid) return { source: 'html', grid: htmlGrid };
      if (!snapshot.text.includes('\t')) return null;
      if (standalone === undefined) standalone = readStandaloneTsv(snapshot.text);
      if (standalone) return { source: 'text', grid: standalone };
      if (target === 'document') return null;
      if (cellGrid === undefined) cellGrid = readStandaloneTsv(snapshot.text, true);
      return cellGrid ? { source: 'text', grid: cellGrid } : null;
    },
    scalar(trim = true) {
      if (representation.html.rich) {
        const pieces = representation.html.pieces();
        const piece = pieces[0];
        if (pieces.length === 1 && piece?.kind === 'markdown' && piece.text &&
            !/[\r\n]/.test(piece.text) && !isBlockMarkdown(piece.text)) {
          return { source: 'html', markdown: encodeWikiLinkTableSource(piece.text) };
        }
      }
      return snapshot.text !== '' ? { source: 'text', markdown: externalCell(snapshot.text, trim) } : null;
    },
  };
  return representation;
}
