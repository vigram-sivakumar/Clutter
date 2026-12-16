import { captureClipboard, CLUTTER_TABLE_MIME, type ClipboardSnapshot } from '@shared/clipboard/clipboardSnapshot';
import { encodeWikiLinkTableSource } from '@core/vault/ingest/grammar/wikiLinkScanner';
import { TableEngineError } from '../table/engine/tableModel';
import { externalCell, readStandaloneTsv, readStandaloneMarkdownTable } from './clipboardTextTables';
import { rectangular } from './clipboardGrid';
import { decodeClipboardHtml, type ClipboardHtml } from './htmlToMarkdown';
import { isBlockMarkdown } from './clipboardMarkdown';
import { clipboardLimits, ClipboardResourceError } from '@shared/clipboard/clipboardLimits';

export interface ClipboardGrid {
  readonly source: 'internal' | 'html' | 'text' | 'markdown';
  /** Exact source for a new document table, including delimiter alignment. */
  readonly markdown?: string;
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
  uriText(): string | null;
  grid(target: 'document' | 'cell', allowTsv?: boolean, allowMarkdown?: boolean): ClipboardGrid | null;
  scalar(trim?: boolean): ClipboardScalar | null;
}

/** One event-scoped, lazy representation set. No view, transactions,
 * feedback or writes. Alternative MIME flavors are never concatenated.
 * Cell targets may admit leading empty columns, but ambiguous prose
 * is never turned into a grid merely because it contains a tab. */
export function decodeClipboardRepresentations(data: ClipboardReader): ClipboardRepresentations {
  return representationsFromSnapshot(captureClipboard(data));
}

export function representationsFromSnapshot(snapshot: ClipboardSnapshot): ClipboardRepresentations {
  let html: ClipboardHtml | undefined;
  let internal: ClipboardGrid | null | undefined;
  let standalone: string[][] | null | undefined;
  let cellGrid: string[][] | null | undefined;
  let markdown: ReturnType<typeof readStandaloneMarkdownTable> | undefined;
  const markdownSource = () => markdown === undefined ? (markdown = readStandaloneMarkdownTable(snapshot.text)) : markdown;
  let uri: string | null | undefined;
  const representation: ClipboardRepresentations = {
    snapshot,
    get html() { return html ??= decodeClipboardHtml(snapshot.html); },
    markdownTable() { return markdownSource() !== null; },
    uriText() {
      if (uri !== undefined) return uri;
      const lines = snapshot.uriList.split(/\r\n?|\n/).filter(line => line !== '' && !line.startsWith('#'));
      // Only supported absolute web/mail links, without whitespace or
      // control characters. Do not turn file URIs into file reads.
      // Refuse the entire list if any non-comment entry is unsupported.
      uri = lines.length && lines.every(line => {
        if (!/^(?:https?:\/\/|mailto:)/i.test(line) || /[\s\x00-\x1f\x7f]/.test(line)) return false;
        try { const parsed = new URL(line); return parsed.protocol === 'mailto:' ? !!parsed.pathname : !!parsed.hostname; }
        catch { return false; }
      }) ? lines.join('\n') : null;
      return uri;
    },
    grid(target, allowTsv = true, allowMarkdown = true) {
      if (internal === undefined) internal = internalGrid(snapshot.getData(CLUTTER_TABLE_MIME));
      if (internal) return internal;
      const htmlGrid = representation.html.standaloneGrid();
      if (htmlGrid) return { source: 'html', grid: htmlGrid };
      // Exact table source is structured at a cell destination even if
      // the native copy filter recorded it as ordinary source. At a root
      // destination keep source/alignment and retain independent HTML/files
      // precedence, and the prior native repair path for malformed tables.
      if (allowMarkdown && (target === 'cell' || (!snapshot.files.length && !representation.html.hasIndependentStructure))) {
        const parsed = markdownSource();
        if (parsed && (target === 'cell' || parsed.exact)) {
          const { model } = parsed.table;
          return { source: 'markdown', grid: rectangular([model.header, ...model.rows]), markdown: parsed.table.source };
        }
      }
      if (!allowTsv || !snapshot.text.includes('\t')) return null;
      // A cell event has one target; do not run document admission
      // before trying the cell policy. A previously admitted document
      // grid can still be reused by callers inspecting both policies.
      if (target === 'document') {
        if (standalone === undefined) standalone = readStandaloneTsv(snapshot.text);
        return standalone ? { source: 'text', grid: standalone } : null;
      }
      if (standalone) return { source: 'text', grid: standalone };
      if (cellGrid === undefined) cellGrid = readStandaloneTsv(snapshot.text, true);
      return cellGrid ? { source: 'text', grid: cellGrid } : null;
    },
    scalar(trim = true) {
      if (representation.html.rich || (!snapshot.text && snapshot.html)) {
        const pieces = representation.html.pieces();
        const piece = pieces[0];
        if (pieces.length === 1 && piece?.kind === 'markdown' && piece.text &&
            !/[\r\n]/.test(piece.text) && !isBlockMarkdown(piece.text)) {
          return { source: 'html', markdown: encodeWikiLinkTableSource(piece.text) };
        }
      }
      const text = snapshot.text || representation.uriText();
      return text ? { source: 'text', markdown: externalCell(text, trim) } : null;
    },
  };
  return representation;
}
