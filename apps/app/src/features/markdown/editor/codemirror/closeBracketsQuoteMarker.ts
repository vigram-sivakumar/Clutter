import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/** Transitional quote input while the custom grammar is being retired.
 * Keep the existing single-mark gesture until the grammar is removed. */
export function singleQuoteMarkerInput(): Extension {
  return typedQuoteMark;
}

const typedQuoteMark = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== '"' || view.composing || view.compositionStarted || view.state.readOnly) {
    return false;
  }
  const { selection } = view.state;
  const main = selection.main;
  if (from !== main.from || to !== main.to || selection.ranges.some((range) => !range.empty)) {
    return false;
  }
  view.dispatch(view.state.update(view.state.replaceSelection('"'), { scrollIntoView: true, userEvent: 'input.type' }));
  return true;
});

