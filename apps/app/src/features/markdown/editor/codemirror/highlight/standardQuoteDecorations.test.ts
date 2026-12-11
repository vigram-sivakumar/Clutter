// @vitest-environment jsdom

// CodeMirror reads the platform once, at load, to decide what `Mod` is.
vi.hoisted(() => {
  Object.defineProperty(window.navigator, 'platform', { value: 'MacIntel', configurable: true });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';

import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { createEditorView } from '../createEditorView';
import { resolveLineIndentContext } from '../indent/markdownIndentContext';

const REQUIRED: Omit<BuildEditorExtensionsOptions, 'readOnly' | 'hostPageId'> = {
  resolveWikiLink: () => undefined,
  resolveEmbedImage: () => undefined,
  resolveEmbedPdf: () => undefined,
  onImageClick: () => undefined,
  onOpenImageMenu: () => undefined,
  onPdfEmbedClick: () => undefined,
  onOpenPdfMenu: () => undefined,
  resolveImageSrc: () => undefined,
  resolveTag: () => undefined,
  resolveDate: () => undefined,
};

const mounted: EditorView[] = [];
afterEach(() => {
  mounted.splice(0).forEach((view) => view.destroy());
  document.body.innerHTML = '';
});

function mount(doc: string): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = createEditorView({
    doc,
    parent,
    extensions: buildEditorExtensions({ ...REQUIRED, readOnly: false, hostPageId: 'test-page' }),
  });
  mounted.push(view);
  ensureSyntaxTree(view.state, doc.length, 5000);
  view.dispatch({});
  return view;
}

const lines = (view: EditorView) => Array.from(view.contentDOM.querySelectorAll('.cm-line')) as HTMLElement[];
const quoteLines = (view: EditorView) => lines(view).filter((line) => line.classList.contains('cm-quote-line'));
const depthOf = (line: HTMLElement) => line.style.getPropertyValue('--quote-depth');
const separators = (view: EditorView) =>
  Array.from(view.contentDOM.querySelectorAll('.cm-block-separator')).map((el) => parseInt((el as HTMLElement).style.height, 10));

/** `.cm-content`'s children as a string: Q = quote line, L = other line, S = separator widget. */
function sequence(view: EditorView): string {
  return [...view.contentDOM.children]
    .map((child) => (child.classList.contains('cm-block-separator') ? 'S' : child.classList.contains('cm-quote-line') ? 'Q' : 'L'))
    .join('');
}

describe('standard quote presentation', () => {
  it('conceals the marker and its space at rest, as a separate marker element', () => {
    const view = mount('> first\n> second\n\nplain');
    const markers = Array.from(view.contentDOM.querySelectorAll('.cm-quote-marker'));
    expect(markers.length).toBeGreaterThan(0);
    expect(markers.every(marker => marker.textContent === '> ')).toBe(true);
    expect(Array.from(view.contentDOM.querySelectorAll('.cm-quote')).map(el => el.textContent)).toEqual(['first', 'second']);
    expect(quoteLines(view).map(depthOf)).toEqual(['1', '1']);
    expect(sequence(view)).toBe('QSQSL');
    expect(separators(view)).toEqual([6, 12]);
  });

  it('counts nested quotes and exits the inner level at an outer separator', () => {
    const view = mount('>> inner\n>\n> outer');
    expect(quoteLines(view).map(depthOf)).toEqual(['2', '1', '1']);
  });

  it('respects CommonMark lazy continuation but not a separated paragraph', () => {
    expect(quoteLines(mount('> quoted\nplain'))).toHaveLength(2);
    expect(quoteLines(mount('> quoted\n\nplain'))).toHaveLength(1);
  });

  it('leaves quotation marks undecorated, including a mark followed by a space', () => {
    const view = mount('"Hello" she said\n" plain\n"');
    expect(quoteLines(view)).toHaveLength(0);
    expect(view.contentDOM.querySelectorAll('.cm-quote-marker')).toHaveLength(0);
  });

  it('keeps 6px for a real break inside a quote', () => {
    expect(separators(mount('> a\n>\n> b'))).toEqual([6, 6]);
  });

  it('leaves quote indentation to the existing generic owner', () => {
    const view = mount('> quoted');
    expect(resolveLineIndentContext(view.state, view.state.doc.line(1)).kind).toBe('unhandled');
  });
});

describe('quote bar ends are driven by each line\'s own attribute (data-quote-join)', () => {
  const joins = (view: EditorView) => quoteLines(view).map((line) => line.getAttribute('data-quote-join'));

  it('a lone quote line joins nothing, so both ends of its bar are rounded', () => {
    expect(joins(mount('> alone'))).toEqual([null]);
  });

  it('marks which neighbours a bar runs into, for standard quotes', () => {
    expect(joins(mount('> a\n> b\n> c'))).toEqual(['next', 'prev next', 'prev']);
  });

  it('joins through the spacer between paragraphs of one quote, and not across a plain line', () => {
    expect(joins(mount('> a\n>\n> b'))).toEqual(['next', 'prev next', 'prev']);
    expect(joins(mount('> a\n\n> b'))).toEqual([null, null]);
  });

  it('leaving the quote changes the previous quote line\'s own attribute at once (the bar re-rounds without any other trigger)', () => {
    const view = mount('> This is here|'.replace('|', ''));
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    const enter = () => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));

    enter();
    expect(joins(view)).toEqual(['next', 'prev']);
    const firstLine = lines(view)[0] as HTMLElement;

    enter(); // an empty quote line exits the quote
    expect(view.state.doc.toString()).toBe('> This is here\n\n');
    expect(quoteLines(view)).toHaveLength(1);
    expect(lines(view)[0]).toBe(firstLine);
    expect(firstLine.hasAttribute('data-quote-join')).toBe(false);
  });

  it('re-squares the previous line when a quote line is added below it', () => {
    const view = mount('> a');
    expect(joins(view)).toEqual([null]);
    view.dispatch({ changes: { from: view.state.doc.length, insert: '\n> b' } });
    expect(joins(view)).toEqual(['next', 'prev']);
  });
});
