import { describe, expect, it } from 'vitest';
import { resizeRangeInteraction, axisBounds, axisInteraction, arrowInteraction, clampInteraction, extendInteraction, isSelected, selectionBounds, tabInteraction, type TableInteraction } from './tableInteraction';

const shape = { rows: 3, cols: 3 };
const cell = (row: number, col: number): TableInteraction => ({ kind: 'cell', cell: { row, col } });

describe('table interaction state', () => {
  it('resolves either Tab destination independently of editor activation', () => {
    const edit: TableInteraction = { kind: 'editing', cell: { row: 1, col: 1 } };
    expect(tabInteraction(edit, shape, false)).toEqual(cell(1, 2));
    expect(tabInteraction(edit, shape, true)).toEqual(cell(1, 0));
  });
  it('wraps symmetrically between rows', () => {
    expect(tabInteraction(cell(0, 2), shape, false)).toEqual(cell(1, 0));
    expect(tabInteraction(cell(1, 0), shape, true)).toEqual(cell(0, 2));
  });
  it('returns no destination beyond the first and last cells', () => {
    expect(tabInteraction(cell(0, 0), shape, true)).toEqual({ kind: 'none' });
    expect(tabInteraction(cell(2, 2), shape, false)).toEqual({ kind: 'none' });
  });
  it('extends and shrinks a range with a stable anchor', () => {
    let state = arrowInteraction(cell(1, 1), shape, 'right', true);
    state = arrowInteraction(state, shape, 'down', true);
    expect(selectionBounds(state, shape)).toEqual({ top: 1, bottom: 2, left: 1, right: 2 });
    state = arrowInteraction(state, shape, 'left', true);
    expect(selectionBounds(state, shape)).toEqual({ top: 1, bottom: 2, left: 1, right: 1 });
    expect(arrowInteraction(state, shape, 'up', false)).toEqual(cell(1, 1));
  });
  it('collapses a keyboard range at its anchor, reverses and respects grid boundaries', () => {
    let state = arrowInteraction(cell(1,1), shape, 'right', true);
    state = arrowInteraction(state, shape, 'left', true);
    expect(state).toEqual(cell(1,1));
    state = arrowInteraction(state, shape, 'left', true);
    expect(state).toEqual({kind:'range',anchor:{row:1,col:1},head:{row:1,col:0}});
    expect(arrowInteraction(state, shape, 'left', true)).toEqual(state);
    expect(arrowInteraction(cell(0,0),shape,'up',true)).toEqual(cell(0,0));
  });
  it('normalises reverse ranges and distinguishes editing from selection', () => {
    const state = extendInteraction(cell(2, 2), shape, { row: 0, col: 1 });
    expect(selectionBounds(state, shape)).toEqual({ top: 0, bottom: 2, left: 1, right: 2 });
    expect(isSelected(state, { row: 1, col: 1 }, shape)).toBe(true);
    expect(isSelected({ kind: 'editing', cell: { row: 1, col: 1 } }, { row: 1, col: 1 }, shape)).toBe(false);
  });
  it('represents row, column and whole table selections in the same model', () => {
    const at = { row: 1, col: 1 };
    expect(selectionBounds({ kind: 'row', cell: at }, shape)).toEqual({ top: 1, bottom: 1, left: 0, right: 2 });
    expect(selectionBounds({ kind: 'column', cell: at }, shape)).toEqual({ top: 0, bottom: 2, left: 1, right: 1 });
    expect(selectionBounds({ kind: 'table', cell: at }, shape)).toEqual({ top: 0, bottom: 2, left: 0, right: 2 });
  });
  it('clears a selection made invalid by a structural change', () => {
    expect(clampInteraction(cell(2, 2), { rows: 2, cols: 3 })).toEqual({ kind: 'none' });
    expect(clampInteraction(extendInteraction(cell(2, 2), shape, { row: 0, col: 0 }), { rows: 2, cols: 3 })).toEqual({ kind: 'none' });
  });
});

describe('contiguous axis ranges', () => {
  it('derives row and column bounds in either direction without turning into a cell range', () => {
    const forward = axisInteraction('row', 0, 2, shape);
    const reverse = axisInteraction('row', 2, 0, shape);
    expect(forward.kind).toBe('row');
    expect(reverse.kind).toBe('row');
    expect(selectionBounds(forward, shape)).toEqual({ top: 0, bottom: 2, left: 0, right: 2 });
    expect(selectionBounds(reverse, shape)).toEqual(selectionBounds(forward, shape));
    expect(selectionBounds(axisInteraction('column', 2, 1, shape), shape)).toEqual({ top: 0, bottom: 2, left: 1, right: 2 });
  });
  it('shrinks to one axis and clamps an out-of-table moving endpoint', () => {
    expect(axisInteraction('row', 1, 1, shape)).toEqual({ kind: 'row', cell: { row: 1, col: 0 } });
    expect(axisBounds(axisInteraction('column', 1, 99, shape), shape)).toEqual({ start: 1, end: 2 });
    expect(axisBounds(axisInteraction('row', 1, -8, shape), shape)).toEqual({ start: 0, end: 1 });
    expect(axisInteraction('row', -1, 1, shape)).toEqual({ kind: 'none' });
    expect(axisInteraction('row', 0, NaN, shape)).toEqual({ kind: 'none' });
  });
  it('rejects an obsolete anchor even when the focus cell remains valid', () => {
    const range = axisInteraction('row', 2, 0, shape);
    expect(clampInteraction(range, { rows: 2, cols: 3 })).toEqual({ kind: 'none' });
    expect(selectionBounds(range, { rows: 2, cols: 3 })).toBeNull();
  });
});

describe('bottom-right range grip', () => {
  it('normalizes a reverse range to its geometric top-left anchor', () => {
    const reverse = extendInteraction(cell(1, 1), shape, { row: 0, col: 0 });
    const resized = resizeRangeInteraction(reverse, shape, { row: 0, col: 0 }, { row: 2, col: 2 });
    expect(resized).toEqual({ kind: 'range', anchor: { row: 0, col: 0 }, head: { row: 2, col: 2 } });
  });
  it('clamps at the opposite corner and allows re-expansion in the same gesture', () => {
    const range = extendInteraction(cell(1, 1), shape, { row: 2, col: 2 });
    const anchor = { row: 1, col: 1 };
    const shrunk = resizeRangeInteraction(range, shape, anchor, { row: 0, col: 0 });
    expect(selectionBounds(shrunk, shape)).toEqual({ top: 1, bottom: 1, left: 1, right: 1 });
    expect(selectionBounds(resizeRangeInteraction(shrunk, shape, anchor, { row: 2, col: 1 }), shape))
      .toEqual({ top: 1, bottom: 2, left: 1, right: 1 });
    expect(resizeRangeInteraction(cell(1, 1), shape, anchor, { row: 2, col: 2 })).toEqual({ kind: 'none' });
    expect(resizeRangeInteraction(range, shape, { row: 0, col: 0 }, { row: 2, col: 2 })).toEqual({ kind: 'none' });
  });
});
