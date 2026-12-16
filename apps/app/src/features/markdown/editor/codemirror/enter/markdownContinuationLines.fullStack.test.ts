// @vitest-environment jsdom

// CodeMirror reads the platform once, at load, to decide what `Mod` is.
vi.hoisted(() => {
  Object.defineProperty(window.navigator, 'platform', { value: 'MacIntel', configurable: true });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureSyntaxTree } from '@codemirror/language';
import { redo, undo, undoDepth } from '@codemirror/commands';
import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { createEditorView } from '../createEditorView';
import { isStructuralSeparatorAt } from '../block-ownership/sourceBlockPartition';
import { listItemAtMarker, listItemMarker } from '../block-ownership/listMarkerSource';
import { taskCompletionRemovalRanges, taskMarkerOnLine } from '../task/taskEngagement';

/**
 * Enter and Backspace on list continuation lines, through the editor built the way the app builds it
 * (`createEditorView` + `buildEditorExtensions`, every real keymap and precedence) with real `keydown` events.
 *
 * Clutter indents continuation paragraphs by source — the line's own leading whitespace, four spaces per unit —
 * not by the parent list marker's width, which is what CodeMirror's Markdown list commands model. So on a
 * continuation line Enter is the generic newline-and-indent and Backspace the generic character delete; on marker
 * lines (and in blockquotes) the Markdown commands still run. Every case asserts the resulting source and the caret.
 *
 * `|` marks the caret in fixtures and results.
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

function mount(source: string): EditorView {
  const pos = source.indexOf('|');
  const doc = source.replace('|', '');
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = createEditorView({
    doc,
    parent,
    extensions: buildEditorExtensions({ ...REQUIRED, readOnly: false, hostPageId: 'test-page' }),
  });
  view.dispatch({ selection: EditorSelection.cursor(pos) });
  ensureSyntaxTree(view.state, doc.length, 5000);
  mounted.push(view);
  return view;
}

function press(view: EditorView, key: 'Enter' | 'Backspace' | 'Delete', shiftKey = false): boolean {
  const event = new KeyboardEvent('keydown', {
    key,
    code: key,
    keyCode: key === 'Enter' ? 13 : key === 'Backspace' ? 8 : 46,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  view.contentDOM.dispatchEvent(event);
  return event.defaultPrevented;
}

function shown(view: EditorView): string {
  const head = view.state.selection.main.head;
  const text = view.state.doc.toString();
  return text.slice(0, head) + '|' + text.slice(head);
}

const enter = (source: string) => {
  const view = mount(source);
  press(view, 'Enter');
  return shown(view);
};
const backspace = (source: string) => {
  const view = mount(source);
  press(view, 'Backspace');
  return shown(view);
};

describe('Enter on a continuation paragraph keeps its own source indentation', () => {
  it.each([
    ['unordered -', '- item\n\n    para|', '- item\n\n    para\n    |'],
    ['unordered +', '+ item\n\n    para|', '+ item\n\n    para\n    |'],
    ['unordered *', '* item\n\n    para|', '* item\n\n    para\n    |'],
    ['numbered', '1. item\n\n    para|', '1. item\n\n    para\n    |'],
    ['incomplete task', '- [ ] task\n\n    para|', '- [ ] task\n\n    para\n    |'],
    ['completed task', '- [x] task\n\n    para|', '- [x] task\n\n    para\n    |'],
    ['nested list', '- a\n    - b\n\n        para|', '- a\n    - b\n\n        para\n        |'],
    ['directly under the item, no blank line', '- item\n    para|', '- item\n    para\n    |'],
    ['two indentation levels', '- item\n\n        para|', '- item\n\n        para\n        |'],
    ['three indentation levels', '- item\n\n            para|', '- item\n\n            para\n            |'],
    ['under a blockquote-free numbered nested item', '1. a\n    1. b\n\n        para|', '1. a\n    1. b\n\n        para\n        |'],
  ])('%s', (_name, before, after) => {
    expect(enter(before)).toBe(after);
  });

  it('splits an indented paragraph in the middle, both halves keeping the indentation', () => {
    expect(enter('- item\n\n    pa|ra')).toBe('- item\n\n    pa\n    |ra');
  });

  it('keeps every line of a multiline continuation at its indentation', () => {
    expect(enter('- item\n\n    one\n    two|')).toBe('- item\n\n    one\n    two\n    |');
  });

  it('replaces a selection and puts the caret on the indented new line', () => {
    const view = mount('- item\n\n    pa|ra');
    view.dispatch({ selection: EditorSelection.range(view.state.doc.length - 2, view.state.doc.length) });
    press(view, 'Enter');
    expect(shown(view)).toBe('- item\n\n    pa\n    |');
  });

  it('a second Enter on the now-empty indented line removes one unit, as before', () => {
    const view = mount('- item\n\n    para|');
    press(view, 'Enter');
    press(view, 'Enter');
    expect(view.state.doc.toString().startsWith('- item\n\n    para\n')).toBe(true);
    expect(view.state.doc.line(view.state.doc.lines).text.length).toBeLessThan(4);
  });
});

describe('visible heading Enter through the mounted root editor', () => {
  it.each([
    ['# |Title', '\n# |Title'],
    ['###### |Title', '\n###### |Title'],
    ['## |', '|'],
    ['|Title\n===', '\n|Title\n==='],
    ['Ti|tle\n---', 'Ti\n---\n|tle'],
    ['Title|\n===', 'Title\n===\n|'],
  ])('retains heading source, exact caret and root history: %s', (before, after) => {
    const view = mount(before);
    press(view, 'Enter');
    expect(shown(view)).toBe(after);
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(shown(view)).toBe(after);
  });
});

describe('Enter elsewhere is unchanged', () => {
  it('a normal paragraph and an indented paragraph outside a list', () => {
    expect(enter('plain|')).toBe('plain\n|');
    expect(enter('    indented|')).toBe('    indented\n    |');
  });

  it('continues an actual marker line: unordered, numbered, tasks, nested', () => {
    expect(enter('- item|')).toBe('- item\n- |');
    expect(enter('1. item|')).toBe('1. item\n2. |');
    expect(enter('- [ ] task|')).toBe('- [ ] task\n- [ ] |');
    expect(enter('- [x] task|')).toBe('- [x] task\n- [ ] |');
    expect(enter('- a\n    - b|')).toBe('- a\n    - b\n    - |');
  });

  it('splitting a marker line at its content start keeps the marker and separator', () => {
    expect(enter('- |Text')).toBe('- \n- |Text');
    expect(enter('- [ ] |Text')).toBe('- [ ] \n- [ ] |Text');
    expect(enter('1. |Text')).toBe('1. \n2. |Text');
  });

  it('exits an empty item', () => {
    expect(enter('- item\n- |')).toBe('- item\n|');
    expect(enter('1. item\n2. |')).toBe('1. item\n|');
    expect(enter('- [ ] task\n- [ ] |')).toBe('- [ ] task\n|');
  });

  it.each([
    ['- item', '- '], ['1. item', '2. '], ['- [ ] task', '- [ ] '],
  ] as const)('keeps the caret on the editable exit line and does not accumulate blanks (%s)', (item, marker) => {
    const view = mount(item + '|\n\nOutside');
    view.focus();
    for (let cycle = 0; cycle < 3; cycle++) {
      press(view, 'Enter');
      expect(shown(view)).toBe(item + '\n' + marker + '|\n\nOutside');
      press(view, 'Backspace');
      expect(shown(view)).toBe(item + '\n|\n\nOutside');
      expect(isStructuralSeparatorAt(view.state, view.state.selection.main.head)).toBe(false);
      press(view, 'Backspace');
      expect(shown(view)).toBe(item + '|\n\nOutside');
      expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(0);
    }
  });

  it('keeps a blockquote prefix, including a quoted list', () => {
    expect(enter('> quoted|')).toBe('> quoted\n> |');
    expect(enter('> - q|')).toBe('> - q\n> - |');
  });

  it.each([
    ['> - q\n>\n>     para|', '> - q\n>\n>     para\n>     |'],
    ['> - q\n>\n>     pa|ra', '> - q\n>\n>     pa\n>     |ra'],
    ['> 1. q\n>\n>     pa|ra', '> 1. q\n>\n>     pa\n>     |ra'],
  ])('preserves the physical prefix of quoted-list continuation: %s', (before, after) => {
    const view = mount(before);
    press(view, 'Enter');
    expect(shown(view)).toBe(after);
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(shown(view)).toBe(after);
  });

  it('inside a code block the generic newline keeps the indentation', () => {
    expect(enter('```\n    code|\n```')).toBe('```\n    code\n    |\n```\n');
  });
});

describe('completed task split retains completion ownership (UX 16)', () => {
  const date = '@completed:2026-08-31';
  it.each([
    ['start', '- [x] |Done ' + date, '- [x] ' + date + '\n- [ ] |Done'],
    ['middle', '- [x] Do|ne ' + date, '- [x] Do ' + date + '\n- [ ] |ne'],
    ['visible end', '- [x] Done| ' + date, '- [x] Done ' + date + '\n- [ ] |'],
    ['ordered middle', '3. [x] Do|ne ' + date + '\n4. Next', '1. [x] Do ' + date + '\n2. [ ] |ne\n3. Next'],
  ])('keeps the date on the original checked task at %s for Enter and Shift-Enter', (_edge, before, after) => {
    for (const shift of [false, true]) {
      const view = mount(before);
      view.focus();
      expect(press(view, 'Enter', shift)).toBe(true);
      expect(shown(view)).toBe(after);
      expect(undoDepth(view.state)).toBe(1);
      expect(undo(view)).toBe(true);
      expect(shown(view)).toBe(before);
      expect(redo(view)).toBe(true);
      expect(shown(view)).toBe(after);
    }
  });
});


describe('task Enter preserves all marker-owned completion metadata', () => {
  const first = '@completed:2026-08-30';
  const second = '@completed:2026-08-31';
  const third = '@completed:2026-09-01';

  function datesAt(view: EditorView, row: number) {
    const line = view.state.doc.line(row);
    expect(ensureSyntaxTree(view.state, view.state.doc.length, 100)).not.toBeNull();
    const marker = taskMarkerOnLine(view.state, line);
    expect(marker).not.toBeNull();
    return taskCompletionRemovalRanges(view.state, marker!).map(range =>
      view.state.sliceDoc(range.tokenFrom, range.to));
  }

  it.each([
    ['repeated trailing dates', '- [x] A|B ' + first + ' ' + second,
      '- [x] A ' + first + ' ' + second + '\n- [ ] |B', 1, [first, second]],
    ['at the visible end', '- [x] AB|  ' + first + '  ' + second + ' ',
      '- [x] AB  ' + first + '  ' + second + ' \n- [ ] |', 1, [first, second]],
    ['nonterminal incoming date', '- [x] A|B ' + first + ' C',
      '- [x] A ' + first + '\n- [ ] |B C', 1, [first]],
    ['nonterminal retained date', '- [x] A ' + first + ' B|C',
      '- [x] A ' + first + ' B\n- [ ] |C', 1, [first]],
    ['retained raw suffix interpretation', '- [x] A ' + first + '! B|C',
      '- [x] A ' + first + '! B\n- [ ] |C', 1, [first]],
    ['mixed positions and repeated dates', '- [x] A ' + first + ' B|C ' + second + ' D ' + third,
      '- [x] A ' + first + ' B ' + second + ' ' + third + '\n- [ ] |C D', 1, [first, second, third]],
    ['completion-only start', '- [x] |' + first + ' ' + second,
      '- [x] ' + first + ' ' + second + '\n- [ ] |', 1, [first, second]],
    ['completion-only raw end', '- [x] ' + first + '|',
      '- [x] ' + first + '\n- [ ] |', 1, [first]],
    ['unchecked marker with existing metadata', '- [ ] A|B ' + first,
      '- [ ] A ' + first + '\n- [ ] |B', 1, [first]],
    ['non-dash checked marker', '* [X] A|B ' + first + ' C',
      '* [X] A ' + first + '\n* [ ] |B C', 1, [first]],
    ['nested numbered marker and adjacent task', '- Parent\n    1. [x] A|B ' + first + ' C\n    2. [x] Later ' + second,
      '- Parent\n    1. [x] A ' + first + '\n    2. [ ] |B C\n    3. [x] Later ' + second, 2, [first]],
    ['literal metadata is ordinary text', '- [x] A|B `' + second + '` ' + first,
      '- [x] A ' + first + '\n- [ ] |B `' + second + '`', 1, [first]],
    ['visible date is ordinary text', '- [x] A|B @2026-09-02 ' + first,
      '- [x] A ' + first + '\n- [ ] |B @2026-09-02', 1, [first]],
  ] as const)('splits %s without losing or reassigning concealed occurrences', (_kind, before, after, row, dates) => {
    for (const shift of [false, true]) {
      const view = mount(before);
      view.focus();
      expect(datesAt(view, row)).toEqual(dates);
      expect(press(view, 'Enter', shift)).toBe(true);
      expect(shown(view)).toBe(after);
      expect(datesAt(view, row)).toEqual(dates);
      expect(datesAt(view, row + 1)).toEqual([]);
      expect(undoDepth(view.state)).toBe(1);
      expect(undo(view)).toBe(true);
      expect(shown(view)).toBe(before);
      expect(redo(view)).toBe(true);
      expect(shown(view)).toBe(after);
      expect(datesAt(view, row)).toEqual(dates);
      expect(datesAt(view, row + 1)).toEqual([]);
    }
  });

  it.each([
    ['crosses an inline occurrence', '- [x] A|bc ' + first + ' DeF ' + second,
      'bc ' + first + ' De', '- [x] A ' + first + ' ' + second + '\n- [ ] |F', [first, second]],
    ['all visible text and completion suffix', '- [x] |AB ' + first + ' ' + second,
      'AB ' + first + ' ' + second, '- [x] ' + first + ' ' + second + '\n- [ ] |', [first, second]],
    ['includes trailing physical whitespace', '- [x] |AB ' + first + '  ',
      'AB ' + first + '  ', '- [x] ' + first + '  \n- [ ] |', [first]],
    ['starts inside concealed source', '- [x] A @completed:2026-|08-30 bcD',
      '08-30 bc', '- [x] A ' + first + '\n- [ ] |D', [first]],
  ] as const)('retains concealed tokens when replacing a selection that %s', (_kind, before, selected, after, dates) => {
    for (const shift of [false, true]) {
      for (const reverse of [false, true]) {
        const view = mount(before);
        view.focus();
        const from = view.state.selection.main.head;
        const to = from + selected.length;
        const selection = EditorSelection.single(reverse ? to : from, reverse ? from : to);
        view.dispatch({ selection });
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(view.state.sliceDoc(from, to)).toBe(selected);
        expect(datesAt(view, 1)).toEqual(dates);
        expect(press(view, 'Enter', shift)).toBe(true);
        expect(shown(view)).toBe(after);
        expect(datesAt(view, 1)).toEqual(dates);
        expect(datesAt(view, 2)).toEqual([]);
        expect(undoDepth(view.state)).toBe(1);
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(before.replace('|', ''));
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(redo(view)).toBe(true);
        expect(shown(view)).toBe(after);
      }
    }
  });

  it('refuses changing a malformed raw completion value while preserving its parsed token', () => {
    const before = '- [x] A|B ' + first + '! C';
    const view = mount(before);
    expect(datesAt(view, 1)).toEqual([first]);
    press(view, 'Enter');
    expect(shown(view)).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('keeps the original completion-only task when the fresh empty task exits', () => {
    const view = mount('- [x] |' + first);
    press(view, 'Enter');
    expect(shown(view)).toBe('- [x] ' + first + '\n- [ ] |');
    press(view, 'Enter');
    expect(shown(view)).toBe('- [x] ' + first + '\n|');
    expect(datesAt(view, 1)).toEqual([first]);
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe('- [x] ' + first + '\n- [ ] |');
  });
});

describe('selected visible marker-line text continuation (UX 16 and 21)', () => {
  const date = '@completed:2026-08-31';

  it.each([
    ['bullet', '- A|bcD', '- A\n- |D'],
    ['ordered', '3. A|bcD\n4. Next', '1. A\n2. |D\n3. Next'],
    ['unchecked task', '- [ ] A|bcD', '- [ ] A\n- [ ] |D'],
    ['checked task', '- [x] A|bcD ' + date, '- [x] A ' + date + '\n- [ ] |D'],
    ['ordered checked task', '3. [x] A|bcD ' + date + '\n4. Next',
      '1. [x] A ' + date + '\n2. [ ] |D\n3. Next'],
    ['content start', '- |bcD', '- \n- |D'],
    ['content end', '- A|bc', '- A\n- |'],
    ['all visible checked text', '- [x] |bc ' + date, '- [x] ' + date + '\n- [ ] |'],
  ])('replaces selected visible text on %s and retains marker and completion ownership', (_kind, before, after) => {
    for (const shift of [false, true]) {
      for (const reverse of [false, true]) {
        const view = mount(before);
        view.focus();
        const from = view.state.selection.main.head;
        const to = from + 2;
        const selection = EditorSelection.single(reverse ? to : from, reverse ? from : to);
        view.dispatch({ selection });
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(view.state.sliceDoc(from, to)).toBe('bc');
        expect(undoDepth(view.state)).toBe(0);
        expect(press(view, 'Enter', shift)).toBe(true);
        expect(shown(view)).toBe(after);
        expect(view.state.selection.main.empty).toBe(true);
        expect(undoDepth(view.state)).toBe(1);
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(before.replace('|', ''));
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(redo(view)).toBe(true);
        expect(shown(view)).toBe(after);
        expect(view.state.selection.main.empty).toBe(true);
      }
    }
  });
});


describe('remaining selected-text continuation contexts (UX 17, 21 and 22)', () => {
  // A real canonical 9→10 transition, not an irregular list starting at 9.
  const numberedPrefix = Array.from({ length: 8 }, (_, i) => (i + 1) + '. Earlier\n').join('');
  it.each([
    ['bullet chain', '- - A|bcD', 'bc', '- - A\n- |D'],
    ['ordered chain', '1. 1. A|bcD\n2. Later', 'bc', '1. 1. A\n2. |D\n3. Later'],
    ['mixed chain', '1. - A|bcD', 'bc', '1. - A\n2. |D'],
    ['genuine nested bullet', '- Parent\n    - A|bcD', 'bc', '- Parent\n    - A\n    - |D'],
    ['quote', '> A|bcD', 'bc', '> A\n> |D'],
    ['quoted bullet', '> - A|bcD', 'bc', '> - A\n> - |D'],
    ['ATX heading start', '# |bcD', 'bc', '\n# |D'],
    ['ATX heading middle', '# A|bcD', 'bc', '# A\n|D'],
    ['Setext heading middle', 'A|bcD\n---', 'bc', 'A\n---\n|D'],
    ['full heading selection ATX H1', '# |Title', 'Title', '\n# |'],
    ['full heading selection ATX H6', '###### |Title', 'Title', '\n###### |'],
    ['full heading selection Setext H1', '|Title\n===', 'Title', '\n|'],
    ['full heading selection Setext H2', '|Title\n---', 'Title', '\n|'],
    ['literal fenced body', '~~~\nA|bcD\n~~~\n', 'bc', '~~~\nA\n|D\n~~~\n'],
    ['cross-line prose', 'a|bc\nsecond\nthird', 'bc\nsecond\nth', 'a\n|ird'],
    ['parent marker-line bullet', '- A|bcD\n    - Child', 'bc', '- A\n- |D\n    - Child'],
    ['parent marker-line ordered width growth', numberedPrefix + '9. A|bcD\n    1. Child\n10. Later', 'bc',
      numberedPrefix + '9. A\n10. |D\n    1. Child\n11. Later'],
    ['parent marker-line unchecked task', '- [ ] A|bcD\n    - Child', 'bc',
      '- [ ] A\n- [ ] |D\n    - Child'],
    ['parent marker-line completed task', '- [x] A|bcD @completed:2026-08-31\n    - Child', 'bc',
      '- [x] A @completed:2026-08-31\n- [ ] |D\n    - Child'],
    ['parent marker-line collapsed completed task', '- [x] A|D @completed:2026-08-31\n    - Child', '',
      '- [x] A @completed:2026-08-31\n- [ ] |D\n    - Child'],
  ])('retains the continuation context for %s', (_kind, before, removed, after) => {
    for (const shift of [false, true]) {
      for (const reverse of [false, true]) {
        const view = mount(before);
        view.focus();
        const from = view.state.selection.main.head;
        const to = from + removed.length;
        const selection = EditorSelection.single(reverse ? to : from, reverse ? from : to);
        view.dispatch({ selection });
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(view.state.sliceDoc(from, to)).toBe(removed);
        const parentCase = _kind.startsWith('parent marker-line');
        const markerRow = view.state.doc.lineAt(from).number;
        if (parentCase) {
          const tree = ensureSyntaxTree(view.state, view.state.doc.length, 100);
          expect(tree).not.toBeNull();
          const original = listItemAtMarker(view.state, view.state.doc.line(markerRow).from);
          expect(original?.to).toBeGreaterThan(view.state.doc.line(markerRow).to);
          expect((original?.getChildren('BulletList').length ?? 0) + (original?.getChildren('OrderedList').length ?? 0)).toBe(1);
        }
        expect(undoDepth(view.state)).toBe(0);
        expect(press(view, 'Enter', shift)).toBe(true);
        expect(shown(view)).toBe(after);
        expect(view.state.selection.main.empty).toBe(true);
        if (parentCase) {
          expect(ensureSyntaxTree(view.state, view.state.doc.length, 100)).not.toBeNull();
          const left = listItemAtMarker(view.state, view.state.doc.line(markerRow).from);
          const right = listItemAtMarker(view.state, view.state.doc.line(markerRow + 1).from);
          expect(left?.to).toBeLessThanOrEqual(view.state.doc.line(markerRow).to);
          expect(right?.to).toBeGreaterThan(view.state.doc.line(markerRow + 1).to);
          const children = [...(right?.getChildren('BulletList') ?? []), ...(right?.getChildren('OrderedList') ?? [])];
          expect(children).toHaveLength(1);
          // The parser may include residual indentation in a list
          // container's span. Assert the actual child marker and exact
          // physical line, rather than assuming the container starts there.
          const childItems = children[0]!.getChildren('ListItem');
          expect(childItems).toHaveLength(1);
          const childMarker = listItemMarker(childItems[0]!);
          const childLine = view.state.doc.line(markerRow + 2);
          expect(childMarker?.from).toBe(childLine.from + 4);
          expect(childMarker?.name).toBe('ListMark');
          expect(childItems[0]!.to).toBe(childLine.to);
          expect(childLine.text).toBe(_kind.includes('ordered') ? '    1. Child' : '    - Child');
        }
        expect(undoDepth(view.state)).toBe(1);
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(before.replace('|', ''));
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(redo(view)).toBe(true);
        expect(shown(view)).toBe(after);
        expect(view.state.selection.main.empty).toBe(true);
      }
    }
  });
});

describe('protected deletion through the mounted root keyboard owner', () => {
  it.each([
    ['~~~js\n|body\n~~~\n', 'Backspace'],
    ['~~~js\nbody|\n~~~\n', 'Delete'],
    ['~~~\n|\n~~~\n', 'Backspace'],
    ['~~~\n|\n~~~\n', 'Delete'],
    ['- [x] Done @completed:2026-08-31|', 'Backspace'],
    ['- [x] Done |@completed:2026-08-31', 'Delete'],
    ['- [x] Done |@completed:2026-08-31', 'Backspace'],
  ] as const)('preserves protected source and caret: %s / %s', (before, key) => {
    const view = mount(before);
    const source = shown(view);
    const depth = undoDepth(view.state);
    view.focus();
    press(view, key);
    expect(shown(view)).toBe(source);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it.each([
    ['~~~\nfirst\n|second\n~~~\n', 'Backspace', '~~~\nfirst|second\n~~~\n'],
    ['~~~\nfirst|\nsecond\n~~~\n', 'Delete', '~~~\nfirst|second\n~~~\n'],
    ['- [x] Done| @completed:2026-08-31', 'Backspace', '- [x] Don| @completed:2026-08-31'],
    ['- [x] D|one @completed:2026-08-31', 'Delete', '- [x] D|ne @completed:2026-08-31'],
  ] as const)('keeps ordinary text deletion and history: %s / %s', (before, key, after) => {
    const view = mount(before);
    view.focus();
    press(view, key);
    expect(shown(view)).toBe(after);
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(shown(view)).toBe(after);
  });
});

describe('completion metadata follows the actual task marker', () => {
  it.each([
    ['- [x]| Done @completed:2026-08-31', 'Backspace', '- [x| Done'],
    ['- [x|] Done @completed:2026-08-31', 'Delete', '- [x| Done'],
    ['- [x]| Done @2026-09-01 @completed:2026-08-31', 'Backspace', '- [x| Done @2026-09-01'],
    ['- [x]| Done @completed:2026-08-30 more @completed:2026-08-31', 'Backspace', '- [x| Done more'],
    ['- Parent\n    - [x]| Done @completed:2026-08-31\n    - [x] Other @completed:2026-08-30',
      'Backspace', '- Parent\n    - [x| Done\n    - [x] Other @completed:2026-08-30'],
    ['1. [X]| Done @completed:2026-08-31', 'Backspace', '1. [X| Done'],
    ['- [x]| Done `@completed:2026-08-31`', 'Backspace', '- [x| Done `@completed:2026-08-31`'],
  ] as const)('removes only the destroyed task opening’s owned hidden dates: %s', (before, key, after) => {
    const view = mount(before);
    view.focus();
    const depth = undoDepth(view.state);
    press(view, key);
    expect(shown(view)).toBe(after);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(shown(view)).toBe(after);
  });
});

describe('Backspace on a continuation line removes source indentation, one four-space unit at a time', () => {
  it.each([
    ['unordered -', '- item\n\n    |para', '- item\n\n|para'],
    ['unordered +', '+ item\n\n    |para', '+ item\n\n|para'],
    ['unordered *', '* item\n\n    |para', '* item\n\n|para'],
    ['numbered', '1. item\n\n    |para', '1. item\n\n|para'],
    ['incomplete task', '- [ ] t\n\n    |para', '- [ ] t\n\n|para'],
    ['completed task', '- [x] t\n\n    |para', '- [x] t\n\n|para'],
    ['nested list', '- a\n    - b\n\n        |para', '- a\n    - b\n\n    |para'],
    ['directly under the item, no blank line', '- item\n    |para', '- item\n|para'],
    ['an empty indented line', '- item\n\n    |', '- item\n\n|'],
  ])('%s', (_name, before, after) => {
    const view = mount(before);
    view.focus();
    press(view, 'Backspace');
    expect(shown(view)).toBe(after);
    for (let n = 1; n <= view.state.doc.lines; n++) {
      expect(isStructuralSeparatorAt(view.state, view.state.doc.line(n).from)).toBe(false);
    }
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(shown(view)).toBe(after);
  });

  it('does not merge the paragraph into the preceding item', () => {
    expect(backspace('- item\n\n    |para')).not.toContain('- item\npara');
  });

  it('steps down one unit per press across several levels, on the same view with no re-focus', () => {
    const view = mount('- item\n\n            |para');

    press(view, 'Backspace');
    expect(shown(view)).toBe('- item\n\n        |para');
    press(view, 'Backspace');
    expect(shown(view)).toBe('- item\n\n    |para');
    press(view, 'Backspace');
    expect(shown(view)).toBe('- item\n\n|para');
  });

  it('at zero indentation deletes the ordinary editable blank through the focused root', () => {
    const view = mount('- item\n\n|para');
    view.focus();
    expect(press(view, 'Backspace')).toBe(true);
    expect(shown(view)).toBe('- item\n|para');
    expect(press(view, 'Backspace')).toBe(true);
    expect(shown(view)).toBe('- item|para');
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe('- item\n|para');
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe('- item\n\n|para');
  });

  it('deletes one character, leaving the indentation, when the caret is inside the text', () => {
    expect(backspace('- item\n\n    pa|ra')).toBe('- item\n\n    p|ra');
  });

  it('a plain indented paragraph outside a list loses one unit as before', () => {
    expect(backspace('plain\n\n    |para')).toBe('plain\n|para');
  });
});

describe('Backspace on marker lines and in blockquotes is unchanged', () => {
  it('at content start of a marker line, removes only the separator', () => {
    expect(backspace('- |Text')).toBe('-|Text');
    expect(backspace('1. |Text')).toBe('1.|Text');
  });

  it('on an empty item removes the whole marker: unordered, numbered, task', () => {
    expect(backspace('- item\n- |')).toBe('- item\n|');
    expect(backspace('1. item\n2. |')).toBe('1. item\n|');
    expect(backspace('- [ ] t\n- [ ] |')).toBe('- [ ] t\n|');
  });

  it('on an empty nested item keeps the indentation', () => {
    expect(backspace('- a\n    - |')).toBe('- a\n    |');
  });

  it('in a blockquote prefix still uses the Markdown delete', () => {
    expect(backspace('> |Quoted')).toBe('|Quoted');
  });
});

describe('Backspace in a task item is CodeMirror\'s plain character delete', () => {
  it('at content start it removes the separator only: "- [ ] |Text" -> "- [ ]|Text"', () => {
    expect(backspace('- [ ] |Text')).toBe('- [ ]|Text');
  });

  it.each([
    ['completed task', '- [x] |Text', '- [x]|Text'],
    ['ordered task', '1. [ ] |Text', '1. [ ]|Text'],
    ['nested task', '- a\n    - [ ] |Text', '- a\n    - [ ]|Text'],
    ['star marker', '* [ ] |Text', '* [ ]|Text'],
  ])('%s', (_name, before, after) => {
    expect(backspace(before)).toBe(after);
  });

  it('later presses keep deleting one character each, inside the revealed raw marker', () => {
    const view = mount('- [ ] |Text');

    press(view, 'Backspace');
    expect(shown(view)).toBe('- [ ]|Text');
    press(view, 'Backspace');
    expect(shown(view)).toBe('- [ |Text');
    press(view, 'Backspace');
    expect(shown(view)).toBe('- [|Text');
  });

  it('shows the raw marker once the caret touches it, and no checkbox widget for the no-longer-task line', () => {
    const view = mount('- [ ] |Text');
    expect(view.dom.querySelectorAll('.cm-task-checkbox')).toHaveLength(1);

    press(view, 'Backspace');

    expect(view.dom.querySelectorAll('.cm-task-checkbox')).toHaveLength(0);
    expect(view.dom.querySelector('.cm-content')?.textContent).toBe('- [ ]Text');
  });

  it('with the caret inside the text, the checkbox stays rendered; the source never changes by moving the caret', () => {
    const view = mount('- [ ] Te|xt');
    expect(view.dom.querySelectorAll('.cm-task-checkbox')).toHaveLength(1);
    expect(view.state.doc.toString()).toBe('- [ ] Text');
  });

  it('an empty task still exits in one press, and the outer-marker boundary is unchanged', () => {
    expect(backspace('- [ ] |')).toBe('|');
    expect(backspace('- a\n- [ ] |')).toBe('- a\n|');
  });
});

describe('A task line holding inline tokens: Enter and Backspace at the text start', () => {
  // The first inline node on a line (a Date, Tag or WikiLink after some plain text) is a later sibling of the
  // `TaskMarker`; it must not be mistaken for the content start (the reported Tauri case, `@2026-09-30` dates).
  const LINE = "Talk to TJ and create what's new section for each tools @2026-09-30 @2026-10-23";

  it('Enter at the text start keeps the separator on the line above, so it stays a task', () => {
    expect(enter(`- [ ] |${LINE}`)).toBe(`- [ ] \n- [ ] |${LINE}`);
  });

  it('after empty tasks, a following native list item with Unicode content', () => {
    expect(enter(`- [ ] \n- [ ] \n- [ ] |${LINE}\n- 🍒 This is a date line`)).toBe(
      `- [ ] \n- [ ] \n- [ ] \n- [ ] |${LINE}\n- 🍒 This is a date line`
    );
  });

  it.each([
    ['a Tag', '- [ ] |Plan #design review'],
    ['a WikiLink after text', '- [ ] |See [[Page]] now'],
    ['a Date right at the start', '- [ ] |@2026-09-30 call'],
    ['bold at the start', '- [ ] |**Bold** text'],
    ['a completed task', '- [x] |Done @2026-09-30'],
    ['an ordered task', '1. [ ] |Item @2026-09-30'],
    ['a nested task', '- a\n    - [ ] |Item @2026-09-30'],
  ])('Enter keeps the line above a task: %s', (_name, before) => {
    const view = mount(before);
    press(view, 'Enter');
    const lines = view.state.doc.toString().split('\n');
    const caretLine = view.state.doc.lineAt(view.state.selection.main.head).number;
    expect(lines[caretLine - 2]).toMatch(/\[[ x]\] $/);
    expect(lines[caretLine - 1]).toMatch(/^\s*(?:[-*+]|\d+\.) \[ \] /);
  });

  it('Backspace at the text start removes only the separator, with tokens later on the line', () => {
    expect(backspace(`- [ ] |${LINE}`)).toBe(`- [ ]|${LINE}`);
  });
});


// Direct source insertion, not a special keyboard or presentation feature.
const insertLiteralContinuation = (view: EditorView, prefix: string) => {
  view.dispatch(view.state.replaceSelection('\\\n' + prefix));
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
};

describe('literal Markdown source uses ordinary editing and visible markers', () => {
  const slash = String.fromCharCode(92);
  it.each([
    ['paragraph', 'one' + slash + '|\ntwo'],
    ['list', '- one' + slash + '|\n  two'],
    ['quote', '> one' + slash + '|\n> two'],
    ['fenced code', '~~~\none' + slash + '|\ntwo\n~~~'],
  ])('%s retains literal source on mounting', (_label, source) => {
    const view = mount(source);
    expect(view.state.doc.toString()).toBe(source.replace('|', ''));
    expect(view.contentDOM.textContent).toContain(slash);
  });

  it.each([
    ['Backspace', 'one' + slash + '|\ntwo', 'one|\ntwo'],
    ['Delete', 'one|' + slash + '\ntwo', 'one|\ntwo'],
    ['Backspace', 'one' + slash + '\n|two', 'one' + slash + '|two'],
  ] as const)('%s uses ordinary character or newline deletion (%s)', (key, before, after) => {
    const view = mount(before);
    expect(press(view, key)).toBe(true);
    expect(shown(view)).toBe(after);
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe(before);
    expect(redo(view)).toBe(true);
    expect(shown(view)).toBe(after);
  });

  it.each([
    ['paragraph', 'first' + slash + '\n|second'],
    ['bullet', '- first' + slash + '\n  sec|ond'],
    ['task', '- [x] first' + slash + '\n  sec|ond'],
    ['ordered', '2. first' + slash + '\n   sec|ond\n3. next'],
    ['quote', '> first' + slash + '\n> |second'],
    ['nested', '- parent\n  - first' + slash + '\n    second|'],
    ['fenced code', '~~~\nfirst' + slash + '\n|second\n~~~'],
  ])('%s Enter and Shift+Enter share ordinary source editing', (_label, source) => {
    const view = mount(source);
    const plain = mount(source);
    press(view, 'Enter', true);
    press(plain, 'Enter');
    expect(shown(view)).toBe(shown(plain));
    expect(view.state.doc.toString()).toContain(slash);
  });

  it('preserves explicit literal input and its ordinary history', () => {
    const view = mount('- first|second');
    insertLiteralContinuation(view, '  ');
    expect(shown(view)).toBe('- first' + slash + '\n  |second');
    expect(view.contentDOM.textContent).toContain(slash);
    expect(undo(view)).toBe(true);
    expect(shown(view)).toBe('- first|second');
    expect(redo(view)).toBe(true);
    expect(shown(view)).toBe('- first' + slash + '\n  |second');
  });
});

describe('Repeated literal source edits preserve marker-line geometry', () => {
  function assertMarkerGutter(view: EditorView, index: number) {
    const rows = Array.from(view.dom.querySelectorAll<HTMLElement>('.cm-line'));
    const marker = rows[index]!;
    expect(marker.classList.contains('cm-list-line')).toBe(true);
    expect(parseFloat(marker.style.getPropertyValue('--list-indent-px'))).toBeGreaterThan(0);
    // A marker row must pull back its whole gutter, not a continuation's source indentation.
    const consumed = marker.style.getPropertyValue('--list-line-consumed-px');
    expect(consumed).toBe('');
    expect(marker.querySelectorAll('.cm-indent-token')).toHaveLength(0);
    expect(marker.querySelector('.cm-ordered-list-marker')).not.toBeNull();
    expect(marker.querySelector('.cm-fold-toggle')).toBeNull();
  }

  it('opens the supplied ordered-item source with an unindented marker and consistent continuation gutters', () => {
    const view = mount('1. .cm\\\n   -edito\\\n   r .cm-ta\\\n   sk-completed, .cm-editor .cm-task-completed \\\n   span{color: var(--foreground-tertiary);\\\n   text-decoration-color: var(--foreground-tertiary);\\\n   } Change this decoration color to lighter shade|\n+ Fix the font family');
    assertMarkerGutter(view, 0);
    const rows = Array.from(view.dom.querySelectorAll<HTMLElement>('.cm-line'));
    const gutter = rows[0]!.style.getPropertyValue('--list-indent-px');
    for (const row of rows.slice(1, 7)) {
      expect(row.classList.contains('cm-list-line')).toBe(true);
      expect(row.style.getPropertyValue('--list-indent-px')).toBe(gutter);
      expect(parseFloat(row.style.getPropertyValue('--list-line-consumed-px'))).toBeGreaterThan(0);
    }
  });

  it('keeps marker geometry after repeated splits in the first and continuation lines without remounting', () => {
    const view = mount('1. First item\n2. .cm|-editor .cm-task-completed\n3. Next item');
    insertLiteralContinuation(view, '   ');
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    expect(shown(view)).toBe('1. First item\n2. .cm\\\n   |-editor .cm-task-completed\n3. Next item');
    assertMarkerGutter(view, 1);
    view.dispatch({ selection: EditorSelection.cursor(view.state.selection.main.head + '-edito'.length) });
    insertLiteralContinuation(view, '   ');
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    expect(shown(view)).toBe('1. First item\n2. .cm\\\n   -edito\\\n   |r .cm-task-completed\n3. Next item');
    assertMarkerGutter(view, 1);
    view.dispatch({ selection: EditorSelection.cursor(view.state.selection.main.head + 'r .cm-ta'.length) });
    insertLiteralContinuation(view, '   ');
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    expect(shown(view)).toBe('1. First item\n2. .cm\\\n   -edito\\\n   r .cm-ta\\\n   |sk-completed\n3. Next item');
    assertMarkerGutter(view, 1);
    assertMarkerGutter(view, 5);
    view.dispatch({ selection: EditorSelection.cursor(0) });
    assertMarkerGutter(view, 1);
  });
});
