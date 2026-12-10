import { ensureSyntaxTree } from '@codemirror/language';
import { Annotation, EditorState } from '@codemirror/state';
import { sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { affectsTerminalAtomicOwner, isTerminalAtomicKind, planTerminalEditableLine } from '../blockOwnership/terminalEditableLine';
import { externalSync } from '../externalMarkdownSync';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { pasteContextAt } from './pasteContext';

/** Generated EOF whitespace is an editable affordance, not a pasted
 * selection member. The annotation belongs to this source transaction. */
export const generatedPasteTerminalLine = Annotation.define<boolean>();

/** Native Markdown, rich text and resolved asset paste converge here,
 * after table-gap normalization and before semantic paste admission.
 * The standalone table producer validates its own exact source. */
export const pasteTerminalLineAdmission = EditorState.transactionFilter.of(tr => {
  if (!tr.docChanged || tr.startState.readOnly || tr.annotation(externalSync) === true ||
      !tr.isUserEvent('input.paste') || tr.isUserEvent('input.paste.table') ||
      tr.effects.some(effect => effect.is(tableSelectionTransition) && effect.value.creation === undefined) ||
      pasteContextAt(tr.startState, tr.startState.selection.main.from) !== null) return tr;
  if (!ensureSyntaxTree(tr.state, tr.newDoc.length, 100)) return tr;
  const roles = sourceBoundaryRoles(tr.state);
  const last = roles?.raw[roles.raw.length - 1];
  if (!last || !isTerminalAtomicKind(last.kind) ||
      !affectsTerminalAtomicOwner(tr.startState, tr.state, tr.changes, last)) return tr;
  const terminal = planTerminalEditableLine(tr.startState, tr.changes);
  if (!terminal) return [];
  if (!terminal.addedTrailingLine) return tr;
  // Existing post-insertion addresses are unchanged by an EOF append.
  // Preserve the original selection until its normal paste owner admits it.
  return [tr, { changes: { from: tr.newDoc.length, insert: '\n' },
    selection: tr.newSelection, annotations: generatedPasteTerminalLine.of(true), sequential: true }];
});
