// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { history, undo, redo, undoDepth } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { inSemanticBlockMode, applySemanticSelection } from './semanticBlockMode';
import { semanticBlockSpan } from './semanticBlockRanges';
import { runSemanticBlockOperation } from './semanticBlockOperations';

const required: Omit<BuildEditorExtensionsOptions, 'readOnly' | 'hostPageId'> = {
  resolveWikiLink: () => undefined, resolveEmbedImage: () => undefined,
  resolveEmbedPdf: () => undefined, onImageClick: () => undefined,
  onOpenImageMenu: () => undefined, onPdfEmbedClick: () => undefined,
  onOpenPdfMenu: () => undefined, resolveImageSrc: () => undefined,
  resolveTag: () => undefined, resolveDate: () => undefined,
};
const views: EditorView[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); });
function mount(doc: string, readOnly = false, admit = true) {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc, extensions: [history(), EditorState.allowMultipleSelections.of(true),
        buildEditorExtensions({ ...required, readOnly, hostPageId: 'semantic-test' })],
    }),
    dispatchTransactions(transactions, view) {
      if (admit || !transactions.some(tr => tr.docChanged)) view.update(transactions);
    },
  });
  views.push(view);
  return view;
}
describe('semantic block selection production wiring', () => {
  it('installs one selection-only lane for editable root, none for read-only', () => {
    const root = mount('One\n\nTwo');
    const readonly = mount('One', true);
    expect(root.dom.querySelectorAll(':scope > .cm-semantic-selection-lane')).toHaveLength(1);
    expect(readonly.dom.querySelector('.cm-semantic-selection-lane')).toBeNull();
    expect(readonly.dom.querySelector('[data-semantic-block-selection]')).toBeNull();
    expect(inSemanticBlockMode(readonly.state)).toBe(false);
  });
  it('uses one root history event and restores selected source on undo', () => {
    const view = mount('One\n\nTwo\n\nThree');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 6, 6))).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\n\n\nThree');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\n\n\nThree');
  });
  it('retains state, selection and history when host admission refuses a block mutation', () => {
    const view = mount('One\n\nTwo', false, false);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 1, 1))).toBe(true);
    const before = view.state;
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('rejects native typing over semantic ranges and unsafe pasted fences', () => {
    const view = mount('One\n\nTwo\n\nThree');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 6, 6))).toBe(true);
    view.dispatch({ changes: { from: 5, to: 8, insert: 'x' }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    view.dispatch({ changes: { from: 5, to: 8, insert: '```js' }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    view.dispatch({ changes: { from: 5, to: 8, insert: 'Safe' }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe('One\n\nSafe\n\nThree');
  });
});
