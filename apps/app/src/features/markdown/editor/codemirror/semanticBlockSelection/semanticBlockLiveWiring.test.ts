// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { history, undo, redo, undoDepth } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { inSemanticBlockMode, applySemanticSelection, selectAtomicBlock } from './semanticBlockMode';
import { semanticBlockSpan, selectedSemanticBlocks } from './semanticBlockRanges';
import { insertedEmbedEffects } from '../embed/insertedEmbedEffects';
import { embedObjectSelectionField, selectEmbedObject } from '../embed/embedObjectSelection';
import { tableDeletionSelectionField } from '../table/tableDeletionSelection';
import { tableCellEditor } from '../table-engine/tableCellEditor';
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

describe('atomic widget migration on the editable root', () => {
  it('selects an inserted standalone embed as an actual native range in its insertion transaction', () => {
    const view = mount('');
    const source = '![[missing-note]]';
    const changes = { from: 0, insert: source };
    const scratch = view.state.update({ changes }).state;
    view.dispatch({ changes, selection: { anchor: source.length },
      effects: insertedEmbedEffects(scratch, 0, source.length), userEvent: 'input.complete' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.empty).toBe(false);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(source);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(undoDepth(view.state)).toBe(1);
  });
  it('selects a rendered embed through its original widget entry point, then deletes only its reference', () => {
    const source = '![[missing-note]]';
    const view = mount(source + '\n\nUnrelated');
    selectEmbedObject(view, 0, source.length);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('\n\nUnrelated');
  });
  it('uses the shared root owner for explicit whole-table selection, without mounting a nested cell', () => {
    const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    const view = mount(table + '\n\nAfter');
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.selectBlock(0)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(table.length);
    expect(controller.nested).toBeNull();
  });
  it('does not widen a mixed inline image to the entire paragraph', () => {
    const image = '![alt](https://example.test/image.png)';
    const view = mount('Before ' + image + ' after');
    expect(selectAtomicBlock(view, 7, 7 + image.length)).toBe(false);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
  });
  it('allows disjoint standalone embeds and a fenced code block to share native selection', () => {
    const embed = '![[missing-note]]', fence = '```js\nconst x = 1\n```';
    const source = embed + '\n\nBetween\n\n' + fence;
    const view = mount(source);
    expect(selectAtomicBlock(view, 0, embed.length)).toBe(true);
    expect(selectAtomicBlock(view, source.indexOf(fence), source.length,
      { metaKey: true, ctrlKey: false, shiftKey: false })).toBe(true);
    expect(view.state.selection.ranges.length).toBe(2);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Embed', 'FencedCode']);
  });
});

describe('atomic entrypoint interaction parity', () => {
  function press(view: EditorView, key: string): boolean {
    view.focus();
    return runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor');
  }
  it('first Backspace arms the whole table, second deletes only the selected source', () => {
    const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    const doc = table + '\nAfter';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: table.length + 1 } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.field(tableDeletionSelectionField, false)).toBeNull();
    expect(press(view, 'Delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('\nAfter');
  });
  it('retains the single-transaction empty line removal and embed selection', () => {
    const embed = '![[missing-note]]';
    const view = mount(embed + '\n');
    view.dispatch({ selection: { anchor: embed.length + 1 } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe(embed);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(press(view, 'Enter')).toBe(true);
    expect(view.state.doc.toString()).toBe(embed + '\n');
    expect(view.state.selection.main.head).toBe(embed.length + 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });
  it('selects a newly pasted table at document scope rather than selecting its cells', () => {
    const view = mount('');
    const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    view.dispatch({ changes: { from: 0, insert: table }, selection: { anchor: table.length }, userEvent: 'input.paste' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
  });
});
