// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorState, Transaction, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, redo } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';

import { markdownLanguageExtension } from '../markdownLanguage';
import { recordClipboardText, clearClipboardTextEvidence } from '@shared/helpers/clipboardProvenance';

afterEach(clearClipboardTextEvidence);

import { externalPasteNormalization } from './externalPaste';
import { pasteRouting } from './pasteRouting';
import { normalizeExternalPaste } from './clipboardMarkdown';

describe('normalizeExternalPaste', () => {
  it('preserves the Notion text representation exactly', () => {
    expect(
      normalizeExternalPaste(
        'This is a normal text line\n\nAnother line here\n\n- [ ]  This is a task\n1. This is a ordered list item'
      )
    ).toBe(
      'This is a normal text line\n\nAnother line here\n\n- [ ]  This is a task\n1. This is a ordered list item'
    );
  });

  it('preserves every blank and whitespace-only line', () => {
    expect(normalizeExternalPaste('a\n\n\n\nb')).toBe('a\n\n\n\nb');
    expect(normalizeExternalPaste('a\n  \n\t\n \nb')).toBe('a\n  \n\t\n \nb');
    expect(normalizeExternalPaste('a\n\nb')).toBe('a\n\nb');
  });

  it('preserves leading and trailing blank runs', () => {
    expect(normalizeExternalPaste('\n\n\na')).toBe('\n\n\na');
    expect(normalizeExternalPaste('a\n\n\n')).toBe('a\n\n\n');
    expect(normalizeExternalPaste('a\n')).toBe('a\n');
    expect(normalizeExternalPaste('\n\n')).toBe('\n\n');
    expect(normalizeExternalPaste('')).toBe('');
  });

  it('normalizes CRLF and CR newlines', () => {
    expect(normalizeExternalPaste('a\r\n\r\nb\r\rc')).toBe('a\n\nb\n\nc');
  });

  it('preserves task marker spacing for every list marker and checked state', () => {
    expect(
      normalizeExternalPaste(
        '- [ ]   a\n* [x]  b\n+ [X]   c\n1. [ ]  d\n   - [ ]   nested'
      )
    ).toBe('- [ ]   a\n* [x]  b\n+ [X]   c\n1. [ ]  d\n   - [ ]   nested');
    expect(normalizeExternalPaste('- [ ] a  b\ntext [ ]   x\n- item   y')).toBe(
      '- [ ] a  b\ntext [ ]   x\n- item   y'
    );
  });

  it('keeps a fenced code block exactly, including blank lines, whitespace and task-like text', () => {
    const code = '```ts\n\n\n  - [ ]   not a task\n\n\ttabbed   \n\n```';

    expect(normalizeExternalPaste(`before\n\n${code}\n\nafter`)).toBe(
      `before\n\n${code}\n\nafter`
    );
    expect(normalizeExternalPaste('~~~\n\n\nx\n\n~~~')).toBe(
      '~~~\n\n\nx\n\n~~~'
    );
    // A longer fence is only closed by a fence at least as long; a shorter one inside is content.
    expect(normalizeExternalPaste('````\n```\n\n\n```\n````\n\nz')).toBe(
      '````\n```\n\n\n```\n````\n\nz'
    );
  });

  it('preserves list items, nested lists, headings, quotes, tables and their gaps', () => {
    expect(
      normalizeExternalPaste(
        '# Title\n\n- a\n\n  - nested\n\n- b\n\n1. one\n\n2. two'
      )
    ).toBe('# Title\n\n- a\n\n  - nested\n\n- b\n\n1. one\n\n2. two');
    expect(normalizeExternalPaste('> quote\n\n> more\n\n## H')).toBe(
      '> quote\n\n> more\n\n## H'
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
      'text\n\n---\n\nmore'
    );
    expect(normalizeExternalPaste('text\n\n===')).toBe('text\n\n===');
    // Blank lines inside indented code belong to the code.
    expect(normalizeExternalPaste('para\n\n    code a\n\n    code b')).toBe(
      'para\n\n    code a\n\n    code b'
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
  it('preserves escaped task markers as literal source', () => {
    expect(normalizeExternalPaste('- \\[ \\] Unchecked task')).toBe('- \\[ \\] Unchecked task');
    expect(normalizeExternalPaste('- \\[x\\] Checked task')).toBe('- \\[x\\] Checked task');
    expect(normalizeExternalPaste('* \\[X\\] a\n1. \\[ \\] b\n    - \\[ \\]  c')).toBe(
      '* \\[X\\] a\n1. \\[ \\] b\n    - \\[ \\]  c'
    );
  });

  it('leaves an unescaped task and ordinary text alone', () => {
    expect(normalizeExternalPaste('- [ ] Unchecked task\n- [x] Checked task')).toBe(
      '- [ ] Unchecked task\n- [x] Checked task'
    );
    expect(normalizeExternalPaste('A normal line\n\nAnother line')).toBe('A normal line\n\nAnother line');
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

  it('preserves literal escaped markers in mixed text', () => {
    expect(
      normalizeExternalPaste(
        'This is a normal text line\n\nAnother line here\n\n- \\[ \\] This is a task\n- \\[x\\] Done\n- plain item\n1. ordered'
      )
    ).toBe(
      'This is a normal text line\n\nAnother line here\n\n- \\[ \\] This is a task\n- \\[x\\] Done\n- plain item\n1. ordered'
    );
  });
});

describe('normalizeExternalPaste — nested list indentation', () => {
  it('keeps sequential ordered items at one level', () => {
    expect(normalizeExternalPaste('1. First item\n2. Second item')).toBe('1. First item\n2. Second item');
  });

  it('preserves a nested ordered list with three spaces', () => {
    expect(normalizeExternalPaste('1. Parent item\n   1. Nested item')).toBe('1. Parent item\n   1. Nested item');
  });

  it('preserves a nested bullet list with two spaces', () => {
    expect(normalizeExternalPaste('- Parent item\n  - Nested item')).toBe('- Parent item\n  - Nested item');
  });

  it('nests an ordered list under a task and keeps the paragraph a paragraph', () => {
    expect(
      normalizeExternalPaste(
        'This is a normal text line\nAnother line here\n- [ ] This is a task\n  1. This is a ordered list item\n  2. wefwe'
      )
    ).toBe(
      'This is a normal text line\nAnother line here\n- [ ] This is a task\n  1. This is a ordered list item\n  2. wefwe'
    );
  });

  it('keeps mixed nesting by level', () => {
    expect(
      normalizeExternalPaste('Ordinary paragraph\n- First item\n  - Nested item\n    1. Deeper ordered item\n  - Back\n- Top')
    ).toBe(
      'Ordinary paragraph\n- First item\n  - Nested item\n    1. Deeper ordered item\n  - Back\n- Top'
    );
  });

  it('keeps text that is already indented 4 spaces per level exactly', () => {
    const text = '- a\n    - b\n        1. c\n- d';
    expect(normalizeExternalPaste(text)).toBe(text);
  });

  it('follows the parser: an item that does not reach its predecessor\'s content is a sibling', () => {
    expect(normalizeExternalPaste('1. a\n  2. b')).toBe('1. a\n  2. b');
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

  it('keeps exact source and parsed nesting', () => {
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
      expect(normalizeExternalPaste(source)).toBe(source);
      expect(shape(normalizeExternalPaste(source))).toEqual(shape(source));
    }
  });
});

describe('source-preserving paste ownership', () => {
  it.each(['para\n\n    code a\n\n    code b', 'para\n\n \tcode a\n\n \tcode b'])(
    'preserves actual indented code and its preceding gap', source => {
      const result = normalizeExternalPaste(source);
      expect(result).toBe(source);
      const state = EditorState.create({ doc: result, extensions: [markdownLanguageExtension()] });
      expect(syntaxTree(state).topNode.getChildren('CodeBlock')).toHaveLength(1);
    });
});

describe('external versus internal paste, through CodeMirror', () => {
  const views: EditorView[] = [];

  afterEach(() => {
    for (const view of views.splice(0)) {
      view.destroy();
    }
  });

  function mount(doc = '', extra: Extension[] = []): EditorView {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const view = new EditorView({
      state: EditorState.create({
        doc,
        extensions: [history(), externalPasteNormalization(), ...extra],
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
  it('preserves native external text, with or without an alternate HTML flavor', () => {
    const view = mount();
    paste(
      view,
      NOTION,
      '<p>This is a normal text line</p><p>Another line here</p>'
    );
    expect(view.state.doc.toString()).toBe(NOTION);

    const second = mount();
    paste(second, NOTION);
    expect(second.state.doc.toString()).toBe(NOTION);
  });

  it('preserves mixed-prefix code through the actual root clipboard routing', () => {
    const view = mount('', [markdownLanguageExtension(), pasteRouting(() => undefined)]);
    const source = ' \talpha\n \tbeta';
    paste(view, source);
    expect(view.state.doc.toString()).toBe(source);
    expect(syntaxTree(view.state).topNode.getChildren('CodeBlock')).toHaveLength(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('preserves multiple blank lines from an external app', () => {
    const view = mount();
    paste(view, 'one\n\n\n\n\ntwo');
    expect(view.state.doc.toString()).toBe('one\n\n\n\n\ntwo');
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

  it("preserves external text even after a different internal copy", () => {
    const view = mount('a\n\nb');
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    copyOrCut(view, 'copy');

    const target = mount();
    paste(target, 'x\n\ny');

    expect(target.state.doc.toString()).toBe('x\n\ny');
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
    expect(view.state.doc.toString()).toBe('start p\n\nq end');

    undo(view);
    expect(view.state.doc.toString()).toBe('start SEL end');
    redo(view);
    expect(view.state.doc.toString()).toBe('start p\n\nq end');

    // Internal paste, too.
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    const copied = copyOrCut(view, 'copy');
    view.dispatch({
      selection: { anchor: 0 },
      annotations: Transaction.addToHistory.of(false),
    });
    paste(view, copied);
    const afterInternal = view.state.doc.toString();
    expect(afterInternal).toBe(copied + 'start p\n\nq end');
    undo(view);
    expect(view.state.doc.toString()).toBe('start p\n\nq end');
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
      '# H\n\n> quote\n\n- a\n\n  - nested\n\n1. one\n\n```\n\n- [ ]   code\n\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |'
    );
  });

  it('preserves escaped tasks and original list indentation for both external and internal text', () => {
    const view = mount();
    paste(view, 'Text\n\n- \\[ \\] This is a task\n  1. one\n  2. two');
    expect(view.state.doc.toString()).toBe('Text\n\n- \\[ \\] This is a task\n  1. one\n  2. two');

    const internal = mount('- \\[ \\] kept\n  - nested');
    internal.dispatch({ selection: { anchor: 0, head: internal.state.doc.length } });
    const copied = copyOrCut(internal, 'copy');
    const other = mount();
    paste(other, copied);
    expect(other.state.doc.toString()).toBe('- \\[ \\] kept\n  - nested');
  });
});

/** Native text preserves actual code and all literal gaps. The existing
 * generated HTML conversion retains its separate fence expectations. */
describe('normalizeExternalPaste — fences indented four or more columns', () => {
  // [name, input, historical native output (evidence), current generated HTML output]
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

  it.each(CASES)('plain text preserves exact source: %s', (_name, input) => {
    expect(normalizeExternalPaste(input)).toBe(input);
    expect(normalizeExternalPaste(input, { origin: 'text' })).toBe(input);
  });

  it.each(CASES)('HTML-converted text keeps the code inside the fence: %s', (_name, input, _plain, recognised) => {
    expect(normalizeExternalPaste(input, { origin: 'html' })).toBe(recognised);
  });

  it('indented text that is not after a list item or indented line is never a fence, with the option on or off', () => {
    const input = 'text\n\n    ```\n    a\n\n\n    b\n    ```';
    const expected = 'text\n    ```\n    a\n\n    b\n    ```';

    expect(normalizeExternalPaste(input)).toBe(input);
    expect(normalizeExternalPaste(input, { origin: 'html' })).toBe(expected);
  });

  it('fences indented 0–3 columns are recognised either way, and keep their blank lines', () => {
    for (const input of ['```\na\n\n\nb\n```', '   ```\n   a\n\n\n   b\n   ```', '- a\n  ```\n  - x\n\n\n  y\n  ```', '1. a\n   ```\n   y\n\n\n   z\n   ```']) {
      expect(normalizeExternalPaste(input)).toBe(input);
      expect(normalizeExternalPaste(input, { origin: 'html' })).toBe(input);
    }
  });

  it('generated HTML still preserves literal escaped markers', () => {
    expect(normalizeExternalPaste('- \\[ \\] Task', { origin: 'html' })).toBe('- \\[ \\] Task');
    expect(normalizeExternalPaste('- [ ]  Task\n\n\n\ntext')).toBe('- [ ]  Task\n\n\n\ntext');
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

    it.each(CASES)('plain-text paste: %s', (_name, input) => {
      expect(pasteText(input)).toBe(input);
    });
  });
});

/**
 * Generated HTML still follows its previous conversion contract at
 * this checkpoint. Native text must retain the complete input.
 * Historical native outputs are retained in the fixture for comparison.
 */
describe('normalizeExternalPaste — origin', () => {
  const cases: [string, string, string, string][] = [
    // [name, input, historical native output, generated HTML result]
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

  it.each(cases)('%s', (_name, input, _legacyText, html) => {
    expect(normalizeExternalPaste(input)).toBe(input);
    expect(normalizeExternalPaste(input, { origin: 'text' })).toBe(input);
    expect(normalizeExternalPaste(input, { origin: 'html' })).toBe(html);
  });
});
