import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState, type ChangeSet, type Transaction } from '@codemirror/state';
import { requiresStructuralSeparator, sourceBoundaryRoles, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';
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
  const replacingBoundaryOwner = [...selected].some(unit => requiresStructuralSeparator(unit.kind));
  const byStart = new Map(proposed.raw.map(unit => [unit.from, unit]));
  const removed = new Set<SemanticBlockRange>();
  const rescued = new Set<SemanticBlockRange>();
  const changes: { from: number; to: number; insert?: string }[] = [];
  const mapUnit = (unit: SemanticBlockRange, map: ChangeSet) => ({
    from: map.mapPos(unit.from, 1),
    to: map.mapPos(unit.to, unit.from === unit.to ? 1 : -1),
  });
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
    const wasReserved = previous.structural.has(unit);
    const nowReserved = proposed.structural.has(candidate);
    if (wasReserved && !nowReserved && replacingBoundaryOwner) {
      // Remove only the now-obsolete original separator, never a
      // clipboard-created blank or an originally intentional blank.
      if (candidate.to >= next.doc.length) return null;
      changes.push({ from: candidate.from, to: candidate.to + 1 });
      removed.add(candidate);
    } else if (!wasReserved && nowReserved) {
      // The existing blank was not part of the target. Place a new
      // separator on the reserved side, preserving the old line's
      // source identity and right-affinity mapping.
      const index = proposed.raw.indexOf(candidate);
      let first = index;
      while (first > 0 && proposed.raw[first - 1]!.kind === 'BlankLine') first--;
      const afterOwner = requiresStructuralSeparator(proposed.raw[first - 1]?.kind, 'after');
      const at = afterOwner ? candidate.from : candidate.to + 1;
      changes.push({ from: at, to: at, insert: '\n' });
      rescued.add(candidate);
    }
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
  const expected = proposed.raw.filter(unit => !removed.has(unit) &&
    (!proposed.structural.has(unit) || rescued.has(unit)));
  if (final.editable.length !== expected.length) return null;
  for (let i = 0; i < expected.length; i++) {
    const original = expected[i]!, actual = final.editable[i]!;
    const mapped = mapUnit(original, repair);
    if (actual.kind !== original.kind || actual.from !== mapped.from || actual.to !== mapped.to ||
        checked.sliceDoc(actual.from, actual.to) !== next.sliceDoc(original.from, original.to)) return null;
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
