import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tableCellEditor } from '../table/engine/tableCellEditor';
import { embedPasted, type PasteAssets } from './assetPaste';
import { reportClipboardRejection } from './clipboardFeedback';
import { classifyPaste } from './pasteClassification';
import { insertRichMarkdown, insertRootPaste, planTextStructuralPaste } from './rootPasteTransaction';
import { traceClipboard } from '@shared/clipboard/clipboardDiagnostics';
import { assetPasteLifetime } from './assetPasteLifetime';
import { normalizeRootClipboardInput } from './externalPaste';
import { dispatchClipboardTransaction } from './clipboardTransaction';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';

/** The root document owns ordinary paste. Table cell and range events
 * are consumed by the engine's projection before they reach this handler.
 * No fallback table writer or second clipboard classification.
 */
export function pasteRouting(getPasteAssets: () => PasteAssets | undefined): Extension {
  return [assetPasteLifetime, EditorView.domEventHandlers({
    paste(event, view) {
      // A selectable read-only root still owns clipboard focus, but may
      // not start a paste or asynchronous asset import.
      if (view.state.readOnly) {
        traceClipboard('root.route', () => ({ outcome: 'read-only' }));
        event.preventDefault(); return true;
      }
      const data = event.clipboardData;
      if (!data || event.defaultPrevented) return false;
      const assets = getPasteAssets();
      const result = classifyPaste(data, { state: view.state, canEmbed: assets !== undefined });
      // Target admission is part of the representation decision, not
      // a second strategy decision at the DOM adapter.
      if (result.reason === 'selection-blocked') {
        event.preventDefault();
        assets?.onSelectionBlocked?.();
        traceClipboard('root.route', () => ({ strategy: result.strategy, outcome: 'selection-blocked' }));
        return true;
      }
      if (result.skipped) assets?.onSkipped?.(result.skipped.names, result.skipped.reason);
      let handled = false;
      switch (result.strategy) {
        case 'tableCreate':
          if (result.table) {
            const controller = view.plugin(tableCellEditor);
            const accepted = (result.table.markdown !== undefined
              ? controller?.pasteNewTable(result.table.grid, result.table.markdown)
              : controller?.pasteNewTable(result.table.grid)) === true;
            traceClipboard('root.tableCreate', () => ({ accepted }));
            if (!accepted) assets?.onSelectionBlocked?.();
          }
          // A declined table transaction must never fall through to a
          // different source writer.
          handled = true;
          break;
        case 'richHtml':
          if (!result.files?.length && result.pieces.every(piece => piece.kind === 'markdown')) {
            const accepted = insertRichMarkdown(view, result.pieces);
            traceClipboard('root.richInsert', () => ({ accepted }));
            if (!accepted) assets?.onSelectionBlocked?.();
            handled = true;
            break;
          }
          // Image-bearing HTML and actual files keep the async adapter.
          // After custom admission, refusal must not trigger native paste.
          handled = true;
          if (!embedPasted(view, assets, result)) assets?.onSelectionBlocked?.();
          break;
        case 'imageUrl':
        case 'uriText': {
          const { from, to } = view.state.selection.main;
          const image = result.strategy === 'imageUrl' ? '![](' + result.text + ')' : undefined;
          const accepted = insertRootPaste(view, {
            at: { from, to }, insert: image ?? result.text, block: false,
            ...(image ? { insertedMedia: new Set([image]) } : {}),
          });
          if (!accepted) assets?.onSelectionBlocked?.();
          handled = true;
          break;
        }
        case 'files':
          handled = true;
          if (!embedPasted(view, assets, result)) assets?.onSelectionBlocked?.();
          break;
        case 'empty':
          if (result.reason === 'resource-limit' || result.reason === 'unsupported-format' || result.reason === 'invalid-grid') {
            reportClipboardRejection(assets, result.reason);
          }
          handled = true;
          break;
        case 'default': {
          // The representation policy has already admitted native
          // text. Semantic replacement and exact structural text
          // destinations use the root plan; ordinary text stays native.
          if (result.reason !== 'native-text' || view.composing) break;
          const { from, to } = view.state.selection.main;
          if (!inSemanticBlockMode(view.state) && !view.state.doc.lineAt(from).text.trim()) break;
          const proposal = planTextStructuralPaste(view.state, { from, to },
            () => normalizeRootClipboardInput(data.getData('text/plain'), view.state));
          if (proposal === undefined) break;
          const accepted = !!proposal && dispatchClipboardTransaction(view, proposal);
          if (!accepted) assets?.onSelectionBlocked?.();
          traceClipboard('root.structuralTextPaste', () => ({ accepted }));
          handled = true;
          break;
        }
      }
      if (handled) event.preventDefault();
      traceClipboard('root.route', () => ({ strategy: result.strategy, outcome: handled ? 'consumed' : 'native-fallback' }));
      return handled;
    },
  })];
}
