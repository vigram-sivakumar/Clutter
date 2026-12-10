import { invertedEffects, isolateHistory } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { applySemanticSelection, inSemanticBlockMode, nearestSemanticTextEdge, safeTextPosition, semanticBlockMode, setSemanticBlockMode } from './semanticBlockMode';
import { repairRootTextCaret } from './rootCaretAdmission';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { lastSelectionOwnerTransaction } from '../selectionTransactionOrdering';
import { semanticSelectionTransition, semanticHistoryProof, semanticReplayIntent, type SemanticHistoryTransition } from './semanticHistoryIntent';
export { semanticSelectionTransition } from './semanticHistoryIntent';

// Temporary development-only diagnostic. No source text, paths, IDs,
// selection writes or new history state. Opt in from the WebKit console.
type SelectionTraceWindow = Window & {
  __clutterSelectionTrace?: boolean;
  __clutterSelectionTraceLog?: unknown[];
};
function traceWindow(): SelectionTraceWindow | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  const target = window as SelectionTraceWindow;
  return target.__clutterSelectionTrace === true ? target : null;
}
function selectionTrace(event: string, details: () => object): void {
  const target = traceWindow();
  if (!target) return;
  try {
    const row = { event, at: Math.round(performance.now()), ...details() };
    const log = target.__clutterSelectionTraceLog ??= [];
    log.push(row);
    if (log.length > 300) log.splice(0, log.length - 300);
    console.debug('CLUTTER_SELECTION_TRACE', JSON.stringify(row));
  } catch { /* Diagnostics must never interrupt the editor. */ }
}
function traceSelection(selection: EditorSelection | null) {
  return selection ? { main: selection.mainIndex, ranges: selection.ranges.map(range => ({
    anchor: range.anchor, head: range.head,
  })) } : null;
}
function traceState(state: EditorState) {
  return { mode: state.field(semanticBlockMode, false) ?? null, active: inSemanticBlockMode(state),
    length: state.doc.length, selection: traceSelection(state.selection) };
}
function traceRecord(value: SemanticHistoryTransition) {
  const proof = (members: SemanticHistoryTransition['beforeProof']) =>
    members?.map(({ from, to, kind }) => ({ from, to, kind })) ?? null;
  return { before: traceSelection(value.before), after: traceSelection(value.after),
    beforeProof: proof(value.beforeProof), afterProof: proof(value.afterProof),
    beforeInvalidated: value.beforeInvalidated === true, afterInvalidated: value.afterInvalidated === true };
}
function traceTransaction(tr: Transaction) {
  return { userEvent: tr.annotation(Transaction.userEvent) ?? null, docChanged: tr.docChanged,
    selectionSet: tr.selection !== undefined, addToHistory: tr.annotation(Transaction.addToHistory) ?? null,
    before: traceState(tr.startState), after: traceState(tr.state),
    effects: tr.effects.map(effect => effect.is(semanticSelectionTransition) ? 'semanticHistory' :
      effect.is(setSemanticBlockMode) ? 'semanticMode:' + effect.value :
      effect.is(tableSelectionTransition) ? 'tableHistory' : 'other'),
    history: tr.effects.flatMap(effect => effect.is(semanticSelectionTransition) ? [traceRecord(effect.value)] : []) };
}
function tracePaint(view: EditorView, computed = false) {
  const native = Array.from(view.dom.querySelectorAll<HTMLElement>(
    ':scope > .cm-scroller > .cm-selectionLayer .cm-selectionBackground'));
  return { mode: view.dom.dataset.semanticBlockSelection ?? null,
    paint: view.dom.dataset.semanticBlockPaint ?? null,
    nativeCount: native.length,
    semanticCount: view.dom.querySelectorAll(':scope > .cm-scroller > .cm-semantic-block-layer .cm-semantic-block-bg').length,
    nativeVisibility: computed ? native.slice(0, 8).map(el => ({
      visibility: getComputedStyle(el).visibility, display: getComputedStyle(el).display,
    })) : null,
    rootFocus: view.root.activeElement === view.contentDOM };
}

/** CM6 stores the effects returned by invertedEffects for the opposite
 * transaction. Every record is oriented to the transaction that will
 * consume it, not the one currently being inverted. Swap both source
 * revisions, proofs and invalidation flags together. */
function invertTransition(value: SemanticHistoryTransition): SemanticHistoryTransition {
  return { before: value.after, after: value.before,
    beforeProof: value.afterProof, afterProof: value.beforeProof,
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
      const records = tr.effects.filter(effect => effect.is(semanticSelectionTransition));
      selectionTrace('history-invert-replay', () => traceTransaction(tr));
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
    if (!before && !after) {
      selectionTrace('history-capture-native', () => traceTransaction(tr));
      return [];
    }
    const beforeProof = semanticHistoryProof(tr.startState, before), afterProof = semanticHistoryProof(tr.state, after);
    const forward: SemanticHistoryTransition = {
      before: beforeProof ? before : null, after: afterProof ? after : null, beforeProof, afterProof,
      ...(before && !beforeProof ? { beforeInvalidated: true } : {}),
      ...(after && !afterProof ? { afterInvalidated: true } : {}),
    };
    // Initial capture also runs in invertedEffects: return the record
    // oriented from the edited document back to its original state.
    // Returning forward here made Undo read the post-delete native side.
    const inverse = invertTransition(forward);
    selectionTrace('history-capture-semantic', () => ({ transaction: traceTransaction(tr),
      record: traceRecord(forward), storedInverse: traceRecord(inverse) }));
    return [semanticSelectionTransition.of(inverse)];
  }),
  EditorView.updateListener.of(update => {
    if (traceWindow() && (update.transactions.length || update.focusChanged)) {
      selectionTrace('view-update', () => ({ transactions: update.transactions.map(traceTransaction),
        focusChanged: update.focusChanged, state: traceState(update.state), paint: tracePaint(update.view),
        current: update.view.state === update.state }));
      if (update.transactions.some(tr => tr.isUserEvent('undo') || tr.isUserEvent('redo'))) {
        const view = update.view;
        view.dom.ownerDocument.defaultView?.requestAnimationFrame(() => {
          if (!view.dom.isConnected) return;
          selectionTrace('replay-next-frame', () => ({ state: traceState(view.state), paint: tracePaint(view, true) }));
        });
      }
    }
    const tr = lastSelectionOwnerTransaction(update.transactions);
    if (!tr || update.view.state !== update.state || update.state.readOnly || update.view.composing ||
        (!tr.isUserEvent('undo') && !tr.isUserEvent('redo'))) return;
    const intent = semanticReplayIntent(tr);
    selectionTrace('replay-admission', () => ({ intent: intent.kind,
      expected: intent.kind === 'semantic' ? traceSelection(intent.selection) : null,
      state: traceState(update.state), paint: tracePaint(update.view) }));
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
    repairRootTextCaret(update.view, false, false);
  }),
];
