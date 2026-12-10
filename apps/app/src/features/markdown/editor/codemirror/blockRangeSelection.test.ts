// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import {
  attachedBlockRangeElement, boundedBlockRange, concealedMediaSource,
  markBlockRange, ownsBlockRangeElement, readBlockRange, rootBlockRangeElements,
  syncBlockRangeSelection,
} from './blockRangeSelection';

function fixture() {
  const dom = document.createElement('div');
  dom.className = 'cm-editor';
  const contentDOM = dom.appendChild(document.createElement('div'));
  const state = EditorState.create({ doc: '0123456789', selection: { anchor: 1, head: 5 } });
  const view = { dom, contentDOM, state } as unknown as EditorView;
  const widget = (parent: HTMLElement, from = 1, to = 5) => {
    const element = parent.appendChild(document.createElement('div'));
    element.className = 'cm-media-block';
    markBlockRange(element, view, from, to);
    element.dataset.embedFrom = String(from);
    return element;
  };
  return { dom, contentDOM, view, widget };
}

describe('shared widget range evidence', () => {
  it('enumerates only marked widgets belonging to the nearest editor and synchronizes only those tints', () => {
    const { contentDOM, view, widget } = fixture();
    const root = widget(contentDOM);
    const unselected = widget(contentDOM, 6, 9);
    const nestedEditor = root.appendChild(document.createElement('div'));
    nestedEditor.className = 'cm-editor';
    const nested = widget(nestedEditor);
    root.classList.remove('cm-block-range-selected');
    unselected.classList.add('cm-block-range-selected');
    nested.classList.remove('cm-block-range-selected');
    expect(rootBlockRangeElements(view)).toEqual([root, unselected]);
    syncBlockRangeSelection(view);
    expect(root.classList.contains('cm-block-range-selected')).toBe(true);
    expect(unselected.classList.contains('cm-block-range-selected')).toBe(false);
    expect(nested.classList.contains('cm-block-range-selected')).toBe(false);
    expect(ownsBlockRangeElement(view, nested)).toBe(false);
  });

  it('resolves the nearest attached marked ancestor without falling back past a nested editor', () => {
    const { dom, contentDOM, view, widget } = fixture();
    const root = widget(contentDOM);
    const anchor = root.appendChild(document.createElement('button'));
    expect(attachedBlockRangeElement(view, anchor)).toBe(root);
    const childEditor = root.appendChild(document.createElement('div'));
    childEditor.className = 'cm-editor';
    const nested = widget(childEditor);
    expect(attachedBlockRangeElement(view, nested)).toBeNull();
    const outsideContent = widget(dom);
    expect(attachedBlockRangeElement(view, outsideContent)).toBeNull();
    expect(attachedBlockRangeElement(view, null)).toBeNull();
    expect(attachedBlockRangeElement(view, root.cloneNode(true) as HTMLElement)).toBeNull();
  });

  it('separates lightweight numeric reads from strict bounded range validation', () => {
    const { contentDOM, view, widget } = fixture();
    const root = widget(contentDOM);
    expect(readBlockRange(root)).toEqual({ from: 1, to: 5 });
    expect(boundedBlockRange(view.state, root)).toEqual({ from: 1, to: 5 });
    for (const [from, to] of [['x', '5'], ['1.5', '5'], ['-1', '5'], ['5', '5'], ['6', '5'], ['1', '11']]) {
      root.dataset.blockRangeFrom = from!;
      root.dataset.blockRangeTo = to!;
      expect(boundedBlockRange(view.state, root)).toBeNull();
      expect(concealedMediaSource(view, root)).toBeNull();
    }
  });

  it('retains media concealment admission separately from marked range ownership', () => {
    const { contentDOM, view, widget } = fixture();
    const root = widget(contentDOM);
    expect(concealedMediaSource(view, root)).toEqual({ from: 1, to: 5 });
    root.dataset.sourceRevealed = 'true';
    expect(concealedMediaSource(view, root)).toBeNull();
    expect(attachedBlockRangeElement(view, root)).toBe(root);
    delete root.dataset.sourceRevealed;
    delete root.dataset.embedFrom;
    expect(concealedMediaSource(view, root)).toBeNull();
    root.dataset.imageSourceRevealed = 'false';
    expect(concealedMediaSource(view, root)).toEqual({ from: 1, to: 5 });
    root.dataset.imageSourceRevealed = 'true';
    expect(concealedMediaSource(view, root)).toBeNull();
  });
});
