import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { pasteContextAt } from './pasteContext';
import { describeClipboardText, traceClipboard } from '@shared/helpers/clipboardDiagnostics';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { preservesClipboardText, recordClipboardText } from '@shared/helpers/clipboardProvenance';
import { selectedTextCut } from './selectedTextCut';
import type { EditorState } from '@codemirror/state';

import { normalizeExternalPaste } from './clipboardMarkdown';

/** Pure source serializer shared by the native output filter and the
 * selected cut adapter. Disjoint semantic runs stay independently
 * parseable, and adjacent blocks retain exact source. */
function serializeRootClipboardText(text: string, state: EditorState): string {
  return inSemanticBlockMode(state) && state.selection.ranges.length > 1
    ? state.selection.ranges.map(range => state.sliceDoc(range.from, range.to)).join('\n\n')
    : text;
}

export function externalPasteNormalization(): Extension {
  return [
    selectedTextCut(serializeRootClipboardText),
    // Observers identify actual clipboard events without consuming
    // native copy/cut/drag. A filter call alone cannot prove a write.
    EditorView.domEventObservers({
      copy(_event, view) {
        traceClipboard('editor.native-copy', () => ({ ranges: view.state.selection.ranges.length,
          linewise: view.state.selection.ranges.every(range => range.empty) }));
      },
      dragstart(_event, view) {
        traceClipboard('editor.native-drag', () => ({ ranges: view.state.selection.ranges.length }));
      },
    }),
    EditorView.clipboardOutputFilter.of((text, state) => {
      const output = serializeRootClipboardText(text, state);
      recordClipboardText(output, 'source');
      traceClipboard('editor.output-filter', () => ({ output: describeClipboardText(output),
        semantic: inSemanticBlockMode(state), ranges: state.selection.ranges.length }));
      return output;
    }),
    EditorView.clipboardInputFilter.of((text, state) => {
      // Preserve the existing literal and internal-equality paths.
      const literal = !inSemanticBlockMode(state) && pasteContextAt(state, state.selection.main.from) === 'code';
      const matchesLastCopy = preservesClipboardText(text);
      const output = literal || matchesLastCopy ? text : normalizeExternalPaste(text, {
        recognizeTextGrids: pasteContextAt(state, state.selection.main.from) === null && !inSemanticBlockMode(state),
      });
      traceClipboard('editor.input-filter', () => ({ literal, matchesLastCopy,
        input: describeClipboardText(text), output: describeClipboardText(output), changed: text !== output }));
      return output;
    }),
  ];
}
