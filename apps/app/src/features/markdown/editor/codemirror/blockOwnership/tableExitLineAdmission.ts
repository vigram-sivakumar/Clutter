import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { planQuoteLineExit, planStructuralExitLineEdit, planStructuralTypeTransition } from './blockInsertionBoundaries';
import { sourceBoundaryRoles } from './sourceBlockPartition';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { intersectsSemanticFold } from '../semanticBlockSelection/semanticBlockRanges';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { externalSync } from '../externalMarkdownSync';

/** Root-only text admission, ordered before the normalizers that read
 * the new parse. Cell transport, table commands, semantic operations
 * and external sync keep their existing source owners. */
export const structuralExitLineAdmission = EditorState.transactionFilter.of(tr => {
  const old = tr.startState;
  if (!tr.docChanged || old.readOnly || tr.annotation(externalSync) === true || inSemanticBlockMode(old) ||
      (!tr.isUserEvent('input') && !tr.isUserEvent('delete')) ||
      tr.isUserEvent('input.type.compose') || tr.isUserEvent('input.table') || tr.isUserEvent('input.paste.table') ||
      tr.isUserEvent('delete.table') ||
      tr.effects.some(effect => effect.is(tableSelectionTransition))) return tr;

  const plan = planStructuralExitLineEdit(old, tr.changes, tr.newDoc);
  if (!plan) {
    // Empty quote Enter and native marker Backspace both request the
    // same collapsed marker deletion. The grammar adapter proves the
    // old owner; the structural planner owns the resulting gaps.
    const quoteRepair = tr.isUserEvent('delete') && old.selection.ranges.length === 1 &&
      old.selection.main.empty && tr.newSelection.ranges.length === 1 && tr.newSelection.main.empty
      ? planQuoteLineExit(old, tr.changes, tr.state, old.selection.main.head) : undefined;
    const repair = quoteRepair === undefined
      ? planStructuralTypeTransition(old, tr.changes, tr.state, {
        inferIndentedCode: !tr.isUserEvent('input.indent'),
      }) : quoteRepair;
    if (repair === undefined) return tr;
    if (repair === null) return [];
    const inverse = tr.changes.invertedDesc;
    let folded = false;
    repair.iterChangedRanges((from, to) => {
      if (intersectsSemanticFold(old, inverse.mapPos(from, -1), inverse.mapPos(to, 1))) folded = true;
    });
    return folded ? [] : [tr, { changes: repair, selection: tr.newSelection.map(repair, 1),
      ...(quoteRepair === undefined ? {} : { annotations: isolateHistory.of('full') }), sequential: true }];
  }
  const repair = tr.state.changes(plan.change);
  const composed = tr.changes.compose(repair);
  const ownerFrom = composed.mapPos(plan.owner.from, 1);
  const ownerTo = composed.mapPos(plan.owner.to, -1);
  const inverse = tr.changes.invertedDesc;
  if (intersectsSemanticFold(old, inverse.mapPos(plan.change.from, -1), inverse.mapPos(plan.change.to, 1))) return [];
  // Validate the exact previous boundary owner against a source-only
  // scratch transaction. Refuse an ambiguous or extended owner; preserve
  // all other source bytes.
  const checked = old.update({ changes: composed, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return [];
  const owner = sourceBoundaryRoles(checked)?.raw.find(unit =>
    unit.kind === plan.owner.kind && unit.from === ownerFrom && unit.to === ownerTo);
  if (!owner || checked.sliceDoc(owner.from, owner.to) !== old.sliceDoc(plan.owner.from, plan.owner.to)) return [];
  return [tr, { changes: repair, selection: tr.newSelection.map(repair), sequential: true }];
});
