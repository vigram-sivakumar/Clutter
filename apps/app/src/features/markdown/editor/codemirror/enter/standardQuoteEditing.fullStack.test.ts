// @vitest-environment jsdom

// CodeMirror reads the platform once, at load, to decide what `Mod` is.
vi.hoisted(() => {
  Object.defineProperty(window.navigator, 'platform', { value: 'MacIntel', configurable: true });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cursorCharRight, cursorLineDown, cursorLineUp, redo, selectAll, undo, undoDepth, isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { scanTaskLineWithDueDateRange } from '@core/vault/ingest/grammar/taskLineScanner';
import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { createEditorView } from '../createEditorView';
import { createMarkdownProofState, markdownLanguageExtension } from '../markdownLanguage';
import { planStructuralOrderedListNormalization } from '../list/orderedListStructuralNormalization';
import { resolveLineIndentContext } from '../indent/markdownIndentContext';
import { semanticReplayIntent } from '../semantic-block-selection/semanticHistoryIntent';
import { isStructuralSeparatorAt, semanticBlocks, sourceBoundaryRoles, sourceScopeAt } from '../block-ownership/sourceBlockPartition';
import { applySemanticSelection, inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { semanticBlockSpan, selectedSemanticBlocks } from '../semantic-block-selection/semanticBlockRanges';
import { getLeadingWhitespaceWidthPx } from '../../../../../design-system/markdownIndent';

/**
 * Standard Markdown quotes through the real editor stack: real keymap, real `closeBrackets()` setup,
 * real parse tree and decorations. Carets are written as `|` in the document string.
 */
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

/** Mounts `doc` with the caret at its `|` (or a selection between two `|`). */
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
  const anchor = Math.max(first, 0);
  view.dispatch({ selection: second < 0 ? EditorSelection.cursor(anchor) : EditorSelection.single(anchor, second - 1) });
  return view;
}

const key = (view: EditorView, name: string, keyCode: number, shift = false) =>
  view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name, keyCode, shiftKey: shift, bubbles: true, cancelable: true }));
const enter = (view: EditorView) => key(view, 'Enter', 13);
const backspace = (view: EditorView) => key(view, 'Backspace', 8);
const del = (view: EditorView) => key(view, 'Delete', 46);

/** The document with a `|` at the caret — the same notation the tests mount from. */
function show(view: EditorView): string {
  const { from, to } = view.state.selection.main;
  const text = view.state.doc.toString();
  return from === to ? `${text.slice(0, from)}|${text.slice(from)}` : `${text.slice(0, from)}|${text.slice(from, to)}|${text.slice(to)}`;
}

/** Types one character the way the editor receives it: through the registered input handlers, then the default insert. */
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
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  const names: string[] = [];
  for (let node = markdownLanguageExtension().language.parser.parse(view.state.doc.toString()).topNode.firstChild; node; node = node.nextSibling) {
    names.push(node.name);
  }
  return names;
}

const quoteLineCount = (view: EditorView) => view.contentDOM.querySelectorAll('.cm-quote-line').length;

describe('quote typing — marker activation and source-backed caret boundary', () => {
  for (const marker of ['>']) {
    it(`keeps ${marker} plain until space, then keeps one marker box through each edit`, () => {
      const view = mount('|');
      const markerSpans = () => [...view.contentDOM.querySelectorAll('.cm-quote-marker')].map(el => el.textContent);
      const contentSpans = () => [...view.contentDOM.querySelectorAll('.cm-quote')].map(el => el.textContent);
      const anchors = () => view.contentDOM.querySelectorAll('[data-source-marker-caret-anchor]');
      type(view, marker);
      expect(show(view)).toBe(marker + '|');
      expect(quoteLineCount(view)).toBe(0);
      expect(markerSpans()).toEqual([]);
      expect(anchors()).toHaveLength(0);

      type(view, ' ');
      expect(show(view)).toBe(marker + ' |');
      expect(quoteLineCount(view)).toBe(1);
      expect(markerSpans()).toEqual([marker + ' ']);
      expect(contentSpans()).toEqual([]);
      expect(anchors()).toHaveLength(1);

      type(view, 'A');
      expect(show(view)).toBe(marker + ' A|');
      expect(markerSpans()).toEqual([marker + ' ']);
      expect(contentSpans()).toEqual(['A']);
      expect(quoteLineCount(view)).toBe(1);
      expect(anchors()).toHaveLength(0);

      type(view, 'b');
      expect(show(view)).toBe(marker + ' Ab|');
      expect(markerSpans()).toEqual([marker + ' ']);
      expect(contentSpans()).toEqual(['Ab']);
      expect(quoteLineCount(view)).toBe(1);
      expect(anchors()).toHaveLength(0);

      backspace(view);
      backspace(view);
      expect(show(view)).toBe(marker + ' |');
      expect(markerSpans()).toEqual([marker + ' ']);
      expect(anchors()).toHaveLength(1);

      // Removing the separator as source also reverses visual activation.
      view.dispatch({ changes: { from: 1, to: 2 }, selection: { anchor: 1 } });
      expect(show(view)).toBe(marker + '|');
      expect(quoteLineCount(view)).toBe(0);
      expect(markerSpans()).toEqual([]);
      expect(anchors()).toHaveLength(0);
    });
  }
});

describe('ordinary quotation marks and bracket autocomplete', () => {
  it('a quotation mark followed by a space is ordinary text, not a quote', () => {
    const view = mount('|');
    view.dispatch({ changes: { from: 0, insert: '" plain' }, userEvent: 'input.type' });
    expect(blocks(view)).toEqual(['Paragraph']);
    expect(quoteLineCount(view)).toBe(0);
    expect(view.state.doc.toString()).toBe('" plain');
  });

  it('ordinary double quotes use the same bracket-pair insertion and type-over as other quotation marks', () => {
    const view = mount('|');
    type(view, '"');
    expect(show(view)).toBe('"|"');
    type(view, 'Hello"');
    expect(show(view)).toBe('"Hello"|');
    expect(blocks(view)).toEqual(['Paragraph']);
  });

  it('typing a complete quoted word retains its literal characters', () => {
    const view = mount('|');
    type(view, '"Hello"');
    expect(view.state.doc.toString()).toBe('"Hello"');
    expect(blocks(view)).toEqual(['Paragraph']);
  });

  it('selecting Orange and typing `"` produces "Orange"', () => {
    const view = mount('|Orange|');
    type(view, '"');
    expect(view.state.doc.toString()).toBe('"Orange"');
  });

  it('wraps a selection in the middle of a sentence', () => {
    const view = mount('an |Orange| here');
    type(view, '"');
    expect(view.state.doc.toString()).toBe('an "Orange" here');
  });

  it('still auto-closes ( [ { and \'', () => {
    for (const [open, pair] of [['(', '()'], ['[', '[]'], ['{', '{}']] as const) {
      const view = mount('|');
      type(view, open);
      expect(view.state.doc.toString()).toBe(pair);
    }
    const quote = mount('|');
    type(quote, "'");
    expect(quote.state.doc.toString()).toBe("''");
  });

  it('wraps a selection in brackets as before', () => {
    const view = mount('|Orange|');
    type(view, '(');
    expect(view.state.doc.toString()).toBe('(Orange)');
  });
});

describe('standard quote editing and history', () => {
  it('splits quoted text at the caret while retaining its marker', () => {
    const view = mount('> a|bc');
    enter(view);
    expect(show(view)).toBe('> a\n> |bc');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it.each(['> ', '>> ', '> > '])('replaces selected text with a newline and the same quote prefix (%s)', prefix => {
    for (const backwards of [false, true]) {
      const source = prefix + 'abcd';
      const view = mount(prefix + 'a|bc|d');
      if (backwards) view.dispatch({ selection: EditorSelection.single(prefix.length + 3, prefix.length + 1) });
      const previous = view.state.selection;
      enter(view);
      expect(show(view)).toBe(prefix + 'a\n' + prefix + '|d');
      expect(blocks(view)).toEqual(['Blockquote']);
      const destination = view.state.selection.main.head;
      for (let cycle = 0; cycle < 2; cycle++) {
        expect(undoDepth(view.state)).toBe(1);
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(source);
        expect(view.state.selection.eq(previous)).toBe(true);
        expect(redo({ state: view.state, dispatch: tr => {
          expect(semanticReplayIntent(tr)).toEqual({ kind: 'native', rootCaret: destination });
          view.dispatch(tr);
        } })).toBe(true);
        expect(show(view)).toBe(prefix + 'a\n' + prefix + '|d');
        expect(view.state.selection.main.empty).toBe(true);
      }
    }
  });

  it('does not add quote markup when replacing selected ordinary quotation text', () => {
    for (const backwards of [false, true]) {
      const view = mount('" a|bc|d');
      if (backwards) view.dispatch({ selection: EditorSelection.single(5, 3) });
      const previous = view.state.selection;
      enter(view);
      expect(show(view)).toBe('" a\n|d');
      expect(view.state.selection.main.empty).toBe(true);
      expect(blocks(view)).not.toContain('Blockquote');
      // Shared selected-newline history records the native landing,
      // not quote or semantic selection intent.
      const destination = view.state.selection.main.head;
      for (let cycle = 0; cycle < 2; cycle++) {
        expect(undoDepth(view.state)).toBe(1);
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('" abcd');
        expect(view.state.selection.eq(previous)).toBe(true);
        expect(redo({ state: view.state, dispatch: tr => {
          expect(semanticReplayIntent(tr)).toEqual({ kind: 'native', rootCaret: destination });
          view.dispatch(tr);
        } })).toBe(true);
        expect(show(view)).toBe('" a\n|d');
        expect(view.state.selection.main.empty).toBe(true);
        expect(blocks(view)).not.toContain('Blockquote');
      }
    }
  });

  it('removes only the innermost marker of a nested quote', () => {
    const view = mount('>> |');
    backspace(view);
    expect(show(view)).toBe('>|');
  });

  it('uses ordinary character deletion inside quote content', () => {
    const view = mount('> ab|c');
    backspace(view);
    expect(show(view)).toBe('> a|c');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('does not apply quote Enter to a literal quotation mark in prose', () => {
    const view = mount('"Hello|');
    enter(view);
    expect(show(view)).toBe('"Hello\n|');
  });

  it('does not apply quote Enter inside fenced code', () => {
    const view = mount('```\n" code|\n```');
    enter(view);
    expect(view.state.doc.toString()).toBe('```\n" code\n\n```\n');
  });

  it('undo and redo restore the standard Enter continuation without changing quote syntax', () => {
    const view = mount('> first|');
    enter(view);
    expect(show(view)).toBe('> first\n> |');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('> first');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('> first\n> ');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('undo restores the marker removed by Backspace, and redo removes it again', () => {
    const view = mount('> |abc');
    backspace(view);
    expect(view.state.doc.toString()).toBe('abc');
    undo(view);
    expect(view.state.doc.toString()).toBe('> abc');
    expect(blocks(view)).toEqual(['Blockquote']);
    redo(view);
    expect(view.state.doc.toString()).toBe('abc');
  });

  it('undo takes back a wrapped selection in one step', () => {
    const view = mount('|Orange|');
    type(view, '"');
    expect(view.state.doc.toString()).toBe('"Orange"');
    undo(view);
    expect(view.state.doc.toString()).toBe('Orange');
  });
});

describe('cursor navigation', () => {
  function walk(view: EditorView, step: (v: EditorView) => boolean): number[] {
    const positions = [view.state.selection.main.head];
    for (let i = 0; i < view.state.doc.length + 1; i++) {
      step(view);
      positions.push(view.state.selection.main.head);
    }
    return positions;
  }

  it('every source position inside a quote is reachable: the caret never skips a character', () => {
    const view = mount('|> one\n> two');
    const positions = walk(view, cursorCharRight);
    expect(positions.slice(0, view.state.doc.length + 1)).toEqual(Array.from({ length: view.state.doc.length + 1 }, (_, i) => i));
  });

  it('Up and Down move between the lines of the quote and out of it', () => {
    const view = mount('> one\n> tw|o\n\nplain');
    cursorLineUp(view);
    expect(view.state.selection.main.head).toBeLessThanOrEqual('> one'.length);
    const down = mount('> one|\n> two\n\nplain');
    cursorLineDown(down);
    expect(down.state.doc.lineAt(down.state.selection.main.head).number).toBeGreaterThanOrEqual(1);
  });

  it('select-all spans the quote source, including its markers', () => {
    const view = mount('|> one\n> two');
    selectAll(view);
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(view.state.doc.length);
  });
});

describe('copy and paste', () => {
  function pasteText(view: EditorView, text: string): void {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [], types: ['text/plain'], getData: (type: string) => (type === 'text/plain' ? text : '') },
    });
    view.contentDOM.dispatchEvent(event);
  }

  /**
   * What CodeMirror's copy puts on the clipboard: the selected document text, run through the editor's
   * `clipboardOutputFilter`s (Clutter's records it as its own copy). CodeMirror's copy *event* is skipped in
   * jsdom — it only acts when the DOM selection is inside the editor, which jsdom never has — so this applies the
   * same two steps directly. Clutter adds no quote conversion to either.
   */
  function copyText(view: EditorView): string {
    const { from, to } = view.state.selection.main;
    return view.state.facet(EditorView.clipboardOutputFilter).reduce((text, filter) => filter(text, view.state), view.state.sliceDoc(from, to));
  }

  it('copies the literal standard syntax, markers included', () => {
    const view = mount('|> one\n> two|');
    expect(copyText(view)).toBe('> one\n> two');
  });

  it('pastes standard quote text as typed, and it parses as a quote', () => {
    const view = mount('|');
    pasteText(view, '> one\n> two');
    expect(view.state.doc.toString()).toBe('> one\n> two');
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it('pastes standard quote text into the middle of a document without disturbing the rest', () => {
    const view = mount('before\n\n|\n\nafter');
    pasteText(view, '> quoted');
    // Preserve the untouched editable blank in addition to the new quote's separator.
    expect(view.state.doc.toString()).toBe('before\n\n> quoted\n\n\nafter');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(blocks(view)).toEqual(['Paragraph', 'Blockquote', 'Paragraph']);
  });

  it('a copy then paste round-trips the quote exactly', () => {
    const source = mount('|> one\n> two|');
    const copied = copyText(source);
    const target = mount('|');
    pasteText(target, copied);
    expect(target.state.doc.toString()).toBe('> one\n> two');
  });

  it('pasting text that merely starts with a quotation mark stays a paragraph', () => {
    const view = mount('|');
    pasteText(view, '"Hello" she said');
    expect(view.state.doc.toString()).toBe('"Hello" she said');
    expect(blocks(view)).toEqual(['Paragraph']);
  });

});

describe('quote line spacing — ordinary Enter and literal source', () => {
  const separators = (view: EditorView) =>
    Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.cm-block-separator'))
      .map(el => parseInt(el.style.height, 10));

  for (const marker of ['>']) {
    it('retains the ordinary 6px separator throughout typing, deletion and re-entry for ' + marker, () => {
      const view = mount(marker + ' first|');
      const prefix = marker + ' first\n' + marker + ' ';
      enter(view);
      expect(show(view)).toBe(prefix + '|');
      expect(separators(view)).toEqual([6]);

      type(view, 't');
      expect(show(view)).toBe(prefix + 't|');
      expect(separators(view)).toEqual([6]);
      type(view, 'e');
      expect(show(view)).toBe(prefix + 'te|');
      expect(separators(view)).toEqual([6]);

      backspace(view);
      expect(show(view)).toBe(prefix + 't|');
      expect(separators(view)).toEqual([6]);
      backspace(view);
      expect(show(view)).toBe(prefix + '|');
      expect(separators(view)).toEqual([6]);

      type(view, 'again');
      expect(show(view)).toBe(prefix + 'again|');
      expect(separators(view)).toEqual([6]);
      enter(view);
      expect(separators(view)).toEqual([6, 6]);
      expect(quoteLineCount(view)).toBe(3);
    });

    it('keeps literal backslash visible with ordinary quote spacing for ' + marker, () => {
      const view = mount(marker + ' first|');
      view.dispatch(view.state.replaceSelection('\\\n' + marker + ' '));
      const prefix = marker + ' first\\\n' + marker + ' ';
      expect(show(view)).toBe(prefix + '|');
      expect(separators(view)).toEqual([6]);
      expect(view.contentDOM.textContent).toContain('\\');
      type(view, 't');
      expect(show(view)).toBe(prefix + 't|');
      expect(separators(view)).toEqual([6]);
      expect(view.contentDOM.textContent).toContain('\\');
    });
  }
});

describe('Shift+Enter follows Enter through quote exit', () => {
  it.each(['>'])('does not leave a backslash after Shift+Enter, Enter, Enter (%s)', (marker) => {
    const shifted = mount(marker + ' This is here|');
    const plain = mount(marker + ' This is here|');
    key(shifted, 'Enter', 13, true);
    enter(plain);
    expect(show(shifted)).toBe(show(plain));
    expect(show(shifted)).toBe(marker + ' This is here\n' + marker + ' |');
    for (let i = 0; i < 2; i++) {
      enter(shifted);
      enter(plain);
      expect(show(shifted)).toBe(show(plain));
      expect(shifted.state.doc.toString()).not.toContain('\\');
    }
    expect(quoteLineCount(shifted)).toBe(1);
    type(shifted, 'outside');
    expect(blocks(shifted)).toEqual(['Blockquote', 'Paragraph']);
  });
});


describe('editable quote separation through the real root keymap', () => {
  it.each([
    ['> First\n\n|> Second', '> First|\n> Second', backspace],
    ['> First|\n\n> Second', '> First| Second', del],
    ['7. Parent\n> First\n\n|> Second', '7. Parent\n> First|\n> Second', backspace],
    ['> First\n\n|\n> Second', '> First|\n> Second', backspace],
    ['> First\n\n\n|> Second', '> First\n|> Second', backspace],
    ['> First|\n\n\n> Second', '> First|\n> Second', del],
    ['> First\n|> Second', '> First| Second', backspace],
    ['> First\n\n|\n\n> Second', '> First|\n\n\n> Second', backspace],
  ] as const)('joins only compatible quote siblings or removes one editable blank: %s', (before, after, command) => {
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    command(view);
    expect(show(view)).toBe(after);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
  });

  it('replays the explicit landing after removing an extra editable blank', () => {
    const before = '> First\n\n|\n\n> Second';
    const after = '> First|\n\n\n> Second';
    const view = mount(before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe(after);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    for (let cycle = 0; cycle < 2; cycle++) {
      expect(undo(view)).toBe(true);
      expect(show(view)).toBe(before);
      expect(redo(view)).toBe(true);
      expect(show(view)).toBe(after);
    }
  });

  it.each(['> |Another line', '>| Another line'])('removes the complete prefix then permits an explicit text join: %s', incoming => {
    const before = '> Test here\n' + incoming;
    const view = mount(before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe('> Test here\n\n|Another line');
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    backspace(view);
    expect(show(view)).toBe('> Test here|Another line');
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('> Test here\n\n|Another line');
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('> Test here|Another line');
  });

  it('leaves the existing marker-first rule on the first quote line unchanged', () => {
    const view = mount('> |First\n> Second');
    view.focus();
    backspace(view);
    expect(show(view)).toBe('|First\n> Second');
  });

  it.each(['', '7. Parent\n'])('joins marked continuation with forward Delete: %j', prefix => {
    const before = prefix + '> Test here|\n> Another line';
    const view = mount(before);
    view.focus();
    del(view);
    expect(show(view)).toBe(prefix + '> Test here| Another line');
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(prefix + '> Test here| Another line');
  });

  it('reconnects the quote after inserting an empty continuation and pressing Backspace twice', () => {
    const view = mount('7. Parent\n> Test here|\n> Another line');
    view.focus();
    enter(view);
    expect(show(view)).toBe('7. Parent\n> Test here\n> |\n> Another line');
    backspace(view);
    expect(show(view)).toBe('7. Parent\n> Test here\n\n|\n> Another line');
    backspace(view);
    expect(show(view)).toBe('7. Parent\n> Test here|\n> Another line');
    expect(blocks(view)).toEqual(['OrderedList', 'Blockquote']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('7. Parent\n> Test here\n\n|\n> Another line');
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('7. Parent\n> Test here|\n> Another line');
  });

  it.each([
    ['> a\n\n|b', backspace],
    ['> a|\n\nb', del],
  ] as const)('merges compatible quote and prose from either boundary: %s', (before, command) => {
    const view = mount(before);
    view.focus();
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    command(view);
    expect(show(view)).toBe('> a|b');
    expect(blocks(view)).toEqual(['Blockquote']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(view.state.selection.main.empty).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('> a|b');
  });

  it.each([
    ['First|\n> Second', 'First|Second'],
    ['First|\n> Second\n\nThird', 'First|Second\nThird'],
    ['First |\n> Second\n\n\nThird', 'First |Second\n\nThird'],
  ] as const)('retains preceding plain formatting and only removes the admitted quote prefix/gap: %s', (before, after) => {
    const view = mount(before);
    view.focus();
    del(view);
    expect(show(view)).toBe(after);
    expect(semanticBlocks(view.state)?.every(unit => unit.kind !== 'Blockquote')).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
  });

  it.each([
    ['# First|\nSecond', '# First|Second', del],
    ['# First| ##\nSecond', '# First|Second ##', del],
    ['# First ##\n|Second', '# First|Second ##', backspace],
    ['# First|\nSecond\n---', '# First|Second', del],
    ['# First\n|Second\n---', '# First|Second', backspace],
    ['First|\n# Second ##', 'First|Second', del],
    ['First\n|# Second ##', 'First|Second', backspace],
    ['First|\n===\n# Second', 'First|Second\n===', del],
    ['First\n===\n|Second', 'First|Second\n===', backspace],
    ['# First| ##\nSecond\n---', '# First|Second ##', del],
    ['# First\n|Second', '# First|Second', backspace],
    ['# \n|Second', '# |Second', backspace],
    ['# |\nSecond', '# |Second', del],
    ['1. \n|Second', '1. |Second', backspace],
    ['1. |\nSecond', '1. |Second', del],
    ['- First|\n\nSecond', '- First|Second', del],
    ['- First\n\n|Second', '- First|Second', backspace],
    ['- First\n|Second', '- First|Second', backspace],
    ['- \n|Second', '- |Second', backspace],
    ['- |\nSecond', '- |Second', del],
    ['- \n\n|Second', '- |Second', backspace],
    ['1. First|\n\nSecond', '1. First|Second', del],
    ['- [ ] First|\n\nSecond', '- [ ] First|Second', del],
    ['- [x] First\n\n|Second', '- [x] First|Second', backspace],
    ['First|\n# Second', 'First|Second', del],
    ['First|\n- Second', 'First|Second', del],
    ['First|\n- [ ] Second', 'First|Second', del],
    ['First\n|- [ ] Second', 'First|Second', backspace],
    ['- [ ] First|\n- [ ] Second', '- [ ] First|Second', del],
    ['- [x] First|\n- [X] Second', '- [x] First|Second', del],
    ['First|\n- [x] Second', 'First|Second', del],
    ['First\n|- [x] Second @completed:2026-12-14', 'First|Second', backspace],
    ['First|\n- [x] Second @completed:2026-12-14', 'First|Second', del],
    ['- [ ] First|\n- [x] Second @completed:2026-12-14', '- [ ] First|Second', del],
    ['- [x] First|\n- [ ] Second', '- [x] First|Second', del],
    ['- [x] First|\n- [x] Second @completed:2026-12-14', '- [x] First|Second', del],
    ['- [x] First @completed:2026-12-13\n|- [x] Second @completed:2026-12-14', '- [x] First|Second @completed:2026-12-13', backspace],
    ['- [x] First| @completed:2026-12-13\n- [ ] Second', '- [x] First|Second @completed:2026-12-13', del],
    ['- [x] First @completed:2026-12-13|\nSecond', '- [x] First|Second @completed:2026-12-13', del],
    ['- [x] First @completed:2026-12-13\n|- [ ] Second', '- [x] First|Second @completed:2026-12-13', backspace],
    ['First|\n- [x] Second @completed:2026-12-13 more @completed:2026-12-14', 'First|Second more', del],
    ['1. [x] First @completed:2026-12-13\n|2. [x] Second @completed:2026-12-14\n3. Third', '1. [x] First|Second @completed:2026-12-13\n2. Third', backspace],
    ['- [ ] Email a@b.example |\n\nSecond', '- [ ] Email a@b.example |Second', del],
    ['- [x] First @completed:2026-12-14 text |\n\nSecond', '- [x] First @completed:2026-12-14 text |Second', del],
    ['- [ ] First @2026-12-15 text |\n\nSecond', '- [ ] First @2026-12-15 text |Second', del],
    ['- [ ] First @due:2026-12-15 text |\n\nSecond', '- [ ] First @due:2026-12-15 text |Second', del],
    ['First|\n1. Second', 'First|Second', del],
    ['> First|\n\n# Heading', '> First|Heading', del],
    ['> First\n\n|# Heading', '> First|Heading', backspace],
    ['# First|\n> Second', '# First|Second', del],
    ['# First\n|> Second', '# First|Second', backspace],
    ['# First|\n## Second', '# First|Second', del],
    ['# First\n|## Second', '# First|Second', backspace],
    ['- First|\n# Second', '- First|Second', del],
    ['- First\n|# Second', '- First|Second', backspace],
    ['- First|\n- Second', '- First|Second', del],
    ['- First\n|- Second', '- First|Second', backspace],
    ['1. First|\n2. Second', '1. First|Second', del],
  ] as const)('joins a compatible simple marked block through the same boundary command: %s', (before, after, command) => {
    const view = mount(before);
    view.focus();
    const editableGap = (/^(?:[-+*] |\d+\. )/.test(before) && before.includes('\n\n')) ||
      /^> [^\n]*\n\n\|?#{1,6} /.test(before);
    const compact = editableGap ? before.replace('\n\n', '\n') : before;
    if (editableGap) {
      command(view);
      expect(show(view)).toBe(compact);
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
      // Model two separate gestures; native consecutive deletes otherwise group.
      view.dispatch({ annotations: isolateHistory.of('after') });
    }
    command(view);
    expect(show(view)).toBe(after);
    expect(undoDepth(view.state)).toBe(editableGap ? 2 : 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(compact);
    if (editableGap) {
      expect(undo(view)).toBe(true);
      expect(show(view)).toBe(before);
      expect(redo(view)).toBe(true);
      expect(show(view)).toBe(compact);
    }
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
  });

  it.each([
    ['1. First|\n2. Second\n3. Third\n4. Fourth', '1. First|Second\n2. Third\n3. Fourth', del],
    ['1. First\n|2. Second\n3. Third\n4. Fourth', '1. First|Second\n2. Third\n3. Fourth', backspace],
    ['8. First|\n9. Second\n10. Third\n11. Fourth', '1. First|Second\n2. Third\n3. Fourth', del],
    ['1. First|\n4. Second\n9. Third', '1. First|Second\n2. Third', del],
    ['# First|\n1. Second\n2. Third', '# First|Second\n1. Third', del],
    ['- Parent\n    1. First|\n    2. Second\n    3. Third', '- Parent\n    1. First|Second\n    2. Third', del],
  ] as const)('merges one ordered occurrence and preserves surviving numbering and history: %s', (before, after, command) => {
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    command(view);
    expect(show(view)).toBe(after);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
  });

  it.each([
    ['# First|\nSecond\nThird\n---', del],
    ['# First @completed:2026-12-14|\nSecond', del],
    ['Text|\n\n    code', del],
    ['Text\n\n|    code', backspace],
    ['    code|\nText', del],
    ['    code\n|Text', backspace],
    ['Text|\n\n[ref]: https://example.com', del],
    ['[ref]: https://example.com|\nText', del],
    ['[ref]: https://example.com\n|Text', backspace],
    ['Text|\n<div>\n</div>', del],
    ['<div>\n</div>\n\n|Text', backspace],
  ] as const)('does not merge across a protected non-atomic source boundary: %s', (before, command) => {
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    command(view);
    expect(show(view)).toBe(before);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('removes only an extra blank next to a protected indented-code boundary', () => {
    const view = mount('Text|\n\n\n    code');
    view.focus();
    del(view);
    expect(show(view)).toBe('Text|\n\n    code');
    expect(blocks(view)).toEqual(['Paragraph', 'CodeBlock']);
    del(view);
    expect(show(view)).toBe('Text|\n\n    code');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('Text|\n\n\n    code');
  });

  it.each([
    '# First #|\nSecond',
    'First\n---|\nSecond',
    'First|\nSecond\n===',
    '- Parent\n    - Child|\nSecond',
    'First|\n- Parent\n    - Child',
    'First|\n- [ ] Task @due:2026-12-15',
    '- [ ] First|\n- [x] Second @due:2026-12-15 @completed:2026-12-14',
    'First|\n- [x] Task `literal @2026-12-15`',
    'First|\n- [x] @2026-12-15',
    '- [ ] First|\n- [x] @2026-12-15',
    '- [ ] First @2026-12-15|\n- [x] Second',
    '- [ ] First @2026-12-1|\n- [x] 5',
    'First|\n1. [x] Task @due:2026-12-15',
    'First|\n+ [x] Task @completed:old',
    '1. [ ] First @due:2026-12-15|\n2. [x] Second',
    '* [ ] First @comple|\n* [x] ted:2026-12-15',
    '- [ ] First|\n1. [x] Second `literal @2026-12-15`',
    'First|\n- [x] Task @completed:old',
    'First|\n- [x] Task `@completed:2026-12-14`',
    '- [ ] First|\nSecond @due:2026-12-15',
    '- [x] First @completed:old @completed:new|\nSecond',
    '- [ ] First @due:2026-12-15|\nSecond',
  ])('refuses incompatible marker or task metadata joins: %s', before => {
    const view = mount(before);
    view.focus();
    del(view);
    expect(show(view)).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([
    ['First|\n- [ ] Task @2026-12-15', 'First|Task @2026-12-15', del, ['@2026-12-15'], undefined],
    ['First\n|- [x] Task @2026-12-15 @completed:2026-12-14',
      'First|Task @2026-12-15', backspace, ['@2026-12-15'], undefined],
    ['First|\n- [x] Task @2026-12-15 @completed:2026-12-14',
      'First|Task @2026-12-15', del, ['@2026-12-15'], undefined],
    ['- [x] Earlier @completed:2026-12-16\n- [x] Another task @completed:2026-12-13\n|- [x] Third one @2026-12-16 @completed:2026-12-14',
      '- [x] Earlier @completed:2026-12-16\n- [x] Another task|Third one @2026-12-16 @completed:2026-12-13', backspace, ['@2026-12-16'], '2026-12-16'],
    ['- [x] First| @completed:2026-12-13\n- [x] Second @2026-12-16T09:30 @completed:2026-12-14',
      '- [x] First|Second @2026-12-16T09:30 @completed:2026-12-13', del, ['@2026-12-16T09:30'], '2026-12-16'],
    ['- [ ] First|\nSecond @2026-12-15',
      '- [ ] First|Second @2026-12-15', del, ['@2026-12-15'], '2026-12-15'],
    ['- [ ] First @2026-12-13 text|\n- [x] Second @2026-12-16 @completed:2026-12-14',
      '- [ ] First @2026-12-13 text|Second @2026-12-16', del, ['@2026-12-13', '@2026-12-16'], '2026-12-13'],
    ['- [ ] First @2026-12-15 text\n|- [x] Second @2026-12-15 @completed:2026-12-14',
      '- [ ] First @2026-12-15 text|Second @2026-12-15', backspace, ['@2026-12-15', '@2026-12-15'], '2026-12-15'],
    ['- [ ] First|\n- [x] Second @completed:2026-12-14 @2026-12-16 more @completed:2026-12-15',
      '- [ ] First|Second @2026-12-16 more', del, ['@2026-12-16'], '2026-12-16'],
    ['- [ ] First @due:2026-12-13 text|\n- [x] Second @2026-12-16 @completed:2026-12-14',
      '- [ ] First @due:2026-12-13 text|Second @2026-12-16', del, ['@2026-12-16'], '2026-12-13'],
    ['1. [x] First @completed:2026-12-13\n|2. [x] Second @2026-12-16 @completed:2026-12-14\n3. Third',
      '1. [x] First|Second @2026-12-16 @completed:2026-12-13\n2. Third', backspace, ['@2026-12-16'], undefined],
    ['- Parent\n    - [x] First| @completed:2026-12-13\n    - [x] Second @2026-12-16 @completed:2026-12-14\n- Outside',
      '- Parent\n    - [x] First|Second @2026-12-16 @completed:2026-12-13\n- Outside', del, ['@2026-12-16'], '2026-12-16'],
    ['First|\n+ [x] Second @2026-12-16 @completed:2026-12-14',
      'First|Second @2026-12-16', del, ['@2026-12-16'], undefined],
    ['* [ ] First|\n* [x] Second @2026-12-16 @completed:2026-12-14',
      '* [ ] First|Second @2026-12-16', del, ['@2026-12-16'], undefined],
  ] as const)('preserves visible dates in a task join and retains native history: %s', (before, expected, command, dates, due) => {
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    command(view);
    expect(show(view)).toBe(expected);
    const parsed = ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    expect(parsed).not.toBeNull();
    const dateSources: string[] = [];
    parsed!.iterate({ enter(node) {
      if (node.name === 'Date') dateSources.push(view.state.sliceDoc(node.from, node.to));
    } });
    expect(dateSources).toEqual(dates);
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const task = scanTaskLineWithDueDateRange(line.text);
    expect(task?.task.dueDate).toBe(due);
    if (due && task?.dueDateRange) {
      // In a due-date tie, the already retained first date still wins.
      expect(task.dueDateRange.from).toBe(line.text.indexOf('@' + due));
    }
    if (dates.some(date => date.includes('T09:30'))) expect(task?.task.dueTime).toBe('09:30');
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(expected);
  });

  it.each([
    ['First|\n1. [x] Email a@b.example', 'First|Email a@b.example', del],
    ['First\n|1. [x] Email a@b.example @completed:2026-12-14',
      'First|Email a@b.example', backspace],
    ['1. [ ] Email a@b.example text|\n2. [x] Follow @team @completed:2026-12-14\n3. Third',
      '1. [ ] Email a@b.example text|Follow @team\n2. Third', del],
    ['* [x] First @person text @completed:2026-12-13\n|* [ ] Email a@b.example',
      '* [x] First @person text|Email a@b.example @completed:2026-12-13', backspace],
    ['+ [ ] First|\n+ [x] Email a@b.example @owner:team @completed:2026-12-14',
      '+ [ ] First|Email a@b.example @owner:team', del],
    ['First|\n* [x] `literal @name`', 'First|`literal @name`', del],
    ['- [ ] First|\n1. [x] Email a@b.example @completed:2026-12-14',
      '- [ ] First|Email a@b.example', del],
    ['- Parent\n    + [ ] First|\n    + [x] Email a@b.example\n- Outside',
      '- Parent\n    + [ ] First|Email a@b.example\n- Outside', del],
    ['+ [x] Email a@b.example text| @completed:2026-12-13\nSecond @team',
      '+ [x] Email a@b.example text|Second @team @completed:2026-12-13', del],
  ] as const)('treats ordinary @ text as content in a task join: %s', (before, expected, command) => {
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    command(view);
    expect(show(view)).toBe(expected);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(expected);
  });

  it.each(['Backspace', 'Delete'] as const)('fills the final empty quoted line with %s and preserves every earlier marker', command => {
    for (const marker of ['>', '> ']) {
      for (const nested of [false, true]) {
        const indent = nested ? '    ' : '';
        const prefix = nested ? '- Parent\n' : '';
        const suffix = nested ? '\n- Outside' : '';
        const quote = ['> This is hwre', '>', '>', marker].map(line => indent + line).join('\n');
        const original = prefix + quote + '\n\n' + indent + 'Hey' + suffix;
        const before = prefix + quote + (command === 'Delete' ? '|' : '') +
          '\n\n' + (command === 'Backspace' ? '|' : '') + indent + 'Hey' + suffix;
        const expected = prefix + quote + '|Hey' + suffix;
        const view = mount(before);
        view.focus();
        const selection = view.state.selection;
        const depth = undoDepth(view.state);
        expect(isStructuralSeparatorAt(view.state, view.state.doc.line(nested ? 6 : 5).from)).toBe(true);
        if (command === 'Backspace') backspace(view); else del(view);
        expect(show(view)).toBe(expected);
        expect(inSemanticBlockMode(view.state)).toBe(false);
        const finalLine = view.state.doc.line(nested ? 5 : 4);
        expect(sourceScopeAt(view.state, finalLine.from)?.range.kind).toBe('Blockquote');
        expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
        expect(undoDepth(view.state)).toBe(depth + 1);
        const after = view.state.selection;
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(original);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(redo(view)).toBe(true);
        expect(show(view)).toBe(expected);
        expect(view.state.selection.eq(after)).toBe(true);
      }
    }
  });

  it.each(['Backspace', 'Delete'] as const)('removes an extra editable blank before filling an empty quote on %s', command => {
    const before = command === 'Backspace' ? '> First\n>\n\n\n|Hey' : '> First\n>|\n\n\nHey';
    const afterBlank = command === 'Backspace' ? '> First\n>\n\n|Hey' : '> First\n>|\n\nHey';
    const view = mount(before);
    view.focus();
    const erase = command === 'Backspace' ? backspace : del;
    erase(view);
    expect(show(view)).toBe(afterBlank);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    erase(view);
    expect(show(view)).toBe('> First\n>|Hey');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(afterBlank);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
  });

  it.each(['> First'])('removes an extra editable blank before joining on forward Delete: %s', first => {
    const view = mount(first + '|\n\n\nSecond');
    view.focus();
    del(view);
    expect(show(view)).toBe(first + '|\n\nSecond');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    del(view);
    expect(show(view)).toBe(first + '|Second');
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(first + '|\n\nSecond');
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(first + '|\n\n\nSecond');
  });

  it('removes both ordinary list blanks before merging, without hidden spacing', () => {
    const view = mount('- First|\n\n\nSecond');
    view.focus();
    del(view);
    expect(show(view)).toBe('- First|\n\nSecond');
    del(view);
    expect(show(view)).toBe('- First|\nSecond');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    del(view);
    expect(show(view)).toBe('- First|Second');
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('- First|\nSecond');
  });

  it.each([
    '> - Item|\n\nText',
    '> First|\n\n**Second\nThird**',
    'First|\n> - Item',
    'First|\n>> Nested',
    'First|\n> Second\n> Third',
  ])('protects incompatible forward joins: %s', before => {
    const view = mount(before);
    view.focus();
    del(view);
    expect(show(view)).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([
    ['> First \n> Second \n\n|Third', '> First \n> Second |Third', 0],
    ['> First \n\n|Second\nThird', '> First |Second\n\nThird', 1],
    ['> First \n\n|Second\n\nThird', '> First |Second\n\n\nThird', 1],
    ['> First \n\n|Second\n', '> First |Second\n', 0],
    ['> First \n\n|Second\n\n> Third', '> First |Second\n\n\n> Third', 1],
  ] as const)('keeps untouched blocks and intentional blank lines: %s', (before, after, separators) => {
    const view = mount(before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe(after);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(separators);
    expect(undoDepth(view.state)).toBe(1);
    for (let cycle = 0; cycle < 2; cycle++) {
      expect(undo(view)).toBe(true);
      expect(show(view)).toBe(before);
      expect(redo(view)).toBe(true);
      expect(show(view)).toBe(after);
    }
  });

  it.each([
    ['> First\n\n\n|Second', '> First\n\n|Second'],
    ['> - Item\n\n|Text', '> - Item\n\n|Text'],
    ['> First\n\n|**Second\nThird**', '> First\n\n|**Second\nThird**'],
  ] as const)('does not merge over an editable blank or incompatible structure: %s', (before, after) => {
    const view = mount(before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe(after);
  });

  it.each(['>'])('removes an extra editable blank without removing the protected separator (%s)', marker => {
    const view = mount(marker + ' a\n\n|\nb');
    view.focus();
    backspace(view);
    expect(show(view)).toBe(marker + ' a|\n\nb');
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
    undo(view);
    expect(view.state.doc.toString()).toBe(marker + ' a\n\n\nb');
    redo(view);
    expect(view.state.doc.toString()).toBe(marker + ' a\n\nb');
  });

  it('deletes every editable trailing writing line from EOF one at a time', () => {
    const text = '> Quote block';
    const view = mount(text + '\n'.repeat(5) + '|');
    view.focus();
    for (let visible = 5; visible > 0; visible--) {
      const before = text + '\n'.repeat(visible) + '|';
      const after = text + '\n'.repeat(visible - 1) + '|';
      expect(show(view)).toBe(before);
      backspace(view);
      expect(show(view)).toBe(after);
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
      expect(view.state.selection.main.empty).toBe(true);
      expect(undo(view)).toBe(true);
      expect(show(view)).toBe(before);
      expect(redo(view)).toBe(true);
      expect(show(view)).toBe(after);
    }
    expect(blocks(view)).toEqual(['Blockquote']);
  });

  it.each([
    ['> First\n|', '> First|'],
    ['> First\n\n|', '> First\n|'],
    ['> First\n\n|  ', '> First\n|  '],
    ['> First\n> Second\n\n|', '> First\n> Second\n|'],
    ['> - Item\n\n|', '> - Item\n|'],
  ] as const)('uses ordinary trailing blank deletion without consuming quote content: %s', (before, after) => {
    const view = mount(before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe(after);
    expect(view.state.selection.main.empty).toBe(true);
    if (before !== after) {
      expect(undo(view)).toBe(true);
      expect(show(view)).toBe(before);
      expect(redo(view)).toBe(true);
      expect(show(view)).toBe(after);
    }
  });

  it.each(['>'])('keeps the writing line visible after exit and adds a real separator on first prose input (%s)', marker => {
    const view = mount(marker + ' a|');
    view.focus();
    enter(view);
    enter(view);
    expect(show(view)).toBe(marker + ' a\n|');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    type(view, 'outside');
    expect(show(view)).toBe(marker + ' a\n\noutside|');
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
  });
});


describe('divider creation through the real editor', () => {
  it('creates a dash divider at the third dash instead of committing a Setext heading', () => {
    const view = mount('Before\n|');
    view.focus();
    type(view, '---');
    expect(show(view)).toBe('Before\n\n---|\n');
    expect(blocks(view)).toEqual(['Paragraph', 'HorizontalRule']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(undo(view)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('Before\n\n---|\n');
  });

  it.each(['***', '___', '~---~', '=---=', '.---.', '---Label---'])
    ('inserts a single leading gap when creating %s on an existing editable writing line', divider => {
      const view = mount('Before\n\n|');
      view.focus();
      const at = view.state.selection.main.head;
      view.dispatch({ changes: { from: at, insert: divider },
        selection: EditorSelection.cursor(at + divider.length), userEvent: 'input.type' });
      expect(show(view)).toBe('Before\n\n\n' + divider + '|\n');
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
      expect(undo(view)).toBe(true);
      expect(show(view)).toBe('Before\n\n|');
      expect(redo(view)).toBe(true);
      expect(show(view)).toBe('Before\n\n\n' + divider + '|\n');
    });

  it('retains an imported Setext heading and literal code content', () => {
    const heading = mount('Tit|le\n---');
    heading.focus();
    type(heading, '!');
    expect(show(heading)).toBe('Tit!|le\n---');
    expect(blocks(heading)).toEqual(['SetextHeading2']);
    const code = mount('~~~\n|\n~~~');
    code.focus();
    type(code, '---');
    expect(show(code)).toBe('~~~\n---|\n~~~\n');
    expect(blocks(code)).toEqual(['FencedCode']);
  });
});

describe('uniform divider gap after a quote through the real editor', () => {
  it.each([
    ['---Label---', 'LabeledHorizontalRule'],
    ['~---~', 'WavyHorizontalRule'],
    ['=---=', 'DoubleHorizontalRule'],
    ['.---.', 'DottedHorizontalRule'],
    ['***', 'HorizontalRule'],
    ['___', 'HorizontalRule'],
    ['- - -', 'HorizontalRule'],
  ] as const)('reserves a completed divider on the quote writing line: %s', (divider, kind) => {
    const view = mount('> Quote|');
    view.focus();
    enter(view);
    enter(view);
    expect(show(view)).toBe('> Quote\n|');
    const before = view.state.selection;
    const at = before.main.head;
    view.dispatch({ changes: { from: at, insert: divider },
      selection: EditorSelection.cursor(at + divider.length), userEvent: 'input.type' });
    expect(show(view)).toBe('> Quote\n\n' + divider + '|\n');
    expect(blocks(view)).toEqual(['Blockquote', kind]);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n|');
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n\n' + divider + '|\n');
  });

  it.each(['~---~', '=---=', '.---.'])('retains a provisional prose gap when incremental typing completes %s', divider => {
    const view = mount('> Quote\n|');
    view.focus();
    type(view, divider);
    expect(show(view)).toBe('> Quote\n\n' + divider + '|\n');
    expect(quoteLineCount(view)).toBe(1);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
  });
});

describe('flush-left list after a quote through the real editor', () => {
  it.each([
    ['- Item', 'BulletList'], ['2. Item', 'OrderedList'],
    ['- [ ] Task', 'BulletList'],
  ] as const)('creates an independent compact list without a reserved gap: %s', (source, kind) => {
    const view = mount('> Quote\n|');
    view.focus();
    const at = view.state.selection.main.head;
    view.dispatch({ changes: { from: at, insert: source },
      selection: EditorSelection.cursor(at + source.length), userEvent: 'input.type' });
    expect(show(view)).toBe('> Quote\n' + source.replace(/^2\./, '1.') + '|');
    expect(blocks(view)).toEqual(['Blockquote', kind]);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n|');
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n' + source.replace(/^2\./, '1.') + '|');
  });

  it.each([
    ['- |Item', '-|Item'],
    ['2. |Item', '2.|Item'],
  ] as const)('keeps marker-first Backspace from absorbing the line into the quote: %s', (before, after) => {
    const view = mount('> Quote\n' + before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe('> Quote\n\n' + after);
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n' + before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n\n' + after);
  });
});

describe('ordinary quote EOF editing', () => {
  it('does not accumulate source blanks across repeated Enter and Backspace', () => {
    const view = mount('> Quote|');
    view.focus();
    enter(view);
    enter(view);
    expect(show(view)).toBe('> Quote\n|');
    for (let cycle = 0; cycle < 5; cycle++) {
      enter(view);
      expect(show(view)).toBe('> Quote\n\n|');
      backspace(view);
      expect(show(view)).toBe('> Quote\n|');
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    }
    type(view, 'X');
    expect(show(view)).toBe('> Quote\n\nX|');
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
    backspace(view);
    expect(show(view)).toBe('> Quote\n|');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n\nX|');
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n|');
    type(view, '> ');
    expect(show(view)).toBe('> Quote\n> |');
    expect(blocks(view)).toEqual(['Blockquote']);
  });
});

describe('interior quote writing-line editing', () => {
  it.each(['# Heading', '- Item'])('does not grow a gap across repeated typing and Backspace before %s', following => {
    const original = '> Quote\n|\n' + following;
    const view = mount(original);
    view.focus();
    for (let cycle = 0; cycle < 4; cycle++) {
      type(view, 'X');
      expect(show(view)).toBe('> Quote\n\nX|\n' + following);
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
      backspace(view);
      expect(show(view)).toBe(original);
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    }
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n\nX|\n' + following);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(original);
  });

  it.each(['---', '***', '~---~'])('does not accumulate gaps when filling and clearing an editable line before %s', following => {
    const original = '> Quote\n\n|\n' + following;
    const view = mount(original);
    view.focus();
    for (let cycle = 0; cycle < 3; cycle++) {
      type(view, 'X');
      // Existing dash source can become a native Setext heading; direct
      // third-dash creation is the separate explicit divider intent.
      const setext = following === '---';
      expect(show(view)).toBe('> Quote\n\nX|\n' + (setext ? '' : '\n') + following + (setext && cycle > 0 ? '\n' : ''));
      expect(blocks(view)).toEqual(setext ? ['Blockquote', 'SetextHeading2']
        : ['Blockquote', 'Paragraph', following === '***' ? 'HorizontalRule' : 'WavyHorizontalRule']);
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(setext ? 1 : 2);
      backspace(view);
      // Clearing the title creates a terminal divider and admits its
      // one required writing line. Later cycles retain that same line.
      expect(show(view)).toBe(original + (setext ? '\n' : ''));
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    }
  });

  it('releases a reserved gap on filling an editable line with an interrupting heading', () => {
    const original = '> Quote\n\n|\nText';
    const view = mount(original);
    view.focus();
    const at = view.state.selection.main.head;
    view.dispatch({ changes: { from: at, insert: '# Heading' },
      selection: EditorSelection.cursor(at + '# Heading'.length), userEvent: 'input.type' });
    expect(show(view)).toBe('> Quote\n# Heading|\nText');
    expect(blocks(view)).toEqual(['Blockquote', 'ATXHeading1', 'Paragraph']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(original);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('> Quote\n# Heading|\nText');
  });
});

describe('one structural line exit for Enter, Shift+Enter and Backspace', () => {
  it.each([
    ['EOF', '> First|', '> First\n|', 0],
    ['following paragraph', '> First|\n\nAfter', '> First\n\n|\nAfter', 1],
    ['following paragraph and intentional blank', '> First|\n\n\nAfter', '> First\n\n|\n\nAfter', 1],
    ['following independent quote', '> First|\n\n> Second', '> First\n\n|\n> Second', 1],
    ['existing EOF writing line', '> First|\n', '> First\n|\n', 0],
  ] as const)('keeps exactly one new editable line and preserves existing blanks: %s',
    (_name, before, after, separators) => {
      for (const exit of [enter, backspace, (view: EditorView) => key(view, 'Enter', 13, true)]) {
        const view = mount(before);
        view.focus();
        enter(view);
        const continued = show(view);
        expect(continued).toContain('> First\n> |');
        const depth = undoDepth(view.state);
        exit(view);
        expect(show(view)).toBe(after);
        expect(view.state.selection.main.empty).toBe(true);
        expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(separators);
        expect(quoteLineCount(view)).toBe(after.includes('> Second') ? 2 : 1);
        expect(undoDepth(view.state)).toBe(depth + 1);
        expect(undo(view)).toBe(true);
        expect(show(view)).toBe(continued);
        expect(redo(view)).toBe(true);
        expect(show(view)).toBe(after);
        type(view, 'X');
        expect(show(view)).toBe(after.replace('|', separators === 0 ? '\nX|' : 'X|'));
      }
    });

  it.each(['Enter', 'Backspace'] as const)('splits an empty middle quote line with %s',
    (name) => {
      const view = mount('> First\n> |\n> Second\n\nAfter');
      view.focus();
      if (name === 'Enter') enter(view); else backspace(view);
      expect(show(view)).toBe('> First\n\n|\n> Second\n\nAfter');
      expect(blocks(view)).toEqual(['Blockquote', 'Blockquote', 'Paragraph']);
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(2);
    });
});

describe('shared nested quote exit through the real editor', () => {
  it.each([
    ['- Parent\n    > First\n    > |\n\n    Text\n- Outside',
      '- Parent\n    > First\n\n    |\n    Text\n- Outside'],
    ['- Parent\n    > First\n    > |\n\n\n    Text\n- Outside',
      '- Parent\n    > First\n\n    |\n\n    Text\n- Outside'],
    ['- Parent\n    > First\n    > |\n    > Second\n- Outside',
      '- Parent\n    > First\n\n    |\n    > Second\n- Outside'],
  ] as const)('preserves the enclosing list, editable line and exact history: %s', (before, after) => {
    for (const exit of [enter, backspace]) {
      const view = mount(before);
      view.focus();
      const initial = view.state.selection;
      const depth = undoDepth(view.state);
      exit(view);
      expect(show(view)).toBe(after);
      expect(isStructuralSeparatorAt(view.state, view.state.selection.main.head)).toBe(false);
      expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind)).toEqual(['ListItem', 'ListItem']);
      expect(undoDepth(view.state)).toBe(depth + 1);
      expect(undo(view)).toBe(true);
      expect(show(view)).toBe(before);
      expect(view.state.selection.eq(initial)).toBe(true);
      expect(redo(view)).toBe(true);
      expect(show(view)).toBe(after);
    }
  });
});

describe('deliberate quote prefix exit uses shared structural separation', () => {
  it.each([
    ['middle of the quote', '> First\n> |Second\n> Third\n\nAfter', '> First\n\n|Second\n> Third\n\nAfter', 2],
    ['last line at EOF', '> First\n> |Second', '> First\n\n|Second', 1],
    ['last line before prose', '> First\n> |Second\n\nAfter', '> First\n\n|Second\nAfter', 1],
    ['last line before intentional blank', '> First\n> |Second\n\n\nAfter', '> First\n\n|Second\n\nAfter', 1],
    ['empty final continuation', '> First\n> |', '> First\n|', 0],
    ['empty middle continuation', '> First\n> |\n> Third', '> First\n\n|\n> Third', 1],
    ['empty final continuation before prose', '> First\n> |\n\nAfter', '> First\n\n|\nAfter', 1],
  ] as const)('keeps exact source, visible destination and single-step history: %s',
    (_name, before, after, separatorCount) => {
      const view = mount(before);
      view.focus();
      backspace(view);
      expect(show(view)).toBe(after);
      expect(view.state.selection.main.empty).toBe(true);
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(separatorCount);
      expect(quoteLineCount(view)).toBe(after.includes('> Third') ? 2 : 1);
      for (let cycle = 0; cycle < 2; cycle++) {
        expect(undoDepth(view.state)).toBe(1);
        expect(undo(view)).toBe(true);
        expect(show(view)).toBe(before);
        expect(redo(view)).toBe(true);
        expect(show(view)).toBe(after);
        expect(view.state.selection.main.empty).toBe(true);
      }
    });

  it('preserves the complete reported three-line quote context', () => {
    const before = '> This is line three but a\n> |dded pressing enter at the end of line one\n> This is line two\n\nThis is a paragraph';
    const view = mount(before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe('> This is line three but a\n\n|dded pressing enter at the end of line one\n> This is line two\n\nThis is a paragraph');
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph', 'Blockquote', 'Paragraph']);
    backspace(view);
    const joined = '> This is line three but a|dded pressing enter at the end of line one\n> This is line two\n\nThis is a paragraph';
    expect(show(view)).toBe(joined);
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('> This is line three but a\n\n|dded pressing enter at the end of line one\n> This is line two\n\nThis is a paragraph');
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(joined);
  });

  it.each([
    ['> First\n\n|Second\n> Third', '> First|Second\n> Third'],
    ['> First|\n\nSecond\n> Third', '> First|Second\n> Third'],
    ['> First\n\n|Second\n\n> Third', '> First|Second\n\n\n> Third'],
  ] as const)('reconciles the complete compact quote run without appropriating a real blank: %s', (before, after) => {
    const view = mount(before);
    view.focus();
    (before.startsWith('> First|') ? del : backspace)(view);
    expect(show(view)).toBe(after);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
  });

  it('keeps the first-line marker removal native in a multiline quote', () => {
    const view = mount('> |First\n> Second');
    view.focus();
    backspace(view);
    expect(show(view)).toBe('|First\n> Second');
    expect(blocks(view)).toEqual(['Paragraph', 'Blockquote']);
  });

  it.each(['|> |Second', '|>| Second'])('treats exact selected marker deletion as a quote exit: %s', middle => {
    const view = mount('> First\n' + middle + '\n> Third');
    view.focus();
    backspace(view);
    expect(show(view)).toBe('> First\n\n|Second\n> Third');
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph', 'Blockquote']);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('> First\n' + middle + '\n> Third');
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('> First\n\n|Second\n> Third');
  });

  it.each([
    ['', '', '\n> Third'],
    ['7. Parent\n', '    ', '\n    > Third'],
    ['', '', ''],
    ['7. Parent\n', '    ', ''],
  ])('round-trips deliberate prefix removal and literal retyping at the same ownership: %s %s %s', (parent, indent, suffix) => {
    const before = parent + indent + '> First\n' + indent + '> |Second' + suffix;
    const canonicalParent = parent.replace('7. Parent', '1. Parent');
    const after = canonicalParent + indent + '> First\n\n' + indent + '|Second' + suffix;
    const view = mount(before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe(after);
    expect(sourceScopeAt(view.state, view.state.selection.main.head)?.range.kind).toBe('Paragraph');
    type(view, '> ');
    expect(show(view)).toBe(canonicalParent + indent + '> First\n' + indent + '> |Second' + suffix);
    expect(sourceScopeAt(view.state, view.state.selection.main.head)?.range.kind).toBe('Blockquote');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
  });

  it('does not consume an intentional blank on explicit quote activation', () => {
    const view = mount('> First\n\n\n|Second');
    view.focus();
    type(view, '> ');
    expect(show(view)).toBe('> First\n\n\n> |Second');
    expect(blocks(view)).toEqual(['Blockquote', 'Blockquote']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
  });

  it('refuses to split an explicitly spanning inline construct', () => {
    const before = '> **First\n> |Second**';
    const view = mount(before);
    view.focus();
    backspace(view);
    expect(show(view)).toBe(before);
    expect(blocks(view)).toEqual(['Blockquote']);
  });
});

describe('structural type transition through the real editor', () => {
  it('preserves a reserved whitespace line when Tab spans the quote and following prose', () => {
    const source = '> Quote\n \t\nParent\nChild';
    const view = mount('|' + source + '|');
    view.focus();
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe('> Quote\n \t\nParent\n    Child');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('> Quote\n \t\nParent\n    Child');
  });

  it.each(['>'])('protects Tab and removes/restores the quote separator for direct source conversion and dedent (%s)', marker => {
    const view = mount(marker + ' Quote|\n\nParagraph');
    view.focus();
    const initial = view.state.doc.toString();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe(initial);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(view.state)).toBe(depth);
    view.dispatch({ changes: { from: 0, insert: '    ' },
      selection: { anchor: selection.main.head + 4 }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe('    ' + marker + ' Quote\nParagraph');
    expect(blocks(view)).toEqual(['CodeBlock', 'Paragraph']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(marker + ' Quote\n\nParagraph');
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(view.state.selection.main.head).toBe(view.state.doc.line(1).to);
  });

  it.each(['>'])('removes the obsolete gap after Backspace removes the quote marker (%s)', marker => {
    const view = mount(marker + ' |Quote\n\nParagraph');
    view.focus();
    backspace(view);
    expect(view.state.doc.toString()).toBe('Quote\nParagraph');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    undo(view);
    expect(view.state.doc.toString()).toBe(marker + ' Quote\n\nParagraph');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    redo(view);
    expect(view.state.doc.toString()).toBe('Quote\nParagraph');
  });

  it.each(['>'])('preserves intentional blank lines through indentation and dedentation (%s)', marker => {
    const view = mount(marker + ' Quote|\n\n\nParagraph');
    view.focus();
    const initial = view.state.doc.toString();
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe(initial);
    view.dispatch({ changes: { from: 0, insert: '    ' }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe('    ' + marker + ' Quote\n\nParagraph');
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(marker + ' Quote\n\n\nParagraph');
  });
});

describe('indentation source integrity through the real editor', () => {
  it('preserves ordinary prose units and wrapped-row gutter across repeated Tab and Shift-Tab', () => {
    const text = 'Child with enough words to wrap at a narrow editor width';
    const view = mount('Parent\n' + text + '|');
    view.focus();
    for (const spaces of [4, 8, 12, 8, 4, 0]) {
      key(view, 'Tab', 9, spaces < (view.state.doc.line(2).text.length - text.length));
      const prefix = ' '.repeat(spaces);
      expect(view.state.doc.toString()).toBe('Parent\n' + prefix + text);
      expect(blocks(view)).toEqual(['Paragraph']);
      expect(semanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Paragraph']);
      expect(view.contentDOM.querySelectorAll('[data-structural-separator], .cm-indented-code-line')).toHaveLength(0);
      const gutter = view.contentDOM.querySelector<HTMLElement>('.cm-paragraph-indent-line');
      if (spaces) {
        expect(gutter).not.toBeNull();
        expect(parseFloat(gutter!.style.getPropertyValue('--paragraph-indent-px'))).toBe(getLeadingWhitespaceWidthPx(prefix));
      } else expect(gutter).toBeNull();
    }
  });

  it('native Backspace reduces adjacent prose without inferring a code block or separator', () => {
    const view = mount('Parent\n        |Child');
    view.focus();
    expect(blocks(view)).toEqual(['Paragraph']);
    const depth = undoDepth(view.state);
    backspace(view);
    expect(show(view)).toBe('Parent\n    |Child');
    expect(blocks(view)).toEqual(['Paragraph']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator], .cm-indented-code-line')).toHaveLength(0);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe('Parent\n        |Child');
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('Parent\n    |Child');
    backspace(view);
    expect(show(view)).toBe('Parent\n|Child');
  });

  it('native Backspace refuses a wide-parent gap that would erase a genuine marker', () => {
    const view = mount('99999. Parent\n        |1. Child');
    view.focus();
    const before = show(view);
    const depth = undoDepth(view.state);
    backspace(view);
    expect(show(view)).toBe(before);
    expect(undoDepth(view.state)).toBe(depth);
    expect(blocks(view)).toEqual(['OrderedList']);
    // Only the explicit indentation command may skip the invalid level.
    key(view, 'Tab', 9, true);
    expect(view.state.doc.line(2).text).toMatch(/^\d+\. Child$/);
  });

  it('native prefix deletion refuses an orphaned nested fence opener', () => {
    const view = mount('- Parent\n    |\x60\x60\x60\n    body\n    \x60\x60\x60\n- After');
    const before = view.state.doc.toString(), selection = view.state.selection;
    const depth = undoDepth(view.state);
    const line = view.state.doc.line(2);
    // Exercise the native transaction admission rather than another
    // keymap's possible fence-specific keyboard routing.
    view.dispatch({ changes: { from: line.from, to: line.from + 4 },
      selection: EditorSelection.cursor(line.from), userEvent: 'delete.backward' });
    expect(view.state.doc.toString()).toBe(before);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('refuses a native prefix batch when later digit shrink would erase a nested marker', () => {
    // The child is two columns past 101.'s content start. Reducing
    // all three prefixes preserves it; shrinking 101. to 3. does not.
    const source = '1. A\n    100. B\n    101. NestedOwner\n           1. Nested\n2. C';
    const view = mount(source);
    const old = view.state;
    const changes = old.changes([2, 3, 4].map(n => ({ from: old.doc.line(n).from,
      to: old.doc.line(n).from + 4 })));
    const proposed = createMarkdownProofState(old, changes)!;
    expect(resolveLineIndentContext(old, old.doc.line(4)).kind).toBe('list');
    expect(resolveLineIndentContext(proposed, proposed.doc.line(4)).kind).toBe('list');
    expect(planStructuralOrderedListNormalization(old, changes)).toBeNull();
    // Counterexample only: the shared planner must refuse these unsafe
    // digit replacements rather than publish a damaged nested marker.
    const numbers = proposed.changes([2, 3].map((n, index) => ({
      from: proposed.doc.line(n).from, to: proposed.doc.line(n).from + 3,
      insert: String(index + 2),
    })));
    const numbered = createMarkdownProofState(old, changes.compose(numbers))!;
    expect(numbered.doc.line(3).text).toBe('3. NestedOwner');
    expect(resolveLineIndentContext(numbered, numbered.doc.line(4)).kind).not.toBe('list');
    const depth = undoDepth(old);
    view.dispatch({ changes, selection: EditorSelection.cursor(old.doc.line(2).from), userEvent: 'delete.backward' });
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.eq(old.selection)).toBe(true);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('keeps explicit quote exit and blank-line editing separate from native prefix reduction', () => {
    const view = mount('> Quote\n\n    |\nAfter');
    view.focus();
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    enter(view);
    expect(show(view)).toBe('> Quote\n\n|\nAfter');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(blocks(view)).toEqual(['Blockquote', 'Paragraph']);
  });

  it.each([false, true])('dedents a nonfinal child and carries the complete trailing sibling suffix (semantic=%s)', semantic => {
    const prefix = 'Hello world!\n# Heading\nThis is a paragraph below the heading 1.\n1. Number one\n2. Number 2\n- Buller list created here\n- Second bullet list item';
    const paragraph = 'This is another paragraph line';
    const child = '- 🧅 Onion';
    const quotes = ['> Quote block line 1', '> Line 2', '> Line 3'];
    const original = prefix + '\n    ' + paragraph + '\n    ' + child + '\n' +
      quotes.map(line => '        ' + line).join('\n') + '\n---';
    const expected = prefix + '\n' + paragraph + '\n' + child + '\n' +
      quotes.map(line => '    ' + line).join('\n') + '\n\n---';
    const view = mount(original.replace(paragraph, paragraph + '|'));
    view.focus();
    if (semantic) {
      const line = view.state.doc.lineAt(view.state.selection.main.head);
      expect(applySemanticSelection(view, semanticBlockSpan(view.state, line.from, line.to))).toBe(true);
    }
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(expected);
    const textAt = expected.indexOf(paragraph);
    const childAt = expected.indexOf(child);
    const quoteAt = expected.indexOf(quotes[0]!);
    const proseScope = sourceScopeAt(view.state, textAt);
    const childScope = sourceScopeAt(view.state, childAt);
    const quoteScope = sourceScopeAt(view.state, quoteAt);
    expect(proseScope?.range.kind).toBe('Paragraph');
    expect(proseScope?.parent).toBe(null);
    expect(childScope?.range.kind).toBe('ListItem');
    expect(childScope?.parent).toBe(null);
    expect(quoteScope?.range.kind).toBe('Blockquote');
    expect(quoteScope?.parent).toBe(childScope);
    expect(isStructuralSeparatorAt(view.state, textAt)).toBe(false);
    if (semantic) {
      expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([paragraph]);
    } else expect(view.state.selection.main.head).toBe(textAt + paragraph.length);
    const movedSelection = view.state.selection;
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.eq(movedSelection)).toBe(true);
    if (semantic) key(view, 'Escape', 27);
    view.dispatch({ selection: EditorSelection.cursor(quoteAt + quotes[0]!.length) });
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(prefix + '\n' + paragraph + '\n' + child + '\n' +
      quotes.join('\n') + '\n\n---');
    expect(sourceScopeAt(view.state, view.state.doc.toString().indexOf(quotes[0]!))?.parent).toBe(null);
  });

  it('carries following siblings without shifting earlier or outside items', () => {
    const before = '- Parent\n    Earlier\n    Exit|\n    - Child\n        > Quote\n- Outside';
    const expected = '- Parent\n    Earlier\nExit|\n- Child\n    > Quote\n- Outside';
    const view = mount(before);
    view.focus();
    key(view, 'Tab', 9, true);
    expect(show(view)).toBe(expected);
  });

  it('dedents already-detached indented prose without reattaching it on reverse Tab', () => {
    const original = '- Parent\n    Owned\nLazy prose\n    Last';
    const expected = '- Parent\n    Owned\nLazy prose\nLast';
    const view = mount(original + '|');
    const units = () => semanticBlocks(view.state)?.filter(unit => unit.kind !== 'BlankLine').map(unit => [unit.kind, view.state.sliceDoc(unit.from, unit.to)]);
    view.focus();
    expect(units()).toEqual([['ListItem', '- Parent\n    Owned'], ['Paragraph', 'Lazy prose'], ['Paragraph', '    Last']]);
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(units()).toEqual([['ListItem', '- Parent\n    Owned'], ['Paragraph', 'Lazy prose'], ['Paragraph', 'Last']]);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(view.contentDOM.querySelectorAll('.cm-indented-code-line')).toHaveLength(0);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
    expect(units()).toEqual([['ListItem', '- Parent\n    Owned'], ['Paragraph', 'Lazy prose'], ['Paragraph', '    Last']]);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(units()).toEqual([['ListItem', '- Parent\n    Owned'], ['Paragraph', 'Lazy prose'], ['Paragraph', 'Last']]);
    // Reverse indentation restores only the addressed prefix, not
    // the retired list ownership of either detached paragraph.
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe(original);
    expect(units()).toEqual([['ListItem', '- Parent\n    Owned'], ['Paragraph', 'Lazy prose'], ['Paragraph', '    Last']]);
    expect(view.state.doc.line(3).text).toBe('Lazy prose');
    expect(sourceScopeAt(view.state, view.state.doc.line(4).from)?.parent).toBeNull();
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(units()).toEqual([['ListItem', '- Parent\n    Owned'], ['Paragraph', 'Lazy prose'], ['Paragraph', 'Last']]);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
  });

  it.each(['- Parent', '1. Parent', '- [ ] Parent', '- [x] Parent'])
    ('indents later prose without moving an intervening unindented line under %s', marker => {
      const original = marker + '\nFirst paragraph\nSecond paragraph';
      const indented = marker + '\nFirst paragraph\n    Second paragraph';
      const view = mount(original + '|');
      view.focus();
      const initialSelection = view.state.selection;
      const depth = undoDepth(view.state);
      const roles = () => semanticBlocks(view.state)?.map(unit => [unit.kind, view.state.sliceDoc(unit.from, unit.to)]);
      expect(roles()).toEqual([['ListItem', marker], ['Paragraph', 'First paragraph'], ['Paragraph', 'Second paragraph']]);
      key(view, 'Tab', 9);
      expect(show(view)).toBe(indented + '|');
      expect(roles()).toEqual([['ListItem', marker], ['Paragraph', 'First paragraph'], ['Paragraph', '    Second paragraph']]);
      const first = view.state.doc.line(2);
      const second = view.state.doc.line(3);
      expect(first.text).toBe('First paragraph');
      expect(sourceScopeAt(view.state, second.from)?.parent).toBeNull();
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
      expect(view.contentDOM.querySelectorAll('.cm-indented-code-line')).toHaveLength(0);
      expect(undoDepth(view.state)).toBe(depth + 1);
      const indentedSelection = view.state.selection;
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(original);
      expect(view.state.selection.eq(initialSelection)).toBe(true);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(indented);
      expect(view.state.selection.eq(indentedSelection)).toBe(true);
      key(view, 'Tab', 9, true);
      expect(show(view)).toBe(original + '|');
      expect(roles()).toEqual([['ListItem', marker], ['Paragraph', 'First paragraph'], ['Paragraph', 'Second paragraph']]);
      key(view, 'Tab', 9);
      expect(show(view)).toBe(indented + '|');
    });

  it('keeps the reported mixed document intact while indenting the second lazy prose line', () => {
    const original = '# Heading\nThis is a paragraph below the heading 1.\n    xNumber one\n' +
      '1. Buller list created here\n2. Buller list created here\n3. Number 2\n4. Buller list created here\n' +
      'Quote block line 1 Line 2 Line 3\nThis is another line here\n> This is hwre\n\n---\nthis is another line';
    const line = 'This is another line here';
    const view = mount(original.replace(line, line + '|'));
    view.focus();
    const initial = view.state.selection;
    key(view, 'Tab', 9);
    const expected = original.replace(line, '    ' + line);
    expect(show(view)).toBe(expected.replace(line, line + '|'));
    expect(view.state.doc.line(8).text).toBe('Quote block line 1 Line 2 Line 3');
    expect(view.state.doc.lines).toBe(original.split('\n').length);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
    expect(view.state.selection.eq(initial)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(original);
    const belowHeading = view.state.doc.line(2);
    view.dispatch({ selection: EditorSelection.cursor(belowHeading.to) });
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe(original);
  });

  it('allows directly adjacent caret nesting and dedent without leaving stale list ownership', () => {
    const view = mount('- Parent\nLast|');
    const units = () => semanticBlocks(view.state)?.filter(unit => unit.kind !== 'BlankLine').map(unit => [unit.kind, view.state.sliceDoc(unit.from, unit.to)]);
    view.focus();
    expect(units()).toEqual([['ListItem', '- Parent'], ['Paragraph', 'Last']]);
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe('- Parent\n    Last');
    expect(units()).toEqual([['ListItem', '- Parent\n    Last']]);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe('- Parent\nLast');
    expect(units()).toEqual([['ListItem', '- Parent'], ['Paragraph', 'Last']]);
    expect(view.contentDOM.querySelectorAll('.cm-list-line')).toHaveLength(1);
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe('- Parent\n    Last');
    expect(units()).toEqual([['ListItem', '- Parent\n    Last']]);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe('- Parent\nLast');
  });

  it('indents a selected independent paragraph without adding its unselected list parent to the selection', () => {
    const view = mount('- Parent\nLast|');
    view.focus();
    const line = view.state.doc.line(2);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, line.from, line.to))).toBe(true);
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe('- Parent\n    Last');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => [unit.kind, view.state.sliceDoc(unit.from, unit.to)]))
      .toEqual([['Paragraph', '    Last']]);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('- Parent\nLast');
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });

  it.each([false, true])('reacquires genuinely indented prose without rewriting it or creating paragraph hierarchy (semantic=%s)', semantic => {
    const doc = '1. First item\n2. Second item\nIndependent paragraph\n    Another paragraph';
    const view = mount(doc.replace('Independent', 'Independent|'));
    view.focus();
    const scope = (n: number) => sourceScopeAt(view.state, view.state.doc.line(n).from);
    const line = view.state.doc.line(3);
    if (semantic) expect(applySemanticSelection(view, semanticBlockSpan(view.state, line.from, line.to))).toBe(true);
    expect(scope(3)?.parent).toBeNull();
    expect(scope(4)?.parent).toBeNull();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    const expected = doc.replace('\nIndependent', '\n    Independent');
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.doc.line(4).text).toBe('    Another paragraph');
    expect(scope(3)?.parent?.range.from).toBe(view.state.doc.line(2).from);
    expect(scope(4)?.parent?.range.from).toBe(view.state.doc.line(2).from);
    expect(scope(3)?.range.kind).toBe('Paragraph');
    expect(scope(4)?.range.kind).toBe('Paragraph');
    if (semantic) expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to)))
      .toEqual(['    Independent paragraph']);
    else expect(show(view)).toBe(expected.replace('Independent', 'Independent|'));
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undoDepth(view.state)).toBe(depth + 1);
    const after = view.state.selection;
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(scope(4)?.parent).toBeNull();
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.eq(after)).toBe(true);
  });

  it('indents the second ordered marker with both genuinely owned paragraphs and reverses', () => {
    const doc = '1. First item\n2. Second item\n    Indented paragraph\n    Another paragraph';
    const view = mount(doc.replace('Second', 'Second|'));
    view.focus();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    const expected = '1. First item\n    1. Second item\n        Indented paragraph\n        Another paragraph';
    expect(view.state.doc.toString()).toBe(expected);
    expect(show(view)).toBe(expected.replace('Second', 'Second|'));
    const scope = (n: number) => sourceScopeAt(view.state, view.state.doc.line(n).from);
    expect(scope(3)?.parent?.range.from).toBe(view.state.doc.line(2).from);
    expect(scope(4)?.parent?.range.from).toBe(view.state.doc.line(2).from);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undoDepth(view.state)).toBe(depth + 1);
    const after = view.state.selection;
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.eq(after)).toBe(true);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
  });

  it('indents only the reported fourth ordered marker, preserving both prose lines and history', () => {
    const doc = '# Heading\nThis is a paragraph below the heading 1.\nxNumber one\n' +
      '1. Buller list created here\n2. Buller list created here\n3. Number 2\n4. Buller list created here\n' +
      'Quote block line 1 Line 2 Line 3\n    This is another line here\n> This is hwre\n>\n>\n>\n\nHey\n\n---\nthis is another line';
    const view = mount(doc.replace('4. Buller list created here', '4. Buller| list created here'));
    view.focus();
    const original = view.state.doc.toString();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    const expected = original.replace('4. Buller list created here', '    1. Buller list created here');
    expect(view.state.doc.toString()).toBe(expected);
    expect(show(view)).toBe(expected.replace('    1. Buller list created here', '    1. Buller| list created here'));
    expect(view.state.doc.line(8).text).toBe('Quote block line 1 Line 2 Line 3');
    expect(view.state.doc.line(9).text).toBe('    This is another line here');
    expect(view.state.doc.lines).toBe(original.split('\n').length);
    expect(undoDepth(view.state)).toBe(depth + 1);
    const after = view.state.selection;
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.eq(after)).toBe(true);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(original);
  });

  it('retains complete semantic list selection indentation and exact replay', () => {
    const doc = '- Zero\n- Parent\n  continuation';
    const view = mount('- Zero\n- Par|ent\n  continuation');
    view.focus();
    const from = view.state.doc.line(2).from;
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, from, view.state.doc.length))).toBe(true);
    const selection = view.state.selection;
    expect(selectedSemanticBlocks(view.state)?.map(unit => [unit.kind, view.state.sliceDoc(unit.from, unit.to)]))
      .toEqual([['ListItem', '- Parent\n  continuation']]);
    key(view, 'Tab', 9);
    const expected = '- Zero\n    - Parent\n      continuation';
    expect(view.state.doc.toString()).toBe(expected);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => [unit.kind, view.state.sliceDoc(unit.from, unit.to)]))
      .toEqual([['ListItem', '    - Parent\n      continuation']]);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });

  it('carries genuine continuation source from both the marker caret and a complete explicit selection', () => {
    const doc = '- Zero\n- Parent\n  continuation';
    const view = mount('- Zero\n- Par|ent\n  continuation');
    view.focus();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    expect(show(view)).toBe('- Zero\n    - Par|ent\n      continuation');
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('- Zero\n    - Par|ent\n      continuation');
    expect(undo(view)).toBe(true);
    view.dispatch({ selection: EditorSelection.single(doc.indexOf('- Parent'), doc.length) });
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe('- Zero\n    - Parent\n      continuation');
    expect(undoDepth(view.state)).toBe(depth + 1);
  });
});

describe('dedent into an adjacent explicit quote through the real editor', () => {
  it.each([
    ['- Parent\n    > A\n\n        > B|\n- Outside', '- Parent\n    > A\n    > B\n- Outside', 3],
    ['- Parent\n    > A\n\n\n        > B|\n- Outside', '- Parent\n    > A\n\n\n    > B\n- Outside', 5],
  ] as const)('reconciles actual nested quote dedent without losing intentional blanks: %s', (fixture, expected, line) => {
    const view = mount(fixture);
    view.focus();
    const original = view.state.doc.toString();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.main.head).toBe(view.state.doc.line(line).to);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it.each([
    ['> A\n\n    > B|\n> C', '> A\n> B\n> C', 2, 0],
    ['> A\n\n    > B|\n> C\n\nAfter', '> A\n> B\n> C\n\nAfter', 2, 1],
    ['> A\n\n\n    > B|\n> C', '> A\n\n\n> B\n> C', 4, 1],
  ] as const)('reconciles a complete compatible quote run and its external boundaries: %s', (fixture, expected, line, reserved) => {
    const view = mount(fixture);
    const original = view.state.doc.toString();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    view.focus();
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(blocks(view)).toEqual(expected.includes('After') ? ['Blockquote', 'Paragraph'] :
      expected.includes('\n\n\n') ? ['Blockquote', 'Blockquote'] : ['Blockquote']);
    expect(quoteLineCount(view)).toBe(3);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(reserved);
    expect(view.state.selection.main.head).toBe(view.state.doc.line(line).to);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(reserved);
  });

  it.each([
    ['    > This is a quote block|\n> This is also here', 1],
    ['> This is a quote block\n\n    > This is also here|', 2],
    ['  > This is a quote block|\n\n> This is also here', 1],
    ['> This is a quote block\n\n  > This is also here|', 2],
  ] as const)('joins the explicit quote without a structural gap: %s', (fixture, line) => {
    const view = mount(fixture);
    const original = view.state.doc.toString();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    const expected = '> This is a quote block\n> This is also here';
    view.focus();
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(blocks(view)).toEqual(['Blockquote']);
    expect(quoteLineCount(view)).toBe(2);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(view.state.selection.main.head).toBe(view.state.doc.line(line).to);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(blocks(view)).toEqual(['Blockquote']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
  });
});

describe('numbered list to quote creation and indentation through the real editor', () => {
  const prefix = '### For all the markdown formats below\n8. Table\n1. Heading\n2. Paragraph\n3. Quote block\n4. List items\n5. Divider\n6. Fenced code\n7. embeds (Note, image, PDF) and invalid embeds';
  const canonicalPrefix = '### For all the markdown formats below\n1. Table\n2. Heading\n3. Paragraph\n4. Quote block\n5. List items\n6. Divider\n7. Fenced code\n8. embeds (Note, image, PDF) and invalid embeds';
  it.each(['\n', '\n\n', '\n\n\n'])('keeps the existing writing line on quote activation (%j)', gap => {
    const view = mount(prefix + gap + '|');
    view.focus();
    type(view, '>');
    expect(show(view)).toBe(prefix + gap + '>|');
    type(view, ' ');
    expect(show(view)).toBe(prefix + gap + '> |');
    type(view, 'Thsi sis here Anther one');
    expect(show(view)).toBe(prefix + gap + '> Thsi sis here Anther one|');
    expect(blocks(view)).toEqual(['ATXHeading3', 'OrderedList', 'Blockquote']);
    expect(quoteLineCount(view)).toBe(1);
  });

  it.each([0, 1])('moves the complete compact two-line quote under item 7 from line %i', index => {
    const lines = ['> Thsi sis here Anther one', '> One more'];
    const before = prefix + '\n' + lines.map((line, i) => line + (index === i ? '|' : '')).join('\n');
    const after = canonicalPrefix + '\n' + lines.map((line, i) => '    ' + line + (index === i ? '|' : '')).join('\n');
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    expect(show(view)).toBe(after);
    expect(blocks(view)).toEqual(['ATXHeading3', 'OrderedList']);
    expect(quoteLineCount(view)).toBe(2);
    const rows = [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-quote-line')];
    const offset = rows[0]!.style.getPropertyValue('--list-indent-px');
    expect(parseFloat(offset)).toBeGreaterThan(0);
    const barOffsets = () => [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-quote-line, [data-quote-bridge]')]
      .map(el => el.style.getPropertyValue('--quote-bar-offset'));
    expect(barOffsets()).toEqual([offset, offset, offset]);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(barOffsets()).toEqual(['0px', '0px', '0px']);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
    expect(barOffsets()).toEqual([offset, offset, offset]);
  });
});

describe('quote indentation into an existing nested quote', () => {
  const parent = '7. embeds (Note, image, PDF) and invalid embeds';
  const canonicalParent = '1. embeds (Note, image, PDF) and invalid embeds';
  it.each([
    ['    > First\n> Second|', '    > First\n    > Second|'],
    ['    > First\n> Second|\n> Third', '    > First\n    > Second|\n    > Third'],
    ['    > First\n> Second\n> Third|', '    > First\n    > Second\n    > Third|'],
    ['    > First\n> Second|\n> Third\n\n\n> Outside', '    > First\n    > Second|\n    > Third\n\n> Outside'],
  ])('coalesces only the complete addressed quote at its actual destination: %s', (before, after) => {
    const view = mount(parent + '\n' + before);
    view.focus();
    const depth = undoDepth(view.state);
    const selection = view.state.selection;
    key(view, 'Tab', 9);
    expect(show(view)).toBe(canonicalParent + '\n' + after);
    const first = sourceScopeAt(view.state, view.state.doc.line(2).from);
    const last = sourceScopeAt(view.state, view.state.doc.line(after.includes('Third') ? 4 : 3).to);
    expect(first?.range.kind).toBe('Blockquote');
    expect(first?.parent?.range.kind).toBe('ListItem');
    expect(last).toBe(first);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(parent + '\n' + before);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(canonicalParent + '\n' + after);
  });

  it('refuses a nest that would silently appropriate the editable blank as a reserved gap', () => {
    const before = parent + '\n    > First\n\n> Second|';
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    expect(isStructuralSeparatorAt(view.state, view.state.doc.line(3).from)).toBe(false);
    key(view, 'Tab', 9);
    expect(show(view)).toBe(before);
    expect(isStructuralSeparatorAt(view.state, view.state.doc.line(3).from)).toBe(false);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('keeps a detached root paragraph independent of the preceding nested quote', () => {
    const before = parent + '\n    > First\n|> |Second';
    const view = mount(before);
    view.focus();
    const selection = view.state.selection;
    backspace(view);
    expect(view.state.doc.toString()).toBe(parent + '\n    > First\n\nSecond');
    const first = sourceScopeAt(view.state, view.state.doc.line(2).from);
    const second = sourceScopeAt(view.state, view.state.doc.line(4).from);
    expect(first?.range.kind).toBe('Blockquote');
    expect(second?.range.kind).toBe('Paragraph');
    expect(second?.parent).toBe(null);
    expect(view.contentDOM.querySelectorAll('.cm-quote-line[data-quote-lazy]')).toHaveLength(0);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(parent + '\n    > First\n\nSecond');
  });

  it('moves the whole quote after live typing and Enter, without remounting', () => {
    const view = mount(parent + '\n|');
    view.focus();
    type(view, '> First');
    enter(view);
    type(view, 'Second');
    expect(show(view)).toBe(parent + '\n> First\n> Second|');
    key(view, 'Tab', 9);
    expect(show(view)).toBe(canonicalParent + '\n    > First\n    > Second|');
    key(view, 'Tab', 9, true);
    expect(show(view)).toBe(canonicalParent + '\n> First\n> Second|');
  });

  it('moves the entire root quote from an unmarked continuation caret', () => {
    const before = parent + '\n> First\nSecond|';
    const after = canonicalParent + '\n    > First\n    Second|';
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    expect(show(view)).toBe(after);
    expect(undoDepth(view.state)).toBe(depth + 1);
    key(view, 'Tab', 9, true);
    expect(show(view)).toBe(before.replace(parent, canonicalParent));
    expect(undoDepth(view.state)).toBe(depth + 2);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(after);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(before.replace(parent, canonicalParent));
  });

  it.each([0, 1])('moves a complete compact root quote below the reported numbered item from either line: %i', index => {
    const lines = ['> First', '> Second'].map((line, i) => line + (i === index ? '|' : ''));
    const before = parent + '\n' + lines.join('\n');
    const after = canonicalParent + '\n' + lines.map(line => '    ' + line).join('\n');
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    expect(show(view)).toBe(after);
    expect(undoDepth(view.state)).toBe(depth + 1);
    key(view, 'Tab', 9, true);
    expect(show(view)).toBe(before.replace(parent, canonicalParent));
    expect(undoDepth(view.state)).toBe(depth + 2);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(after);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(before.replace(parent, canonicalParent));
  });
});

describe('whole multiline quote indentation through the real editor', () => {
  const quoteLines = ['> First', '> Second', '> Third'];
  const destinations = [
    ['- Parent', 'BulletList'],
    ['1. Parent', 'OrderedList'],
    ['- [ ] Parent', 'BulletList'],
    ['- [x] Parent', 'BulletList'],
  ] as const;
  it.each(destinations.flatMap(([parent, kind]) =>
    [0, 1, 2].map(index => ({ parent, kind, index }))))(
    'moves the entire quote under $parent from caret line $index', ({ parent, kind, index }) => {
    const lines = quoteLines.map((line, i) => line + (i === index ? '|' : ''));
    const before = parent + '\n' + lines.join('\n');
    const after = parent + '\n' + lines.map(line => '    ' + line).join('\n');
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9);
    expect(show(view)).toBe(after);
    expect(blocks(view)).toEqual([kind]);
    expect(sourceScopeAt(view.state, view.state.doc.line(2).from)?.parent?.range.kind).toBe('ListItem');
    expect(quoteLineCount(view)).toBe(3);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
    key(view, 'Tab', 9, true);
    expect(show(view)).toBe(before);
    expect(blocks(view)).toEqual([kind, 'Blockquote']);
    expect(quoteLineCount(view)).toBe(3);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(after);
  });

  it.each(['', 'Paragraph\n', '# Heading\n'])('consumes Tab on the entire root quote without a grammar-valid destination: %j', prefix => {
    for (const index of [0, 1, 2]) {
      const before = prefix + quoteLines.map((line, i) => line + (i === index ? '|' : '')).join('\n');
      const view = mount(before);
      view.focus();
      const depth = undoDepth(view.state);
      key(view, 'Tab', 9);
      expect(show(view)).toBe(before);
      key(view, 'Tab', 9, true);
      expect(show(view)).toBe(before);
      expect(undoDepth(view.state)).toBe(depth);
    }
  });

  it('moves an explicitly empty quoted line with its owner, preserving the caret and markers', () => {
    const before = '- Parent\n> First\n> |\n> Third';
    const after = '- Parent\n    > First\n    > |\n    > Third';
    const view = mount(before);
    view.focus();
    key(view, 'Tab', 9);
    expect(show(view)).toBe(after);
    expect(quoteLineCount(view)).toBe(3);
    key(view, 'Tab', 9, true);
    expect(show(view)).toBe(before);
  });

  it('moves only the addressed complete quote, not its independent neighbour across an editable blank', () => {
    const before = '- Parent\n> First\n> Second|\n\n\n> Outside';
    const view = mount(before);
    view.focus();
    key(view, 'Tab', 9);
    // Only the old root quote's reserved separator is obsolete.
    // The intentional blank and independent quote survive exactly.
    expect(show(view)).toBe('- Parent\n    > First\n    > Second|\n\n> Outside');
    expect(blocks(view)).toEqual(['BulletList', 'Blockquote']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe('- Parent\n    > First\n    > Second|\n\n> Outside');
  });
});

// The direct-parent quote matrix above does not exercise a quote
// leaving a nested item while remaining in the outer list. Use one
// common ownership/selection/history expectation across list families.
describe('nested structural exit matrix through the real editor', () => {
  const prefix = '# Heading\nThis is a paragraph below the heading 1.\n1. Number one\n2. Number 2\n- Buller list created here\n- Second bullet list item\n    This is another paragraph line';
  const quote = ['> Quote block line 1', '> Line 2', '> Line 3'];
  const children = ['- Child', '1. Child', '- [ ] Child', '- [x] Child', '- 🧅 Onion'];
  const cases = children.flatMap(child => [0, 1, 2, 3].map(mode => ({ child, mode })));
  it.each(cases)('dedents an entire quote one container level under $child (target=$mode)', ({ child, mode }) => {
    const semantic = mode === 3;
    const index = semantic ? 0 : mode;
    const base = prefix + '\n    ' + child + '\n';
    const before = base + quote.map((line, i) => '        ' + line + (i === index ? '|' : '')).join('\n') + '\n---';
    const expected = base + quote.map((line, i) => '    ' + line + (i === index ? '|' : '')).join('\n') + '\n\n---';
    const view = mount(before);
    view.focus();
    const quoteStart = view.state.doc.lineAt(base.length).from;
    const childStart = view.state.doc.lineAt(base.length - 2).from;
    const outerStart = view.state.doc.line(6).from;
    const outer = sourceScopeAt(view.state, outerStart);
    const nested = sourceScopeAt(view.state, childStart);
    const originalQuote = sourceScopeAt(view.state, quoteStart);
    expect(outer?.range.kind).toBe('ListItem');
    expect(nested?.range.kind).toBe('ListItem');
    expect(nested?.parent).toBe(outer);
    expect(originalQuote?.range.kind).toBe('Blockquote');
    expect(originalQuote?.parent).toBe(nested);
    if (semantic) {
      expect(applySemanticSelection(view, semanticBlockSpan(view.state, quoteStart, originalQuote!.range.to))).toBe(true);
    }
    const originalSelection = view.state.selection, depth = undoDepth(view.state);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(expected.replace('|', ''));
    if (!semantic) expect(show(view)).toBe(expected);
    const moved = sourceScopeAt(view.state, quoteStart);
    const retainedChild = sourceScopeAt(view.state, childStart);
    const retainedOuter = sourceScopeAt(view.state, outerStart);
    expect(moved?.range.kind).toBe('Blockquote');
    expect(moved?.parent).toBe(retainedOuter);
    expect(retainedChild?.parent).toBe(retainedOuter);
    expect(retainedChild!.range.to).toBeLessThan(quoteStart);
    expect(moved?.range.to).toBe(view.state.doc.line(view.state.doc.lineAt(quoteStart).number + 2).to);
    if (semantic) {
      expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([
        quote.map(line => '    ' + line).join('\n'),
      ]);
    }
    const movedSelection = view.state.selection;
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(before.replace('|', ''));
    expect(view.state.selection.eq(originalSelection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected.replace('|', ''));
    expect(view.state.selection.eq(movedSelection)).toBe(true);
  });
});

describe('already parsed quote dedent boundaries', () => {
  it.each([
    ['  > First\n  > Second|\n\n> Third', '> First\n> Second|\n> Third'],
    ['> First\n\n  > Second|\n  > Third', '> First\n> Second|\n> Third'],
    ['> First\n\n  > Second\n  > Third|\n\n> Fourth', '> First\n> Second\n> Third|\n> Fourth'],
    ['  > First\n  > Second|\n\n\n> Third', '> First\n> Second|\n\n\n> Third'],
  ])('dedents the whole quote, joining only across reserved gaps: %s', (before, after) => {
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9, true);
    expect(show(view)).toBe(after);
    expect(blocks(view)).toEqual(after.includes('\n\n\n') ? ['Blockquote', 'Blockquote'] : ['Blockquote']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(after.includes('\n\n\n') ? 1 : 0);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(show(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(show(view)).toBe(after);
  });

  it('does not consume an intentional extra blank when a quote loses its prefix', () => {
    const view = mount('  > First|\n\n\n> Second');
    view.focus();
    const source = view.state.doc.toString(), selection = view.state.selection;
    const depth = undoDepth(view.state);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe('> First\n\n\n> Second');
    expect(blocks(view)).toEqual(['Blockquote', 'Blockquote']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('> First\n\n\n> Second');
  });
});

describe('contextual indented code boundaries through the real editor', () => {
  it.each(['', '    '])('keeps the native writing line editable when Enter exposes indented code (%j)', prefix => {
    const source = 'Parent\n' + prefix + 'Before\n    Literal code';
    const view = mount('Parent\n' + prefix + 'Before|\n    Literal code');
    view.focus();
    const depth = undoDepth(view.state);
    enter(view);
    expect(blocks(view)).toEqual(['Paragraph', 'CodeBlock']);
    const roles = sourceBoundaryRoles(view.state)!;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    expect(line.text.trim()).toBe('');
    expect(isStructuralSeparatorAt(view.state, line.from)).toBe(false);
    expect(roles.structural.size).toBe(1);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(roles.editable.map(unit => unit.kind)).toEqual(['Paragraph', 'Paragraph', 'BlankLine', 'CodeBlock']);
    const entered = view.state.doc.toString(), selection = view.state.selection;
    expect(entered).toBe('Parent\n' + prefix + 'Before\n' + line.text + '\n\n    Literal code');
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(entered);
    expect(view.state.selection.eq(selection)).toBe(true);

    // Empty continuation Enter and Backspace must remain usable. The
    // reserved separator itself is never the writing destination.
    const beforeEnter = view.state.doc.toString();
    enter(view);
    expect(view.state.doc.toString()).not.toBe(beforeEnter);
    expect(isStructuralSeparatorAt(view.state, view.state.selection.main.head)).toBe(false);
    expect(blocks(view)).toEqual(['Paragraph', 'CodeBlock']);
    const beforeBackspace = view.state.doc.toString();
    backspace(view);
    expect(view.state.doc.toString()).not.toBe(beforeBackspace);
    expect(isStructuralSeparatorAt(view.state, view.state.selection.main.head)).toBe(false);
    expect(blocks(view)).toEqual(['Paragraph', 'CodeBlock']);
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it('preserves an already required code separator and removes only an extra editable line', () => {
    const view = mount('Before|\n\n    Literal code');
    view.focus();
    enter(view);
    expect(show(view)).toBe('Before\n|\n\n    Literal code');
    backspace(view);
    expect(show(view)).toBe('Before|\n\n    Literal code');
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it.each(['>'])('protects Tab and retains direct source conversion below media (%s)', marker => {
    const media = '![[Attachments/Pasted image 2.png]]';
    const source = media + '\n' + marker + ' This is here\n\nThis is para line here';
    const view = mount(media + '\n' + marker + ' This is here|\n\nThis is para line here');
    view.focus();
    key(view, 'Tab', 9);
    expect(view.state.doc.toString()).toBe(source);
    view.dispatch({ changes: { from: media.length + 1, insert: '    ' }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe(media + '\n\n    ' + marker + ' This is here\nThis is para line here');
    expect(blocks(view)).toEqual(['Paragraph', 'CodeBlock', 'Paragraph']);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    key(view, 'Tab', 9, true);
    expect(view.state.doc.toString()).toBe(source);
    expect(blocks(view)).toContain('Blockquote');
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(view.state.selection.main.head).toBe(view.state.doc.line(2).to);
  });
});
