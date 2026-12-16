import { describe, expect, it } from 'vitest';
import { reconcileStructuralGap, planStructuralGapEdit } from './structuralGapReconciliation';

describe('shared structural gap reconciliation', () => {
  const structural = { from: 2, to: 2 };
  const editable = { from: 3, to: 5 };
  const candidates = new Set([structural]);

  it('keeps one existing structural line at the required edge', () => {
    expect(reconcileStructuralGap([structural, editable], candidates, 'after')).toEqual({
      retained: structural, removed: [], insertSide: null,
    });
  });
  it('removes an obsolete separator, never the editable blank', () => {
    expect(planStructuralGapEdit([structural, editable], candidates, null, 2, 6).changes)
      .toEqual([{ from: 2, to: 3, insert: '' }]);
  });
  it('relocates a structural line across preserved editable blanks', () => {
    expect(planStructuralGapEdit([structural, editable], candidates, 'before', 2, 6).changes)
      .toEqual([{ from: 2, to: 3, insert: '' }, { from: 6, to: 6, insert: '\n' }]);
  });
  it('inserts a new required separator rather than consuming an existing editable blank', () => {
    expect(planStructuralGapEdit([editable], new Set(), 'after', 3, 6).changes)
      .toEqual([{ from: 3, to: 3, insert: '\n' }]);
  });
  it('retains a compact legacy gap only when explicitly preserving the unchanged sequence', () => {
    expect(reconcileStructuralGap([], new Set(), 'before', true).insertSide).toBeNull();
    expect(reconcileStructuralGap([], new Set(), 'before').insertSide).toBe('before');
  });
  it('removes redundant structural candidates when two old gaps converge', () => {
    const second = { from: 6, to: 6 };
    const plan = reconcileStructuralGap([structural, editable, second], new Set([structural, second]), 'before');
    expect(plan.retained).toBe(second);
    expect(plan.removed).toEqual([structural]);
    expect(plan.insertSide).toBeNull();
  });
});
