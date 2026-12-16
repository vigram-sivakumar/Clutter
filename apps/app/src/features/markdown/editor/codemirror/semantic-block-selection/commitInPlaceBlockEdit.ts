import { Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { dispatchEditorTransaction } from '../editorTransactionAdmission';
import { inSemanticBlockMode, semanticBlockMode } from './semanticBlockMode';
import { planTerminalOwnerEdit } from '../block-ownership/terminalEditableLine';
import { createOwnedBlockMutationTransaction, type OwnedBlockEditRequest } from './ownedBlockTransaction';

/** Shared commit adapter for existing domain-owned in-place commands.
 * The command owner resolves the exact live source and computes the
 * change; semantic admission remains the sole remapping owner. An active
 * selection never falls through to a raw write after refusal. */
export function commitInPlaceBlockEdit(view: EditorView, request: OwnedBlockEditRequest): boolean {
  const state = view.state;
  const { before } = request;
  if (state.readOnly || !Number.isInteger(before.from) || !Number.isInteger(before.to) ||
      before.from < 0 || before.to <= before.from || before.to > state.doc.length ||
      state.sliceDoc(before.from, before.to) !== before.source) return false;
  const changes = state.changes(request.changes);
  let outside = false;
  changes.iterChangedRanges((from, to) => {
    if (from < before.from || to > before.to) outside = true;
  });
  if (outside) return false;
  const expected = changes.apply(state.doc);
  if (request.expectedDocument !== undefined && expected.toString() !== request.expectedDocument) return false;
  // An unchanged presentation may still have a transient UI effect.
  // No document mutation, selection reset or additional history entry.
  if (expected.eq(state.doc)) {
    if (!request.effects?.length) return true;
    const tr = state.update({ effects: request.effects, annotations: Transaction.addToHistory.of(false) });
    if (!tr.newDoc.eq(state.doc) || !tr.newSelection.eq(state.selection) ||
        inSemanticBlockMode(state) !== inSemanticBlockMode(tr.state) ||
        request.effects.some(effect => !tr.effects.includes(effect))) return false;
    return dispatchEditorTransaction(view, tr);
  }
  if (inSemanticBlockMode(state)) {
    const tr = createOwnedBlockMutationTransaction(state, request);
    return !!tr && dispatchEditorTransaction(view, tr);
  }
  // Preserve the established nonsemantic producer's untagged mutation
  // behaviour. Even here, reject normalization that changes the proposal.
  const terminal = state.field(semanticBlockMode, false) !== undefined ? planTerminalOwnerEdit(state, changes) : undefined;
  if (terminal === null) return false;
  const tr = state.update({ changes: terminal?.changes ?? changes, effects: request.effects });
  if (!tr.newDoc.eq(terminal?.preview.doc ?? expected) || request.effects?.some(effect => !tr.effects.includes(effect))) return false;
  return dispatchEditorTransaction(view, tr);
}
