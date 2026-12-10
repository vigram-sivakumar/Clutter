import { invertedEffects, isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { applySemanticSelection, inSemanticBlockMode, nearestSemanticTextEdge, safeTextPosition, setSemanticBlockMode } from './semanticBlockMode';
import { selectedSemanticBlocks } from './semanticBlockRanges';
import { lastSelectionOwnerTransaction } from '../selectionTransactionOrdering';
import { semanticSelectionTransition, type SemanticHistoryMember } from './semanticHistoryIntent';
export { semanticSelectionTransition } from './semanticHistoryIntent';

function proof(state: EditorState, selection: EditorSelection | null): readonly SemanticHistoryMember[] | undefined {
  if (!selection || !ensureSyntaxTree(state, state.doc.length, 100)) return undefined;
  return selectedSemanticBlocks(state, selection)?.map(unit => ({
    ...unit, source: state.sliceDoc(unit.from, unit.to),
  }));
}

function replaySelection(state: EditorState, selection: EditorSelection, expected: readonly SemanticHistoryMember[] | undefined): boolean {
  if (!expected?.length || selection.ranges.some(range => range.from < 0 || range.to > state.doc.length)) return false;
  const actual = proof(state, selection);
  return !!actual && actual.length === expected.length &&
    actual.every((unit, i) => unit.from === expected[i]!.from && unit.to === expected[i]!.to &&
      unit.kind === expected[i]!.kind && unit.source === expected[i]!.source);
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
    const beforeProof = proof(tr.startState, before), afterProof = proof(tr.state, after);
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
      // Older or unrelated history may have no semantic record. Do not
      // manufacture new intent from a native history range. If replay
      // began in semantic mode, neutralize a concealed/invalid caret.
      if (tr.docChanged && inSemanticBlockMode(tr.startState) &&
          (!update.state.selection.main.empty ||
            !safeTextPosition(update.state, update.state.selection.main.head))) clearInvalidReplay(update.view);
      return;
    }
    const { after, afterProof, afterInvalidated } = recorded.value;
    if (afterInvalidated) {
      clearInvalidReplay(update.view);
      return;
    }
    // Undo/redo bypasses filters. Re-admit the exact recorded selection
    // without scrolling, focusing a widget, or appending a history step.
    if (after && replaySelection(update.state, after, afterProof)) {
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
