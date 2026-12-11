// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { syntaxTreeAvailable } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { BlockType, EditorView } from '@codemirror/view';

import { markdownLanguageExtension } from '../markdownLanguage';
import { blockSeparatorDecoration } from './blockSeparatorDecoration';
import { SEPARATOR } from './separatorScope';
import { semanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';

const mountedViews = new Map<EditorView, HTMLElement>();

function destroyView(view: EditorView): void {
  const parent = mountedViews.get(view);
  try {
    view.destroy();
  } finally {
    parent?.remove();
    mountedViews.delete(view);
  }
}

afterEach(() => {
  for (const view of mountedViews.keys()) destroyView(view);
});

function mountView(doc: string, emojiLists = false): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    extensions: [markdownLanguageExtension({ emojiLists }), blockSeparatorDecoration()],
  });
  // A tiny fixture should be fully parsed at state construction. Record
  // incomplete syntax evidence without forcing a parse or retrying a failure.
  const fullyParsed = syntaxTreeAvailable(state, state.doc.length);
  const view = new EditorView({ state, parent });
  mountedViews.set(view, parent);
  expect(fullyParsed, 'initial fixture syntax tree incomplete: ' + JSON.stringify(doc)).toBe(true);
  return view;
}

function separatorHeights(view: EditorView): number[] {
  return Array.from(view.dom.querySelectorAll('.cm-block-separator')).map((el) =>
    parseInt((el as HTMLElement).style.height, 10)
  );
}

describe('blockSeparatorDecoration — physical-line boundaries', () => {
  it('gives each independent physical prose block a 12px separator', () => {
    const view = mountView('Line one\nLine two\nLine three');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it.each(['**First\nSecond**', '*First\nSecond*', '`First\nSecond`'])(
    'does not space apart protected multiline prose (%s)', source => {
      const view = mountView(source + '\nThird');
      expect(semanticBlocks(view.state)?.map(block => view.state.sliceDoc(block.from, block.to))).toEqual([source, 'Third']);
      expect(separatorHeights(view)).toEqual([SEPARATOR.normal]);
    },
  );

  it('gives 12px between two separate paragraphs (through their blank line)', () => {
    const view = mountView('Paragraph A\n\nParagraph B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives no leading separator before the very first line of the document', () => {
    const view = mountView('First line\nSecond line');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — empty lines stay stable under typing', () => {
  it('typing into an existing blank line never changes the separator count or heights', () => {
    const view = mountView('Line A\n\nLine B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);

    const from = view.state.doc.toString().indexOf('\n\n') + 1;
    view.dispatch({ changes: { from, insert: 'Something' } });

    expect(view.state.doc.toString()).toBe('Line A\nSomething\nLine B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('deleting the typed text back down to empty restores the same separators', () => {
    const view = mountView('Line A\nSomething\nLine B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);

    const from = view.state.doc.toString().indexOf('Something');
    view.dispatch({ changes: { from, to: from + 'Something'.length, insert: '' } });

    expect(view.state.doc.toString()).toBe('Line A\n\nLine B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('multiple consecutive empty lines each contribute their own 12px, accumulating', () => {
    const view = mountView('Line A\n\n\nLine B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — lists', () => {
  it('gives 6px between tight list items, and 12px before/after the whole list', () => {
    // A blank line is needed before "Below" to actually exit the list —
    // unindented text immediately after the last item, with no blank
    // line, lazily continues that item's own paragraph per CommonMark
    // (confirmed against the real parser), not a list-exit.
    const view = mountView('Above\n- Item 1\n- Item 2\n- Item 3\n\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives the identical internal gaps for a loose list — the blank lines inside it still resolve as inside, so they stay 6px, not 12px', () => {
    const view = mountView('Above\n- Item 1\n\n- Item 2\n\n- Item 3\n\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('keeps nested bullet entry tight and dedent normal', () => {
    const view = mountView('- Parent item\n  - Nested item 1\n  - Nested item 2\n- Parent item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives 12px after a bullet list when the immediately-following, non-indented line lazily continues into the list in the raw parse tree but is not genuinely part of it — the reported bug', () => {
    const view = mountView('- Item 1\n- Item 2\n- Item 3\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives 12px after an ordered list under the same no-blank-line lazy-continuation condition', () => {
    const view = mountView('1. Item 1\n2. Item 2\n3. Item 3\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives 12px after a task list under the same no-blank-line lazy-continuation condition', () => {
    const view = mountView('- [ ] Task 1\n- [x] Task 2\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('a genuinely indented continuation line after the last list item still stays grouped at 6px — only non-indented, non-genuine continuations are affected', () => {
    const view = mountView('- Item 1\n- Item 2\n  Indented continuation');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('does not visually group a partially indented detached list suffix', () => {
    const source = '10. Parent\n  Detached prose\nAnother line';
    const view = mountView(source);
    expect(semanticBlocks(view.state)?.map(block => block.kind)).toEqual(['ListItem', 'Paragraph', 'Paragraph']);
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
  });

  it('keeps an actual indented list continuation within the shared owned prefix', () => {
    const parent = '10. Parent\n    Child';
    const view = mountView(parent + '\nDetached');
    expect(semanticBlocks(view.state)?.map(block => view.state.sliceDoc(block.from, block.to))).toEqual([parent, 'Detached']);
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
  });

  it('gives 6px between consecutive task-list items, regardless of checked state', () => {
    const view = mountView('- [ ] Task 1\n- [x] Task 2\n- [ ] Task 3');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('gives 6px between task-list items across different bullet markers, same as plain bullet items', () => {
    const view = mountView('- [ ] Task 1\n+ [ ] Task 2\n* [ ] Task 3');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — mixed list family spacing', () => {
  it('gives 6px between an unordered list item and a following task item, same BulletList', () => {
    const view = mountView('- Item 1\n- [ ] Task 1');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
    destroyView(view);
  });

  it('gives 6px between a task item and a following unordered list item, same BulletList', () => {
    const view = mountView('- [ ] Task 1\n- Item 1');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
    destroyView(view);
  });

  it('gives 6px between an ordered list item and a following task item', () => {
    const view = mountView('1. Item 1\n- [ ] Task 1');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
    destroyView(view);
  });

  it('gives 6px between a task item and a following ordered list item', () => {
    const view = mountView('- [ ] Task 1\n1. Item 1');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
    destroyView(view);
  });

  it('gives 6px between two unordered list items — unaffected', () => {
    const view = mountView('- Item 1\n- Item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
    destroyView(view);
  });

  it('gives 6px between two task items — unaffected', () => {
    const view = mountView('- [ ] Task 1\n- [ ] Task 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — list marker family', () => {
  it('1. gives 6px between adjacent BulletList instances that use different markers, with no blank lines', () => {
    const view = mountView('- A\n+ B\n* C');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('2. gives 6px throughout a run of multiple marker-change groups, each with multiple items', () => {
    const view = mountView('- A\n- B\n+ C\n+ D\n* E\n* F');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('3. bridges a marker change across a single blank line — the family relationship survives the blank line, not just adjacency', () => {
    const view = mountView('- A\n\n+ B\n\n* C');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('4. bridges a marker change across multiple consecutive blank lines — no accidental 12px break', () => {
    const view = mountView('- A\n\n\n+ B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('5. a same-marker list (single BulletList instance, the pre-existing case) is unaffected: still 6px internally', () => {
    const view = mountView('- A\n- B\n- C\n- D');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('6. an unordered list exiting to a paragraph still gets normal 12px — the family rule never fires on a real exit', () => {
    const view = mountView('- A\n- B\n\nParagraph');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('7. a paragraph entering an unordered list still gets normal 12px — the family rule never fires on a real entry', () => {
    const view = mountView('Paragraph\n\n- A\n- B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal, SEPARATOR.tight]);
    destroyView(view);
  });

  it('8. BulletList -> OrderedList shares tight spacing including blank lines', () => {
    const noBlank = mountView('- A\n1. B');
    expect(separatorHeights(noBlank)).toEqual([SEPARATOR.tight]);
    destroyView(noBlank);

    const withBlank = mountView('- A\n\n1. B');
    expect(separatorHeights(withBlank)).toEqual([SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(withBlank);
  });

  it('9. OrderedList -> BulletList shares tight spacing including blank lines', () => {
    const noBlank = mountView('1. A\n- B');
    expect(separatorHeights(noBlank)).toEqual([SEPARATOR.tight]);
    destroyView(noBlank);

    const withBlank = mountView('1. A\n\n- B');
    expect(separatorHeights(withBlank)).toEqual([SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(withBlank);
  });

  it('10. does not bridge across a heading sitting between two BulletList instances — the heading is real, non-blank content', () => {
    const view = mountView('- A\n# Heading\n+ B');
    // "- A" -> "# Heading": the heading is genuinely entered (40), not a
    // family bridge. "# Heading" -> "+ B": a normal heading-exit, 12 —
    // never 6, since the family rule's blank-line branch never applies
    // to a real content line.
    expect(separatorHeights(view)).toEqual([SEPARATOR.heading.h1, SEPARATOR.normal]);
    destroyView(view);
  });

  it('11. does not bridge across an ordinary paragraph sitting between two BulletList instances', () => {
    // Blank lines on both sides are required to make "Paragraph" a real,
    // separate top-level `Paragraph` node — without them, unindented text
    // immediately after a list item with no blank line lazily continues
    // that item's own paragraph per CommonMark (see the list-family test
    // just below this one), which is a different, already-correct case
    // handled by rule 1, not this rule.
    const view = mountView('- A\n\nParagraph\n\n+ B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('a paragraph lazily continuing a list item (no blank line) gets 12px on both sides — it is not genuinely grouped with the list, so rule 1 must not grant it 6px, and it is not a real list item either, so the family rule must not bridge across it', () => {
    const view = mountView('- A\nParagraph\n+ B');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('12. preserves tight nested entry and normal dedent within a list family', () => {
    const view = mountView('- Parent item\n  - Nested item 1\n  - Nested item 2\n- Parent item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('a mixed-marker list nested inside a blockquote stays 6px throughout via the shared-ancestor rule', () => {
    const view = mountView('> Quote\n> - Item 1\n> + Item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — emoji list ownership', () => {
  it('treats consecutive emoji markers as separate tightly spaced items', () => {
    const view = mountView('🍎 Apple\n🍊 Orange\nDetached', true);
    expect(semanticBlocks(view.state)?.map(block => block.kind)).toEqual(['ListItem', 'ListItem', 'Paragraph']);
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
  });

  it('retains ordinary text spacing when emoji-list grammar is disabled', () => {
    const view = mountView('🍎 Apple\n🍊 Orange', false);
    expect(semanticBlocks(view.state)?.map(block => block.kind)).toEqual(['Paragraph', 'Paragraph']);
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal]);
  });
});

describe('blockSeparatorDecoration — blockquotes', () => {
  it.each(['>', '"'])('keeps 6px inside the quote and one measured 12px gap at its exit (%s)', marker => {
    const source = 'Above\n' + marker + ' Quote line 1\n' + marker + ' Quote line 2\n' + marker + ' Quote line 3\n\nBelow';
    const view = mountView(source);
    expect(view.state.doc.toString()).toBe(source);
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal]);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(1);
    destroyView(view);
  });

  it.each(['>', '"'])('keeps an extra intentional blank editable after the structural quote gap (%s)', marker => {
    const source = marker + ' Quote\n\n\nBelow';
    const view = mountView(source);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind))
      .toEqual([marker === '>' ? 'Blockquote' : 'ClutterQuote', 'BlankLine', 'Paragraph']);
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('keeps 6px both within one quoted paragraph and at a blank quoted line', () => {
    const view = mountView('> Quote line one\n> Quote line two\n>\n> Quote line three');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('keeps ordinary quote spacing when text is added and removed, for both syntaxes', () => {
    for (const marker of ['>', '"']) {
      const doc = marker + ' first\n' + marker + ' ';
      const view = mountView(doc);
      expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
      for (const ch of ['t', 'e']) {
        view.dispatch({ changes: { from: view.state.doc.length, insert: ch } });
        expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
      }
      view.dispatch({ changes: { from: doc.length, to: view.state.doc.length } });
      expect(view.state.doc.toString()).toBe(doc);
      expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
      destroyView(view);
    }
  });

  it('keeps a nested blockquote at 6px throughout', () => {
    const view = mountView('> Quote\n>\n> > Nested quote\n> >\n> > More nested\n>\n> Back to outer');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('a list inside a blockquote stays 6px throughout', () => {
    const view = mountView('> Quote\n> - Item 1\n> - Item 2\n> Back to quote text');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — tables', () => {
  it('gives 0px between every table row/line (no widget at all), and normal 12px before/after the whole table', () => {
    // GFM table rows lazily continue too (confirmed against the real
    // parser) — a blank line is needed before "Below" to actually exit.
    const view = mountView('Above\n| a | b |\n| - | - |\n| 1 | 2 |\n\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — fenced code', () => {
  it('never emits a separator inside a fenced code block, but the exit transition still gets its normal 12px', () => {
    const view = mountView('Above\n```\nline one\nline two\n```\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — Image/Embed', () => {
  it('does not insert block separators into editable legacy mixed embed source', () => {
    const view = mountView('before ![[note]] after');
    expect(separatorHeights(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe('before ![[note]] after');
    destroyView(view);
  });
  it('an image alone on its own line gets normal 12px from its neighbors, no separate intra-line handling', () => {
    const view = mountView('Above\n![img](https://example.com/a.png)\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('inserts separators on both sides of an inline image sitting mid-paragraph', () => {
    const view = mountView('before ![alt](https://example.com/a.png) after');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('does not double up between the physical-line boundary and the intra-line boundary for an inline image', () => {
    const view = mountView('Above\nbefore ![img](https://example.com/a.png) after\nBelow');
    // Above->line2 and line2->Below are the two physical-line boundaries
    // (12 each); before/after the image are two more, same-line ones (12
    // each) — four total, none doubled.
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('inserts exactly one separator between two images sharing one physical line with no gap', () => {
    const view = mountView('![a](https://example.com/a.png)![b](https://example.com/b.png)');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal]);
    destroyView(view);
  });

  it('inserts only a leading separator when text precedes the image but nothing follows on that line', () => {
    const view = mountView('before ![alt](https://example.com/a.png)');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal]);
    destroyView(view);
  });

  it('inserts only a trailing separator when text follows the image but nothing precedes it on that line', () => {
    const view = mountView('![alt](https://example.com/a.png) after');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — heading hierarchy', () => {
  it('gives 40px above an H1 (ATX), and normal 12px below it', () => {
    const view = mountView('Paragraph\n# Heading 1\nParagraph');
    expect(separatorHeights(view)).toEqual([SEPARATOR.heading.h1, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives 36px above an H2 (ATX)', () => {
    const view = mountView('Paragraph\n## Heading 2\nParagraph');
    expect(separatorHeights(view)).toEqual([SEPARATOR.heading.h2, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives 28px above an H3 (ATX)', () => {
    const view = mountView('Paragraph\n### Heading 3\nParagraph');
    expect(separatorHeights(view)).toEqual([SEPARATOR.heading.h3, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives 20px above H4/H5/H6 and 8px below', () => {
    const h4 = mountView('Paragraph\n#### Heading 4\nParagraph');
    expect(separatorHeights(h4)).toEqual([SEPARATOR.heading.h4, SEPARATOR.compact]);
    destroyView(h4);

    const h5 = mountView('Paragraph\n##### Heading 5\nParagraph');
    expect(separatorHeights(h5)).toEqual([SEPARATOR.heading.h5, SEPARATOR.compact]);
    destroyView(h5);

    const h6 = mountView('Paragraph\n###### Heading 6\nParagraph');
    expect(separatorHeights(h6)).toEqual([SEPARATOR.heading.h6, SEPARATOR.compact]);
    destroyView(h6);
  });

  it('resolves consecutive headings by the heading being entered, not the one being left', () => {
    const view = mountView('# Heading 1\n## Heading 2\n### Heading 3');
    // Line 1 gets no leading separator (first line of doc). Line 2 enters
    // H2 (36), line 3 enters H3 (28) — never the departing heading's own
    // height.
    expect(separatorHeights(view)).toEqual([SEPARATOR.heading.h2, SEPARATOR.heading.h3]);
    destroyView(view);
  });

  it('a Setext H1 gets 40px above it, and its own internal text/underline boundary stays 12px', () => {
    const view = mountView('Paragraph\n\nHeading 1\n=========\n\nParagraph');
    // Boundaries: Paragraph->blank (12), blank->"Heading 1" text line
    // (entering SetextHeading1, 40), "Heading 1"->"=========" (internal
    // Setext boundary, unaffected, 12), "========="->blank (12),
    // blank->Paragraph (12).
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.heading.h1, SEPARATOR.normal, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('a Setext H2 gets 36px above it', () => {
    const view = mountView('Paragraph\n\nHeading 2\n---------\n\nParagraph');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.heading.h2, SEPARATOR.normal, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('a heading immediately after a list stays list-exit 12px, and the heading nested inside a list item stays 6px (list grouping wins over heading hierarchy)', () => {
    const nested = mountView('- Item\n  # Heading');
    expect(separatorHeights(nested)).toEqual([SEPARATOR.tight]);
    destroyView(nested);

    // "Item"->blank (list-exit, 12, matching the existing list-exit rule
    // exercised elsewhere in this file), then blank->"# Heading" (no
    // shared list ancestor any more, so heading hierarchy applies: 40).
    const afterExit = mountView('- Item\n\n# Heading');
    expect(separatorHeights(afterExit)).toEqual([SEPARATOR.normal, SEPARATOR.heading.h1]);
    destroyView(afterExit);
  });

  it('a heading nested inside a blockquote stays 6px (blockquote grouping wins over heading hierarchy)', () => {
    const view = mountView('> Quote\n> # Heading');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight]);
    destroyView(view);
  });

  it('does not apply heading hierarchy to a "#" line inside a fenced code block — atomic 0px is preserved', () => {
    const view = mountView('Above\n```\n# not a heading\nmore code\n```\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('does not apply heading hierarchy to a "#"-led row inside a table', () => {
    const view = mountView('Above\n| a | b |\n| - | - |\n| # | 2 |\n\nBelow');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — list item body content before a genuine next sibling', () => {
  // The reported bug: a list item's own extra body content (anything
  // that isn't itself a nested List/Blockquote — a continuation
  // paragraph, an embedded note, a nested heading, fenced code, a
  // table, ...) stays grouped tightly (6px) with the item it belongs
  // to, exactly as before. But the boundary from the *end* of that body
  // content to the *next sibling item's own marker line* now correctly
  // resolves to normal (12px) spacing, matching every other "list
  // boundary ending, following content not indented" case — instead of
  // inheriting 6px purely because the next line happens to carry a list
  // marker. A list dedent to a sibling marker now also uses normal spacing; quote flow retains tight spacing.

  it('task item -> embedded note -> next task item (the exact reported regression)', () => {
    const view = mountView('- [ ] Task list item\n    ![[Note]]\n- [ ] Next task');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('plain "-" bullet item -> embedded note -> next bullet item', () => {
    const view = mountView('- Item\n  ![[Note]]\n- Item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('"*" bullet item -> continuation paragraph -> next bullet item', () => {
    const view = mountView('* Item\n  Second line\n* Item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('"+" bullet item -> continuation paragraph -> next bullet item', () => {
    const view = mountView('+ Item\n  Second line\n+ Item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('ordered list item -> embedded note -> next ordered item', () => {
    const view = mountView('1. Item\n   ![[Note]]\n2. Item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('a heading nested inside a list item -> next sibling item also gets 12px (nested body exit)', () => {
    const view = mountView('- Item\n  # Heading\n- Item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('unordered list dedent uses 12px', () => {
    const view = mountView('- Parent item\n  - Nested item 1\n  - Nested item 2\n- Parent item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('ordered list dedent uses 12px', () => {
    const view = mountView('1. Parent\n   1. Nested\n   2. Nested 2\n2. Parent 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('task list dedent uses 12px', () => {
    const view = mountView('- [ ] Parent\n  - [ ] Nested\n  - [ ] Nested 2\n- [ ] Parent 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('an item with multiple body block types (paragraph, nested list, embed) still gets 12px only at the genuine exit to the next sibling', () => {
    const view = mountView('- Item\n  Paragraph\n  - Nested\n  ![[Note]]\n- Item 2');
    // "Item"->"Paragraph": 6 (genuine body content). "Paragraph"->"- Nested":
    // 12 (the nested list's own marker line is reached by stepping off a
    // plain paragraph line, not off a blank/marker line, so it does not
    // inherit rule 2's grouping either — same rule, no special-casing for
    // "the next thing happens to itself be a list"). "- Nested"->embed:
    // 6 (embed is still this item's own genuine body content). embed->
    // "Item 2": 12 (the reported bug's exit case).
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal, SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });

  it('does not affect a loose list (blank-line-separated items) even when one item has embed body content — internal blank-line grouping is unchanged', () => {
    const view = mountView('- Item 1\n\n- Item 2\n  ![[Note]]\n\n- Item 3');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('plain adjacent single-line list items are unaffected — the baseline "tight checklist" case stays 6px throughout', () => {
    const view = mountView('- [ ] Task 1\n- [x] Task 2\n- [ ] Task 3');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('the unordered-list marker-family bridge across a blank line is unaffected by this rule', () => {
    const view = mountView('- A\n\n+ B\n\n* C');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('a blockquote containing a list is unaffected — dedenting out of the nested list back to quote text stays 6px', () => {
    const view = mountView('> Quote\n> - Item 1\n> - Item 2\n> Back to quote text');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.tight, SEPARATOR.tight]);
    destroyView(view);
  });

  it('mixed families: a bullet item with embed body content directly followed (no blank line) by an ordered-list item gets normal 12px, body exits never bridge across marker families', () => {
    const view = mountView('- Item\n  ![[Note]]\n1. Item 2');
    expect(separatorHeights(view)).toEqual([SEPARATOR.tight, SEPARATOR.normal]);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — general', () => {
  it('does not affect the stored document text', () => {
    const text = 'before ![alt](https://example.com/a.png) after\n\n```\ncode\n```\n\n- Item 1\n- Item 2';
    const view = mountView(text);
    expect(view.state.doc.toString()).toBe(text);
    destroyView(view);
  });
});

describe('blockSeparatorDecoration — horizontal rules', () => {
  const rule = SEPARATOR.horizontalRule;

  it('is 24px', () => {
    expect(rule).toBe(24);
  });

  it('gives the separators above and below a rule the horizontal-rule height (24px), and the rest the normal height', () => {
    const view = mountView('Paragraph A\n\n---\n\nParagraph B\nLine two');
    // The required blank before the dash rule is a measured rule gap,
    // not an editable line. The optional blank below remains editable.
    expect(separatorHeights(view)).toEqual([rule, rule, SEPARATOR.normal, SEPARATOR.normal]);
    destroyView(view);
  });

  it('gives a rule directly between two paragraphs the horizontal-rule height on both sides', () => {
    const view = mountView('A\n\n***\n\nB');
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, rule, rule, SEPARATOR.normal]);
    destroyView(view);
  });

  it('covers the wavy, double, dotted and labeled variants', () => {
    for (const hr of ['~---~', '=---=', '.---.', '---Label---', '~---Label---~']) {
      const view = mountView(`before\n\n${hr}\n\nafter`);
      expect(separatorHeights(view), hr).toEqual([SEPARATOR.normal, rule, rule, SEPARATOR.normal]);
      destroyView(view);
    }
  });

  it('keeps lists, quotes and headings around a rule at their own heights, except the rule edge', () => {
    const list = mountView('- a\n- b\n---\npara');
    expect(separatorHeights(list)).toEqual([SEPARATOR.tight, rule, rule]);
    destroyView(list);

    const heading = mountView('# Title\n---\nText');
    expect(separatorHeights(heading)).toEqual([rule, rule]);
    destroyView(heading);

    const quote = mountView('> a\n> b\n\n---');
    expect(separatorHeights(quote)).toEqual([SEPARATOR.tight, rule]); // Quote grouping stays 6px; the rule edge stays 24px.
    destroyView(quote);
  });

  it('keeps a heading right after a rule at its own larger height', () => {
    const view = mountView('---\n# Title');
    expect(separatorHeights(view)).toEqual([SEPARATOR.heading.h1]);
    destroyView(view);
  });

  it('gives consecutive rules one horizontal-rule separator between them, never stacked', () => {
    const view = mountView('a\n\n---\n***\n___\n\nb');
    expect(separatorHeights(view)).toEqual([rule, rule, rule, rule, SEPARATOR.normal]);
    destroyView(view);
  });
});

describe('Craft-inspired separator policy', () => {
  it('owns the approved spacing values centrally', () => {
    expect(SEPARATOR).toEqual({
      normal: 12, tight: 6, compact: 8, none: 0, horizontalRule: 24,
      heading: { h1: 40, h2: 36, h3: 28, h4: 20, h5: 20, h6: 20 },
    });
  });

  it('groups a mixed list run but separates a marker-to-marker dedent', () => {
    const view = mountView('- Parent\n  - Nested\n  - Other\n- Sibling\n1. Ordered\n- [ ] Task\n- Bullet');
    expect(separatorHeights(view)).toEqual([6, 6, 12, 6, 6, 6]);
  });

  it('keeps a following heading entry and rule spacing ahead of a small heading exit', () => {
    const headings = mountView('#### Small\n## Larger\nText');
    expect(separatorHeights(headings)).toEqual([36, 12]);
    const rule = mountView('#### Small\n***\nText');
    expect(separatorHeights(rule)).toEqual([24, 24]);
  });

  it('keeps small-heading exit stable when a blank line is filled', () => {
    const view = mountView('#### Small\n\nText');
    expect(separatorHeights(view)).toEqual([8, 12]);
    view.dispatch({ changes: { from: view.state.doc.line(2).from, insert: 'More' } });
    expect(separatorHeights(view)).toEqual([8, 12]);
  });
});

describe('structural separators — measured projection', () => {
  const grid = '| a | b |\n| - | - |\n| 1 | 2 |';
  const projected = (view: EditorView) =>
    Array.from(view.contentDOM.querySelectorAll<HTMLElement>('[data-structural-separator]'));

  it.each(['', '  \t'])('replaces the reserved line itself (%j)', blank => {
    const doc = 'Above\n' + blank + '\n' + grid + '\n' + blank + '\nBelow';
    const view = mountView(doc);
    expect(projected(view)).toHaveLength(2);
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal, SEPARATOR.normal]);
    expect(view.contentDOM.querySelectorAll('.cm-line')).toHaveLength(5);
    for (const unit of sourceBoundaryRoles(view.state)!.structural) {
      const line = view.lineBlockAt(unit.from);
      const parts = Array.isArray(line.type) ? line.type : [line];
      const widget = parts.find(part => part.type === BlockType.WidgetRange);
      expect(widget?.from).toBe(unit.from);
      expect(widget?.to).toBe(unit.to);
      expect(widget?.height).toBe(SEPARATOR.normal);
      expect(parts.some(part => part.type === BlockType.Text)).toBe(false);
    }
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('keeps extra and edge blank lines as text lines', () => {
    const doc = '\nAbove\n\n\n' + grid + '\n\n\nBelow\n';
    const view = mountView(doc);
    expect(projected(view)).toHaveLength(2);
    expect(view.contentDOM.querySelectorAll('.cm-line')).toHaveLength(view.state.doc.lines - 2);
    for (const n of [1, 3, 9, 11]) {
      const line = view.lineBlockAt(view.state.doc.line(n).from);
      const parts = Array.isArray(line.type) ? line.type : [line];
      expect(parts.some(part => part.type === BlockType.Text)).toBe(true);
    }
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('uses just one gap between adjacent tables', () => {
    const doc = grid + '\n\n' + grid;
    const view = mountView(doc);
    expect(projected(view)).toHaveLength(1);
    expect(separatorHeights(view)).toEqual([SEPARATOR.normal]);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('retains heading and rule spacing across a reserved line', () => {
    expect(separatorHeights(mountView(grid + '\n\n# Heading'))).toEqual([SEPARATOR.heading.h1]);
    expect(separatorHeights(mountView('#### Small\n\n' + grid))).toEqual([SEPARATOR.compact]);
    expect(separatorHeights(mountView(grid + '\n\n---'))).toEqual([SEPARATOR.horizontalRule]);
  });

  it('reprojects when a source edit changes the role', () => {
    const view = mountView('Above\n\nReplacement\n\nBelow');
    expect(projected(view)).toHaveLength(0);
    const from = view.state.doc.line(3).from, to = view.state.doc.line(3).to;
    view.dispatch({ changes: { from, to, insert: grid } });
    expect(projected(view)).toHaveLength(2);
    view.dispatch({ changes: { from, to: from + grid.length, insert: 'Replacement' } });
    expect(projected(view)).toHaveLength(0);
    expect(view.contentDOM.querySelectorAll('.cm-line')).toHaveLength(5);
    expect(view.state.doc.toString()).toBe('Above\n\nReplacement\n\nBelow');
  });
});
