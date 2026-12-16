import type { StructuralSeparatorSide } from './sourceBlockPartition';

/** Reconcile one physical gap using the caller's proven source identities.
 * Only supplied structural candidates may be removed. Everything else
 * remains in its original order, including clipboard and intentional
 * blank lines. The rule is independent of transaction, selection and DOM. */
export function reconcileStructuralGap<T>(blanks: readonly T[], candidates: ReadonlySet<T>,
  side: StructuralSeparatorSide | null, preserveCompact = false) {
  const edge = side === 'after' ? blanks[0] : side === 'before' ? blanks[blanks.length - 1] : undefined;
  const retained = edge !== undefined && candidates.has(edge) ? edge : undefined;
  const removed = blanks.filter(blank => candidates.has(blank) && blank !== retained);
  const insertSide = side && retained === undefined &&
    !(preserveCompact && !candidates.size) ? side : null;
  return { retained, removed, insertSide };
}

/** Project that decision to local Markdown edits. Both boundaries address
 * physical line starts in the proposed document. A trailing writing
 * destination is never a removable candidate. No second parser or
 * state owner; callers retain their existing admission/validation. */
export function planStructuralGapEdit<T extends { readonly from: number; readonly to: number }>(
  blanks: readonly T[], candidates: ReadonlySet<T>, side: StructuralSeparatorSide | null,
  from: number, to: number) {
  const plan = reconcileStructuralGap(blanks, candidates, side);
  const insertedAt = plan.insertSide === 'after' ? from : plan.insertSide === 'before' ? to : null;
  const changes = plan.removed.map(blank => ({ from: blank.from, to: blank.to + 1, insert: '' }));
  if (insertedAt !== null) changes.push({ from: insertedAt, to: insertedAt, insert: '\n' });
  return { ...plan, insertedAt, changes };
}
