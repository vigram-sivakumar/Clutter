import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { sourceBoundaryRoles } from './sourceBlockPartition';
import { planLogicalBlockSequence } from './logicalBlockSequence';

const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
const other = '| C | D |\n| --- | --- |\n| 3 | 4 |';
function parsed(doc: string) {
  const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
  expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
  return state;
}
function check(source: string, order: readonly number[], expected: string) {
  const state = parsed(source);
  const units = sourceBoundaryRoles(state)!.editable;
  const desired = order.map(i => units[i]!);
  const plan = planLogicalBlockSequence(state, desired)!;
  expect(plan).not.toBeNull();
  expect(plan.expected).toBe(expected);
  expect(plan.change ? state.changes(plan.change).apply(state.doc).toString() : source).toBe(expected);
  const next = parsed(expected);
  const actual = sourceBoundaryRoles(next)!.editable;
  expect(actual.map(unit => unit.kind)).toEqual(desired.map(unit => unit.kind));
  expect(actual.map(unit => next.sliceDoc(unit.from, unit.to))).toEqual(desired.map(unit => state.sliceDoc(unit.from, unit.to)));
  expect(plan.placements.map(({ from, to }) => expected.slice(from, to))).toEqual(desired.map(unit => state.sliceDoc(unit.from, unit.to)));
  return plan;
}

describe('logical block sequence source planning', () => {
  it('keeps an unchanged imported document byte for byte', () => {
    const source = 'Before\n \t\n' + table + '\n\nAfter';
    expect(check(source, [0, 1, 2], source).change).toBeNull();
  });
  it('moves the table above or below its neighbours without creating an editable blank', () => {
    const source = 'Before\n\n' + table + '\n\nAfter';
    check(source, [1, 0, 2], table + '\n\nBefore\nAfter');
    check(source, [0, 2, 1], 'Before\nAfter\n\n' + table);
  });
  it('moves an ordinary line across a table as a complete unit', () => {
    check(table + '\n\nFirst\nSecond', [1, 0, 2], 'First\n\n' + table + '\n\nSecond');
  });
  it('retains intentional extra blanks and does not reserve one at the document edge', () => {
    check('Before\n\n\n' + table + '\n\nAfter', [1, 0, 2, 3], '\nBefore\n\n' + table + '\n\nAfter');
    check('\n' + table + '\n\nAfter', [1, 0, 2], table + '\n\n\nAfter');
  });
  it('recalculates table-to-table separators once per gap', () => {
    check('Before\n\n' + table + '\n\n' + other, [1, 2, 0], table + '\n\n' + other + '\n\nBefore');
  });
  it('deletes a table and removes only its structural separators', () => {
    check('Before\n\n' + table + '\n\nAfter', [0, 2], 'Before\nAfter');
    check('Before\n\n\n' + table + '\n\nAfter', [0, 1, 3], 'Before\n\nAfter');
  });
  it('duplicates a table with one structural separator between the copies', () => {
    check('Before\n\n' + table + '\n\nAfter', [0, 1, 1, 2], 'Before\n\n' + table + '\n\n' + table + '\n\nAfter');
  });
  it('retains unchanged whitespace outside the edit and supplies relocated coordinates', () => {
    const source = 'Top\n\nBefore\n\n' + table + '\n\nAfter\n\nEnd';
    // The original editable blank after Top is still a logical member;
    // moving a table beside it requires a separate structural blank.
    const plan = check(source, [0, 1, 3, 2, 4, 5, 6], 'Top\n\n\n' + table + '\n\nBefore\nAfter\n\nEnd');
    expect(plan.change!.from).toBeGreaterThan(0);
    expect(plan.change!.to).toBeLessThan(source.length);
  });
  it('refuses to treat a structural separator as a logical member', () => {
    const state = parsed('Before\n\n' + table);
    const roles = sourceBoundaryRoles(state)!;
    expect(planLogicalBlockSequence(state, roles.raw)).toBeNull();
  });
});


describe('contextual separator reconstruction', () => {
  it('moves an independent dash divider after prose without turning it into a Setext heading', () => {
    check('---\nText', [1, 0], 'Text\n\n---');
  });
  it('does not add a gap before a non-ambiguous rule when moving it after prose', () => {
    check('***\nText', [1, 0], 'Text\n***');
  });
});
