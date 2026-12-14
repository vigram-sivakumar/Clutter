// @vitest-environment jsdom
import { history, insertNewlineAndIndent, redo, undo } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { editorDefaultKeymap } from '../editorDefaultKeymap';
import { afterEach, describe, expect, it } from 'vitest';

import { blockSeparatorDecoration } from '../highlight/blockSeparatorDecoration';
import { SEPARATOR } from '../highlight/separatorScope';
import { markdownLanguageExtension } from '../markdownLanguage';
import { markdownEnterKeymap, markdownEnterCommand } from './markdownEnterKeymap';

/** `|` marks the cursor, `¦` marks the cursor in literal pipe-delimited source,
 * and `[`…`]` marks a selection only when no cursor marker is present. */
function mount(source: string): EditorView {
  const cursorMarker = source.includes('¦') ? '¦' : '|';
  const cursor = source.indexOf(cursorMarker);
  const open = source.indexOf('[');
  const close = source.indexOf(']');
  const text = cursor >= 0 ? source.replace(cursorMarker, '') : source.replace('[', '').replace(']', '');
  const selection = cursor >= 0
    ? EditorSelection.cursor(cursor)
    : EditorSelection.range(open, close - 1);
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = new EditorView({
    state: EditorState.create({
      doc: text,
      selection,
      extensions: [markdownLanguageExtension(), blockSeparatorDecoration(), history(), EditorState.allowMultipleSelections.of(true), markdownEnterKeymap(), keymap.of(editorDefaultKeymap)],
    }),
    parent,
  });
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  return view;
}

const shown = (view: EditorView) => {
  const pos = view.state.selection.main.head;
  const text = view.state.doc.toString();
  return text.slice(0, pos) + '|' + text.slice(pos);
};
const shiftEnter = (view: EditorView) => {
  const event = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, shiftKey: true, bubbles: true, cancelable: true });
  view.contentDOM.dispatchEvent(event);
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
};
const enter = (view: EditorView) => {
  markdownEnterCommand(view) || insertNewlineAndIndent(view);
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
};
// A zero-height separator is not rendered at all, so "no gap" is an empty list.
const heights = (view: EditorView) =>
  Array.from(view.dom.querySelectorAll('.cm-block-separator')).map((el) =>
    parseInt((el as HTMLElement).style.height, 10)
  );

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Shift+Enter uses ordinary Enter, never inserts a hard-break marker', () => {
  it.each([
    ['end', 'Hello|', 'Hello\n|'],
    ['middle', 'Hel|lo', 'Hel\n|lo'],
    ['start', '|Hello', '\n|Hello'],
    ['selection', 'Hel[lo wor]ld', 'Hel\n|ld'],
    ['existing literal backslash', 'Hello\\|', 'Hello\\\n|'],
    ['existing committed hard break', 'One\\\ntwo|', 'One\\\ntwo\n|'],
    ['bullet', '- item|', '- item\n- |'],
    ['ordered', '10. item|', '10. item\n11. |'],
    ['nested', '- a\n  - b|', '- a\n  - b\n  - |'],
    ['task', '- [x] item|', '- [x] item\n- [ ] |'],
    ['emoji', '🍒 item|', '🍒 item\n🍒 |'],
    ['standard quote', '> quote|', '> quote\n> |'],
    ['nested quote', '>> quote|', '>> quote\n>> |'],
    ['list in quote', '> - item|', '> - item\n> - |'],
  ])('%s', (_name, source, expected) => {
    const view = mount(source);
    const plain = mount(source);
    shiftEnter(view);
    enter(plain);
    expect(shown(view)).toBe(expected);
    expect(shown(view)).toBe(shown(plain));
    expect(heights(view)).toEqual(heights(plain));
  });
});

describe('Shift+Enter shares Enter in other editable contexts', () => {
  it.each([
    ['a heading', '# Title|'],
    ['fenced code', '```\ncode|\n```'],
    ['inline code', 'a `co|de` b'],
    ['raw table source', '| a | b |\n| - | - |\n| 1 | 2¦|'],
    ['an empty list item', '- |'],
    ['an empty standard quote', '> |'],
  ])('%s', (_label, source) => {
    const soft = mount(source);
    const plain = mount(source);

    shiftEnter(soft);
    enter(plain);

    expect(soft.state.doc.toString()).toBe(plain.state.doc.toString());
    expect(soft.state.selection.main.head).toBe(plain.state.selection.main.head);
    expect(soft.state.doc.toString()).not.toContain('\\');
  });
});

describe('Enter and ordinary spacing retain literal source', () => {
  it('Enter still starts a new block with normal spacing', () => {
    const view = mount('Hello|');
    enter(view);
    expect(view.state.doc.toString()).toBe('Hello\n');
    expect(heights(view)).toEqual([SEPARATOR.normal]);
  });

  it('a plain two-line paragraph (no hard break) keeps its normal gap', () => {
    expect(heights(mount('one\ntwo|'))).toEqual([SEPARATOR.normal]);
  });

  it('two trailing spaces remain source with ordinary paragraph spacing', () => {
    const view = mount('one  \ntwo|');
    expect(view.state.doc.toString()).toBe('one  \ntwo');
    expect(heights(view)).toEqual([SEPARATOR.normal]);
  });

  it('literal backslash inside a quote uses ordinary quote spacing', () => {
    const view = mount('> one\\\n> two|');
    expect(view.state.doc.toString()).toBe('> one\\\n> two');
    expect(heights(view)).toEqual([SEPARATOR.tight]);
  });

  it('a trailing backslash at the end of a block is just text: normal gaps stay', () => {
    expect(heights(mount('one\\\n\ntwo|'))).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
  });

  it('a heading line before text keeps its own spacing', () => {
    expect(heights(mount('# H\\\nx|'))).toEqual([SEPARATOR.normal]);
  });
});

describe('undo, redo, selection and IME', () => {
  it('is one undoable step, restoring the document and the redo', () => {
    const view = mount('Hel|lo');
    shiftEnter(view);

    undo(view);
    expect(view.state.doc.toString()).toBe('Hello');
    redo(view);
    expect(view.state.doc.toString()).toBe('Hel\nlo');
  });

  it('does nothing while an IME composition is active', () => {
    const view = mount('Hello|');
    Object.defineProperty(view, 'composing', { value: true, configurable: true });

    shiftEnter(view);
    expect(view.state.doc.toString()).toBe('Hello');
    expect(view.state.selection.main.head).toBe(5);
    Object.defineProperty(view, 'composing', { value: false });
    shiftEnter(view);
    expect(shown(view)).toBe('Hello\n|');
  });

  it('several cursors fall back to Enter rather than breaking only one', () => {
    const view = mount('|a\nb');
    view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(3)]) });

    shiftEnter(view);
    const plain = mount('|a\nb');
    plain.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(3)]) });
    enter(plain);

    expect(view.state.doc.toString()).not.toContain('\\');
    expect(view.state.doc.toString()).toBe(plain.state.doc.toString());
  });
});
