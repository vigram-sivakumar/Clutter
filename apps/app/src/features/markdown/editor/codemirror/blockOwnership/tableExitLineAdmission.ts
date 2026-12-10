import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { planTableExitLineEdit } from './blockInsertionBoundaries';
import { sourceBoundaryRoles } from './sourceBlockPartition';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { intersectsSemanticFold } from '../semanticBlockSelection/semanticBlockRanges';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { externalSync } from '../externalMarkdownSync';

/** Root-only text admission, ordered before the normalizers that read
 * the new parse. Cell transport, table commands, semantic operations
 * and external sync keep their existing source owners. */
export const tableExitLineAdmission = EditorState.transactionFilter.of(tr => {
  const old = tr.startState;
  if (!tr.docChanged || old.readOnly || tr.annotation(externalSync) === true || inSemanticBlockMode(old) ||
      (!tr.isUserEvent('input') && !tr.isUserEvent('delete')) ||
      tr.isUserEvent('input.table') || tr.isUserEvent('input.paste.table') ||
      tr.isUserEvent('delete.table') ||
      tr.effects.some(effect => effect.is(tableSelectionTransition))) return tr;

  // Most typing doesn't change blank/nonblank line status. Don't force
  // full-document parsing for every ordinary keystroke.
  let candidate = false;
  tr.changes.iterChanges((from, to) => {
    const line = old.doc.lineAt(from);
    if (line.number > 1 && to <= line.to) {
      const nextLine = tr.newDoc.lineAt(tr.changes.mapPos(line.from, -1));
      candidate ||= /^[ \t]*$/.test(line.text) !== /^[ \t]*$/.test(nextLine.text);
    }
  });
  if (!candidate || !ensureSyntaxTree(old, old.doc.length, 100)) return tr;
  const plan = planTableExitLineEdit(old, tr.changes, tr.newDoc);
  if (!plan) return tr;
  const repair = tr.state.changes(plan.change);
  const composed = tr.changes.compose(repair);
  const tableFrom = composed.mapPos(plan.table.from, 1);
  const tableTo = composed.mapPos(plan.table.to, -1);
  const inverse = tr.changes.invertedDesc;
  if (intersectsSemanticFold(old, inverse.mapPos(plan.change.from, -1), inverse.mapPos(plan.change.to, 1))) return [];
  // Validate the exact previous table against a source-only scratch
  // transaction. If the parse is ambiguous, refuse rather than publish
  // a silently extended table. Preserve all other source bytes.
  const checked = old.update({ changes: composed, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return [];
  const table = sourceBoundaryRoles(checked)?.raw.find(unit =>
    unit.kind === 'Table' && unit.from === tableFrom && unit.to === tableTo);
  if (!table || checked.sliceDoc(table.from, table.to) !== old.sliceDoc(plan.table.from, plan.table.to)) return [];
  return [tr, { changes: repair, selection: tr.newSelection.map(repair), sequential: true }];
});
