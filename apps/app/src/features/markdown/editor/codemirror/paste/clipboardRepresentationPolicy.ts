import type { ClipboardGrid, ClipboardRepresentations } from './clipboardRepresentations';
import { TableEngineError } from '../table-engine/tableModel';
import type { HtmlPiece } from './htmlToMarkdown';
import type { PasteContext } from './pasteContext';

const SUPPORTED_TYPE = /^(?:image\/(?:png|jpeg|gif|webp|svg\+xml)|application\/pdf)$/i;

export type PasteStrategy = 'tableCreate' | 'files' | 'richHtml' | 'empty' | 'default';
export interface SkippedFiles {
  readonly names: readonly string[];
  readonly reason: 'unsupported' | 'target';
}
export type AssetPasteInput =
  | { readonly strategy: 'files'; readonly files: readonly File[]; readonly text: string }
  | { readonly strategy: 'richHtml'; readonly pieces: readonly HtmlPiece[] };
type PasteDecision = AssetPasteInput | { readonly strategy: 'tableCreate' | 'empty' | 'default' };

export type RepresentationReason =
  | 'read-only' | 'invalid-grid' | 'internal-grid' | 'html-grid' | 'text-grid'
  | 'files' | 'markdown-source' | 'structured-html' | 'html-only-text'
  | 'native-text' | 'empty';
export type RepresentationDecision = PasteDecision & {
  readonly table: ClipboardGrid | null;
  readonly skipped: SkippedFiles | null;
  readonly reason: RepresentationReason;
};
export interface DocumentClipboardPolicy {
  readonly context: PasteContext | null;
  readonly canEmbed: boolean;
  readonly readOnly: boolean;
}

/** MIME arbitration is a pure policy, not a DOM handler or writer.
 * Decode once and choose one admissible strategy. Preserve the accepted
 * file/preview precedence and native text fallback. */
export function chooseDocumentRepresentation(input: ClipboardRepresentations,
  policy: DocumentClipboardPolicy): RepresentationDecision {
  const { context, canEmbed, readOnly } = policy;
  const { snapshot } = input;
  let table: ClipboardGrid | null = null;
  const result = (decision: PasteDecision, reason: RepresentationReason, skipped: SkippedFiles | null = null): RepresentationDecision =>
    ({ ...decision, reason, table, skipped: canEmbed && snapshot.files.length ? skipped : null });
  if (readOnly) return result({ strategy: 'default' }, 'read-only');

  const files = snapshot.files;
  const supported = files.filter(file => SUPPORTED_TYPE.test(file.type));
  const unsupported = files.filter(file => !SUPPORTED_TYPE.test(file.type));
  const names = (list: readonly File[]) => list.map(file => file.name || 'file');
  const unsupportedNotice = unsupported.length ? { names: names(unsupported), reason: 'unsupported' as const } : null;

  try { table = input.grid('document'); }
  catch (error) {
    if (!(error instanceof TableEngineError)) throw error;
    if (context === null) return result({ strategy: 'empty' }, 'invalid-grid', { names: names(files), reason: 'target' });
  }
  // An exact internal or standalone HTML grid needs no alternate
  // representation analysis.
  if (table && context === null && table.source !== 'text') {
    return result({ strategy: 'tableCreate' }, table.source === 'internal' ? 'internal-grid' : 'html-grid',
      supported.length ? { names: names(files), reason: 'target' } : unsupportedNotice);
  }
  const html = input.html;
  const htmlAllowed = canEmbed && context !== 'code' && !(html.hasTable && (context === 'list' || context === 'quote'));
  const flattenedHtml = table?.source === 'text' && htmlAllowed && html.hasIndependentStructure;
  if (table && context === null && !flattenedHtml) {
    return result({ strategy: 'tableCreate' }, 'text-grid',
      supported.length ? { names: names(files), reason: 'target' } : unsupportedNotice);
  }
  if (canEmbed && supported.length) {
    return result({ strategy: 'files', files: supported, text: snapshot.text }, 'files', unsupportedNotice);
  }
  if (context === null && snapshot.html && !html.hasIndependentStructure && input.markdownTable()) {
    return result({ strategy: 'default' }, 'markdown-source', unsupportedNotice);
  }
  const nativeTextAvailable = snapshot.text !== '' || snapshot.uriList !== '';
  if (htmlAllowed && (html.rich || (!nativeTextAvailable && snapshot.html))) {
    const pieces = html.pieces();
    if (pieces.length) return result({ strategy: 'richHtml', pieces },
      html.rich ? 'structured-html' : 'html-only-text', unsupportedNotice);
  }
  return nativeTextAvailable
    ? result({ strategy: 'default' }, 'native-text', unsupportedNotice)
    : result({ strategy: 'empty' }, 'empty', unsupportedNotice);
}
