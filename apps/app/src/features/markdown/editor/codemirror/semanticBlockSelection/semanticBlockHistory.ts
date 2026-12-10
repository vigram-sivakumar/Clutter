import { invertedEffects, isolateHistory } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { applySemanticSelection, inSemanticBlockMode, nearestSemanticTextEdge, safeTextPosition, setSemanticBlockMode } from './semanticBlockMode';
import { repairRootTextCaret } from './rootCaretAdmission';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { lastSelectionOwnerTransaction } from '../selectionTransactionOrdering';
import { semanticSelectionTransition, semanticHistoryProof, matchesSemanticHistoryProof } from './semanticHistoryIntent';
export { semanticSelectionTransition } from './semanticHistoryIntent';

function clearInvalidReplay(view: EditorView): void {
  const state = view.state;
  const head = state.selection.main.head;
  const position = nearestSemanticTextEdge(state, head);
  view.dispatch({ selection: EditorSelection.cursor(position ?? head),
    effects: setSemanticBlockMode.of(false), annotations: Transaction.addToHistory.of(false), scrollIntoView: false });
  if ((position === null || !safeTextPosition(view.state, view.state.selection.main.head)) &&
      view.root.activeElement === view.contentDOM) view.contentDOM.blur();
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
        tr.annotation(Transaction.addToHistory) === false ||
        (!inSemanticBlockMode(tr.startState) && !inSemanticBlockMode(tr.state))) return null;
    return { annotations: isolateHistory.of('full') };
  }),
  invertedEffects.of(tr => {
    if (tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
      const recorded = tr.effects.find(effect => effect.is(semanticSelectionTransition));
      if (!recorded?.is(semanticSelectionTransition)) return [];
      const { before, after, beforeProof, afterProof, beforeInvalidated, afterInvalidated } = recorded.value;
      return [semanticSelectionTransition.of({ before: after, after: before,
        beforeProof: afterProof, afterProof: beforeProof,
        beforeInvalidated: afterInvalidated, afterInvalidated: beforeInvalidated })];
    }
    if (!tr.docChanged || tr.annotation(Transaction.addToHistory) === false) return [];
    const before = inSemanticBlockMode(tr.startState) ? tr.startState.selection : null;
    const after = inSemanticBlockMode(tr.state) ? tr.newSelection : null;
    if (!before && !after) return [];
    const beforeProof = semanticHistoryProof(tr.startState, before), afterProof = semanticHistoryProof(tr.state, after);
    return [semanticSelectionTransition.of({
      before: beforeProof ? before : null, after: afterProof ? after : null, beforeProof, afterProof,
    })];
  }),
  EditorView.updateListener.of(update => {
    const tr = lastSelectionOwnerTransaction(update.transactions);
    if (!tr || update.view.state !== update.state || update.state.readOnly || update.view.composing ||
        (!tr.isUserEvent('undo') && !tr.isUserEvent('redo'))) return;
    const recorded = tr.effects.find(effect => effect.is(semanticSelectionTransition));
    if (!recorded?.is(semanticSelectionTransition)) {
      // Ordinary source-edit history also bypasses filters. Admit the
      // final projection, not just the previous semantic flag. A genuinely
      // revealed or pending-first-leave source remains editable. Table
      // bookmark replay keeps its separate existing focus owner.
      const main = update.state.selection.main;
      if (tr.docChanged && inSemanticBlockMode(tr.startState) &&
          (!main.empty || !safeTextPosition(update.state, main.head))) {
        clearInvalidReplay(update.view);
      } else if (tr.docChanged && !tr.effects.some(effect => effect.is(tableSelectionTransition))) {
        repairRootTextCaret(update.view, false);
      }
      return;
    }
    const { after, afterProof, afterInvalidated } = recorded.value;
    if (afterInvalidated) {
      clearInvalidReplay(update.view);
      return;
    }
    // The state reducer admits exact native replay before view updates.
    // Only use the existing fallback when CM6 restored different ranges.
    if (after && matchesSemanticHistoryProof(update.state, after, afterProof)) {
      if (inSemanticBlockMode(update.state) && update.state.selection.eq(after)) return;
      if (applySemanticSelection(update.view, after, 'preserve', false)) return;
      clearInvalidReplay(update.view);
    } else if (after) clearInvalidReplay(update.view);
    // A null side means ordinary native selection, not necessarily a
    // collapsed caret. Keep valid text ranges restored by CM history.
    else if (inSemanticBlockMode(update.state) ||
        (update.state.selection.main.empty &&
          !safeTextPosition(update.state, update.state.selection.main.head))) clearInvalidReplay(update.view);
  }),
];
