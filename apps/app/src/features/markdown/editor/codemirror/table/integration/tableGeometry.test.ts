import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';

import { markdownLanguageExtension } from '../../markdownLanguage';
import { findAllTables, padCellContent } from './tableGeometry';

function makeState(doc: string) {
  const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
  // These geometry tests assert queries over a complete tree, not CM6's
  // time-budgeted initial parse. Fail if the real parser cannot finish.
  const tree = ensureSyntaxTree(state, state.doc.length, 1000);
  expect(tree).not.toBeNull();
  return { state, tree: tree! };
}

describe('findAllTables', () => {
  it('finds every table in a multi-table document, in document order', () => {
    const text = '| a |\n| - |\n| 1 |\n\nParagraph\n\n| x | y |\n| - | - |\n| 9 | 8 |';
    const { state, tree } = makeState(text);

    const tables = findAllTables(state, tree);

    expect(tables).toHaveLength(2);
    expect(tables[0]?.from).toBe(0);
    expect(text.slice(tables[0]!.from, tables[0]!.to)).toBe('| a |\n| - |\n| 1 |');
    expect(text.slice(tables[1]!.from, tables[1]!.to)).toBe('| x | y |\n| - | - |\n| 9 | 8 |');
  });

  it('returns an empty array for a document with no tables', () => {
    const { state, tree } = makeState('Just a paragraph.\n\nAnother one.');

    expect(findAllTables(state, tree)).toEqual([]);
  });

  it('a table adjacent to other block content is still found correctly', () => {
    const text = '# Heading\n\n| a |\n| - |\n| 1 |\n\n- list item';
    const { state, tree } = makeState(text);

    const tables = findAllTables(state, tree);

    expect(tables).toHaveLength(1);
    expect(text.slice(tables[0]!.from, tables[0]!.to)).toBe('| a |\n| - |\n| 1 |');
  });
});

describe('padCellContent', () => {
  it('pads empty content out to a full, structurally-padded minimum-width gap', () => {
    expect(padCellContent('', 6)).toBe('      ');
  });

  it('preserves the existing gap width when content fits within it', () => {
    expect(padCellContent('9', 5)).toBe(' 9   ');
    expect(padCellContent('Vi', 6)).toBe(' Vi   ');
  });

  it('grows the gap (never truncates content) when content overflows the minimum width', () => {
    // minGapWidth=3 has no room for "hello" (5) plus a leading+trailing
    // margin (2) — the result still carries at least one leading and one
    // trailing space, growing past the minimum rather than clipping.
    expect(padCellContent('hello', 3)).toBe(' hello ');
  });

  it('always keeps at least a single leading and trailing space, even at the degenerate 1-wide minimum', () => {
    expect(padCellContent('', 1)).toBe('  ');
  });
});

