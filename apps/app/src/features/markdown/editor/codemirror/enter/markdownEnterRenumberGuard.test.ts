import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState, type Transaction } from '@codemirror/state';
import { describe, expect, it } from 'vitest';

import { markdownLanguageExtension } from '../markdownLanguage';
import { markdownEnterCommand } from './markdownEnterKeymap';

/**
 * Regression coverage for `continueMarkupPreservingStructure`
 * (`markdownEnterKeymap.ts`) — the guard against a confirmed
 * `@codemirror/lang-markdown`/`renumberList` structural-corruption
 * defect, recorded in full in docs/editor/list-item-contract.md §15.
 *
 * `|` marks the cursor, same convention as `markdownEnterKeymap.test.ts`.
 */
function parse(source: string): EditorState {
  const pos = source.indexOf('|');
  const text = source.slice(0, pos) + source.slice(pos + 1);
  const state = EditorState.create({
    doc: text,
    selection: EditorSelection.cursor(pos),
    extensions: [markdownLanguageExtension()],
  });
  ensureSyntaxTree(state, text.length, 5000);
  return state;
}

function pressEnter(state: EditorState): EditorState {
  let dispatched: Transaction | null = null;
  const target = {
    state,
    dispatch: (transaction: Transaction) => {
      dispatched = transaction;
    },
  };
  markdownEnterCommand(target);
  const next = dispatched ? (dispatched as Transaction).state : state;
  ensureSyntaxTree(next, next.doc.length, 5000);
  return next;
}

/** Every node name in document order, with enough of its own text to identify it. */
function treeShape(state: EditorState): string[] {
  const out: string[] = [];
  syntaxTree(state).iterate({
    enter: (node) => {
      out.push(`${node.name}:${JSON.stringify(state.sliceDoc(node.from, node.to).slice(0, 20))}`);
    },
  });
  return out;
}

function prefix(count: number, delimiter = '.') {
  return Array.from({ length: count }, (_, i) => `${i + 1}${delimiter} Previous\n`).join('');
}

describe('native Enter — canonical numbering and structural width admission', () => {
  it.each([9, 99, 999])('refuses an end-of-line Enter that would detach a zero-margin descendant at %s', n => {
    const pad = ' '.repeat(String(n).length + 2);
    const before = parse(prefix(n - 2) + `${n - 1}. A|\n${n}. B\n${pad}1. Child`);
    const after = pressEnter(before);
    expect(after.doc.toString()).toBe(before.doc.toString());
    expect(after.selection.eq(before.selection)).toBe(true);
    expect(treeShape(after)).toEqual(treeShape(before));
  });

  it.each(['.', ')'])('refuses the whole edit with subsequent siblings, delimiter %s', delimiter => {
    const before = parse(prefix(7, delimiter) +
      `8${delimiter} A|\n9${delimiter} B\n   1${delimiter} Child1\n   2${delimiter} Child2\n      1${delimiter} Grandchild\n10${delimiter} C\n11${delimiter} D`);
    const after = pressEnter(before);
    expect(after.doc.toString()).toBe(before.doc.toString());
    expect(after.selection.eq(before.selection)).toBe(true);
    expect(treeShape(after)).toEqual(treeShape(before));
  });

  it.each([9, 99, 999])('grows a safe-width sibling with sufficient margin at %s', n => {
    const pad = ' '.repeat(String(n + 1).length + 2);
    const head = prefix(n - 2);
    const before = parse(head + `${n - 1}. A|\n${n}. B\n${pad}1. Child`);
    const after = pressEnter(before);
    expect(after.doc.toString()).toBe(head + `${n - 1}. A\n${n}. \n${n + 1}. B\n${pad}1. Child`);
    expect(treeShape(after).filter(entry => entry.startsWith('OrderedList:'))).toHaveLength(2);
  });

  it.each([9, 99, 999])('shrinks a surviving nested sibling safely after empty-item exit at %s', n => {
    const pad = ' '.repeat(String(n + 1).length + 2);
    const head = prefix(n - 1);
    const before = parse(head + `${n}. |\n${n + 1}. Y\n${pad}1. Child`);
    const after = pressEnter(before);
    expect(after.doc.toString()).toBe(head + `\n${n}. Y\n${pad}1. Child`);
    expect(treeShape(after).filter(entry => entry.startsWith('OrderedList:'))).toHaveLength(2);
  });

  it.each(['.', ')'])('refuses a padded shrink that loses nested ownership, delimiter %s', delimiter => {
    const before = parse(`1${delimiter} A\n2${delimiter} |\n000003${delimiter} Y\n        1${delimiter} Child`);
    const after = pressEnter(before);
    expect(after.doc.toString()).toBe(before.doc.toString());
    expect(after.selection.eq(before.selection)).toBe(true);
    expect(treeShape(after)).toEqual(treeShape(before));
  });

  it.each(['.', ')'])('allows a padded shrink with no descendant, delimiter %s', delimiter => {
    const before = parse(`1${delimiter} A\n2${delimiter} |\n000003${delimiter} Y`);
    expect(pressEnter(before).doc.toString()).toBe(`1${delimiter} A\n\n2${delimiter} Y`);
  });

  it('normalizes an imported irregular group and retains the nested child at a safe indentation', () => {
    const before = parse('007. A|\n008. B\n     1. Child');
    const after = pressEnter(before);
    expect(after.doc.toString()).toBe('1. A\n2. \n3. B\n     1. Child');
    expect(treeShape(after).filter(entry => entry.startsWith('OrderedList:'))).toHaveLength(2);
  });

  it('canonicalizes the final marker without native arithmetic on the old literal', () => {
    expect(pressEnter(parse('8. A|')).doc.toString()).toBe('1. A\n2. ');
  });

  it('retains ordinary sequential Enter and bullet continuation', () => {
    expect(pressEnter(parse('1. A|\n2. B')).doc.toString()).toBe('1. A\n2. \n3. B');
    expect(pressEnter(parse('- A|\n- B')).doc.toString()).toBe('- A\n- \n- B');
  });
});
