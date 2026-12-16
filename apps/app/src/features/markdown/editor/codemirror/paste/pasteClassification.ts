import type { EditorState } from '@codemirror/state';
import { captureClipboard } from '@shared/clipboard/clipboardSnapshot';
import { describeClipboard, traceClipboard } from '@shared/clipboard/clipboardDiagnostics';
import { representationsFromSnapshot } from './clipboardRepresentations';
import { chooseDocumentRepresentation, type RepresentationDecision } from './clipboardRepresentationPolicy';
import { type PasteContext, pasteContextAt } from './pasteContext';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { directImagePasteDestination } from '../link/url-paste/urlPasteImage';
import { matchingClipboardTextKind } from '@shared/clipboard/clipboardProvenance';

export type { AssetPasteInput, PasteStrategy, SkippedFiles } from './clipboardRepresentationPolicy';

export type PasteClassification = RepresentationDecision & { readonly context: PasteContext | null };
export interface PasteEnvironment {
  readonly state: EditorState;
  readonly canEmbed: boolean;
}

/** Root adapter: capture, decode, choose; routing executes one decision. */
export function classifyPaste(data: DataTransfer, env: PasteEnvironment): PasteClassification {
  const { state } = env;
  const clipboard = captureClipboard(data);
  const input = representationsFromSnapshot(clipboard);
  const context = pasteContextAt(state, state.selection.main.from);
  let decision = chooseDocumentRepresentation(input, {
    context, canEmbed: env.canEmbed, readOnly: state.readOnly,
    semanticSelection: inSemanticBlockMode(state), selectionRanges: state.selection.ranges.length,
  });
  // Specialise only the already admitted text representation. File,
  // HTML, grid, resource-limit and literal-source precedence stays intact.
  const text = decision.strategy === 'uriText' ? decision.text
    : decision.strategy === 'default' && decision.reason === 'native-text' &&
      !clipboard.files.length && matchingClipboardTextKind(clipboard.text) !== 'source'
      ? clipboard.text : null;
  const image = text === null ? null : directImagePasteDestination(state, text);
  if (image) decision = { ...decision, strategy: 'imageUrl', text: image, reason: 'image-url' };
  traceClipboard('root.classify', () => ({
    // Rejected oversized payloads must not be scanned by diagnostics.
    ...(decision.reason === 'resource-limit' ? {} : describeClipboard(clipboard)), strategy: decision.strategy, reason: decision.reason, context,
    readOnly: state.readOnly, selectionRanges: state.selection.ranges.length,
    selectionEmpty: state.selection.main.empty,
    rejectedGrid: decision.reason === 'invalid-grid',
    // Do not trigger a new HTML parse solely for logging.
    hasHtmlTable: decision.reason === 'resource-limit' || decision.reason === 'read-only' ? undefined : /<table(?:\s|>)/i.test(clipboard.html),
    grid: decision.table ? { source: decision.table.source, rows: decision.table.grid.length, columns: decision.table.grid[0]?.length ?? 0 } : null,
    skippedCount: decision.skipped?.names.length ?? 0,
  }));
  return { ...decision, context };
}
