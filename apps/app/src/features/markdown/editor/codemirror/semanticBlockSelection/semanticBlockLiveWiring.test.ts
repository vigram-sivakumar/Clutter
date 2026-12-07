// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { history, undo, redo, undoDepth } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { BlockType, EditorView, runScopeHandlers } from '@codemirror/view';
import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { inSemanticBlockMode, applySemanticSelection, selectAtomicBlock } from './semanticBlockMode';
import { canPaintSemanticBlocks } from './semanticBlockPaint';
import { blockSelectionForSweep } from './semanticBlockMouseSelection';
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
const fixtures: HTMLElement[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); for (const fixture of fixtures.splice(0)) fixture.remove(); vi.restoreAllMocks(); });
function mount(doc: string, readOnly = false, admit = true, parent: HTMLElement = document.body) {
  const view = new EditorView({
    parent,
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
  it('installs semantic mode only on editable root without an artificial lane', () => {
    const root = mount('One\n\nTwo');
    const readonly = mount('One', true);
    expect(root.dom.dataset.semanticBlockSelection).toBe('inactive');
    expect(root.dom.querySelector('.cm-semantic-selection-lane')).toBeNull();
    expect(readonly.dom.querySelector('.cm-semantic-selection-lane')).toBeNull();
    expect(readonly.dom.dataset.semanticBlockSelection).toBeUndefined();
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

describe('empty page drag ownership', () => {
  function pageFixture() {
    const page = document.createElement('div');
    page.className = 'page__content';
    const body = document.createElement('main');
    body.className = 'page__body';
    const host = document.createElement('div');
    host.className = 'markdown__editor';
    page.append(body); body.append(host);
    document.body.append(page); fixtures.push(page);
    const view = mount('One\n\nTwo\n\nThree', false, true, host);
    // jsdom has no layout. Stub only the public CM6 geometry at this
    // boundary; gesture handling and all selection transactions are real.
    vi.spyOn(view, 'documentTop', 'get').mockReturnValue(100);
    const source = [{ from: 0, to: 3, top: 0 }, { from: 4, to: 4, top: 20 },
      { from: 5, to: 8, top: 40 }, { from: 9, to: 9, top: 60 }, { from: 10, to: 15, top: 80 }];
    const block = (i: number) => ({ ...source[i], bottom: source[i].top + 20, height: 20,
      length: source[i].to - source[i].from, type: BlockType.Text }) as ReturnType<EditorView['lineBlockAt']>;
    vi.spyOn(view, 'lineBlockAt').mockImplementation(pos => block(Math.max(0,
      source.findIndex(item => pos >= item.from && pos <= item.to))));
    vi.spyOn(view, 'lineBlockAtHeight').mockImplementation(y =>
      block(Math.max(0, Math.min(source.length - 1, Math.floor(y / 20)))));
    return { view, body };
  }
  const mouse = (target: EventTarget, type: string, x: number, y: number, buttons: number) =>
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0,
      buttons, clientX: x, clientY: y, detail: 1 }));

  it('captures either body gutter, selects whole blocks, never writes or adds history', () => {
    const { view, body } = pageFixture();
    expect(mouse(body, 'mousedown', 900, 105, 1)).toBe(false);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    mouse(document, 'mousemove', 900, 150, 1);
    mouse(document, 'mouseup', 900, 150, 0);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['One', 'Two']);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(undoDepth(view.state)).toBe(0);
    mouse(body, 'mousedown', 10, 185, 1);
    mouse(document, 'mousemove', 10, 105, 1);
    mouse(document, 'mouseup', 10, 105, 0);
    expect(view.state.selection.main.anchor).toBe(15);
    expect(view.state.selection.main.head).toBe(0);
  });

  it('shows a transient marquee only while dragging, and preserves the selected blocks on release', () => {
    const { view, body } = pageFixture();
    const marquee = () => document.querySelector<HTMLElement>('.cm-semantic-block-marquee');
    mouse(body, 'mousedown', 900, 105, 1);
    expect(marquee()).toBeNull();
    mouse(document, 'mousemove', 700, 150, 1);
    expect(marquee()?.getAttribute('aria-hidden')).toBe('true');
    expect(marquee()?.style.left).toBe('700px');
    expect(marquee()?.style.top).toBe('105px');
    expect(marquee()?.style.width).toBe('200px');
    expect(marquee()?.style.height).toBe('45px');
    mouse(document, 'mouseup', 700, 150, 0);
    expect(marquee()).toBeNull();
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('removes the marquee on window blur and on editor destruction', () => {
    const { view, body } = pageFixture();
    const marquee = () => document.querySelector('.cm-semantic-block-marquee');
    mouse(body, 'mousedown', 900, 105, 1);
    mouse(document, 'mousemove', 700, 150, 1);
    expect(marquee()).not.toBeNull();
    window.dispatchEvent(new Event('blur'));
    expect(marquee()).toBeNull();
    mouse(body, 'mousedown', 900, 105, 1);
    mouse(document, 'mousemove', 700, 150, 1);
    expect(marquee()).not.toBeNull();
    views.splice(views.indexOf(view), 1);
    view.destroy();
    expect(marquee()).toBeNull();
  });

  it('does not select a phantom block when dragging only below the document', () => {
    const { view, body } = pageFixture();
    expect(blockSelectionForSweep(view, 120, 160)).toBeNull();
    mouse(body, 'mousedown', 900, 220, 1);
    mouse(document, 'mousemove', 900, 260, 1);
    mouse(document, 'mouseup', 900, 260, 0);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
  });

  it('can drag from below the document back across its last two blocks', () => {
    const { view, body } = pageFixture();
    mouse(body, 'mousedown', 900, 220, 1);
    mouse(document, 'mousemove', 900, 145, 1);
    mouse(document, 'mouseup', 900, 145, 0);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Two', 'Three']);
    expect(view.state.selection.main.anchor).toBe(15);
    expect(view.state.selection.main.head).toBe(5);
  });

  it('does not capture unrelated controls on the page', () => {
    const { view, body } = pageFixture();
    const button = document.createElement('button');
    body.append(button);
    expect(mouse(button, 'mousedown', 900, 105, 1)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });
});

describe('semantic selection paint across media', () => {
  it('keeps rounded block paint on a selected task followed by standalone media', () => {
    const task = '- [ ] Finish the auto update [[Test]]';
    const source = 'First\n\n' + task + '\n![[Features]]\n![[Test]]';
    const view = mount(source);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, source.indexOf(task)))).toBe(true);
    expect(view.state.selection.main.to).toBe(source.indexOf(task) + task.length);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, source.length - 1))).toBe(true);
    expect(canPaintSemanticBlocks(view.state)).toBe(true);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
  });

  it('does not fall back to native text paint for an intentionally selected containing block', () => {
    const view = mount('Before\n\n- Parent\n  ![[Nested]]\n  - Child');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, view.state.doc.length - 1))).toBe(true);
    expect(canPaintSemanticBlocks(view.state)).toBe(true);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    view.dispatch({ selection: { anchor: 1, head: 4 }, userEvent: 'select.pointer' });
    expect(view.dom.dataset.semanticBlockPaint).toBe('native');
  });
});
