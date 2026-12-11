// @vitest-environment jsdom

// CodeMirror reads the platform once, at load, to decide what `Mod` is.
vi.hoisted(() => {
  Object.defineProperty(window.navigator, 'platform', { value: 'MacIntel', configurable: true });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { buildEditorExtensions, type BuildEditorExtensionsOptions } from './buildEditorExtensions';
import { createEditorView } from './createEditorView';
import { markdownLanguageExtension } from './markdownLanguage';
import { inSemanticBlockMode } from './semanticBlockSelection/semanticBlockMode';

/** Standard Markdown quote creation through the real editor stack. Carets are written as `|`. */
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
beforeEach(() => localStorage.clear());
afterEach(() => {
  mounted.splice(0).forEach((view) => view.destroy());
  document.body.innerHTML = '';
  localStorage.clear();
});

function mount(doc: string): EditorView {
  const first = doc.indexOf('|');
  const second = first < 0 ? -1 : doc.indexOf('|', first + 1);
  const text = doc.replace(/\|/g, '');
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = createEditorView({
    doc: text,
    parent,
    extensions: buildEditorExtensions({ ...REQUIRED, readOnly: false, hostPageId: 'test-page' }),
  });
  mounted.push(view);
  ensureSyntaxTree(view.state, text.length, 5000);
  const anchor = first < 0 ? text.length : first;
  view.dispatch({ selection: second < 0 ? EditorSelection.cursor(anchor) : EditorSelection.single(anchor, second - 1) });
  return view;
}

function show(view: EditorView): string {
  const { from, to } = view.state.selection.main;
  const text = view.state.doc.toString();
  return from === to ? `${text.slice(0, from)}|${text.slice(from)}` : `${text.slice(0, from)}|${text.slice(from, to)}|${text.slice(to)}`;
}

/** Types characters the way the editor receives them: the registered input handlers first, then the default insert. */
function type(view: EditorView, text: string): void {
  for (const char of text) {
    const { from, to } = view.state.selection.main;
    const insert = () =>
      view.state.update({ changes: { from, to, insert: char }, selection: { anchor: from + char.length }, userEvent: 'input.type', scrollIntoView: true });
    const handled = view.state.facet(EditorView.inputHandler).some((handler) => handler(view, from, to, char, insert));
    if (!handled) {
      view.dispatch(insert());
    }
  }
}

function blocks(view: EditorView): string[] {
  const names: string[] = [];
  for (let node = markdownLanguageExtension().language.parser.parse(view.state.doc.toString()).topNode.firstChild; node; node = node.nextSibling) {
    names.push(node.name);
  }
  return names;
}

function pasteText(view: EditorView, text: string): void {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { files: [], types: ['text/plain'], getData: (kind: string) => (kind === 'text/plain' ? text : '') },
  });
  view.contentDOM.dispatchEvent(event);
}

const key = (view: EditorView, name: string, keyCode: number) =>
  view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name, keyCode, bubbles: true, cancelable: true }));

describe('standard Markdown quote creation', () => {
  it('typing `> ` makes a standard blockquote', () => {
    const view = mount('|');
    type(view, '> ');
    expect(show(view)).toBe('> |');
    expect(blocks(view)).toEqual(['Blockquote']);
    type(view, 'quoted');
    expect(view.state.doc.toString()).toBe('> quoted');
  });

  it('typing `>` alone changes nothing', () => {
    const view = mount('|');
    type(view, '>');
    expect(show(view)).toBe('>|');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('does not convert a `>` in the middle of text, in code, or after text', () => {
    const mid = mount('a |');
    type(mid, '> ');
    expect(mid.state.doc.toString()).toBe('a > ');

    const fenced = mount('```\n|\n```');
    type(fenced, '> ');
    expect(fenced.state.doc.toString()).toBe('```\n> \n```');

    const inline = mount('`|`');
    type(inline, '> ');
    expect(inline.state.doc.toString()).toBe('`> `');

    const arrow = mount('a ->|');
    type(arrow, ' ');
    expect(arrow.state.doc.toString()).toBe('a -> ');
  });

  it('does not convert when text is selected', () => {
    const view = mount('>|a|');
    type(view, ' ');
    expect(view.state.doc.toString()).toBe('> ');
  });

  it('leaves an existing `>` quote as it is, however it is edited', () => {
    const view = mount('> one\n> two|');
    type(view, ' more');
    expect(view.state.doc.toString()).toBe('> one\n> two more');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('a space typed right after the `>` of an existing quote is just a space', () => {
    const view = mount('>| existing');
    type(view, ' ');
    expect(view.state.doc.toString()).toBe('>  existing');
  });

  it('Enter continues an existing `>` quote with `>`, not `"`', () => {
    const view = mount('> one|');
    key(view, 'Enter', 13);
    expect(show(view)).toBe('> one\n> |');
  });

  it('a `>` typed to continue an existing quote on its next line stays standard', () => {
    const view = mount('> one\n|');
    type(view, '> ');
    expect(view.state.doc.toString()).toBe('> one\n> ');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('pasted `> ` content is not converted', () => {
    const view = mount('|');
    pasteText(view, '> one\n> two');
    expect(view.state.doc.toString()).toBe('> one\n> two');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('a programmatic insert of `> ` is not converted', () => {
    const view = mount('|');
    view.dispatch({ changes: { from: 0, insert: '> text' } });
    expect(view.state.doc.toString()).toBe('> text');
    view.dispatch({ changes: { from: 0, to: 6, insert: '> ' } });
    expect(view.state.doc.toString()).toBe('> ');
  });
  it('creates a quote at the start of a later line', () => {
    const view = mount('first\n\n|');
    type(view, '> hello');
    expect(view.state.doc.toString()).toBe('first\n\n> hello');
  });

  it('creates a quote inside a list item', () => {
    const view = mount('- |');
    type(view, '> ');
    expect(view.state.doc.toString()).toBe('- > ');
  });

  it('creates a quote before existing text', () => {
    const view = mount('|text');
    type(view, '> ');
    expect(show(view)).toBe('> |text');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('creates a nested standard quote', () => {
    const view = mount('> |');
    type(view, '> ');
    expect(show(view)).toBe('> > |');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('typing a space after a pasted marker keeps the standard marker', () => {
    const view = mount('|');
    pasteText(view, '>');
    expect(view.state.doc.toString()).toBe('>');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    view.dispatch({ selection: EditorSelection.cursor(1), userEvent: 'select.pointer' });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    type(view, ' ');
    expect(view.state.doc.toString()).toBe('> ');
  });
});
