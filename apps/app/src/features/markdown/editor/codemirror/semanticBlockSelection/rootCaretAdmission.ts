import { foldedRanges } from '@codemirror/language';
import { EditorSelection, Transaction, type EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { concealedMediaSources } from '../blockRangeSelection';
import { embedObjectSelectionField } from '../embed/embedObjectSelection';
import { tableDeletionSelectionField } from '../table/tableDeletionSelection';
import { tableAtCaret } from '../table/tableRootSelectionSnap';
import { isStructuralSeparatorAt } from '../blockOwnership/sourceBlockPartition';
import { inSemanticBlockMode, nearestSemanticTextEdge, safeTextPosition, semanticBlockMode } from './semanticBlockMode';

/** A native text caret is different from the root position parked while
 * a table/grid, exact-object selection or semantic block selection owns
 * interaction. Only the editable, selectable root uses this admission. */
function ordinaryRootCaret(state: EditorState): boolean {
  return !state.readOnly && state.field(semanticBlockMode, false) !== undefined &&
    !inSemanticBlockMode(state) && state.selection.ranges.length === 1 &&
    state.selection.main.empty && state.field(embedObjectSelectionField, false) == null &&
    state.field(tableDeletionSelectionField, false) == null;
}

/** Query the actual renderer's concealment policy, not syntax kind.
 * Explicitly revealed and pending-first-leave source remains editable.
 * Fold boundaries are valid native caret positions; only their strictly
 * hidden interiors are obstructed (same contract as foldAwareArrowKeymap).
 * Tables and structural separators retain their existing focus owner. */
export function obstructedRootTextCaret(state: EditorState, position: number): boolean {
  const concealed = concealedMediaSources(state, position, position).length > 0;
  let insideFold = false;
  foldedRanges(state).between(position, position, (from, to) => {
    if (from < position && position < to) insideFold = true;
  });
  return (concealed || insideFold) && !tableAtCaret(state, position) &&
    !isStructuralSeparatorAt(state, position);
}

/** One selection-only repair for ordinary root entry after a visibility,
 * source or selection change. Never append Markdown or manufacture block
 * intent in a legacy atom-only document. A parked position can remain
 * only without root text focus when no safe destination exists. */
export function repairRootTextCaret(view: EditorView, requireFocus = true): boolean {
  const state = view.state;
  if (!ordinaryRootCaret(state) || view.composing ||
      (requireFocus && view.root.activeElement !== view.contentDOM)) return false;
  const head = state.selection.main.head;
  if (!obstructedRootTextCaret(state, head)) return false;
  const position = nearestSemanticTextEdge(state, head);
  if (position !== null && position !== head) {
    const tr = state.update({
      selection: EditorSelection.cursor(position),
      annotations: Transaction.addToHistory.of(false),
      userEvent: 'select.rootCaretRepair',
      scrollIntoView: false,
    });
    // Inspect the filtered result, not just the proposed coordinate.
    if (ordinaryRootCaret(tr.state) && safeTextPosition(tr.state, tr.newSelection.main.head)) {
      view.dispatch(tr);
    }
  }
  if (view.root.activeElement === view.contentDOM && ordinaryRootCaret(view.state) &&
      obstructedRootTextCaret(view.state, view.state.selection.main.head)) view.contentDOM.blur();
  return true;
}

/** Observe final admitted state, including effects-only presentation
 * refresh, incremental parse completion and filter-bypassing history.
 * Defer until all synchronous owners (including widget focus handoff
 * and semantic replay) have finished. Never overwrite a newer state or
 * steal nested/overlay focus. This is not another document/history owner. */
function scheduleRootCaretRepair(view: EditorView): void {
  const state = view.state;
  if (view.root.activeElement !== view.contentDOM || !ordinaryRootCaret(state) ||
      !obstructedRootTextCaret(state, state.selection.main.head)) return;
  queueMicrotask(() => {
    if (view.dom.isConnected && view.state === state) repairRootTextCaret(view);
  });
}

export const rootCaretAdmission = [
  EditorView.updateListener.of(update => {
    if (update.view.state === update.state &&
        (update.docChanged || update.selectionSet || update.focusChanged || update.transactions.length)) {
      scheduleRootCaretRepair(update.view);
    }
  }),
  // Session restore intentionally preserves the cached native selection
  // until actual root focus. Do not turn an untouched default EOF position
  // into an apparent established editing session during view construction.
  EditorView.domEventObservers({
    focus(_event, view) { scheduleRootCaretRepair(view); },
    compositionend(_event, view) { scheduleRootCaretRepair(view); },
  }),
];
