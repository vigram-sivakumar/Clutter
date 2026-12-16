import { EditorView } from '@codemirror/view';
import type { EditorState, Extension, Transaction } from '@codemirror/state';
import { writeClipboardEventText } from '@shared/clipboard/clipboardEventWrite';
import { traceClipboard } from '@shared/clipboard/clipboardDiagnostics';
import { dispatchClipboardTransaction } from './clipboardTransaction';

type Serialize = (text: string, state: EditorState) => string | null;

/** CM6's default cut currently dispatches deletion before setData.
 * Own only explicit text selections where a synchronous event write
 * is possible. Keep native copy, drag, linewise copy/cut and paste
 * (including CM6's private lastLinewiseCopy convention) otherwise.
 * Both root and nested cell use their existing source serializer and
 * filtered transaction dispatch; never add a key binding or history. */
export function selectedTextCut(serialize: Serialize,
  planSelection?: (state: EditorState) => Transaction | null | undefined): Extension {
  return EditorView.domEventHandlers({
    cut(event, view) {
      if (event.defaultPrevented || view.composing || !view.hasFocus ||
          !(event.target instanceof Element) ||
          event.target.closest('.cm-editor') !== view.dom) return false;
      const state = view.state;
      const ranges = state.selection.ranges.filter(range => !range.empty);
      const planned = planSelection?.(state);
      if (!ranges.length && planned === undefined) return false;
      // A DOM selection spanning editors is not ours to cut.
      const dom = view.dom.ownerDocument.getSelection();
      if (dom?.anchorNode && dom.focusNode &&
          (!view.contentDOM.contains(dom.anchorNode) || !view.contentDOM.contains(dom.focusNode))) return false;
      event.preventDefault();
      if (state.readOnly || !state.facet(EditorView.editable) || !event.clipboardData) {
        traceClipboard('editor.selected-cut', () => ({ outcome: 'unavailable' }));
        return true;
      }
      const text = serialize(ranges.map(range => state.sliceDoc(range.from, range.to)).join(state.lineBreak), state);
      // Structural and cell transport filters run before the write.
      const tr = planned === undefined ? state.update({ changes: ranges.map(range => ({ from: range.from, to: range.to })),
        userEvent: 'delete.cut', scrollIntoView: true }) : planned;
      if (!tr?.docChanged || !text) {
        traceClipboard('editor.selected-cut', () => ({ outcome: 'plan-refused' }));
        return true;
      }
      if (!writeClipboardEventText(event.clipboardData, text, 'source')) {
        traceClipboard('editor.selected-cut', () => ({ outcome: 'write-refused' }));
        return true;
      }
      const accepted = dispatchClipboardTransaction(view, tr);
      traceClipboard('editor.selected-cut', () => ({ outcome: accepted ? 'accepted' : 'host-refused' }));
      return true;
    },
  });
}
