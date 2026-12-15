// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, redo } from '@codemirror/commands';
import { codeFolding, ensureSyntaxTree, foldEffect, foldedRanges, syntaxTree } from '@codemirror/language';
import { getFoldRange } from '../fold/foldSemantics';

import { markdownLanguageExtension } from '../markdownLanguage';
import { recordClipboardText, clearClipboardTextEvidence } from '@shared/helpers/clipboardProvenance';

afterEach(clearClipboardTextEvidence);

import { externalPasteNormalization, serializeSemanticClipboardText } from './externalPaste';
import { semanticBlockSpan } from '../semanticBlockSelection/semanticBlockRanges';
import { normalizeExternalPaste } from './clipboardMarkdown';

describe('semantic clipboard source ownership', () => {
  function selected(doc: string, line: number, last = line) {
    const state = EditorState.create({ doc,
      extensions: [markdownLanguageExtension({ emojiLists: true }), EditorState.allowMultipleSelections.of(true)] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    const selection = semanticBlockSpan(state, state.doc.line(line).from, state.doc.line(last).from, 'hierarchical');
    expect(selection).not.toBeNull();
    return { state, selection: selection! };
  }

  it('copies an independent child and its descendants as standalone Markdown without changing source', () => {
    const doc = '- Parent\n    - Child\n        - Grandchild\n    - Second';
    const { state, selection } = selected(doc, 2);
    expect(serializeSemanticClipboardText(state, selection, 'hierarchical')).toBe('- Child\n    - Grandchild');
    expect(state.doc.toString()).toBe(doc);
    const parent = selected(doc, 1);
    expect(serializeSemanticClipboardText(parent.state, parent.selection, 'hierarchical')).toBe(doc);
  });

  it('keeps ordered starts, task metadata and relative descendants', () => {
    // A non-one ordered start must not interrupt the parent's
    // paragraph. Establish a real nested ordered list first.
    const doc = '- Parent\n\n    5. [x] Task @2026-12-14\n        - Child\n    6. Second';
    const { state, selection } = selected(doc, 3);
    expect(state.sliceDoc(selection.main.from, selection.main.to))
      .toBe('    5. [x] Task @2026-12-14\n        - Child');
    expect(serializeSemanticClipboardText(state, selection, 'hierarchical')).toBe('5. [x] Task @2026-12-14\n    - Child');
    expect(state.doc.toString()).toBe(doc);
  });

  it('retains selected sibling boundaries without copying the parent', () => {
    const doc = '- Parent\n    - First\n        - Child\n    - Second\n- Outside';
    const { state, selection } = selected(doc, 2, 4);
    expect(serializeSemanticClipboardText(state, selection, 'hierarchical')).toBe('- First\n    - Child\n- Second');
  });

  it('keeps the literal indentation inside an independently selected indented-code child', () => {
    const doc = '- Parent\n\n      literal\n      second\n- Outside';
    const { state, selection } = selected(doc, 3);
    expect(serializeSemanticClipboardText(state, selection, 'hierarchical')).toBe('    literal\n    second');
  });

  it('refuses a source run whose literal tab prefix cannot be removed by the exact space-only plan', () => {
    const doc = '- Parent\n\t- Child\n\t\t- Grandchild\n- Outside';
    const { state, selection } = selected(doc, 2);
    expect(serializeSemanticClipboardText(state, selection, 'hierarchical')).toBeNull();
    expect(state.doc.toString()).toBe(doc);
  });
});

describe('whole-fold clipboard source admission', () => {
  function folded(doc: string, lines: readonly number[]) {
    let state = EditorState.create({ doc,
      extensions: [markdownLanguageExtension({ emojiLists: true }), codeFolding()] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    for (const line of lines) {
      const fold = getFoldRange(state, state.doc.line(line));
      expect(fold).not.toBeNull();
      state = state.update({ effects: foldEffect.of(fold!) }).state;
    }
    return state;
  }

  it('serializes a complete collapsed section including nested folds and literal Markdown', () => {
    const section = '# Section\n**Body**\n## Child\nHidden';
    const doc = section + '\n# Next\nVisible';
    const state = folded(doc, [3, 1]);
    const selection = semanticBlockSpan(state, 0, 0, 'root', true);
    expect(selection).not.toBeNull();
    const reverse = EditorSelection.single(selection!.main.to, selection!.main.from);
    expect(serializeSemanticClipboardText(state, reverse, 'root', true)).toBe(section);
    expect(serializeSemanticClipboardText(state, reverse, 'root', false)).toBeNull();
    expect(serializeSemanticClipboardText(state, reverse)).toBe(doc.slice(reverse.main.from, reverse.main.to));
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(2);
  });

  it('copies a nested folded fence without consuming its relative literal indentation', () => {
    const doc = '- Parent\n\n    ~~~js\n      literal\n    ~~~\n\n    - Sibling';
    const state = folded(doc, [3]);
    const opening = state.doc.line(3).from;
    const selection = semanticBlockSpan(state, opening, opening);
    expect(selection).not.toBeNull();
    expect(serializeSemanticClipboardText(state, selection!)).toBe('  ~~~js\n    literal\n  ~~~');
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(1);
  });

  it('copies the complete fenced source and refuses a partial fold', () => {
    const fence = '\x60\x60\x60js\n  const a = 1;\n\x60\x60\x60';
    const state = folded(fence + '\nAfter', [1]);
    const selection = semanticBlockSpan(state, 0, 0, 'root', true);
    expect(selection).not.toBeNull();
    expect(serializeSemanticClipboardText(state, selection!, 'root', true)).toBe(fence);
    const opening = EditorSelection.single(0, state.doc.line(1).to);
    expect(serializeSemanticClipboardText(state, opening, 'root', true)).toBeNull();
    expect(foldedRanges(state).size).toBe(1);
  });
});

describe('normalizeExternalPaste', () => {
  it('compacts the Notion example', () => {
    expect(
      normalizeExternalPaste(
        'This is a normal text line\n\nAnother line here\n\n- [ ]  This is a task\n1. This is a ordered list item'
      )
    ).toBe(
      'This is a normal text line\nAnother line here\n- [ ] This is a task\n1. This is a ordered list item'
    );
  });

  it('collapses a run of blank lines to one, and treats whitespace-only lines as blank', () => {
    expect(normalizeExternalPaste('a\n\n\n\nb')).toBe('a\n\nb');
    expect(normalizeExternalPaste('a\n  \n\t\n \nb')).toBe('a\n\nb');
    expect(normalizeExternalPaste('a\n\nb')).toBe('a\nb');
  });

  it('reduces leading and trailing blank lines to one newline, and keeps a lone trailing newline', () => {
    expect(normalizeExternalPaste('\n\n\na')).toBe('\na');
    expect(normalizeExternalPaste('a\n\n\n')).toBe('a\n');
    expect(normalizeExternalPaste('a\n')).toBe('a\n');
    expect(normalizeExternalPaste('\n\n')).toBe('\n\n');
    expect(normalizeExternalPaste('')).toBe('');
  });

  it('normalizes CRLF and CR newlines', () => {
    expect(normalizeExternalPaste('a\r\n\r\nb\r\rc')).toBe('a\nb\nc');
  });

  it('removes extra spaces after a task marker only, for every list marker and checked state', () => {
    expect(
      normalizeExternalPaste(
        '- [ ]   a\n* [x]  b\n+ [X]   c\n1. [ ]  d\n   - [ ]   nested'
      )
    ).toBe('- [ ] a\n* [x] b\n+ [X] c\n1. [ ] d\n    - [ ] nested');
    expect(normalizeExternalPaste('- [ ] a  b\ntext [ ]   x\n- item   y')).toBe(
      '- [ ] a  b\ntext [ ]   x\n- item   y'
    );
  });

  it('keeps a fenced code block exactly, including blank lines, whitespace and task-like text', () => {
    const code = '```ts\n\n\n  - [ ]   not a task\n\n\ttabbed   \n\n```';

    expect(normalizeExternalPaste(`before\n\n${code}\n\nafter`)).toBe(
      `before\n${code}\nafter`
    );
    expect(normalizeExternalPaste('~~~\n\n\nx\n\n~~~')).toBe(
      '~~~\n\n\nx\n\n~~~'
    );
    // A longer fence is only closed by a fence at least as long; a shorter one inside is content.
    expect(normalizeExternalPaste('````\n```\n\n\n```\n````\n\nz')).toBe(
      '````\n```\n\n\n```\n````\nz'
    );
  });

  it('keeps list items, nested lists, headings, quotes and tables as they are, only compacting between blocks', () => {
    expect(
      normalizeExternalPaste(
        '# Title\n\n- a\n\n  - nested\n\n- b\n\n1. one\n\n2. two'
      )
    ).toBe('# Title\n- a\n    - nested\n- b\n1. one\n2. two');
    expect(normalizeExternalPaste('> quote\n\n> more\n\n## H')).toBe(
      '> quote\n> more\n## H'
    );
    expect(
      normalizeExternalPaste(
        '| a | b |\n|---|---|\n| 1 | 2 |\n\n| c |\n|---|\n| 3 |'
      )
    ).toBe('| a | b |\n|---|---|\n| 1 | 2 |\n\n| c |\n|---|\n| 3 |');
  });

  it('keeps the blank line wherever removing it would change the meaning', () => {
    // A plain line after a list item or a quote line would become its lazy continuation.
    expect(normalizeExternalPaste('- item\n\nparagraph')).toBe(
      '- item\n\nparagraph'
    );
    expect(normalizeExternalPaste('1. item\n\nparagraph')).toBe(
      '1. item\n\nparagraph'
    );
    expect(normalizeExternalPaste('> quote\n\nparagraph')).toBe(
      '> quote\n\nparagraph'
    );
    // A plain line after a table row would become a row; a table after a paragraph is no longer a table.
    expect(normalizeExternalPaste('| a |\n|---|\n| 1 |\n\ntext')).toBe(
      '| a |\n|---|\n| 1 |\n\ntext'
    );
    expect(normalizeExternalPaste('text\n\n| a |\n|---|\n| 1 |')).toBe(
      'text\n\n| a |\n|---|\n| 1 |'
    );
    // `---` / `===` right after a paragraph would make it a heading.
    expect(normalizeExternalPaste('text\n\n---\n\nmore')).toBe(
      'text\n\n---\nmore'
    );
    expect(normalizeExternalPaste('text\n\n===')).toBe('text\n\n===');
    // Blank lines inside indented code belong to the code.
    expect(normalizeExternalPaste('para\n\n    code a\n\n    code b')).toBe(
      'para\n    code a\n\n    code b'
    );
  });

  it('is idempotent on text that has no run of blank lines', () => {
    const once = normalizeExternalPaste(
      'a\n\nb\n\nc\n\n- [ ]  d\n\n```\n\nx\n\n```\n\ntext'
    );

    expect(normalizeExternalPaste(once)).toBe(once);
  });
});

describe('normalizeExternalPaste — escaped task markers', () => {
  it('restores a task marker an exporter escaped right after the list marker', () => {
    expect(normalizeExternalPaste('- \\[ \\] Unchecked task')).toBe('- [ ] Unchecked task');
    expect(normalizeExternalPaste('- \\[x\\] Checked task')).toBe('- [x] Checked task');
    expect(normalizeExternalPaste('* \\[X\\] a\n1. \\[ \\] b\n    - \\[ \\]  c')).toBe(
      '* [X] a\n1. [ ] b\n    - [ ] c'
    );
  });

  it('leaves an unescaped task and ordinary text alone', () => {
    expect(normalizeExternalPaste('- [ ] Unchecked task\n- [x] Checked task')).toBe(
      '- [ ] Unchecked task\n- [x] Checked task'
    );
    expect(normalizeExternalPaste('A normal line\n\nAnother line')).toBe('A normal line\nAnother line');
  });

  it('keeps escapes that are not a task marker at the start of a list item', () => {
    for (const literal of [
      'see \\[ \\] here',
      '\\[ \\] not in a list',
      '- note \\[ \\] mid-line',
      '- \\[link\\](x)',
      '- \\[ ] half escaped',
      '- \\\\[ \\\\] escaped backslash',
      '- \\[ \\]text',
      '    \\[ \\] indented code',
    ]) {
      expect(normalizeExternalPaste(literal)).toBe(literal);
    }
  });

  it('keeps an escaped marker inside fenced code exactly', () => {
    expect(normalizeExternalPaste('```\n- \\[ \\] code\n```')).toBe('```\n- \\[ \\] code\n```');
  });

  it('restores the tasks in a paste that mixes text, tasks and other list items', () => {
    expect(
      normalizeExternalPaste(
        'This is a normal text line\n\nAnother line here\n\n- \\[ \\] This is a task\n- \\[x\\] Done\n- plain item\n1. ordered'
      )
    ).toBe(
      'This is a normal text line\nAnother line here\n- [ ] This is a task\n- [x] Done\n- plain item\n1. ordered'
    );
  });
});

describe('normalizeExternalPaste — nested list indentation', () => {
  it('keeps sequential ordered items at one level', () => {
    expect(normalizeExternalPaste('1. First item\n2. Second item')).toBe('1. First item\n2. Second item');
  });

  it('re-indents a nested ordered list (3 spaces) to one Clutter level', () => {
    expect(normalizeExternalPaste('1. Parent item\n   1. Nested item')).toBe('1. Parent item\n    1. Nested item');
  });

  it('re-indents a nested bullet list (2 spaces) to one Clutter level', () => {
    expect(normalizeExternalPaste('- Parent item\n  - Nested item')).toBe('- Parent item\n    - Nested item');
  });

  it('nests an ordered list under a task and keeps the paragraph a paragraph', () => {
    expect(
      normalizeExternalPaste(
        'This is a normal text line\nAnother line here\n- [ ] This is a task\n  1. This is a ordered list item\n  2. wefwe'
      )
    ).toBe(
      'This is a normal text line\nAnother line here\n- [ ] This is a task\n    1. This is a ordered list item\n    2. wefwe'
    );
  });

  it('keeps mixed nesting by level', () => {
    expect(
      normalizeExternalPaste('Ordinary paragraph\n- First item\n  - Nested item\n    1. Deeper ordered item\n  - Back\n- Top')
    ).toBe(
      'Ordinary paragraph\n- First item\n    - Nested item\n        1. Deeper ordered item\n    - Back\n- Top'
    );
  });

  it('keeps text that is already indented 4 spaces per level exactly', () => {
    const text = '- a\n    - b\n        1. c\n- d';
    expect(normalizeExternalPaste(text)).toBe(text);
  });

  it('follows the parser: an item that does not reach its predecessor\'s content is a sibling', () => {
    expect(normalizeExternalPaste('1. a\n  2. b')).toBe('1. a\n2. b');
  });

  it('leaves a run alone when 4-space nesting could not keep its structure', () => {
    const wideMarker = '100. a\n     1. b';
    expect(normalizeExternalPaste(wideMarker)).toBe(wideMarker);
    const startsIndented = '  - a\n    - b';
    expect(normalizeExternalPaste(startsIndented)).toBe(startsIndented);
    const tabbed = '- a\n\t- b';
    expect(normalizeExternalPaste(tabbed)).toBe(tabbed);
    const code = '- a\n          - far past the parent';
    expect(normalizeExternalPaste(code)).toBe(code);
  });

  it('keeps list lines inside fenced code exactly', () => {
    expect(normalizeExternalPaste('```\n- a\n  - b\n```')).toBe('```\n- a\n  - b\n```');
  });

  it('keeps nesting identical to the source: the re-indented text parses to the same list tree', () => {
    const shape = (doc: string): string[] => {
      const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
      const out: string[] = [];
      let depth = 0;
      syntaxTree(state).iterate({
        enter: (node) => {
          if (/^(?:BulletList|OrderedList|ListItem)$/.test(node.name)) {
            out.push(`${depth}${node.name}`);
          }
          depth++;
        },
        leave: () => {
          depth--;
        },
      });
      return out;
    };

    for (const source of [
      '- [ ] This is a task\n  1. This is a ordered list item\n  2. wefwe',
      '1. Parent item\n   1. Nested item\n   2. Second',
      '- Parent item\n  - Nested item',
      'Ordinary paragraph\n\n- First item\n  - Nested item\n    1. Deeper ordered item',
      '- a\n    - b\n- c',
    ]) {
      expect(shape(normalizeExternalPaste(source))).toEqual(shape(source));
    }
  });
});

describe('external versus internal paste, through CodeMirror', () => {
  const views: EditorView[] = [];

  afterEach(() => {
    for (const view of views.splice(0)) {
      view.destroy();
    }
  });

  function mount(doc = ''): EditorView {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const view = new EditorView({
      state: EditorState.create({
        doc,
        extensions: [history(), externalPasteNormalization()],
      }),
      parent,
    });
    views.push(view);
    view.focus();
    return view;
  }

  /** A real `paste` event: CodeMirror's own handler reads `clipboardData` and applies its default insertion. */
  function paste(view: EditorView, text: string, html?: string): void {
    const data = new Map<string, string>([['text/plain', text]]);
    if (html) data.set('text/html', html);
    const event = new Event('paste', {
      bubbles: true,
      cancelable: true,
    }) as Event & { clipboardData: unknown };
    event.clipboardData = { getData: (type: string) => data.get(type) ?? '' };
    view.contentDOM.dispatchEvent(event);
  }

  /** A real copy or cut: CodeMirror builds the text (through `clipboardOutputFilter`) and writes it to `clipboardData`. */
  function copyOrCut(view: EditorView, type: 'copy' | 'cut'): string {
    let written = '';
    const event = new Event(type, {
      bubbles: true,
      cancelable: true,
    }) as Event & { clipboardData: unknown };
    event.clipboardData = {
      clearData: () => undefined,
      setData: (_type: string, value: string) => {
        written = value;
      },
    };
    view.contentDOM.dispatchEvent(event);
    return written;
  }

  const NOTION =
    'This is a normal text line\n\nAnother line here\n\n- [ ]  This is a task\n1. This is a ordered list item';
  const COMPACT =
    'This is a normal text line\nAnother line here\n- [ ] This is a task\n1. This is a ordered list item';

  it('compacts an external paste, with or without HTML on the clipboard', () => {
    const view = mount();
    paste(
      view,
      NOTION,
      '<p>This is a normal text line</p><p>Another line here</p>'
    );
    expect(view.state.doc.toString()).toBe(COMPACT);

    const second = mount();
    paste(second, NOTION);
    expect(second.state.doc.toString()).toBe(COMPACT);
  });

  it('collapses multiple blank lines from an external app', () => {
    const view = mount();
    paste(view, 'one\n\n\n\n\ntwo');
    expect(view.state.doc.toString()).toBe('one\n\ntwo');
  });

  it('pastes text copied in the same note exactly as it was, blank lines included', () => {
    const doc = 'keep\n\nthis   spacing\n\n\n- [ ]  odd\n';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: 0, head: doc.length } });
    expect(copyOrCut(view, 'copy')).toBe(doc);

    view.dispatch({ selection: { anchor: doc.length } });
    paste(view, doc);

    expect(view.state.doc.toString()).toBe(doc + doc);
  });

  it('pastes text copied in one note into another note exactly as it was', () => {
    const source = mount('a\n\nb\n\n\n```\n\nx\n\n```');
    source.dispatch({
      selection: { anchor: 0, head: source.state.doc.length },
    });
    const copied = copyOrCut(source, 'copy');

    const target = mount();
    paste(target, copied);

    expect(target.state.doc.toString()).toBe(source.state.doc.toString());
  });

  it('keeps formatting through cut and paste, and the cut text is gone from the source', () => {
    const doc = 'one\n\ntwo';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: 0, head: doc.length } });
    const cut = copyOrCut(view, 'cut');
    expect(view.state.doc.toString()).toBe('');

    paste(view, cut);

    expect(view.state.doc.toString()).toBe(doc);
  });

  it("normalizes again once an external copy replaces Clutter's", () => {
    const view = mount('a\n\nb');
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    copyOrCut(view, 'copy');

    const target = mount();
    paste(target, 'x\n\ny');

    expect(target.state.doc.toString()).toBe('x\ny');
  });

  it("treats text recorded by a Copy button (a code block's own text) as internal", () => {
    recordClipboardText('line\n\n\nafter blanks', 'source');
    const view = mount();
    paste(view, 'line\n\n\nafter blanks');

    expect(view.state.doc.toString()).toBe('line\n\n\nafter blanks');
  });

  it('replaces the selection, and one undo and redo reverse and reapply each paste', () => {
    const view = mount('start SEL end');
    const from = 'start '.length;
    view.dispatch({ selection: { anchor: from, head: from + 3 } });

    paste(view, 'p\n\nq');
    expect(view.state.doc.toString()).toBe('start p\nq end');

    undo(view);
    expect(view.state.doc.toString()).toBe('start SEL end');
    redo(view);
    expect(view.state.doc.toString()).toBe('start p\nq end');

    // Internal paste, too.
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    const copied = copyOrCut(view, 'copy');
    view.dispatch({
      selection: { anchor: 0 },
      annotations: Transaction.addToHistory.of(false),
    });
    paste(view, copied);
    const afterInternal = view.state.doc.toString();
    expect(afterInternal).toBe(copied + 'start p\nq end');
    undo(view);
    expect(view.state.doc.toString()).toBe('start p\nq end');
    redo(view);
    expect(view.state.doc.toString()).toBe(afterInternal);
  });

  it('keeps fenced code, nested and ordered lists, headings, quotes and tables from an external paste', () => {
    const view = mount();
    paste(
      view,
      '# H\n\n> quote\n\n- a\n\n  - nested\n\n1. one\n\n```\n\n- [ ]   code\n\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |'
    );

    expect(view.state.doc.toString()).toBe(
      // A table keeps the blank line before it (see `blankSeparates`); everything else is compacted.
      '# H\n> quote\n- a\n    - nested\n1. one\n```\n\n- [ ]   code\n\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |'
    );
  });

  it('pastes escaped tasks as tasks and nests the ordered list, and an internal copy keeps its text', () => {
    const view = mount();
    paste(view, 'Text\n\n- \\[ \\] This is a task\n  1. one\n  2. two');
    expect(view.state.doc.toString()).toBe('Text\n- [ ] This is a task\n    1. one\n    2. two');

    const internal = mount('- \\[ \\] kept\n  - nested');
    internal.dispatch({ selection: { anchor: 0, head: internal.state.doc.length } });
    const copied = copyOrCut(internal, 'copy');
    const other = mount();
    paste(other, copied);
    expect(other.state.doc.toString()).toBe('- \\[ \\] kept\n  - nested');
  });
});

/**
 * Fences indented four or more columns. Markdown reads four spaces as indented code, so plain text keeps that rule:
 * only the rich-HTML path, which indents a `<pre>` in a list item to the item's content column, opts in with
 * `indentedFences`. The expected plain-text outputs below are what `normalizeExternalPaste` produced before the option
 * existed (two blank lines collapse to one, because the backticks are not a fence there), so they pin "unchanged".
 */
describe('normalizeExternalPaste — fences indented four or more columns', () => {
  // [name, input, the plain-text result (unchanged), the result with `indentedFences` (the fence is recognised)]
  const CASES = [
    [
      'after other indented text',
      '    code\n    ```\n    a\n\n\n    b\n    ```',
      '    code\n    ```\n    a\n\n    b\n    ```',
      '    code\n    ```\n    a\n\n\n    b\n    ```',
    ],
    [
      'under a list item',
      '- a\n      ```\n      - x\n\n\n      y\n      ```',
      '- a\n      ```\n      - x\n\n      y\n      ```',
      '- a\n      ```\n      - x\n\n\n      y\n      ```',
    ],
    [
      'under a nested list item',
      '- a\n    - b\n      ```\n      - x\n\n\n      y\n      ```',
      '- a\n    - b\n      ```\n      - x\n\n      y\n      ```',
      '- a\n    - b\n      ```\n      - x\n\n\n      y\n      ```',
    ],
    [
      'a tilde fence under a wide-marker item',
      '10. a\n    ~~~\n    - x\n\n\n    y\n    ~~~',
      '10. a\n    ~~~\n    - x\n\n    y\n    ~~~',
      '10. a\n    ~~~\n    - x\n\n\n    y\n    ~~~',
    ],
  ] as const;

  it.each(CASES)('plain text keeps its previous treatment: %s', (_name, input, plain) => {
    expect(normalizeExternalPaste(input)).toBe(plain);
    expect(normalizeExternalPaste(input, { indentedFences: false })).toBe(plain);
  });

  it.each(CASES)('HTML-converted text keeps the code inside the fence: %s', (_name, input, _plain, recognised) => {
    expect(normalizeExternalPaste(input, { indentedFences: true })).toBe(recognised);
  });

  it('indented text that is not after a list item or indented line is never a fence, with the option on or off', () => {
    const input = 'text\n\n    ```\n    a\n\n\n    b\n    ```';
    const expected = 'text\n    ```\n    a\n\n    b\n    ```';

    expect(normalizeExternalPaste(input)).toBe(expected);
    expect(normalizeExternalPaste(input, { indentedFences: true })).toBe(expected);
  });

  it('fences indented 0–3 columns are recognised either way, and keep their blank lines', () => {
    for (const input of ['```\na\n\n\nb\n```', '   ```\n   a\n\n\n   b\n   ```', '- a\n  ```\n  - x\n\n\n  y\n  ```', '1. a\n   ```\n   y\n\n\n   z\n   ```']) {
      expect(normalizeExternalPaste(input)).toBe(input);
      expect(normalizeExternalPaste(input, { indentedFences: true })).toBe(input);
    }
  });

  it('the option leaves the other rules alone', () => {
    expect(normalizeExternalPaste('- [ ]  Task\n\n\n\ntext', { indentedFences: true })).toBe('- [ ] Task\n\ntext');
    expect(normalizeExternalPaste('- \\[ \\] Task', { indentedFences: true })).toBe('- [ ] Task');
    expect(normalizeExternalPaste('- \\[ \\] Task', { indentedFences: true, restoreEscapedTasks: false })).toBe('- \\[ \\] Task');
  });

  describe('through a real paste event (plain text takes the clipboard filter, which passes no options)', () => {
    const views: EditorView[] = [];

    afterEach(() => {
      for (const view of views.splice(0)) {
        view.destroy();
      }
    });

    function pasteText(text: string): string {
      const parent = document.body.appendChild(document.createElement('div'));
      const view = new EditorView({ state: EditorState.create({ doc: '', extensions: [externalPasteNormalization()] }), parent });
      views.push(view);
      const event = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
      event.clipboardData = { getData: (type: string) => (type === 'text/plain' ? text : '') };
      view.contentDOM.dispatchEvent(event);
      return view.state.doc.toString();
    }

    it.each(CASES)('plain-text paste: %s', (_name, input, plain) => {
      expect(pasteText(input)).toBe(plain);
    });
  });
});

/**
 * `origin: 'html'`: Markdown Clutter's own HTML conversion produced. A blank line in it separates independent blocks, so
 * it is kept where removing it would merge two tables or two quotes. The default origin (`text`) is
 * compacted exactly as before — the second column below is what `normalizeExternalPaste` returned before the option.
 */
describe('normalizeExternalPaste — origin', () => {
  const cases: [string, string, string, string][] = [
    // [name, input, text result (unchanged), html result]
    ['two tables', '| a |\n| --- |\n\n| b |\n| --- |', '| a |\n| --- |\n\n| b |\n| --- |', '| a |\n| --- |\n\n| b |\n| --- |'],
    ['three tables', '| a |\n| - |\n\n| b |\n| - |\n\n| c |\n| - |', '| a |\n| - |\n\n| b |\n| - |\n\n| c |\n| - |', '| a |\n| - |\n\n| b |\n| - |\n\n| c |\n| - |'],
    ['two quotes', '> q\n\n> r', '> q\n> r', '> q\n\n> r'],
    ['two paragraphs', 'a\n\nb', 'a\nb', 'a\nb'],
    ['a heading and a paragraph', '# H\n\nbody', '# H\nbody', '# H\nbody'],
    ['a paragraph and a list', 'x\n\n- y', 'x\n- y', 'x\n- y'],
    ['a fence and a paragraph', '```\ncode\n```\n\nz', '```\ncode\n```\nz', '```\ncode\n```\nz'],
    ['an embed between paragraphs', 'one\n\n![[Assets/a.png]]\n\ntwo', 'one\n![[Assets/a.png]]\ntwo', 'one\n![[Assets/a.png]]\ntwo'],
    ['a long gap', 'a\n\n\n\nb', 'a\n\nb', 'a\n\nb'],
  ];

  it.each(cases)('%s', (_name, input, text, html) => {
    expect(normalizeExternalPaste(input)).toBe(text);
    expect(normalizeExternalPaste(input, { origin: 'text' })).toBe(text);
    expect(normalizeExternalPaste(input, { origin: 'html' })).toBe(html);
  });
});
