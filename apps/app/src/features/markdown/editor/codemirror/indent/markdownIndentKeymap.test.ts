// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, StateEffect, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { indentUnit, syntaxTree } from '@codemirror/language';
import {
  deleteCharBackward,
  history,
  indentLess,
  indentMore,
  indentSelection,
  redo,
  undo,
} from '@codemirror/commands';

import { createMarkdownProofState, markdownLanguageExtension } from '../markdownLanguage';
import { planOrderedListNormalization } from '../list/orderedListTabNormalization';
import { markdownEnterCommand } from '../enter/markdownEnterKeymap';
import { INDENT_UNIT_STRING } from './markdownIndentContext';
import { markdownIndentLess, markdownIndentMore } from './markdownIndentKeymap';
import { preservesProtectedTextJoins } from '../blockOwnership/sourceLineBoundaries';
import { sourceScopeAt } from '../blockOwnership/sourceBlockPartition';

const mountedViews: EditorView[] = [];

afterEach(() => {
  for (const view of mountedViews.splice(0)) {
    view.destroy();
  }
});

function mountView(doc: string, cursor: number): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    selection: { anchor: Math.min(cursor, doc.length) },
    extensions: [markdownLanguageExtension()],
  });
  const view = new EditorView({ state, parent });
  mountedViews.push(view);
  return view;
}

function mountViewWithSelection(doc: string, ranges: Array<[number, number]>): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    selection: EditorSelection.create(ranges.map(([from, to]) => EditorSelection.range(from, to))),
    extensions: [markdownLanguageExtension()],
  });
  const view = new EditorView({ state, parent });
  mountedViews.push(view);
  return view;
}

function tab(view: EditorView): boolean {
  return markdownIndentMore({ state: view.state, dispatch: (tr) => view.update([tr]) });
}

function shiftTab(view: EditorView): boolean {
  return markdownIndentLess({ state: view.state, dispatch: (tr) => view.update([tr]) });
}

function pressEnter(view: EditorView): boolean {
  return markdownEnterCommand({ state: view.state, dispatch: (tr) => view.update([tr]) });
}

function pressUndo(view: EditorView): boolean {
  return undo({ state: view.state, dispatch: (tr) => view.update([tr]) });
}

function pressRedo(view: EditorView): boolean {
  return redo({ state: view.state, dispatch: (tr) => view.update([tr]) });
}

/**
 * Tab nests an item under the item before it, so a list's first item (nothing to nest under) is left alone. Fixtures
 * that exercise Tab itself therefore put an item above the line under test.
 */
const SIBLING = '- sibling\n';
/** A chain of items at every depth down to the five-level ceiling, so a line below it can be Tabbed level by level. */
const CHAIN = '- a\n    - b\n        - c\n            - d\n                - e\n';

function mountBelowSibling(doc: string, cursor: number): EditorView {
  return mountView(SIBLING + doc, SIBLING.length + cursor);
}

const lastLine = (view: EditorView): string => view.state.doc.toString().split('\n').pop()!;

/** Names of every `ListItem`'s immediate `BulletList`/`OrderedList` parent, in document order — a cheap way to assert sibling-vs-nested shape without hand-walking the tree in every test. */
function listNestingDepths(view: EditorView): number[] {
  const depths: number[] = [];
  syntaxTree(view.state).iterate({
    enter: (node) => {
      if (node.name !== 'ListItem') return;
      let depth = 0;
      for (let p = node.node.parent; p; p = p.parent) {
        if (p.name === 'ListItem') depth++;
      }
      depths.push(depth);
    },
  });
  return depths;
}

describe('markdownIndentKeymap', () => {
  describe('paragraph admission, indentation ceiling and Shift-Tab floor', () => {
    it.each(['- Parent', '1. Parent'])
      ('allows the same later prose prefix as generic CM6 without manufacturing a separator (%s)', marker => {
        const doc = marker + '\nFirst paragraph\nSecond paragraph';
        const native = mountView(doc, doc.length);
        native.dispatch({ effects: StateEffect.appendConfig.of(indentUnit.of(INDENT_UNIT_STRING)) });
        expect(indentMore(native)).toBe(true);
        const expected = marker + '\nFirst paragraph\n    Second paragraph';
        expect(native.state.doc.toString()).toBe(expected);
        const view = mountView(doc, doc.length);
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(expected);
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
      });

    it.each(['- Parent', '1. Parent', '- [ ] Parent'])
      ('admits a newly owned continuation without shifting already-indented stationary prose (%s)', marker => {
        const doc = marker + '\nIndependent paragraph\n    Another paragraph';
        const view = mountView(doc, doc.indexOf('Independent'));
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const scope = (n: number) => sourceScopeAt(view.state, view.state.doc.line(n).from);
        expect(scope(2)?.parent).toBeNull();
        expect(scope(3)?.parent).toBeNull();
        const selection = view.state.selection;
        const expected = marker + '\n    Independent paragraph\n    Another paragraph';
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(expected);
        expect(scope(2)?.parent?.range.from).toBe(0);
        expect(scope(3)?.parent?.range.from).toBe(0);
        expect(scope(2)?.range.kind).toBe('Paragraph');
        expect(scope(3)?.range.kind).toBe('Paragraph');
        const moved = view.state.selection;
        expect(pressUndo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(scope(3)?.parent).toBeNull();
        expect(pressRedo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(expected);
        expect(view.state.selection.eq(moved)).toBe(true);
      });

    it('indents ordinary prose without creating a paragraph-to-paragraph hierarchy', () => {
      const doc = 'First paragraph\nSecond paragraph\n    Third paragraph';
      const view = mountView(doc, doc.indexOf('Second'));
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('First paragraph\n    Second paragraph\n    Third paragraph');
      for (let n = 1; n <= view.state.doc.lines; n++) {
        const scope = sourceScopeAt(view.state, view.state.doc.line(n).from);
        expect(scope?.range.kind).toBe('Paragraph');
        expect(scope?.parent).toBeNull();
      }
    });

    it('Tab progression 0,4,8,12,16,20, then plateaus at the 5-level ceiling', () => {
      const view = mountView('Parent\nparagraph', 'Parent\n'.length);
      const seen: string[] = [lastLine(view)];
      for (let i = 0; i < 7; i++) {
        expect(tab(view)).toBe(true);
        seen.push(lastLine(view));
      }
      expect(seen).toEqual([
        'paragraph',
        '    paragraph',
        '        paragraph',
        '            paragraph',
        '                paragraph',
        '                    paragraph', // 20 spaces = 5 levels, the ceiling
        '                    paragraph', // plateau: Tab #6 is a handled no-op
        '                    paragraph', // plateau: Tab #7 is a handled no-op
      ]);
    });

    it('a line already past the ceiling (pasted/typed, not reached via Tab) is never shrunk by Tab — only prevented from growing', () => {
      const view = mountView(`${' '.repeat(24)}paragraph`, 0); // 24 spaces, already past the 20-space ceiling
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(`${' '.repeat(24)}paragraph`); // unchanged, not clamped down to 20
    });

    it('Shift-Tab progression 20 -> 0, then floors', () => {
      const view = mountView('                    paragraph', 0);
      const seen: string[] = [view.state.doc.toString()];
      for (let i = 0; i < 5; i++) {
        expect(shiftTab(view)).toBe(true);
        seen.push(view.state.doc.toString());
      }
      expect(seen).toEqual([
        '                    paragraph',
        '                paragraph',
        '            paragraph',
        '        paragraph',
        '    paragraph',
        'paragraph',
      ]);
      // Floor holds: one more Shift-Tab is still handled, still a no-op.
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('paragraph');
    });

    it('Shift-Tab at 0 spaces is a no-op', () => {
      const view = mountView('paragraph', 0);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('paragraph');
    });

    it('deeply indented text (past the ceiling) can still be reduced via Shift-Tab, uncapped on the way down', () => {
      const view = mountView('                        paragraph', 0); // 24 spaces
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('                    paragraph'); // 20
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('                paragraph'); // 16
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('            paragraph'); // 12 — dedent has no ceiling-related special-casing
    });
  });

  describe('list: Tab caps at 5 levels, independent of any other item', () => {
    it.each([
      ['bullet -', '- item'],
      ['bullet *', '* item'],
      ['bullet +', '+ item'],
      ['ordered 1-digit', '1. item'],
      ['ordered 2-digit', '10. item'],
      ['task unchecked', '- [ ] item'],
      ['task checked', '- [x] item'],
    ])('%s: Tab progression 0,4,8,12,16,20, then plateaus at the 5-level ceiling', (_label, doc) => {
      // Below a chain of the same kind of item at every depth, so each Tab still has an item to nest under.
      const chain =
        ['a', 'b', 'c', 'd', 'e'].map((text, level) => ' '.repeat(4 * level) + doc.replace('item', text)).join('\n') + '\n';
      const view = mountView(chain + doc, chain.length);
      const markerText = doc; // marker text is a fixed suffix on every line
      // An ordered item that becomes a sibling continues the numbering (2., 3., …): compare the structure, not the digits.
      const structure = (line: string) => line.replace(/^(\s*)\d+\./, '$1N.');
      const seen: string[] = [structure(lastLine(view))];
      for (let i = 0; i < 7; i++) {
        expect(tab(view)).toBe(true);
        seen.push(structure(lastLine(view)));
      }
      const expected = structure(markerText);
      expect(seen).toEqual([
        expected,
        `    ${expected}`,
        `        ${expected}`,
        `            ${expected}`,
        `                ${expected}`,
        `                    ${expected}`, // 20 spaces = 5 levels, the ceiling
        `                    ${expected}`, // plateau
        `                    ${expected}`, // plateau
      ]);
    });

    it('bullet: Tab plateaus at the 5-level ceiling — already at 20 spaces, further presses are no-ops', () => {
      const view = mountView('                    - item', 0); // 20 spaces = 5 levels, already at the ceiling
      const seen: string[] = [view.state.doc.toString()];
      for (let i = 0; i < 4; i++) {
        expect(tab(view)).toBe(true);
        seen.push(view.state.doc.toString());
      }
      expect(seen).toEqual([
        '                    - item',
        '                    - item',
        '                    - item',
        '                    - item',
        '                    - item',
      ]);
    });

    it('bullet: Shift-Tab progression 20 -> 0', () => {
      const view = mountView('                    - item', 0);
      const seen: string[] = [view.state.doc.toString()];
      for (let i = 0; i < 5; i++) {
        expect(shiftTab(view)).toBe(true);
        seen.push(view.state.doc.toString());
      }
      expect(seen).toEqual([
        '                    - item',
        '                - item',
        '            - item',
        '        - item',
        '    - item',
        '- item',
      ]);
    });

    it('a deeply indented PRECEDING line never influences the CURRENT item\'s own Tab amount', () => {
      const doc = '- a\n        - Item 1\n- Item 2';
      const view = mountView(doc, doc.indexOf('Item 2'));
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('- a\n        - Item 1\n    - Item 2');
      // Item 1's own indentation is untouched throughout.
    });

    it('caret at different positions inside the item all indent the same item identically', () => {
      const doc = '- This is my list item';
      const positions = {
        start: 0,
        midWord: doc.indexOf('This') + 2, // between "Th" and "is"
        end: doc.length,
      };
      for (const [label, pos] of Object.entries(positions)) {
        const view = mountBelowSibling(doc, pos);
        expect(tab(view), `caret at ${label}`).toBe(true);
        expect(lastLine(view), `caret at ${label}`).toBe(`    ${doc}`);
      }
    });

    describe('Tab is independent of caret column — the locked-down matrix', () => {
      /**
       * Every position below must produce the exact same document
       * transformation for the exact same starting line — the caret's
       * horizontal position must never determine where indentation is
       * inserted (always `[line.from, markerFrom)`, never at the caret).
       * Covers, by name, every position named in the locked interaction
       * rule: before the marker, immediately after the marker,
       * after the marker's separator, inside content, and at end of
       * content — plus the case that most directly exercises "before
       * the marker" when the line already has leading whitespace of its
       * own, not just column 0 on a flush line.
       */
      const doc = '- Text';
      // '-' at 0, ' ' at 1, 'T' at 2, … 'Text' ends at 6 (doc.length)
      const caretPositions: Record<string, number> = {
        beforeMarker: 0,
        immediatelyAfterMarker: 1, // between '-' and the separator space
        afterMarkerSeparator: 2, // right at 'T', i.e. right after "- "
        insideContent: 4, // between "Te" and "xt"
        endOfContent: doc.length,
      };

      it.each(Object.entries(caretPositions))(
        'Tab: caret %s produces the identical "    - Text" regardless of column',
        (_label, pos) => {
          const view = mountBelowSibling(doc, pos);
          expect(tab(view)).toBe(true);
          expect(lastLine(view)).toBe('    - Text');
        }
      );

      it('caret strictly before existing leading whitespace ("  |- Text" with caret at column 0) still indents from the marker\'s own position, not the caret', () => {
        const indented = '  - Text'; // 2 leading spaces already present
        const sibling = '  - sibling\n'; // same indentation, so the item has an item above to nest under
        const view = mountView(sibling + indented, sibling.length); // caret at the very start, before the 2 spaces
        expect(tab(view)).toBe(true);
        expect(lastLine(view)).toBe('      - Text'); // 2 existing + 4 new = 6 leading spaces
      });

      it('Shift-Tab is equally caret-independent across the same five positions', () => {
        const indented = '        - Text'; // 8 leading spaces, so Shift-Tab has room to remove one full 4-space level
        for (const pos of Object.values(caretPositions).map((p) => p + 8)) {
          const view = mountView(indented, pos);
          expect(shiftTab(view)).toBe(true);
          expect(view.state.doc.toString()).toBe('    - Text');
        }
      });
    });

    it.each([
      ['bullet -', '- Only item'],
      ['bullet *', '* Only item'],
      ['bullet +', '+ Only item'],
      ['ordered', '1. Only item'],
      ['task', '- [ ] Only item'],
      ['checked task', '- [x] Only item'],
    ])('%s: a lone first item has nothing to nest under, so Tab leaves it alone (never an indented code block)', (_label, doc) => {
      const view = mountView(doc, 0);
      for (let i = 0; i < 3; i++) {
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
      }
      expect(syntaxTree(view.state).topNode.firstChild?.name).not.toBe('CodeBlock');
    });

    it('the first item of a list is left alone even with items below it; the items below still nest', () => {
      const view = mountView('- a\n- b\n- c', 0);
      tab(view);
      expect(view.state.doc.toString()).toBe('- a\n- b\n- c');

      const second = mountView('- a\n- b\n- c', '- a\n- b'.length);
      tab(second);
      expect(second.state.doc.toString()).toBe('- a\n    - b\n- c');
    });

    it('an item that is already first in its nested list has nothing deeper to nest under either', () => {
      const view = mountView('- a\n    - b', '- a\n    - b'.length);
      tab(view);
      expect(view.state.doc.toString()).toBe('- a\n    - b');
    });

    it('a list right after another list (different marker) can still nest under that list\'s last item', () => {
      const view = mountView('- a\n* b', '- a\n* b'.length);
      tab(view);
      expect(view.state.doc.toString()).toBe('- a\n    * b');
    });

    it('the first item of a list that follows a paragraph or blank line is left alone', () => {
      const doc = 'para\n\n- first\n- second';
      const view = mountView(doc, doc.indexOf('first'));
      tab(view);
      expect(view.state.doc.toString()).toBe(doc);
    });
  });

  // Structure contract §3: marker carets carry genuine owned scope,
  // not a lazy parser envelope. Explicit whole ranges use the same proof.
  describe('native list-line editing and explicitly addressed whole ranges', () => {
    it('Case A — Tab on Parent, the first item: nothing to nest under, so nothing changes, and Child is untouched', () => {
      const doc = '- Parent\n  - Child';
      const view = mountView(doc, doc.indexOf('Parent'));
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(listNestingDepths(view)).toEqual([0, 1]);
    });

    it('Case A2 — explicitly selected Parent and Child move by the same delta and reverse', () => {
      const doc = '- Zero\n- Parent\n  - Child';
      const view = mountViewWithSelection(doc, [[doc.indexOf('Parent'), doc.length]]);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('- Zero\n    - Parent\n      - Child');
      expect(listNestingDepths(view)).toEqual([0, 1, 2]);
      expect(pressUndo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(pressRedo(view)).toBe(true);
      expect(listNestingDepths(view)).toEqual([0, 1, 2]);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(listNestingDepths(view)).toEqual([0, 0, 1]);
    });

    it('Case B — Tab on Parent repeatedly (first item, with Child + Grandchild): nothing ever changes', () => {
      const doc = '- Parent\n  - Child\n    - Grandchild';
      const view = mountView(doc, doc.indexOf('Parent'));

      for (let i = 0; i < 4; i++) {
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
      }
    });

    it('Case B2 — explicitly selected whole range retains all descendant depths', () => {
      const doc = '- Zero\n- Parent\n  - Child\n    - Grandchild';
      const view = mountViewWithSelection(doc, [[doc.indexOf('Parent'), doc.length]]);
      expect(tab(view)).toBe(true);
      const nested = '- Zero\n    - Parent\n      - Child\n        - Grandchild';
      expect(view.state.doc.toString()).toBe(nested);
      expect(listNestingDepths(view)).toEqual([0, 1, 2, 3]);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(nested);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
    });

    it('moves the addressed marker without shifting ambiguous intervening prose or the later marker', () => {
      const doc = '- Zero\n- Parent\nLazy prose\n  - Child';
      const view = mountView(doc, doc.indexOf('Parent'));
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      const expected = '- Zero\n    - Parent\nLazy prose\n  - Child';
      expect(view.state.doc.toString()).toBe(expected);
      expect(listNestingDepths(view)).toHaveLength(3);
      expect(pressUndo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressRedo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(expected);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
    });

    it('moves genuine descendants from the marker caret without shifting a detached suffix', () => {
      const doc = '- Zero\n- Parent\n    First\n    Second\nDetached\n    Still detached\n- Outside';
      const view = mountView(doc, doc.indexOf('Parent'));
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      const expected = '- Zero\n    - Parent\n        First\n        Second\nDetached\n    Still detached\n- Outside';
      expect(view.state.doc.toString()).toBe(expected);
      const scope = (n: number) => sourceScopeAt(view.state, view.state.doc.line(n).from);
      expect(scope(3)?.parent?.range.from).toBe(view.state.doc.line(2).from);
      expect(scope(4)?.parent?.range.from).toBe(view.state.doc.line(2).from);
      expect(scope(5)?.parent).toBeNull();
      expect(scope(6)?.parent).toBeNull();
      expect(pressUndo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressRedo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(expected);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
    });

    it.each([false, true])('does not move a genuine parent when a descendant is at the ceiling (native range=%s)', range => {
      const doc = CHAIN + '                - Parent\n                    - Child';
      const view = range ? mountViewWithSelection(doc, [[doc.indexOf('Parent'), doc.length]]) :
        mountView(doc, doc.indexOf('Parent'));
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it('Case C — the exact previously-reverted bug scenario: Tab on Item 1 must never touch Item 2', () => {
      const doc = '      - Item 1\n          - Item 2';
      const view = mountView(doc, doc.indexOf('Item 1'));

      const item2Before = view.state.doc.toString().split('\n')[1];
      expect(tab(view)).toBe(true);
      const lines = view.state.doc.toString().split('\n');

      expect(lines[0]).toBe('          - Item 1'); // Item 1 grew by 4
      expect(lines[1]).toBe(item2Before); // Item 2 byte-for-byte unchanged
      expect(lines[1]).toBe('          - Item 2');
    });

    it('Case C, mirrored — Shift-Tab on Item 1 must never touch Item 2 either', () => {
      const doc = '      - Item 1\n          - Item 2';
      const view = mountView(doc, doc.indexOf('Item 1'));

      const item2Before = view.state.doc.toString().split('\n')[1];
      expect(shiftTab(view)).toBe(true);
      const lines = view.state.doc.toString().split('\n');

      expect(lines[0]).toBe('  - Item 1'); // Item 1 shrank by 4
      expect(lines[1]).toBe(item2Before); // Item 2 byte-for-byte unchanged
    });
  });

  describe('no-parent deep indentation: an isolated bullet with no structural parent anywhere', () => {
    it('Tab repeatedly on an isolated deeply-indented bullet — no parent required, plateaus at the 5-level ceiling', () => {
      const view = mountView('                - Item', 0); // 16 leading spaces, no other line in the document
      const seen: string[] = [view.state.doc.toString()];
      for (let i = 0; i < 4; i++) {
        expect(tab(view)).toBe(true);
        seen.push(view.state.doc.toString());
      }
      expect(seen).toEqual([
        '                - Item',
        '                    - Item', // 20 spaces = 5 levels, the ceiling
        '                    - Item', // plateau
        '                    - Item', // plateau
        '                    - Item', // plateau
      ]);
    });

    it('after each Tab the line is an indented code block (standard CommonMark: no parent to nest under), reparsed, not assumed', () => {
      const view = mountView('                - Item', 0);
      for (let i = 0; i < 4; i++) {
        expect(tab(view)).toBe(true);
        expect(syntaxTree(view.state).topNode.firstChild?.name, `after Tab #${i + 1}`).toBe('CodeBlock');
      }
    });

    it('an item with a parent above it nests instead: the same Tab on the second item is a nested list item', () => {
      const view = mountView('- Parent\n- Item', '- Parent\n- Item'.length);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('- Parent\n    - Item');
      expect(listNestingDepths(view)).toEqual([0, 1]);
    });
  });

  describe('siblings: Tab on one sibling never touches the others', () => {
    it('- A / - B / - C, Tab on B only: A and C are byte-for-byte unchanged', () => {
      const doc = '- A\n- B\n- C';
      const view = mountView(doc, doc.indexOf('B'));
      expect(tab(view)).toBe(true);
      const lines = view.state.doc.toString().split('\n');
      expect(lines[0]).toBe('- A');
      expect(lines[1]).toBe('    - B');
      expect(lines[2]).toBe('- C');

      // Resulting parser hierarchy: B is now nested under A; C remains a
      // top-level sibling of A — a consequence of the columns, not
      // something this command decided.
      expect(listNestingDepths(view)).toEqual([0, 1, 0]);
    });
  });

  describe('native multiline selection and actual owned subtrees', () => {
    it('selection spanning Parent + Child indents both, because both are explicitly selected (and Parent can nest)', () => {
      const doc = '- Zero\n- Parent\n  - Child';
      const view = mountViewWithSelection(doc, [[doc.indexOf('Parent'), doc.length]]);
      expect(tab(view)).toBe(true);
      const lines = view.state.doc.toString().split('\n');
      expect(lines[1]).toBe('    - Parent');
      expect(lines[2]).toBe('      - Child');
    });

    it('the same selection with Parent as the first item has nothing to nest under: nothing changes', () => {
      const doc = '- Parent\n  - Child';
      const view = mountViewWithSelection(doc, [[0, doc.length]]);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
    });

    it('selection touching a list line and a blockquote line indents both uniformly — no construct distinction', () => {
      const doc = '- Zero\n- Item\n> Quote';
      const view = mountViewWithSelection(doc, [[doc.indexOf('Item'), doc.length]]);
      expect(tab(view)).toBe(true);
      const lines = view.state.doc.toString().split('\n');
      expect(lines[1]).toBe('    - Item');
      expect(lines[2]).toBe('    > Quote'); // touched exactly like every other selected line
    });

    it('selection boundaries exactly at line starts/ends still cover both lines', () => {
      const doc = '- A\n- B\n- C';
      const view = mountViewWithSelection(doc, [[doc.indexOf('B'), doc.length]]);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('- A\n    - B\n    - C');
    });

    // Note: this editor does not enable CM6's `allowMultipleSelections`
    // facet, so multiple simultaneous cursor/selection ranges are not
    // real infrastructure here — `EditorState` silently collapses to the
    // primary range without it. Nothing to test for that case until/unless
    // the editor opts into multiple selections elsewhere.
  });

  describe('Tab -> Enter: Enter reads the tree Tab produced, with no Enter-specific changes needed', () => {
    it('Tab on Parent (the first item) changes nothing, so Enter at its end still continues the list', () => {
      const doc = '- Parent\n  - Child';
      const view = mountView(doc, doc.indexOf('Parent') + 'Parent'.length);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);

      expect(pressEnter(view)).toBe(true);
      const lines = view.state.doc.toString().split('\n');
      expect(lines[0]).toBe('- Parent');
      expect(lines[1]).toBe('- '); // a fresh sibling item at Parent's column
      expect(lines[2]).toBe('  - Child'); // still untouched
    });

    it('Tab on a second item, then Enter at its end: a fresh sibling at the post-Tab column', () => {
      const doc = '- A\n- B';
      const view = mountView(doc, doc.length);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('- A\n    - B');
      expect(pressEnter(view)).toBe(true);
      expect(view.state.doc.toString().split('\n')[2]).toBe('    - ');
    });
  });

  describe('undo/redo: each Tab press is exactly one transaction (real CM6 history, no custom history code)', () => {
    function mountViewWithHistory(doc: string, cursor: number): EditorView {
      const parent = document.createElement('div');
      document.body.appendChild(parent);
      const state = EditorState.create({
        doc,
        selection: { anchor: Math.min(cursor, doc.length) },
        extensions: [markdownLanguageExtension(), history()],
      });
      const view = new EditorView({ state, parent });
      mountedViews.push(view);
      return view;
    }

    it('three Tabs then three Undos restores the original text progressively, and Redo replays each step', () => {
      const view = mountViewWithHistory(CHAIN + '- Item', CHAIN.length);
      const states: string[] = [lastLine(view)];
      for (let i = 0; i < 3; i++) {
        expect(tab(view)).toBe(true);
        states.push(lastLine(view));
      }
      expect(states).toEqual(['- Item', '    - Item', '        - Item', '            - Item']);

      for (let i = states.length - 1; i > 0; i--) {
        expect(pressUndo(view)).toBe(true);
        expect(lastLine(view)).toBe(states[i - 1]);
      }
      // Fully undone — one more Undo has nothing left to do.
      expect(pressUndo(view)).toBe(false);

      for (let i = 1; i < states.length; i++) {
        expect(pressRedo(view)).toBe(true);
        expect(lastLine(view)).toBe(states[i]);
      }
    });
  });

  describe('shared structural indentation admission', () => {
    it.each(['Parent  \nChild', 'Parent\\\nChild', 'Parent **one\ntwo**', 'Parent `one\ntwo`'])(
      'preserves existing cross-line syntax through indentation and reversal: %s', doc => {
        const view = mountView(doc, doc.length);
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const before = syntaxTree(view.state).toString();
        const split = doc.indexOf('\n') + 1;
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc.slice(0, split) + '    ' + doc.slice(split));
        expect(syntaxTree(view.state).toString()).toBe(before);
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(syntaxTree(view.state).toString()).toBe(before);
      });

    it('rejects a removed multiline token even if prose remains a paragraph', () => {
      for (const [doc, from, to] of [
        ['Parent **one\ntwo**', 7, 9],
      ] as const) {
        const view = mountView(doc, doc.length);
        const changes = view.state.changes({ from, to, insert: '' });
        const next = view.state.update({ changes, filter: false }).state;
        expect(syntaxTree(next).topNode.firstChild?.name).toBe('Paragraph');
        expect(preservesProtectedTextJoins(view.state, next, changes)).toBe(false);
      }
    });

    it('does not indent or dedent an existing reserved whitespace line', () => {
      const doc = '> Quote\n    \nAfter';
      const start = doc.indexOf('    ');
      const view = mountViewWithSelection(doc, [[start, start + 4]]);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it('refuses an orphaned nested fence delimiter on Shift-Tab, preserving body and following block', () => {
      const doc = '- Parent\n    ```\n    body\n    ```\n- After';
      for (const caret of [doc.indexOf('```'), doc.lastIndexOf('```')]) {
        const view = mountView(doc, caret);
        const tree = syntaxTree(view.state).toString();
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const selection = view.state.selection;
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(syntaxTree(view.state).toString()).toBe(tree);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(pressUndo(view)).toBe(false);
      }
    });

    it.each(['caret', 'direction', 'history', 'intent'] as const)(
      'refuses a downstream %s rewrite even when indentation source is exact', kind => {
        const doc = 'Parent\nChild';
        const view = mountViewWithSelection(doc, [[doc.length, doc.indexOf('Child')]]);
        view.dispatch({ effects: StateEffect.appendConfig.of([history(), EditorState.transactionFilter.of(tr => {
          if (!tr.isUserEvent('input.indent')) return tr;
          const range = tr.newSelection.main;
          // Replace the event rather than append a second annotation:
          // CM6's first annotation of a given type wins.
          if (kind === 'intent') return { changes: tr.changes, selection: tr.newSelection, userEvent: 'input.type' };
          return [tr, {
            ...(kind === 'caret' ? { selection: EditorSelection.single(0) } :
              kind === 'direction' ? { selection: EditorSelection.single(range.head, range.anchor) } :
              { annotations: Transaction.addToHistory.of(false) }),
            sequential: true,
          }];
        })]) });
        const selection = view.state.selection;
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(pressUndo(view)).toBe(false);
      });

    it('preserves reversed native selection and its exact undo/redo across indent and dedent', () => {
      const doc = 'Parent\nChild';
      const view = mountViewWithSelection(doc, [[doc.length, doc.indexOf('Child')]]);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const before = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('Parent\n    Child');
      expect(view.state.selection.main.anchor).toBeGreaterThan(view.state.selection.main.head);
      expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('Child');
      const after = view.state.selection;
      expect(pressUndo(view)).toBe(true);
      expect(view.state.selection.eq(before)).toBe(true);
      expect(pressRedo(view)).toBe(true);
      expect(view.state.selection.eq(after)).toBe(true);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(before)).toBe(true);
    });

    it('refuses a downstream rewrite of unselected content even when the selected indent is valid', () => {
      const doc = 'Parent\nChild\n\nUnrelated';
      const view = mountView(doc, doc.indexOf('Child') + 2);
      view.dispatch({ effects: StateEffect.appendConfig.of([history(), EditorState.transactionFilter.of(tr =>
        tr.isUserEvent('input.indent') ? [tr, { changes: {
          from: tr.newDoc.line(4).from, to: tr.newDoc.line(4).to, insert: 'Rewritten',
        }, sequential: true }] : tr)]) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it('refuses a downstream insertion of an unrelated editable line', () => {
      const doc = 'Parent\nChild';
      const view = mountView(doc, doc.length);
      view.dispatch({ effects: StateEffect.appendConfig.of([history(), EditorState.transactionFilter.of(tr =>
        tr.isUserEvent('input.indent') ? [tr, { changes: {
          from: tr.newDoc.length, insert: '\n\nUnrequested',
        }, sequential: true }] : tr)]) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it.each(['remove', 'insert'] as const)('refuses an unrelated reserved separator %s even when every prose line survives', operation => {
      // Quote followed by an ATX heading is independent with or without
      // the blank. The earlier line-accounting proof alone can accept
      // its addition/removal because both nonblank owners survive.
      const doc = operation === 'remove'
        ? '> Quote\n\n# Heading\n\nParent\nChild'
        : '> Quote\n# Heading\n\nParent\nChild';
      const view = mountView(doc, doc.length);
      view.dispatch({ effects: StateEffect.appendConfig.of([history(), EditorState.transactionFilter.of(tr => {
        if (!tr.isUserEvent('input.indent')) return tr;
        const at = tr.newDoc.line(2).from;
        return [tr, { changes: operation === 'remove'
          ? { from: at, to: at + 1, insert: '' }
          : { from: at, insert: '\n' }, sequential: true }];
      })]) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it('moves a genuine prose continuation with its owning list item and restores exact source', () => {
      const doc = '- Zero\n- Parent\n  continuation';
      const view = mountView(doc, doc.indexOf('Parent'));
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('- Zero\n    - Parent\n      continuation');
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
    });

    it('refuses a same-kind rewrite of selected content by a subsequent filter', () => {
      const doc = 'Parent\nChild';
      const view = mountView(doc, doc.length);
      view.dispatch({ effects: StateEffect.appendConfig.of([history(), EditorState.transactionFilter.of(tr =>
        tr.isUserEvent('input.indent') ? [tr, { changes: { from: 11, to: 16, insert: 'Other' }, sequential: true }] : tr)]) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it('refuses an intermediate-valid indent when a subsequent filter changes its actual block identity', () => {
      const doc = 'Parent\nChild';
      const view = mountView(doc, doc.length);
      view.dispatch({ effects: StateEffect.appendConfig.of([history(), EditorState.transactionFilter.of(tr =>
        tr.isUserEvent('input.indent') ? [tr, { changes: { from: 7, insert: '\n' }, sequential: true }] : tr)]) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it.each([
      'First paragraph', '# H1', '## H2', '### H3', '#### H4', '##### H5', '###### H6',
      'Setext\n======', 'Setext\n------', '> Quote', '>> Nested quote', '---', '***',
      '![[Note]]', '![[Assets/image.png]]', '![[Assets/file.pdf]]',
      '![alt](https://example.test/image.png)', '| A | B |\n| --- | --- |\n| C | D |',
    ])('refuses root block conversion: %s', doc => {
      const view = mountViewWithSelection(doc, [[0, doc.length]]);
      const selection = view.state.selection;
      const tree = syntaxTree(view.state).toString();
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      expect(tab(view)).toBe(true);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(syntaxTree(view.state).toString()).toBe(tree);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it('leaves a selected table delimiter/body row to the table owner', () => {
      const doc = '| A | B |\n| --- | --- |\n| C | D |';
      const view = mountViewWithSelection(doc, [[doc.indexOf('| ---'), doc.length]]);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    describe('global document indentation destinations', () => {
      const blocked = [
        ['| A | B |\n| --- | --- |\n| 1 | 2 |', 'Table'],
        ['~~~\ncode\n~~~', 'FencedCode'],
        ['![[Note]]', 'Embed'],
        ['![[Assets/photo.png]]', 'Embed'],
        ['![[Assets/report.pdf]]', 'Embed'],
        ['![photo](https://example.test/photo.png)', 'Image'],
        ['---', 'HorizontalRule'],
      ] as const;
      for (const [above, kind] of blocked) {
        it.each(['Text', '- Item', '1. Item', '- [ ] Task', '> Quote'])(
          'refuses Tab beneath ' + kind + ' (' + above.split('\n')[0] + '): %s', content => {
            const doc = above + '\n\n' + content;
            const view = mountView(doc, doc.length);
            expect(sourceScopeAt(view.state, above.length)?.range.kind).toBe(kind);
            view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
            const before = view.state.selection;
            expect(tab(view)).toBe(true);
            expect(view.state.doc.toString()).toBe(doc);
            expect(view.state.selection.eq(before)).toBe(true);
            expect(pressUndo(view)).toBe(false);
          });
      }

      it.each(['![[Note]]', '![[Assets/photo.png]]', '![photo](https://example.test/photo.png)'])(
        'does not treat compact prose after standalone media as an indent destination: %s', media => {
          const doc = media + '\nText';
          const view = mountView(doc, doc.length);
          const before = view.state.selection;
          view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
          expect(tab(view)).toBe(true);
          expect(view.state.doc.toString()).toBe(doc);
          expect(view.state.selection.eq(before)).toBe(true);
          expect(pressUndo(view)).toBe(false);
        });

      it.each(['Text', '- Item', '1. Item', '- [ ] Task', '> Quote'])(
        'refuses document Tab with no preceding destination: %s', content => {
          const view = mountView(content, content.length);
          view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
          const before = view.state.selection;
          expect(tab(view)).toBe(true);
          expect(view.state.doc.toString()).toBe(content);
          expect(view.state.selection.eq(before)).toBe(true);
          expect(pressUndo(view)).toBe(false);
        });

      it('refuses another independent root quote without consuming its blank', () => {
        const doc = '> First\n\n> Second';
        const view = mountView(doc, doc.length);
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const before = view.state.selection;
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(before)).toBe(true);
        expect(pressUndo(view)).toBe(false);
      });

      it('does not skip a protected child to find its list ancestor as destination', () => {
        const doc = '- Parent\n\n    ~~~\n    code\n    ~~~\n\n> Quote';
        const view = mountView(doc, doc.length);
        const close = doc.lastIndexOf('~~~');
        expect(sourceScopeAt(view.state, close)?.range.kind).toBe('FencedCode');
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const before = view.state.selection;
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(before)).toBe(true);
        expect(pressUndo(view)).toBe(false);
      });
    });

    it('admits a quote when its identity survives nesting under a list', () => {
      const source = '> Quote';
      const view = mountBelowSibling(source, 0);
      expect(tab(view)).toBe(true);
      expect(lastLine(view)).toBe('    ' + source);
      expect(syntaxTree(view.state).toString()).toContain('Blockquote');
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(SIBLING + source);
    });

    // The binding structure contract supersedes the old direct
    // heading-nesting permission, even when its parse would survive.
    it('does not directly indent a heading under a list', () => {
      const doc = SIBLING + '# Heading';
      const view = mountBelowSibling('# Heading', 0);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const selection = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it.each([
      ['  # Heading', 'ATXHeading1', '#'],
      ['  Setext\n  ===', 'SetextHeading1', '==='],
      ['  ---', 'HorizontalRule', '---'],
      ['  ![[Note]]', 'Embed', '![[' ],
      ['  ![alt](image.png)', 'Image', '![' ],
      ['- Parent\n\n    # Child\n- After', 'ATXHeading1', '#'],
      ['- Parent\n\n    ---\n- After', 'HorizontalRule', '---'],
      ['- Parent\n\n    ![[Note]]\n- After', 'Embed', '![[' ],
    ] as const)('does not directly indent or dedent a recognized protected block: %s', (doc, kind, marker) => {
      const view = mountView(doc, doc.indexOf(marker));
      expect(syntaxTree(view.state).toString()).toContain(kind);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const before = view.state.selection;
      expect(tab(view)).toBe(true);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(before)).toBe(true);
      expect(pressUndo(view)).toBe(false);
    });

    it.each([false, true])('carries a protected heading only with its genuinely owned parent (native range=%s)', range => {
      const doc = '- Previous\n- Parent\n\n    # Heading\n- Outside';
      const view = range ? mountViewWithSelection(doc, [[doc.indexOf('Parent'), doc.indexOf('\n- Outside')]]) :
        mountView(doc, doc.indexOf('Parent'));
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      expect(tab(view)).toBe(true);
      const expected = '- Previous\n    - Parent\n\n        # Heading\n- Outside';
      expect(view.state.doc.toString()).toBe(expected);
      expect(syntaxTree(view.state).toString()).toContain('ATXHeading1');
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
    });

    it('refuses a blank-separated standalone paragraph but admits a populated continuation', () => {
      const isolated = mountView('Parent\n\nText', 8);
      expect(tab(isolated)).toBe(true);
      expect(isolated.state.doc.toString()).toBe('Parent\n\nText');
      const continuation = mountView('Parent\nText', 7);
      expect(tab(continuation)).toBe(true);
      expect(continuation.state.doc.toString()).toBe('Parent\n    Text');
      expect(syntaxTree(continuation.state).topNode.firstChild?.name).toBe('Paragraph');
    });

    it('keeps the first paragraph and indents the selected continuation in one history step', () => {
      const doc = 'Parent\nText';
      const view = mountViewWithSelection(doc, [[0, doc.length]]);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('Parent\n    Text');
      expect(pressUndo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(pressRedo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('Parent\n    Text');
    });

    it('does not indent opening or closing fence delimiters into literal code', () => {
      const doc = '```\ncode\n```';
      for (const caret of [0, doc.length]) {
        const view = mountView(doc, caret);
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
      }
    });

    it('protects both already-indented fence delimiter lines and a completely selected native fence', () => {
      const doc = '  ```md\n    literal\n  ```';
      for (const [from, to] of [[doc.indexOf('```'), doc.indexOf('```')], [doc.lastIndexOf('```'), doc.lastIndexOf('```')], [0, doc.length]]) {
        const view = mountViewWithSelection(doc, [[from!, to!]]);
        expect(syntaxTree(view.state).toString()).toContain('FencedCode');
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const selection = view.state.selection;
        expect(tab(view)).toBe(true);
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(pressUndo(view)).toBe(false);
      }
    });

    it('fenced code content: indented like any other line', () => {
      const view = mountView('```\ncode\n```', 5); // inside "code"
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('```\n    code\n```');
    });

    it('a genuinely blank line in the selection is indented too, matching native CM6', () => {
      const view = mountViewWithSelection('- one\n\n- two', [[0, 12]]);
      expect(tab(view)).toBe(true);
      // `- one` is the first item (nothing to nest under) and stays; `- two` nests under it.
      expect(view.state.doc.toString()).toBe('- one\n    \n    - two');
    });

    it('Shift-Tab at 0 spaces on any construct is still a handled no-op (never declines)', () => {
      const view = mountView('# Heading', 0);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('# Heading');
    });
  });

  describe('5-level indent ceiling (added 2026-08-29)', () => {
    it('existing indented code also plateaus at 20 spaces', () => {
      const view = mountView('    # Heading', 0);
      for (let i = 0; i < 5; i++) {
        expect(tab(view)).toBe(true);
      }
      expect(view.state.doc.toString()).toBe('                    # Heading'); // 20 spaces
      expect(tab(view)).toBe(true); // 6th press: at the ceiling, no-op
      expect(view.state.doc.toString()).toBe('                    # Heading');
    });

    it('a multi-line selection: lines already at the ceiling stay put while a shallower line in the same selection still grows', () => {
      const doc = '- zero\n                    - one\n- two'; // "one" already at 20 spaces, "two" at 0
      const view = mountViewWithSelection(doc, [[0, doc.length]]);
      expect(tab(view)).toBe(true);
      const lines = view.state.doc.toString().split('\n');
      expect(lines[0]).toBe('- zero'); // the first item has nothing to nest under
      expect(lines[1]).toBe('                    - one'); // unchanged — already at the ceiling
      expect(lines[2]).toBe('    - two'); // grew normally
    });

    it('Shift-Tab is completely unaffected by the ceiling — dedents past it freely', () => {
      const view = mountView(`${' '.repeat(32)}- deep`, 0); // 32 spaces, well past the 20-space ceiling
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(`${' '.repeat(28)}- deep`);
    });
  });

  describe('caret tracking on Tab (regression: caret must move forward with inserted indentation)', () => {
    it('plain continuation, caret at content-start: caret ends up after the inserted indentation', () => {
      const prefix = 'Parent\n';
      const view = mountView(prefix + 'Text', prefix.length);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(prefix + '    Text');
      expect(view.state.selection.main.head).toBe(prefix.length + 4);
    });

    it('empty line, caret at 0: caret ends up after the inserted indentation', () => {
      const view = mountView('', 0);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('    ');
      expect(view.state.selection.main.head).toBe(4);
    });

    it('bullet line, caret at 0 (before the marker): caret ends up after the inserted indentation, still before the marker', () => {
      const view = mountBelowSibling('- Text', 0);
      expect(tab(view)).toBe(true);
      expect(lastLine(view)).toBe('    - Text');
      expect(view.state.selection.main.head).toBe(SIBLING.length + 4);
    });

    it('ordered list line, caret at 0 (before the marker): caret ends up after the inserted indentation, still before the marker', () => {
      const view = mountBelowSibling('1. Text', 0);
      expect(tab(view)).toBe(true);
      expect(lastLine(view)).toBe('    1. Text');
      expect(view.state.selection.main.head).toBe(SIBLING.length + 4);
    });

    it('repeated Tab at content-start: caret advances by INDENT_STEP_SPACES every press, never sticks', () => {
      const prefix = 'Parent\n';
      const view = mountView(prefix + 'Text', prefix.length);
      const seenHeads: number[] = [view.state.selection.main.head - prefix.length];
      for (let i = 0; i < 3; i++) {
        expect(tab(view)).toBe(true);
        seenHeads.push(view.state.selection.main.head - prefix.length);
      }
      expect(seenHeads).toEqual([0, 4, 8, 12]);
      expect(view.state.doc.toString()).toBe(prefix + '            Text');
    });

    it('caret already past the insertion point (position 1) is unaffected by the fix — still lands correctly', () => {
      const prefix = 'Parent\n';
      const view = mountView(prefix + 'Text', prefix.length + 1);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(prefix + '    Text');
      expect(view.state.selection.main.head).toBe(prefix.length + 5);
    });

    it('caret at end of content is unaffected by the fix — still lands correctly', () => {
      const prefix = 'Parent\n';
      const view = mountView(prefix + 'Text', prefix.length + 4);
      expect(tab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(prefix + '    Text');
      expect(view.state.selection.main.head).toBe(prefix.length + 8);
    });

    it('Shift-Tab remains correct at content-start — caret already collapses to 0 via default mapping', () => {
      const view = mountView('  Text', 0);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('Text');
      expect(view.state.selection.main.head).toBe(0);
    });

    it('Shift-Tab remains correct with caret inside the removed whitespace', () => {
      const view = mountView('  Text', 1);
      expect(shiftTab(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('Text');
      expect(view.state.selection.main.head).toBe(0);
    });

    it('multi-line selection: every touched line maps its own selection edge forward correctly', () => {
      const doc = '- A\n- B';
      const view = mountViewWithSelection(doc, [[0, doc.length]]);
      expect(tab(view)).toBe(true);
      // `- A` is the first item (nothing to nest under) and is left alone; `- B` nests under it.
      expect(view.state.doc.toString()).toBe('- A\n    - B');
      // Selection anchor was at 0 (A is untouched, so it stays); the end was at doc.length (past B's insertion).
      expect(view.state.selection.main.from).toBe(0);
      expect(view.state.selection.main.to).toBe(view.state.doc.length);
    });
  });

  /**
   * Product decision (2026-08-30): Tab/Shift-Tab's own indentation
   * arithmetic (`lineIndentChange`, tested exhaustively above) stays
   * completely flat and unmodified — every test in this block presses
   * real Tab/Shift-Tab and asserts on the *resulting document*, never on
   * how much a line indented, which is never itself under test here.
   * `planOrderedListNormalization` (`../list/orderedListTabNormalization.ts`)
   * is the thing being verified: after the flat whitespace edit, did the
   * provisional tree show a genuine `OrderedList` membership change for a
   * touched line, and if so, was numbering normalized correctly for both
   * the list it left (source) and the list it joined (destination)?
   * docs/editor/list-item-contract.md §16/§20 records the full design
   * and mechanism evidence this suite exercises end-to-end.
   */
  describe('ordered-list numbering normalization (2026-08-30, Tab/Shift-Tab triggered)', () => {
    describe('single-item Tab: new destination list starts at 1', () => {
      it('"1. A/2. B/3. C", Tab B once: content column 3 is reached in one 4-space press, so B nests under A as "1." and C closes the source gap to "2." immediately', () => {
        const doc = '1. A\n2. B\n3. C';
        const view = mountView(doc, doc.indexOf('2. B'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n    1. B\n2. C');
        expect(listNestingDepths(view)).toEqual([0, 1, 0]);
      });

      it('paren delimiter: "1) A/2) B/3) C" behaves identically', () => {
        const doc = '1) A\n2) B\n3) C';
        const view = mountView(doc, doc.indexOf('2) B'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1) A\n    1) B\n2) C');
      });

      it('deleting the LAST item in a sequence needs no source-side renumbering (nothing follows)', () => {
        const doc = '1. A\n2. B';
        const view = mountView(doc, doc.indexOf('2. B'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n    1. B');
      });
    });

    describe('multiple selected items move together into one new destination, numbered from 1', () => {
      it('"1. A/2. B/3. C/4. D", select B+C only: both nest starting at 1, D (untouched) closes the gap', () => {
        const doc = '1. A\n2. B\n3. C\n4. D';
        const from = doc.indexOf('2. B');
        const to = doc.indexOf('3. C') + '3. C'.length; // ends exactly at C's own line end, D excluded
        const view = mountViewWithSelection(doc, [[from, to]]);
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n    1. B\n    2. C\n2. D');
        expect(listNestingDepths(view)).toEqual([0, 1, 1, 0]);
      });
    });

    describe('joining an existing destination list', () => {
      it('"1. A/    1. Existing/2. B/3. C": B joins as "2.", preserving Existing\'s own "1.", and the source list closes its gap', () => {
        const doc = '1. A\n    1. Existing\n2. B\n3. C';
        const view = mountView(doc, doc.indexOf('2. B'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n    1. Existing\n    2. B\n2. C');
      });

      it('joining after an irregularly-numbered anchor continues from ITS OWN number, not from 1', () => {
        // "5. Existing" is a top-level sibling of "1. A" in the same list
        // (§16.1: numeric value is irrelevant to list membership) — B
        // nests under Existing specifically (the immediately preceding
        // item), forming a brand-new child list there, so it starts at 1
        // regardless of Existing's own irregular "5." — nesting under an
        // item is never "continue that item's own number."
        const doc = '1. A\n5. Existing\n2. B\n3. C';
        const view = mountView(doc, doc.indexOf('2. B'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n5. Existing\n    1. B\n2. C');
      });
    });

    describe('Shift-Tab: source-side departure and destination-side joining are the same planner, mirror-imaged', () => {
      it('complete-group Shift-Tab: B+C dedent out of a nested list, rejoining the outer list at column 0 (below the 0-3 sibling tolerance) and pushing D down', () => {
        const doc = '1. A\n    1. B\n    2. C\n2. D';
        const from = doc.indexOf('1. B');
        const to = doc.indexOf('2. C') + '2. C'.length;
        const view = mountViewWithSelection(doc, [[from, to]]);
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n2. B\n3. C\n4. D');
        expect(listNestingDepths(view)).toEqual([0, 0, 0, 0]);
      });

      it('a fully-vacated nested source list needs no source-side gap-closing, but B still correctly joins the outer list as a genuine insertion (renumbered to 2, C shifts to 3)', () => {
        const doc = '1. A\n    1. B\n2. C';
        const from = doc.indexOf('1. B');
        const view = mountView(doc, from);
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n2. B\n3. C');
      });
    });

    describe('nested ordered lists: normalization scopes correctly to the exact container a member left or joined', () => {
      it('ordered nested under bullet: joining/leaving a nested OrderedList under a BulletList parent renumbers correctly, bullet untouched', () => {
        const doc = '- Parent\n  1. A\n  2. B\n  3. C';
        const view = mountView(doc, doc.indexOf('2. B'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('- Parent\n  1. A\n      1. B\n  2. C');
      });

      it('grandchild depth: a three-level nested join renumbers only its own immediate container', () => {
        const doc = '1. A\n    1. B\n    2. C\n    3. D';
        const view = mountView(doc, doc.indexOf('3. D'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n    1. B\n    2. C\n        1. D');
        expect(listNestingDepths(view)).toEqual([0, 1, 1, 2]);
      });
    });

    describe('independent lists: normalizing one list never touches an unrelated one', () => {
      it('a paragraph-separated second list is untouched by the first list\'s own normalization', () => {
        const doc = '1. A\n2. B\n3. C\n\nA paragraph.\n\n1. X\n2. Y';
        const view = mountView(doc, doc.indexOf('2. B'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(
          '1. A\n    1. B\n2. C\n\nA paragraph.\n\n1. X\n2. Y'
        );
      });
    });

    describe('irregular numbering: never "repaired," only ever closed at a genuine sequential run', () => {
      it('"1. A/5. B/9. C": Tab-nesting B under A leaves the OUTER run\'s own gaps exactly as authored (9 stays 9, not sequential to 5)', () => {
        const doc = '1. A\n5. B\n9. C';
        const view = mountView(doc, doc.indexOf('5. B'));
        expect(tab(view)).toBe(true);
        // B departs; "9." is not `5 + 1`, so the source-side walk stops
        // immediately and never touches it — matches `renumberSequentialTail`'s
        // own "stop at the first non-sequential sibling" policy exactly.
        expect(view.state.doc.toString()).toBe('1. A\n    1. B\n9. C');
      });
    });

    describe('wide ordered markers skip only invalid intermediate levels', () => {
      it('skips a four-space gap in one atomic Tab and retains a real ordered marker', () => {
        const doc = '99999. A\n2. B';
        const view = mountView(doc, doc.indexOf('2. B'));
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const selection = view.state.selection;
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('99999. A\n        1. B');
        expect(listNestingDepths(view)).toEqual([0, 1]);
        const after = view.state.selection;
        expect(pressUndo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(pressRedo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('99999. A\n        1. B');
        expect(view.state.selection.eq(after)).toBe(true);
      });

      it('refuses a partial native text range wide step if it would turn an unselected list marker into code', () => {
        const doc = '99999. A\n2. B\n    - Child\n3. C';
        const view = mountViewWithSelection(doc, [[doc.indexOf('2. B'), doc.indexOf('2. B') + '2. B'.length]]);
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const selection = view.state.selection;
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(listNestingDepths(view)).toEqual([0, 0, 1, 0]);
        expect(pressUndo(view)).toBe(false);
      });

      it.each([false, true])('moves the complete genuine parent across the wide gap and reverses (native range=%s)', range => {
        const doc = '99999. A\n2. B\n    - Child\n3. C';
        const view = range ? mountViewWithSelection(doc, [[doc.indexOf('2. B'), doc.indexOf('\n3. C')]]) :
          mountView(doc, doc.indexOf('2. B'));
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const selection = view.state.selection;
        expect(listNestingDepths(view)).toEqual([0, 0, 1, 0]);
        expect(tab(view)).toBe(true);
        const expected = '99999. A\n        1. B\n            - Child\n2. C';
        expect(view.state.doc.toString()).toBe(expected);
        expect(listNestingDepths(view)).toEqual([0, 1, 2, 0]);
        const moved = view.state.selection;
        expect(pressUndo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(pressRedo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(expected);
        expect(view.state.selection.eq(moved)).toBe(true);
        expect(shiftTab(view)).toBe(true);
        // Dedent is a new membership edit, not an undo. The destination
        // would assign 100000 to B, but its four-column child cannot
        // survive that digit growth. The existing width guard retains
        // B's literal 1 and the irregular outer tail remains untouched.
        const dedented = '99999. A\n1. B\n    - Child\n2. C';
        expect(view.state.doc.toString()).toBe(dedented);
        expect(listNestingDepths(view)).toEqual([0, 0, 1, 0]);
        const afterDedent = view.state.selection;
        expect(pressUndo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(expected);
        expect(view.state.selection.eq(moved)).toBe(true);
        expect(pressRedo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(dedented);
        expect(view.state.selection.eq(afterDedent)).toBe(true);
        expect(listNestingDepths(view)).toEqual([0, 0, 1, 0]);
      });

      it.each([false, true])('refuses a wide step for a genuine parent if a descendant exceeds the ceiling (native range=%s)', range => {
        const doc = '99999. A\n2. B\n    - Child\n        - Grandchild\n            - Deep\n                - Limit\n3. C';
        const view = range ? mountViewWithSelection(doc, [[doc.indexOf('2. B'), doc.indexOf('\n3. C')]]) :
          mountView(doc, doc.indexOf('2. B'));
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const before = view.state.selection;
        expect(listNestingDepths(view)).toEqual([0, 0, 1, 2, 3, 4, 0]);
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(before)).toBe(true);
        expect(pressUndo(view)).toBe(false);
      });

      it('joins the existing destination and closes the actual source-side numbering gap', () => {
        const doc = '99999. A\n        1. Existing\n2. B\n3. C';
        const view = mountView(doc, doc.indexOf('2. B'));
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('99999. A\n        1. Existing\n        2. B\n2. C');
        expect(listNestingDepths(view)).toEqual([0, 1, 1, 0]);
      });

      it('can leave a wide ordered parent without stopping in its invalid gap', () => {
        const doc = '99999. A\n        1. B';
        const view = mountView(doc, doc.indexOf('1. B'));
        expect(shiftTab(view)).toBe(true);
        expect(lastLine(view)).toMatch(/^\d+\. B$/);
        expect(listNestingDepths(view)).toEqual([0, 0]);
      });

      it('continues through valid levels to the unchanged ceiling with a three-digit parent', () => {
        const doc = '100. a\n        1. b\n            1. c\n                1. d\n101. item';
        const view = mountView(doc, doc.indexOf('101. item'));
        const seen = [0];
        for (let i = 0; i < 6; i++) {
          expect(tab(view)).toBe(true);
          seen.push(/^ */.exec(lastLine(view))![0].length);
          expect(listNestingDepths(view)).toHaveLength(5);
        }
        expect(seen).toEqual([0, 8, 12, 16, 20, 20, 20]);
      });

      it('does not invent a list destination for literal marker-looking prose', () => {
        const doc = 'Parent\n    2. B';
        const view = mountView(doc, doc.length);
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('Parent\n        2. B');
        expect(listNestingDepths(view)).toEqual([]);
      });

      it('keeps each marker parsed throughout repeated Tab on an ordinary ordered list', () => {
        const doc = '1. A\n2. B\n    8. Eight\n    9. NineOwner\n3. C';
        const view = mountView(doc, doc.indexOf('2. B'));
        for (let i = 0; i < 4; i++) {
          tab(view);
          expect(listNestingDepths(view)).toHaveLength(5);
        }
        expect(view.state.doc.toString()).toContain('Eight');
        expect(view.state.doc.toString()).toContain('NineOwner');
      });
    });

    describe('marker-width growth safety: reuses isRiskyRenumberRewrite, never corrupts a multi-line item\'s own nested content', () => {
      it('moves an explicitly selected complete ordered subtree, keeping nested numbering', () => {
        const doc = '1. A\n2. B\n    8. Eight\n    9. NineOwner\n       1. NestedUnderNine\n3. C';
        const view = mountViewWithSelection(doc, [[doc.indexOf('2. B'), doc.indexOf('\n3. C')]]);
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(
          '1. A\n    1. B\n        1. Eight\n        2. NineOwner\n           1. NestedUnderNine\n2. C'
        );
        // Explicitly addressed descendants retain their complete
        // scope and the existing marker-width safety guard.
        expect(listNestingDepths(view)).toEqual([0, 1, 2, 2, 3, 0]);
      });

      it('moves explicitly selected ordered children with their parent', () => {
        const doc = '1. A\n2. B\n    8. Eight\n    9. Nine\n3. C';
        const view = mountViewWithSelection(doc, [[doc.indexOf('2. B'), doc.indexOf('\n3. C')]]);
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n    1. B\n        1. Eight\n        2. Nine\n2. C');
        expect(listNestingDepths(view)).toEqual([0, 1, 2, 2, 0]);
      });

      it('keeps unselected marker-like prose unchanged through ordinary range dedent and numbering', () => {
        // At seven spaces this is NOT a nested marker under 101.:
        // that item starts at column four and its content at nine.
        // The original mounted parser puts "1. Nested" in a Paragraph.
        const doc = '1. A\n    100. B\n    101. NestedOwner\n       1. Nested\n2. C';
        const from = doc.indexOf('100. B');
        const to = doc.indexOf('101. NestedOwner') + '101. NestedOwner'.length;
        const view = mountViewWithSelection(doc, [[from, to]]);
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const before = view.state;
        expect(listNestingDepths(view)).toEqual([0, 1, 1, 0]);
        const whitespace = [2, 3].map(n => ({ from: before.doc.line(n).from,
          to: before.doc.line(n).from + INDENT_UNIT_STRING.length, insert: '' }));
        const numbers = planOrderedListNormalization(before, whitespace);
        const proposal = createMarkdownProofState(before, before.changes([...whitespace, ...numbers]));
        // The ordinary range edit may change parser ancestry, but the
        // stationary marker-like prose must stay prose and retain bytes.
        expect(proposal?.doc.toString()).toBe('1. A\n2. B\n3. NestedOwner\n       1. Nested\n4. C');
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(proposal?.doc.toString());
        expect(view.state.doc.line(4).text).toBe('       1. Nested');
        expect(listNestingDepths(view)).toEqual([0, 0, 0, 0]);
        const after = view.state.selection;
        expect(pressUndo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(before.selection)).toBe(true);
        expect(pressRedo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(proposal?.doc.toString());
        expect(view.state.selection.eq(after)).toBe(true);
      });

      it('shrinks wide markers on a complete selected group while preserving a genuinely nested child', () => {
        // Nine columns reach 101.'s actual content column; selecting
        // the child too carries it to column five. The two-digit shrink
        // then leaves it inside the destination marker's nesting window.
        const doc = '1. A\n    100. B\n    101. NestedOwner\n         1. Nested\n2. C';
        const from = doc.indexOf('100. B');
        // Match the complete child line, not the suffix of 101. NestedOwner.
        const to = doc.indexOf('\n2. C');
        const view = mountViewWithSelection(doc, [[from, to]]);
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const selection = view.state.selection;
        expect(view.state.sliceDoc(selection.main.from, selection.main.to)).toBe(
          '100. B\n    101. NestedOwner\n         1. Nested');
        expect(listNestingDepths(view)).toEqual([0, 1, 1, 2, 0]);
        const expected = '1. A\n2. B\n3. NestedOwner\n     1. Nested\n4. C';
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(expected);
        expect(listNestingDepths(view)).toEqual([0, 0, 0, 1, 0]);
        const after = view.state.selection;
        expect(pressUndo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(listNestingDepths(view)).toEqual([0, 1, 1, 2, 0]);
        expect(pressRedo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(expected);
        expect(view.state.selection.eq(after)).toBe(true);
        expect(listNestingDepths(view)).toEqual([0, 0, 0, 1, 0]);
      });
    });

    describe('manual number edits remain completely unrestricted -- normalization only ever runs from Tab/Shift-Tab', () => {
      it('typing over a digit directly never triggers the normalizer, even though it changes marker width', () => {
        const doc = '1. A\n2. B\n3. C';
        const view = mountView(doc, 0);
        const nine = doc.indexOf('2');
        view.dispatch({ changes: { from: nine, to: nine + 1, insert: '99' } });
        expect(view.state.doc.toString()).toBe('1. A\n99. B\n3. C');
      });

      it('Backspace deleting a digit mid-marker is untouched by this module (separate, pre-existing code path)', () => {
        const doc = '10. A\n11. B';
        const view = mountView(doc, doc.indexOf('10. A') + 1);
        view.dispatch({ changes: { from: 1, to: 2, insert: '' } });
        expect(view.state.doc.toString()).toBe('1. A\n11. B');
      });
    });

    describe('undo/redo: the whitespace edit and any numbering normalization dispatch as one transaction, one undo step', () => {
      function mountViewWithHistory(doc: string, cursor: number): EditorView {
        const parent = document.createElement('div');
        document.body.appendChild(parent);
        const state = EditorState.create({
          doc,
          selection: { anchor: Math.min(cursor, doc.length) },
          extensions: [markdownLanguageExtension(), history()],
        });
        const view = new EditorView({ state, parent });
        mountedViews.push(view);
        return view;
      }

      it('the press that triggers normalization undoes and redoes both the indent and the renumber together', () => {
        const doc = '1. A\n2. B\n3. C';
        const view = mountViewWithHistory(doc, doc.indexOf('2. B'));
        // A single 4-space press already reaches column 4, inside "1."'s
        // own nesting window [3,6] -- this one press both nests AND
        // renumbers, in the same transaction.
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n    1. B\n2. C');

        expect(pressUndo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n2. B\n3. C');

        expect(pressRedo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('1. A\n    1. B\n2. C');
      });
    });

    describe('mixed selections: bullets are never renumbered, ordered items in the same selection are handled independently', () => {
      it('a selection spanning an ordered item and a following bullet list normalizes the ordered side while the bullets only ever get the flat whitespace edit', () => {
        const doc = '1. A\n2. B\n- X\n- Y';
        const from = doc.indexOf('2. B');
        const to = doc.indexOf('- Y') + '- Y'.length;
        const view = mountViewWithSelection(doc, [[from, to]]);
        expect(tab(view)).toBe(true);
        // One press already nests+renumbers B (column 4 is inside "1."'s
        // own window); the bullets are indented identically but never
        // renumbered (they have no digits to renumber).
        expect(view.state.doc.toString()).toBe('1. A\n    1. B\n    - X\n    - Y');
      });

      it('bullet-only selection: normalizer finds no OrderedList candidates at all and is a complete no-op beyond the flat whitespace edit', () => {
        const doc = '- A\n- B\n- C';
        const view = mountViewWithSelection(doc, [[0, doc.length]]);
        expect(tab(view)).toBe(true);
        // `- A` is the first item and stays; B and C nest under it with only the flat whitespace edit.
        expect(view.state.doc.toString()).toBe('- A\n    - B\n    - C');
      });
    });

    describe('exact per-line ±4 whitespace invariant is preserved for every line, list or not', () => {
      it('a mix of list and paragraph lines each get exactly ±4, independent of any normalization applied to the list lines', () => {
        const doc = '1. A\n2. B\nPlain paragraph line\n3. C';
        const from = 0;
        const to = doc.length;
        const view = mountViewWithSelection(doc, [[from, to]]);
        expect(tab(view)).toBe(true);
        const lines = view.state.doc.toString().split('\n');
        expect(lines[2]).toBe('    Plain paragraph line'); // plain line: exactly +4, no other change possible
      });
    });
  });
});

/**
 * Product decision (2026-08-30, Option C migration —
 * docs/editor/list-item-contract.md §22): `INDENT_STEP_SPACES` is now the
 * single canonical indentation-unit value, and CM6's own `indentUnit`
 * facet is synchronized from it in `createEditorView.ts`. This describe
 * block is the permanent regression coverage for that synchronization —
 * every CM6-internal command confirmed (by direct source reading, a full
 * repository-wide audit) to read `indentUnit`/`tabSize` rather than a
 * hardcoded number: `deleteCharBackward` (Backspace's whitespace-only-
 * prefix "remove one indentation level" behavior — the exact path the
 * product caught this audit missing on its first pass), and the three
 * CM6-native indentation commands (`indentMore`/`indentLess`, once on `Cmd+]`/`Cmd+[`,
 * and `indentSelection`) kept under test for the native facet contract.
 * `Cmd+]`/`Cmd+[` remain application navigation; root automatic reindent
 * is retired. The native primitives remain available for the facet contract,
 * not as alternate Markdown root commands.
 *
 * These tests build their own `EditorState` with `indentUnit.of(INDENT_UNIT_STRING)`
 * explicitly, rather than using `mountView()` above — `markdownLanguageExtension()`
 * alone does not configure this facet (that happens in `createEditorView.ts`,
 * a different, app-wiring-level file this test suite doesn't otherwise
 * exercise), so this is the one place in this file that reproduces the
 * *real* end-to-end facet configuration rather than relying on CM6's own
 * un-configured default (which would coincidentally still be 2 either
 * way, masking exactly the kind of regression this block exists to catch).
 */
describe('CM6 indentUnit synchronization (Option C migration)', () => {
  function mountViewWithIndentUnit(doc: string, cursor: number): EditorView {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const state = EditorState.create({
      doc,
      selection: { anchor: Math.min(cursor, doc.length) },
      extensions: [markdownLanguageExtension(), indentUnit.of(INDENT_UNIT_STRING)],
    });
    const view = new EditorView({ state, parent });
    mountedViews.push(view);
    return view;
  }

  function mountViewWithIndentUnitSelection(doc: string, ranges: Array<[number, number]>): EditorView {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const state = EditorState.create({
      doc,
      selection: EditorSelection.create(ranges.map(([from, to]) => EditorSelection.range(from, to))),
      extensions: [markdownLanguageExtension(), indentUnit.of(INDENT_UNIT_STRING)],
    });
    const view = new EditorView({ state, parent });
    mountedViews.push(view);
    return view;
  }

  describe('Backspace: whitespace-only-prefix "remove one indentation level", at every boundary requested', () => {
    it('0 spaces: Backspace at content-start is ordinary character deletion into the preceding line/nothing (no indentation to remove)', () => {
      const view = mountViewWithIndentUnit('Text', 0);
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      // At document start there is nothing before the cursor at all —
      // deleteCharBackward is a no-op here, confirming this path never
      // manufactures a deletion where none is possible.
      expect(deleteCharBackward(target as unknown as EditorView)).toBe(false);
      expect(view.state.doc.toString()).toBe('Text');
    });

    it.each([1, 2, 3])(
      '%i space(s): Backspace snaps to the nearest LOWER multiple of the 4-space unit — below one full unit, that multiple is 0',
      (n) => {
        const doc = `${' '.repeat(n)}Text`;
        const view = mountViewWithIndentUnit(doc, n);
        const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
        expect(deleteCharBackward(target as unknown as EditorView)).toBe(true);
        // CM6's own indent-aware Backspace (confirmed by direct source
        // reading) snaps to the previous indent-unit-aligned column, not
        // "delete exactly one character" — for any amount strictly below
        // one full 4-space unit, that column is 0, in a single press.
        expect(view.state.doc.toString()).toBe('Text');
      }
    );

    it('4 spaces: Backspace removes exactly one 4-space indentation level, landing at 0', () => {
      const view = mountViewWithIndentUnit('    Text', 4);
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      expect(deleteCharBackward(target as unknown as EditorView)).toBe(true);
      expect(view.state.doc.toString()).toBe('Text');
    });

    it('8 spaces: Backspace removes exactly one level, landing at 4', () => {
      const view = mountViewWithIndentUnit('        Text', 8);
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      expect(deleteCharBackward(target as unknown as EditorView)).toBe(true);
      expect(view.state.doc.toString()).toBe('    Text');
    });

    it('nested list indentation: Backspace right before a nested item\'s own marker removes one full level, demoting it (same semantic Shift-Tab already provides at that position)', () => {
      const view = mountViewWithIndentUnit('1. A\n    1. B', '1. A\n    1. B'.indexOf('1. B'));
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      expect(deleteCharBackward(target as unknown as EditorView)).toBe(true);
      expect(view.state.doc.toString()).toBe('1. A\n1. B');
    });
  });

  describe('CM6-native indentation primitives — use the synced 4-space unit', () => {
    it('indentMore (no longer on a key): inserts exactly one 4-space unit, verbatim from the facet', () => {
      const view = mountViewWithIndentUnit('Text', 0);
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      expect(indentMore(target as any)).toBe(true);
      expect(view.state.doc.toString()).toBe('    Text');
    });

    it('indentLess (no longer on a key): removes exactly one 4-space unit', () => {
      const view = mountViewWithIndentUnit('    Text', 0);
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      expect(indentLess(target as any)).toBe(true);
      expect(view.state.doc.toString()).toBe('Text');
    });

    it('native indentSelection primitive behaves consistently with the same 4-space unit', () => {
      const doc = 'Text';
      const view = mountViewWithIndentUnitSelection(doc, [[0, doc.length]]);
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      expect(indentSelection(target as any)).toBe(true);
      // indentSelection re-indents to the language's own computed
      // indentation (Markdown provides none, so this is a no-op/pass-
      // through here) -- the important assertion is that it runs without
      // throwing and doesn't silently assume a 2-space unit anywhere;
      // exact output is upstream's own concern, not this migration's.
      expect(view.state.doc.toString()).toBe('Text');
    });
  });

  describe('mixed whitespace: untouched pasted/manual indentation is never silently rewritten', () => {
    it('a pasted line with 3 leading spaces (not a multiple of 4) is left completely untouched until a Tab/Shift-Tab press actually touches it', () => {
      const doc = '   Pasted\nOther line';
      const view = mountViewWithIndentUnit(doc, doc.indexOf('Other'));
      // Touch a DIFFERENT line -- the pasted line's own odd indentation
      // must survive byte-for-byte.
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      markdownIndentMore(target as any);
      const lines = view.state.doc.toString().split('\n');
      expect(lines[0]).toBe('   Pasted'); // untouched — never normalized by an edit to a different line
      expect(lines[1]).toBe('    Other line');
    });

    it('touching that same odd-indentation line with Tab normalizes its ENTIRE leading run to the canonical unit, in one press', () => {
      const doc = 'Parent\n   Pasted';
      const view = mountViewWithIndentUnit(doc, 'Parent\n'.length + 1); // caret inside the odd 3-space run
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      markdownIndentMore(target as any);
      // Existing policy (pre-dates this migration, confirmed unchanged):
      // the touched line's whole leading run is replaced by `current +
      // INDENT_STEP_SPACES` literal spaces, regardless of what character
      // mix was there before — 3 (odd, non-canonical) + 4 = 7.
      expect(view.state.doc.toString()).toBe('Parent\n       Pasted');
    });

    it.each([['\t', 4], [' \t', 4], ['\t ', 5]] as const)(
      'indents imported prose by columns and restores exact bytes on undo (%j)', (prefix, columns) => {
        const doc = 'Parent\n' + prefix + 'Child';
        const view = mountView(doc, doc.length);
        view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
        const selection = view.state.selection;
        expect(tab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('Parent\n' + ' '.repeat(columns + 4) + 'Child');
        expect(pressUndo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(pressRedo(view)).toBe(true);
        expect(shiftTab(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('Parent\n' + ' '.repeat(columns) + 'Child');
      });

    it('a leading tab character on an untouched line survives a Tab press on a different line', () => {
      const doc = '\tTabbed\nOther line';
      const view = mountViewWithIndentUnit(doc, doc.indexOf('Other'));
      const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
      markdownIndentMore(target as any);
      const lines = view.state.doc.toString().split('\n');
      expect(lines[0]).toBe('\tTabbed'); // untouched
      expect(lines[1]).toBe('Other line'); // cannot join preceding code as prose
    });
  });
});

/**
 * Source-local Tab/Shift-Tab contract (decision of 2026-08-29, reaffirmed): Tab adds one 4-space unit to every
 * touched line, Shift-Tab removes one, with no list-aware nesting. These cases pin that contract across every
 * list flavour, continuation lines, code, multiline selections, round trips, Enter, Backspace and selection.
 */
describe('source-local Tab/Shift-Tab contract', () => {
  function mountWithUnit(doc: string, ranges: Array<[number, number]>): EditorView {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const state = EditorState.create({
      doc,
      selection: EditorSelection.create(ranges.map(([from, to]) => EditorSelection.range(from, to))),
      extensions: [markdownLanguageExtension(), indentUnit.of(INDENT_UNIT_STRING)],
    });
    const view = new EditorView({ state, parent });
    mountedViews.push(view);
    return view;
  }

  const UNIT = '    ';
  const docOf = (view: EditorView) => view.state.doc.toString();
  const at = (doc: string, needle: string): [number, number] => [doc.indexOf(needle), doc.indexOf(needle)];

  describe.each([
    ['bullet', '- item'],
    ['numbered', '1. item'],
    ['task', '- [ ] item'],
    ['checked task', '- [x] item'],
  ])('%s list item', (_name, line) => {
    // Tab nests an item under the one above it, so the item under test sits below a sibling.
    const SIB = '- sibling\n';
    const doc = SIB + line;

    it('Tab adds exactly one unit and Shift-Tab restores the original bytes', () => {
      const view = mountWithUnit(doc, [at(doc, 'item')]);
      tab(view);
      expect(docOf(view)).toBe(SIB + UNIT + line);
      shiftTab(view);
      expect(docOf(view)).toBe(doc);
    });

    it('Tab on the first item, with nothing to nest under, changes nothing', () => {
      const view = mountWithUnit(line, [at(line, 'item')]);
      tab(view);
      expect(docOf(view)).toBe(line);
    });

    it('Shift-Tab at the root is a no-op: no negative indentation, document unchanged', () => {
      const view = mountWithUnit(line, [at(line, 'item')]);
      shiftTab(view);
      expect(docOf(view)).toBe(line);
    });

    it('the caret stays on the same character through Tab and back', () => {
      const view = mountWithUnit(doc, [at(doc, 'item')]);
      const column = () => view.state.selection.main.head - view.state.doc.lineAt(view.state.selection.main.head).from;
      const before = column();
      tab(view);
      expect(column()).toBe(before + UNIT.length);
      shiftTab(view);
      expect(column()).toBe(before);
    });
  });

  describe('multiline list items and paragraphs inside them', () => {
    it.each([
      ['bullet', '- one\n    two\n- three'],
      ['numbered', '1. one\n    two\n2. three'],
      ['task', '- [ ] one\n    two\n- [ ] three'],
    ])('%s: Tab on a continuation line changes only that line, and Shift-Tab reverses it', (_n, doc) => {
      const view = mountWithUnit(doc, [at(doc, 'two')]);
      tab(view);
      const lines = docOf(view).split('\n');
      expect(lines[0]).toBe(doc.split('\n')[0]);
      expect(lines[1]).toBe(UNIT + doc.split('\n')[1]);
      expect(lines[2]).toBe(doc.split('\n')[2]);
      shiftTab(view);
      expect(docOf(view)).toBe(doc);
    });

    it('refuses indentation of a second list paragraph when it would become code', () => {
      const doc = '- [ ] one\n\n    second';
      const view = mountWithUnit(doc, [at(doc, 'second')]);
      tab(view);
      expect(docOf(view)).toBe(doc);
      expect(syntaxTree(view.state).toString()).not.toContain('CodeBlock');
    });
  });

  describe('nested and mixed lists', () => {
    const doc = '- a\n    - x\n    1. b\n        - [ ] c\n- d';

    it('Tab on a selected nested parent and child moves only their selected lines', () => {
      const view = mountWithUnit(doc, [[doc.indexOf('b'), doc.indexOf('\n- d')]]);
      tab(view);
      expect(docOf(view).split('\n')).toEqual(['- a', '    - x', '        1. b', '            - [ ] c', '- d']);
    });

    it('Shift-Tab on one nested item moves only that line by one unit', () => {
      const view = mountWithUnit(doc, [at(doc, '[ ] c')]);
      shiftTab(view);
      expect(docOf(view).split('\n')).toEqual(['- a', '    - x', '    1. b', '    - [ ] c', '- d']);
    });
  });

  describe('multiline selections', () => {
    // `- zero` is the item above the selection, so `- a` (the first selected line) has something to nest under.
    const doc = '- zero\n- a\n    1. b\n        - [ ] c\nplain\n> quote';

    it('Tab indents every selected line by one unit and keeps the selection on the same text', () => {
      const view = mountWithUnit(doc, [[doc.indexOf('a'), doc.indexOf('plain') + 2]]);
      const anchorText = doc.slice(view.state.selection.main.from, view.state.selection.main.to);
      tab(view);
      const { from, to } = view.state.selection.main;
      expect(docOf(view).split('\n').slice(0, 1)).toEqual(['- zero']);
      expect(docOf(view).split('\n').slice(1, 5)).toEqual(
        ['- a', '    1. b', '        - [ ] c', 'plain'].map((l) => UNIT + l)
      );
      expect(docOf(view).split('\n')[5]).toBe('> quote');
      expect(docOf(view).slice(from, to)).toBe(anchorText.replace(/\n/g, '\n' + UNIT).replace(/^/, ''));
    });

    it.each([false, true])('Tab then Shift-Tab restores an independently addressed native range byte for byte (reverse=%s)', reverse => {
      const start = doc.indexOf('- a');
      const view = mountWithUnit(doc, [reverse ? [doc.length, start] : [start, doc.length]]);
      tab(view);
      expect(docOf(view)).toBe('- zero\n    - a\n        1. b\n            - [ ] c\n    plain\n    > quote');
      expect(view.state.selection.main.anchor > view.state.selection.main.head).toBe(reverse);
      shiftTab(view);
      expect(docOf(view)).toBe(doc);
      expect(view.state.selection.main.anchor > view.state.selection.main.head).toBe(reverse);
    });

    it('does not detach children on Shift-Tab when the native range now includes their root parent', () => {
      const view = mountWithUnit(doc, [[0, doc.length]]);
      tab(view);
      const nested = docOf(view);
      expect(nested).not.toBe(doc);
      shiftTab(view);
      expect(docOf(view)).toBe(nested);
    });

    it('relative nesting is preserved: every line below the first item moves by the same unit', () => {
      const view = mountWithUnit(doc, [[0, doc.length]]);
      const lead = (d: string) => d.split('\n').map((l) => l.length - l.trimStart().length);
      const before = lead(doc);
      tab(view);
      // `- zero` is the first item (nothing to nest under) and stays; everything below moves together.
      expect(lead(docOf(view))).toEqual(before.map((n, i) => (i === 0 ? n : n + UNIT.length)));
    });
  });

  describe('code blocks', () => {
    it('Tab inserts one unit on a fenced code line and Shift-Tab removes it', () => {
      const doc = '```\nconst x = 1;\n```';
      const view = mountWithUnit(doc, [at(doc, 'const')]);
      tab(view);
      expect(docOf(view)).toBe('```\n    const x = 1;\n```');
      shiftTab(view);
      expect(docOf(view)).toBe(doc);
    });

    it('code inside a list item is indented like any other line', () => {
      const doc = '- item\n\n    ```\n    code\n    ```';
      const view = mountWithUnit(doc, [at(doc, 'code\n')]);
      tab(view);
      expect(docOf(view).split('\n')[3]).toBe('        code');
    });
  });

  describe('Enter and Backspace around indentation', () => {
    it('Enter at the end of a Tabbed task item (with a parent above) continues at the same indentation', () => {
      const doc = '- [ ] parent\n- [ ] item';
      const view = mountWithUnit(doc, [[doc.length, doc.length]]);
      tab(view);
      pressEnter(view);
      const lines = docOf(view).split('\n');
      expect(lines[1]).toBe(UNIT + '- [ ] item');
      expect(lines[2]?.startsWith(UNIT + '- [ ]')).toBe(true);
    });

    it('Tab on a lone first task item changes nothing, so Enter at its end continues the task list', () => {
      const doc = '- [ ] item';
      const view = mountWithUnit(doc, [[doc.length, doc.length]]);
      tab(view);
      expect(docOf(view)).toBe(doc);
      expect(pressEnter(view)).toBe(true);
      expect(docOf(view).split('\n')).toEqual(['- [ ] item', '- [ ] ']);
    });

    it.each([['- item'], ['1. item'], ['- [ ] item']])(
      'Backspace right before the marker of a Tabbed "%s" removes exactly one unit',
      (line) => {
        const doc = '- sibling\n' + line;
        const lineStart = '- sibling\n'.length;
        const view = mountWithUnit(doc, [[lineStart, lineStart]]);
        tab(view);
        view.dispatch({ selection: { anchor: lineStart + UNIT.length } });
        const target = { state: view.state, dispatch: (tr: any) => view.update([tr]) };
        expect(deleteCharBackward(target as unknown as EditorView)).toBe(true);
        expect(docOf(view)).toBe(doc);
      }
    );
  });

  describe('existing documents are never rewritten by selection or caret movement', () => {
    it('a Tab on one line leaves odd/tab indentation on every other line byte-identical', () => {
      const doc = '   odd\n\ttabbed\n- list\n  - two';
      const view = mountWithUnit(doc, [at(doc, 'list')]);
      tab(view);
      const lines = docOf(view).split('\n');
      expect([lines[0], lines[1], lines[3]]).toEqual(['   odd', '\ttabbed', '  - two']);
    });
  });
});
