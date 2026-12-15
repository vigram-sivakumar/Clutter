import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState, type ChangeSet, type Transaction } from '@codemirror/state';
import { blankRunEnd, requiresStructuralSeparator, sourceBoundaryRoles, structuralSeparatorSide, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';
import { planStructuralGapEdit } from '../blockOwnership/structuralGapReconciliation';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { selectedSemanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { pasteContextAt } from './pasteContext';
import { externalSync } from '../externalMarkdownSync';

/** Existing clipboard producers converge here after source normalizers,
 * before the semantic paste admission. Only reconcile source whitespace
 * with known original ownership. No clipboard decoding, reclassification
 * of content, separate dispatch, or changes inside an inserted fragment.
 *
 * The standalone grid producer already reserves its boundaries before
 * validating its exact expected document. Nested cell and literal
 * protected-context edits are not document boundary mutations.
 */
export function planPasteTableBoundaryRepair(tr: Transaction): ChangeSet | null | undefined {
  if (!tr.docChanged || tr.annotation(externalSync) === true || !tr.isUserEvent('input.paste') || tr.startState.readOnly ||
      tr.isUserEvent('input.paste.table') ||
      tr.effects.some(effect => effect.is(tableSelectionTransition) && effect.value.creation === undefined)) return undefined;
  const old = tr.startState;
  const next = tr.state;
  const replacing = inSemanticBlockMode(old);
  if (!replacing && pasteContextAt(old, old.selection.main.from) !== null) return undefined;
  if (!ensureSyntaxTree(old, old.doc.length, 100) || !ensureSyntaxTree(next, next.doc.length, 100)) return undefined;
  const previous = sourceBoundaryRoles(old), proposed = sourceBoundaryRoles(next);
  if (!previous || !proposed ||
      (!previous.raw.some(unit => requiresStructuralSeparator(unit.kind)) && !proposed.raw.some(unit => requiresStructuralSeparator(unit.kind)))) return undefined;
  const selected = new Set(replacing ? selectedSemanticBlocks(old) ?? [] : []);
  const replacingBoundaryOwner = previous.raw.some(unit => selected.has(unit) && requiresStructuralSeparator(unit.kind));
  const byStart = new Map(proposed.raw.map(unit => [unit.from, unit]));
  const removed = new Set<SemanticBlockRange>();
  const retained = new Set<SemanticBlockRange>();
  const changes: { from: number; to: number; insert?: string }[] = [];
  const insertedAt: number[] = [];
  const mapUnit = (unit: SemanticBlockRange, map: ChangeSet) => ({
    from: map.mapPos(unit.from, 1),
    to: map.mapPos(unit.to, unit.from === unit.to ? 1 : -1),
  });
  // Only untouched, exact mapped blanks carry old source identity.
  const provenance = new Map<SemanticBlockRange, boolean>();
  for (const unit of previous.raw) {
    if (unit.kind !== 'BlankLine' || selected.has(unit)) continue;
    let touched = false;
    tr.changes.iterChanges((from, to) => {
      if (from <= unit.to && to >= unit.from) touched = true;
    });
    if (touched) continue;
    const mapped = mapUnit(unit, tr.changes);
    const candidate = byStart.get(mapped.from);
    if (!candidate || candidate.kind !== 'BlankLine' || candidate.to !== mapped.to ||
        old.sliceDoc(unit.from, unit.to) !== next.sliceDoc(candidate.from, candidate.to)) continue;
    provenance.set(candidate, previous.structural.has(unit));
  }

  // Reconcile each affected gap once, rather than independently deleting
  // and adding individual blanks. A clipboard-provided separator can be
  // retained, but an unchanged originally editable blank is not eligible.
  for (let i = 0; i < proposed.raw.length;) {
    if (proposed.raw[i]!.kind !== 'BlankLine') { i++; continue; }
    const start = i;
    i = blankRunEnd(proposed.raw, i);
    const blanks = proposed.raw.slice(start, i);
    if (!blanks.some(blank => provenance.has(blank))) continue;
    const left = proposed.raw[start - 1];
    const right = proposed.raw[i];
    const candidates = new Set(blanks.filter(blank =>
      provenance.get(blank) !== false &&
      (proposed.structural.has(blank) || (replacingBoundaryOwner && provenance.get(blank) === true))));
    // When the paste does not replace a boundary owner, preserve an old
    // separator that has already become editable, as in the prior contract.
    const side = structuralSeparatorSide(left?.kind, right?.kind, i - start > 1,
      right && next.sliceDoc(right.from, right.to));
    const gap = planStructuralGapEdit(blanks, candidates, side, blanks[0]!.from, right?.from ?? next.doc.length);
    if (gap.removed.some(blank => blank.to >= next.doc.length)) return null;
    changes.push(...gap.changes);
    gap.removed.forEach(blank => removed.add(blank));
    if (gap.retained) retained.add(gap.retained);
    if (gap.insertedAt !== null) insertedAt.push(gap.insertedAt);
  }
  if (!changes.length) return undefined;
  changes.sort((a, b) => a.from - b.from || a.to - b.to);
  if (changes.some((change, i) => i > 0 && changes[i - 1]!.to > change.from)) return null;
  const repair = next.changes(changes);
  // Scratch state is used only for source validation; the actual
  // composed transaction retains existing effects and native history.
  const checked = next.update({ changes: repair, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return null;
  const final = sourceBoundaryRoles(checked);
  if (!final) return null;
  const expected = proposed.raw.filter(unit => !removed.has(unit) && !retained.has(unit) &&
    (!proposed.structural.has(unit) || provenance.get(unit) === false));
  if (final.editable.length !== expected.length) return null;
  for (let i = 0; i < expected.length; i++) {
    const original = expected[i]!, actual = final.editable[i]!;
    const mapped = mapUnit(original, repair);
    if (actual.kind !== original.kind || actual.from !== mapped.from || actual.to !== mapped.to ||
        checked.sliceDoc(actual.from, actual.to) !== next.sliceDoc(original.from, original.to)) return null;
  }
  for (const pos of insertedAt) {
    if (!final.raw.some(unit => unit.from === repair.mapPos(pos, -1) && final.structural.has(unit))) return null;
  }
  return repair;
}

/** Register after the semantic selection filter (CM6 evaluates filters
 * in reverse registration order), so the latter receives the composed
 * final source and can validate unselected units and pasted provenance.
 */
export const pasteTableBoundaryAdmission = EditorState.transactionFilter.of(tr => {
  const changes = planPasteTableBoundaryRepair(tr);
  if (changes === undefined) return tr;
  if (changes === null) return [];
  return [tr, { changes, selection: tr.newSelection.map(changes), sequential: true }];
});
