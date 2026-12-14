// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';

import { markdownLanguageExtension } from '../markdownLanguage';
import { computeIndentChange, isIndentedPastColumn, resolveLineIndentContext } from './markdownIndentContext';

function stateFor(doc: string): EditorState {
  return EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
}

function topLevelNodeNamesOf(doc: string): string[] {
  const names: string[] = [];
  for (let node = syntaxTree(stateFor(doc)).topNode.firstChild; node; node = node.nextSibling) {
    names.push(node.name);
  }
  return names;
}

function topLevelNodeNameAt(doc: string): string {
  const state = stateFor(doc);
  const first = syntaxTree(state).topNode.firstChild;
  if (!first) {
    throw new Error('expected a top-level node');
  }
  return first.name;
}

/**
 * Indented code is standard CommonMark: four or more leading columns at the start of a block are a code block.
 * (An earlier grammar removed the `IndentedCode` parser so deep indentation never became code; that is reverted.)
 */
describe('IndentedCode — standard CommonMark at 4+ leading columns', () => {
  it.each([4, 6, 8, 10])('text at the start of a document is an indented code block at %i spaces', (spaces) => {
    expect(topLevelNodeNameAt(`${' '.repeat(spaces)}paragraph text`)).toBe('CodeBlock');
    expect(topLevelNodeNameAt(`${' '.repeat(spaces)}# Heading`)).toBe('CodeBlock');
    expect(topLevelNodeNameAt(`${' '.repeat(spaces)}> quoted`)).toBe('CodeBlock');
    expect(topLevelNodeNameAt(`${' '.repeat(spaces)}- item`)).toBe('CodeBlock');
  });

  it.each([0, 1, 2, 3])('up to three spaces is still an ordinary block (%i spaces)', (spaces) => {
    expect(topLevelNodeNameAt(`${' '.repeat(spaces)}paragraph text`)).toBe('Paragraph');
    expect(topLevelNodeNameAt(`${' '.repeat(spaces)}# Heading`)).toBe('ATXHeading1');
    expect(topLevelNodeNameAt(`${' '.repeat(spaces)}> quoted`)).toBe('Blockquote');
    expect(topLevelNodeNameAt(`${' '.repeat(spaces)}- item`)).toBe('BulletList');
  });

  it('a hyphen inside an indented code block stays code, not a bullet', () => {
    expect(topLevelNodeNamesOf('this is here\n\n        - this is a bullet')).toEqual(['Paragraph', 'CodeBlock']);
  });

  it('an indented line directly after a paragraph is that paragraph\'s lazy continuation, not code', () => {
    expect(topLevelNodeNamesOf('this is here\n        - this is a bullet')).toEqual(['Paragraph']);
  });

  it('a properly indented nested list is a nested list, not code', () => {
    expect(topLevelNodeNamesOf('- a\n    - b\n        - c')).toEqual(['BulletList']);
    expect(topLevelNodeNamesOf('1. a\n   1. b')).toEqual(['OrderedList']);
    expect(topLevelNodeNamesOf('- [ ] a\n    - [x] b')).toEqual(['BulletList']);
  });

  it('fenced code remains unaffected', () => {
    expect(topLevelNodeNameAt('```\ncode\n```')).toBe('FencedCode');
  });
});

describe('resolveLineIndentContext', () => {
  function contextAt(doc: string, pos: number) {
    const state = stateFor(doc);
    return resolveLineIndentContext(state, state.doc.lineAt(pos));
  }

  it('plain paragraph resolves to paragraph', () => {
    expect(contextAt('paragraph text', 0)).toEqual({ kind: 'paragraph' });
  });

  it('ATX heading resolves to heading', () => {
    expect(contextAt('# Heading', 0)).toEqual({ kind: 'heading' });
  });

  it('setext heading resolves to heading', () => {
    const doc = 'Heading\n===';
    expect(contextAt(doc, 0)).toEqual({ kind: 'heading' });
  });

  it('blockquote resolves to unhandled (deliberately not implemented this pass)', () => {
    expect(contextAt('> Quote', 0)).toEqual({ kind: 'unhandled' });
  });

  it.each([
    ['bullet -', '- item'],
    ['bullet *', '* item'],
    ['bullet +', '+ item'],
    ['ordered 1-digit', '1. item'],
    ['ordered 2-digit', '10. item'],
    ['ordered 3-digit', '100. item'],
    ['task', '- [ ] item'],
  ])('%s resolves to list with the correct markerFrom', (_label, doc) => {
    const ctx = contextAt(doc, 0);
    expect(ctx.kind).toBe('list');
    if (ctx.kind === 'list') {
      expect(ctx.markerFrom).toBe(0); // no leading whitespace in these fixtures
    }
  });

  it('a continuation line of a multi-line item (no marker of its own) does not resolve to list', () => {
    const doc = '- item with continuation\n  that continues here';
    const ctx = contextAt(doc, doc.indexOf('that'));
    expect(ctx.kind).not.toBe('list');
  });

  it('fenced code content resolves to code, even nested inside a list item', () => {
    const doc = '- item\n  ```\n  code\n  ```';
    const ctx = contextAt(doc, doc.indexOf('code'));
    expect(ctx.kind).toBe('code');
  });

  it('blank line resolves to unhandled', () => {
    expect(contextAt('paragraph\n\nmore', 10)).toEqual({ kind: 'unhandled' });
  });
});

describe('computeIndentChange', () => {
  it('Tab from 0 targets 4', () => {
    const state = stateFor('paragraph');
    const line = state.doc.lineAt(0);
    expect(computeIndentChange(line, 1)).toEqual({
      from: 0,
      to: 0,
      insert: '    ',
    });
  });

  it.each([20, 40])('Tab at or above the ceiling (%s) does not shrink or rewrite', columns => {
    const state = stateFor(' '.repeat(columns) + 'paragraph');
    expect(computeIndentChange(state.doc.lineAt(0), 1)).toBeNull();
  });

  it.each([['\t', 4], [' \t', 4], ['\t ', 5], ['  \t ', 5], ['\t\t', 8]] as const)(
    'uses grammar columns for prefix %j', (prefix, columns) => {
      const line = stateFor(prefix + 'paragraph').doc.lineAt(0);
      expect(computeIndentChange(line, 1)).toEqual({ from: 0, to: prefix.length, insert: ' '.repeat(columns + 4) });
      expect(computeIndentChange(line, -1)).toEqual({ from: 0, to: prefix.length, insert: ' '.repeat(columns - 4) });
    });

  it.each(['\t'.repeat(5), '\t'.repeat(6)])('does not rewrite literal tabs at or above the ceiling', prefix => {
    expect(computeIndentChange(stateFor(prefix + 'paragraph').doc.lineAt(0), 1)).toBeNull();
  });

  it('Shift-Tab from far beyond the old ceiling (28) removes exactly 4, landing at 24', () => {
    const doc = `${' '.repeat(28)}paragraph`;
    const state = stateFor(doc);
    const line = state.doc.lineAt(0);
    expect(computeIndentChange(line, -1)).toEqual({
      from: 0,
      to: 28,
      insert: ' '.repeat(24),
    });
  });

  it('Shift-Tab from 0 is a no-op', () => {
    const state = stateFor('paragraph');
    const line = state.doc.lineAt(0);
    expect(computeIndentChange(line, -1)).toBeNull();
  });
});

/**
 * `isIndentedPastColumn` — the single shared ownership-invariant primitive
 * both `fold/listItemFoldService.ts`'s `computeListItemFold` and
 * `highlight/separatorScope.ts`'s `isGenuinelyGrouped` now delegate to,
 * instead of each independently re-deriving the same `>` comparison
 * (2026-09-15 consolidation). Exercised directly here, against plain
 * `Line`-shaped input, so a future change to the comparison itself is
 * guaranteed to affect both consumers identically — there is no second
 * copy of this logic left to drift out of sync.
 */
describe('isIndentedPastColumn', () => {
  it('a line indented strictly past the owner column is genuinely descendant', () => {
    const state = stateFor('    nested');
    expect(isIndentedPastColumn(state.doc.lineAt(0), 0)).toBe(true);
  });

  it('a line at exactly the owner column is not past it — a sibling, not a descendant', () => {
    const state = stateFor('  sibling');
    expect(isIndentedPastColumn(state.doc.lineAt(0), 2)).toBe(false);
  });

  it('a line indented less than the owner column is not past it', () => {
    const state = stateFor('unindented');
    expect(isIndentedPastColumn(state.doc.lineAt(0), 4)).toBe(false);
  });

  it('one column past the owner column is already enough', () => {
    const state = stateFor('     one-past');
    expect(isIndentedPastColumn(state.doc.lineAt(0), 4)).toBe(true);
  });
});
