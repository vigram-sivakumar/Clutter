import type { ClipboardGrid, ClipboardRepresentations } from './clipboardRepresentations';
import { TableEngineError } from '../table/engine/tableModel';
import type { HtmlPiece } from './htmlToMarkdown';
import type { PasteContext } from './pasteContext';
import { matchingClipboardTextKind } from '@shared/clipboard/clipboardProvenance';
import { clipboardWithinLimits, hasUnsupportedOnlyRepresentation, ClipboardResourceError } from '@shared/clipboard/clipboardLimits';

const SUPPORTED_TYPE = /^(?:image\/(?:png|jpeg|gif|webp|svg\+xml)|application\/pdf)$/i;

export type PasteStrategy = 'tableCreate' | 'files' | 'richHtml' | 'uriText' | 'imageUrl' | 'empty' | 'default';
export interface SkippedFiles {
  readonly names: readonly string[];
  readonly reason: 'unsupported' | 'target';
}
export type AssetPasteInput =
  | { readonly strategy: 'files'; readonly files: readonly File[]; readonly text: string }
  | { readonly strategy: 'richHtml'; readonly pieces: readonly HtmlPiece[]; readonly files?: readonly File[] };
type PasteDecision = AssetPasteInput | { readonly strategy: 'uriText' | 'imageUrl'; readonly text: string } | { readonly strategy: 'tableCreate' | 'empty' | 'default' };

export type RepresentationReason =
  | 'read-only' | 'invalid-grid' | 'internal-grid' | 'html-grid' | 'text-grid'
  | 'files' | 'mixed-html-files' | 'markdown-source' | 'structured-html' | 'html-only-text'
  | 'native-text' | 'uri-list' | 'image-url' | 'empty' | 'selection-blocked' | 'resource-limit' | 'unsupported-format';
export type RepresentationDecision = PasteDecision & {
  readonly table: ClipboardGrid | null;
  readonly skipped: SkippedFiles | null;
  readonly reason: RepresentationReason;
};
export interface DocumentClipboardPolicy {
  readonly context: PasteContext | null;
  readonly canEmbed: boolean;
  readonly readOnly: boolean;
  readonly semanticSelection?: boolean;
  readonly selectionRanges?: number;
}

/** MIME arbitration is a pure policy, not a DOM handler or writer.
 * Decode once and choose one admissible strategy. Preserve the accepted
 * file/preview precedence and native text fallback. */
export function chooseDocumentRepresentation(input: ClipboardRepresentations,
  policy: DocumentClipboardPolicy): RepresentationDecision {
  if (policy.readOnly) return { strategy: 'default', reason: 'read-only', table: null, skipped: null };
  if (!clipboardWithinLimits(input.snapshot)) return { strategy: 'empty', reason: 'resource-limit', table: null, skipped: null };
  if (hasUnsupportedOnlyRepresentation(input.snapshot)) return { strategy: 'empty', reason: 'unsupported-format', table: null, skipped: null };
  try { return chooseAdmittedDocument(input, policy); }
  catch (error) {
    if (!(error instanceof ClipboardResourceError)) throw error;
    return { strategy: 'empty', reason: 'resource-limit', table: null, skipped: null };
  }
}

function chooseAdmittedDocument(input: ClipboardRepresentations,
  policy: DocumentClipboardPolicy): RepresentationDecision {
  const { context, canEmbed } = policy;
  const { snapshot } = input;
  let table: ClipboardGrid | null = null;
  const result = (decision: PasteDecision, reason: RepresentationReason, skipped: SkippedFiles | null = null): RepresentationDecision => {
    // Native paste already handles multiple text ranges. Custom
    // insertions must not silently replace only the main range.
    const multiple = (policy.selectionRanges ?? 1) > 1;
    const needsAssets = decision.strategy === 'files' ||
      (decision.strategy === 'richHtml' && (!!decision.files?.length || decision.pieces.some(piece => piece.kind !== 'markdown')));
    const blocked = needsAssets
      ? multiple || policy.semanticSelection === true
      : (decision.strategy === 'tableCreate' || decision.strategy === 'uriText' ||
        (decision.strategy === 'richHtml' && policy.semanticSelection !== true)) && multiple;
    return blocked
      ? { strategy: 'empty', reason: 'selection-blocked', table, skipped: null }
      : { ...decision, reason, table, skipped: canEmbed && snapshot.files.length ? skipped : null };
  };
  // A known source-text-only copy should not become a spreadsheet
  // merely because its literal text contains tabs. This is bounded
  // same-session compatibility, not authenticated provenance. Never
  // override a real alternate representation or a file.
  const knownSource = !snapshot.html && !snapshot.internalTable && !snapshot.files.length &&
    !snapshot.uriList && matchingClipboardTextKind(snapshot.text) === 'source';
  if (knownSource && context !== null) return result({ strategy: 'default' }, 'native-text');

  const files = snapshot.files;
  const supported = files.filter(file => SUPPORTED_TYPE.test(file.type));
  const unsupported = files.filter(file => !SUPPORTED_TYPE.test(file.type));
  const names = (list: readonly File[]) => list.map(file => file.name || 'file');
  const unsupportedNotice = unsupported.length ? { names: names(unsupported), reason: 'unsupported' as const } : null;

  try { table = input.grid('document', !knownSource, context === null); }
  catch (error) {
    if (!(error instanceof TableEngineError)) throw error;
    if (context === null) return result({ strategy: 'empty' }, 'invalid-grid', { names: names(files), reason: 'target' });
  }
  // An exact internal or standalone HTML grid needs no alternate
  // representation analysis.
  if (table && context === null && table.source !== 'text') {
    return result({ strategy: 'tableCreate' }, table.source === 'internal' ? 'internal-grid' :
      table.source === 'markdown' ? 'markdown-source' : 'html-grid',
      supported.length ? { names: names(files), reason: 'target' } : unsupportedNotice);
  }
  if (knownSource) return result({ strategy: 'default' }, 'native-text');
  const html = input.html;
  const htmlContextAllowed = context !== 'code' && !(html.hasTable && (context === 'list' || context === 'quote'));
  const nativeTextAvailable = snapshot.text !== '';
  // Conversion of text is independent of the ability to store assets.
  // An image-bearing HTML representation still requires the existing
  // asset adapter (or falls back to the available native text).
  const richPieces = htmlContextAllowed && (html.rich || (!nativeTextAvailable && snapshot.html))
    ? html.pieces() : [];
  const htmlAllowed = richPieces.length > 0 &&
    (canEmbed || richPieces.every(piece => piece.kind === 'markdown'));
  const flattenedHtml = table?.source === 'text' && htmlAllowed && html.hasIndependentStructure;
  if (table && context === null && !flattenedHtml) {
    return result({ strategy: 'tableCreate' }, 'text-grid',
      supported.length ? { names: names(files), reason: 'target' } : unsupportedNotice);
  }
  if (canEmbed && supported.length) {
    // HTML and plain text are alternatives, not two captions. Preserve
    // the admitted HTML sequence and let the asset resolver reconcile
    // exact duplicate image bytes across the file and HTML flavors.
    // Standalone grids and literal/restricted contexts retain priority.
    if (htmlAllowed && !(context === null && !html.hasIndependentStructure && input.markdownTable())) {
      return result({ strategy: 'richHtml', pieces: richPieces, files: supported }, 'mixed-html-files', unsupportedNotice);
    }
    return result({ strategy: 'files', files: supported, text: snapshot.text || input.uriText() || '' }, 'files', unsupportedNotice);
  }
  if (context === null && snapshot.html && !html.hasIndependentStructure && input.markdownTable()) {
    return result({ strategy: 'default' }, 'markdown-source', unsupportedNotice);
  }
  if (htmlAllowed) {
    return result({ strategy: 'richHtml', pieces: richPieces },
      html.rich ? 'structured-html' : 'html-only-text', unsupportedNotice);
  }
  if (nativeTextAvailable) return result({ strategy: 'default' }, 'native-text', unsupportedNotice);
  if (snapshot.uriList) {
    const text = input.uriText();
    return text ? result({ strategy: 'uriText', text }, 'uri-list', unsupportedNotice)
      : result({ strategy: 'empty' }, 'unsupported-format', unsupportedNotice);
  }
  return result({ strategy: 'empty' }, 'empty', unsupportedNotice);
}


/** Table targets share admission, but execute through the existing
 * cell transaction owner. A one-cell representation at a caret is text;
 * a caret-free selection replaces cells. A denied/empty payload never
 * falls through to the root. */
export type CellClipboardDecision =
  | { readonly kind: 'empty'; readonly reason: 'read-only' | 'empty' | 'resource-limit' | 'unsupported-format' | 'invalid-grid' }
  | { readonly kind: 'text'; readonly markdown: string }
  | { readonly kind: 'grid'; readonly grid: string[][]; readonly wholeTable?: true };

export function chooseCellRepresentation(input: ClipboardRepresentations,
  target: { readonly editing: boolean; readonly readOnly: boolean }): CellClipboardDecision {
  if (target.readOnly) return { kind: 'empty', reason: 'read-only' };
  if (!clipboardWithinLimits(input.snapshot)) return { kind: 'empty', reason: 'resource-limit' };
  if (hasUnsupportedOnlyRepresentation(input.snapshot)) return { kind: 'empty', reason: 'unsupported-format' };
  try { return chooseAdmittedCell(input, target); }
  catch (error) {
    if (error instanceof ClipboardResourceError) return { kind: 'empty', reason: 'resource-limit' };
    if (error instanceof TableEngineError) return { kind: 'empty', reason: 'invalid-grid' };
    throw error;
  }
}

function chooseAdmittedCell(input: ClipboardRepresentations,
  target: { readonly editing: boolean }): CellClipboardDecision {
  const { snapshot } = input;
  // Source-only same-session copy is a scalar even if the copied
  // text contains tabs and newlines. Actual grid flavors still win.
  const knownSource = !snapshot.html && !snapshot.internalTable && !snapshot.files.length &&
    !snapshot.uriList && matchingClipboardTextKind(snapshot.text) === 'source';
  const decoded = input.grid('cell', !knownSource);
  const grid = decoded?.grid;
  if (grid && (!target.editing || decoded?.source === 'markdown' || grid.length > 1 || (grid[0]?.length ?? 0) > 1)) {
    // A one-cell whole table is still a structural replacement. The
    // existing one-cell range/HTML scalar policy remains unchanged.
    return decoded?.source === 'markdown' && grid.length === 1 && grid[0]!.length === 1
      ? { kind: 'grid', grid, wholeTable: true } : { kind: 'grid', grid };
  }
  const markdown = grid ? grid[0]![0]! : input.scalar(!target.editing)?.markdown;
  if (markdown === undefined || (target.editing && markdown === '')) return { kind: 'empty', reason: snapshot.uriList && !snapshot.text ? 'unsupported-format' : 'empty' };
  return target.editing ? { kind: 'text', markdown } : { kind: 'grid', grid: [[markdown]] };
}
