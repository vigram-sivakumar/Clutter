import type { Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/** A host can refuse even a valid CM6 transaction. A consumed event is
 * not evidence of acceptance. Do not bypass the host or retry a writer. */
export function dispatchClipboardTransaction(view: EditorView, tr: Transaction): boolean {
  if (view.state !== tr.startState || view.state.readOnly || !view.state.facet(EditorView.editable)) return false;
  view.dispatch(tr);
  return view.state !== tr.startState && view.state.doc.eq(tr.newDoc);
}
