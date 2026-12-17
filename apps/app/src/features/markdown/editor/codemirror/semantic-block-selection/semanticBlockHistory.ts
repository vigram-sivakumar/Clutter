import { invertedEffects, isolateHistory } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { ensureSyntaxTree } from '@codemirror/language';
import { resolveFencedCodeTextRange } from '../fenced-code/fencedCodeInfoRange';
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { applySemanticSelection, inSemanticBlockMode, nearestSemanticTextEdge, safeTextPosition, setSemanticBlockMode } from './semanticBlockMode';
import { repairRootTextCaret } from './rootCaretAdmission';
import { isSafeDeletionCaret } from './semanticDeletionLanding';
import { tableSelectionTransition } from '../table/engine/tableSelectionIntent';
import { externalSync } from '../externalMarkdownSync';
import { lastSelectionOwnerTransaction } from '../selectionTransactionOrdering';
import { explicitRootCaretLanding, semanticSelectionTransition, semanticHistoryProof, semanticReplayIntent, type SemanticHistoryTransition } from './semanticHistoryIntent';
export { semanticSelectionTransition } from './semanticHistoryIntent';

/** CM6 stores the effects returned by invertedEffects for the opposite
 * transaction. Every record is oriented to the transaction that will
 * consume it, not the one currently being inverted. Swap both source
 * revisions, proofs and invalidation flags together. */
function invertTransition(value: SemanticHistoryTransition): SemanticHistoryTransition {
  return { before: value.after, after: value.before,
    beforeProof: value.afterProof, afterProof: value.beforeProof,
    beforeRootCaret: value.afterRootCaret, afterRootCaret: value.beforeRootCaret,
    beforeInvalidated: value.afterInvalidated, afterInvalidated: value.beforeInvalidated };
}

function clearInvalidReplay(view: EditorView): void {
  const state = view.state;
  const head = state.selection.main.head;
  const position = nearestSemanticTextEdge(state, head);
  view.dispatch({ selection: EditorSelection.cursor(position ?? head),
    effects: setSemanticBlockMode.of(false), annotations: Transaction.addToHistory.of(false), scrollIntoView: false });
  if ((position === null || !safeTextPosition(view.state, view.state.selection.main.head)) &&
      view.root.activeElement === view.contentDOM) view.contentDOM.blur();
}

/** Native selected-range newline replacement can map its original
 * selection to a nonempty range on redo. Recognise only the exact
 * ordinary newline/indent replacement, not paste or typing. */
function selectedNativeNewline(tr: Transaction): boolean {
  const { main, ranges } = tr.startState.selection;
  if (tr.startState.readOnly || tr.annotation(externalSync) === true ||
      tr.effects.some(effect => effect.is(tableSelectionTransition)) ||
      tr.annotation(Transaction.userEvent) !== 'input' || ranges.length !== 1 || main.empty ||
      tr.newSelection.ranges.length !== 1 || !tr.newSelection.main.empty ||
      inSemanticBlockMode(tr.startState) || inSemanticBlockMode(tr.state)) return false;
  let count = 0, matches = false;
  tr.changes.iterChanges((from, to, _fromB, toB, inserted) => {
    count++;
    matches = from === main.from && to === main.to && /^\n[ \t]*$/.test(inserted.toString()) &&
      tr.newSelection.main.head === toB;
  });
  return count === 1 && matches;
}

/** An explicit recorded source edit can retain its engaged divider
 * position as well as editable literal code. Ordinary deletion still
 * uses the stricter landing policy. Never admit concealed delimiters. */
function safeRecordedRootCaret(state: EditorState, position: number): boolean {
  if (isSafeDeletionCaret(state, position, true)) return true;
  if (!safeTextPosition(state, position) || state.readOnly) return false;
  const tree = ensureSyntaxTree(state, state.doc.length, 100);
  if (!tree) return false;
  for (let node = tree.resolveInner(position, 1); node; node = node.parent!) {
    if (node.name !== 'FencedCode') continue;
    const body = resolveFencedCodeTextRange(state, node.from);
    return !!body && body.from <= position && position <= body.to;
  }
  return false;
}

/** CodeMirror is the sole document/selection history. Every admitted
 * document mutation involving semantic mode is isolated and inverted
 * from the FINAL state, regardless of which command created it.
 * Producer transition effects are admission assertions, not a second
 * history owner. On replay, invert the recorded pair, never the user's
 * unrelated current caret or a grid bookmark.
 */
export const semanticBlockHistory = [
  EditorState.transactionExtender.of(tr => {
    if (!tr.docChanged || tr.isUserEvent('undo') || tr.isUserEvent('redo') ||
        tr.annotation(Transaction.addToHistory) === false) return null;
    if (selectedNativeNewline(tr)) return {
      annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)],
    };
    if (!inSemanticBlockMode(tr.startState) && !inSemanticBlockMode(tr.state)) return null;
    return { annotations: isolateHistory.of('full') };
  }),
  invertedEffects.of(tr => {
    if (tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
      const records = tr.effects.filter(effect => effect.is(semanticSelectionTransition));
      if (!records.length) return [];
      const recorded = records[0]!;
      if (records.length !== 1 || !recorded.is(semanticSelectionTransition)) {
        // Retain root ownership in the inverse, but do not pick one of
        // several conflicting proof records as the next replay authority.
        return [semanticSelectionTransition.of({ before: null, after: null,
          beforeInvalidated: true, afterInvalidated: true })];
      }
      return [semanticSelectionTransition.of(invertTransition(recorded.value))];
    }
    if (!tr.docChanged || tr.annotation(Transaction.addToHistory) === false) return [];
    const before = inSemanticBlockMode(tr.startState) ? tr.startState.selection : null;
    const after = inSemanticBlockMode(tr.state) ? tr.newSelection : null;
    const beforeProof = semanticHistoryProof(tr.startState, before), afterProof = semanticHistoryProof(tr.state, after);
    // Explicit, isolated root commands that merge or replace content may
    // specify a different final caret than CM6's mapped original ranges.
    // Do not change ordinary typing, paste, grid or selection history.
    const selectedQuoteContinuation = !before && !after &&
      tr.isUserEvent('input.quote.continuation') &&
      tr.startState.selection.ranges.length === 1 && !tr.startState.selection.main.empty;
    const semanticDeletion = !!beforeProof && !after && tr.isUserEvent('delete.semanticBlock');
    const boundaryDeletion = !before && !after &&
      (tr.isUserEvent('delete.boundary.merge') || tr.isUserEvent('delete.boundary.blank')) &&
      tr.startState.selection.ranges.length === 1 && tr.startState.selection.main.empty;
    const structuralLanding = !before && !after && tr.annotation(explicitRootCaretLanding) === true &&
      tr.startState.selection.ranges.length === 1;
    const rootCaret = (semanticDeletion || selectedQuoteContinuation || boundaryDeletion || structuralLanding) &&
      tr.annotation(isolateHistory) === 'full' &&
      tr.newSelection.ranges.length === 1 && tr.newSelection.main.empty &&
      (structuralLanding ? safeRecordedRootCaret(tr.state, tr.newSelection.main.head)
        : isSafeDeletionCaret(tr.state, tr.newSelection.main.head)) ? tr.newSelection.main.head : undefined;
    // Reconstruction of equivalent blank runs can map the original
    // caret to a different surviving blank on the next undo. Record
    // both safe collapsed endpoints of an isolated boundary command.
    // Selected source and ordinary native edits keep CM6's ranges.
    const beforeRootCaret = boundaryDeletion && rootCaret !== undefined &&
      isSafeDeletionCaret(tr.startState, tr.startState.selection.main.head)
      ? tr.startState.selection.main.head : undefined;
    if (!before && !after && rootCaret === undefined) return [];
    const forward: SemanticHistoryTransition = {
      before: beforeProof ? before : null, after: afterProof ? after : null, beforeProof, afterProof,
      ...(rootCaret === undefined ? {} : { afterRootCaret: rootCaret }),
      ...(beforeRootCaret === undefined ? {} : { beforeRootCaret }),
      ...(before && !beforeProof ? { beforeInvalidated: true } : {}),
      ...(after && !afterProof ? { afterInvalidated: true } : {}),
    };
    // Initial capture also runs in invertedEffects: return the record
    // oriented from the edited document back to its original state.
    // Returning forward here made Undo read the post-delete native side.
    return [semanticSelectionTransition.of(invertTransition(forward))];
  }),
  EditorView.updateListener.of(update => {
    const tr = lastSelectionOwnerTransaction(update.transactions);
    if (!tr || update.view.state !== update.state || update.state.readOnly || update.view.composing ||
        (!tr.isUserEvent('undo') && !tr.isUserEvent('redo'))) return;
    const intent = semanticReplayIntent(tr);
    if (intent.kind === 'invalid') {
      clearInvalidReplay(update.view);
      return;
    }
    if (intent.kind === 'semantic') {
      if (inSemanticBlockMode(update.state) && update.state.selection.eq(intent.selection)) return;
      if (applySemanticSelection(update.view, intent.selection, 'preserve', false)) return;
      clearInvalidReplay(update.view);
      return;
    }
    // An intentionally native side is not an invalid semantic proof.
    // Reuse range admission and preserve valid native selections. A
    // table-only history event continues to own its parked root caret.
    if (intent.kind === 'unrecorded' && tr.effects.some(effect => effect.is(tableSelectionTransition))) return;
    if (inSemanticBlockMode(update.state) ||
        (intent.kind === 'unrecorded' && tr.docChanged && inSemanticBlockMode(tr.startState) &&
          !update.state.selection.main.empty)) {
      clearInvalidReplay(update.view);
      return;
    }
    // A proven command landing supersedes the raw native replay range(s),
    // even when mapping the original selection leaves a nonempty range
    // or several carets. Only the recorded side can claim this exception;
    // unrecorded native selections continue through ordinary admission.
    if (intent.kind === 'native' && intent.rootCaret !== undefined &&
        safeRecordedRootCaret(update.state, intent.rootCaret)) {
      const selection = EditorSelection.single(intent.rootCaret);
      if (update.state.selection.eq(selection)) return;
      const repair = update.state.update({
        selection, annotations: Transaction.addToHistory.of(false),
        userEvent: 'select.rootCaretRepair', scrollIntoView: false,
      });
      if (!repair.docChanged && repair.newSelection.eq(selection) &&
          !inSemanticBlockMode(repair.state) && safeRecordedRootCaret(repair.state, selection.main.head)) {
        update.view.dispatch(repair);
        return;
      }
    }
    repairRootTextCaret(update.view, false, false);
  }),
];
