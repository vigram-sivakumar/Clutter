import { foldedRanges } from '@codemirror/language';
import { EditorSelection, Transaction, type EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { concealedMediaSources } from '../blockRangeSelection';
import { embedObjectSelectionField } from '../embed/embedObjectSelection';
import { tableDeletionSelectionField } from '../table/tableDeletionSelection';
import { tableAtCaret } from '../table/tableRootSelectionSnap';
import { isStructuralSeparatorAt } from '../blockOwnership/sourceBlockPartition';
import { inSemanticBlockMode, nearestSemanticTextEdge, semanticBlockMode } from './semanticBlockMode';

/** A native text caret is different from the root position parked while
 * a table/grid, exact-object selection or semantic block selection owns
 * interaction. Only the editable, selectable root uses this admission. */
function ordinaryRootCaret(state: EditorState): boolean {
  return !state.readOnly && state.field(semanticBlockMode, false) !== undefined &&
    !inSemanticBlockMode(state) && state.selection.ranges.some(range => range.empty) &&
    state.field(embedObjectSelectionField, false) == null &&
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

/** Plan every obstructed collapsed range. Keep all ordinary text ranges
 * byte-for-byte, including direction and the original main range.
 * Table focus owns single-caret parking; multi-caret root editing cannot
 * use a parked table/structural position as one of its text targets. */
function obstructedRange(state: EditorState, position: number, multiple: boolean): boolean {
  return obstructedRootTextCaret(state, position) ||
    (multiple && (!!tableAtCaret(state, position) || isStructuralSeparatorAt(state, position)));
}

export function planRootCaretRepair(state: EditorState): EditorSelection | null | undefined {
  if (!ordinaryRootCaret(state)) return undefined;
  const previous = state.selection;
  const multiple = previous.ranges.length > 1;
  let changed = false;
  const ranges = previous.ranges.map(range => {
    if (!range.empty || !obstructedRange(state, range.head, multiple)) return range;
    changed = true;
    const position = nearestSemanticTextEdge(state, range.head);
    return position === null ? null : EditorSelection.cursor(position, range.assoc,
      range.bidiLevel ?? undefined, range.goalColumn);
  });
  if (!changed) return undefined;
  if (ranges.some(range => range === null)) return null;
  const selection = EditorSelection.create(ranges.map(range => range!), previous.mainIndex);
  // CM6 may merge overlapping ranges. Never silently drop a cursor or
  // extend a previously valid text range during a passive repair.
  if (selection.ranges.length !== previous.ranges.length ||
      selection.mainIndex !== previous.mainIndex ||
      selection.ranges.some((range, i) => !range.eq(ranges[i]!))) return null;
  return selection;
}

/** One selection-only repair for ordinary root entry after a visibility,
 * source or selection change. Never append Markdown or manufacture block
 * intent. If no collision-free destination exists, neutralize actual
 * root text focus instead of dropping native ranges. */
export function repairRootTextCaret(view: EditorView, requireFocus = true): boolean {
  const state = view.state;
  if (view.composing || (requireFocus && view.root.activeElement !== view.contentDOM)) return false;
  // A background replay may repair its single native caret, but must not
  // remap a multi-range position while another interaction owns focus.
  if (state.selection.ranges.length > 1 && view.root.activeElement !== view.contentDOM) return false;
  const selection = planRootCaretRepair(state);
  if (selection === undefined) return false;
  if (selection) {
    const tr = state.update({
      selection, annotations: Transaction.addToHistory.of(false),
      userEvent: 'select.rootCaretRepair', scrollIntoView: false,
    });
    if (ordinaryRootCaret(tr.state) && tr.newSelection.eq(selection) &&
        planRootCaretRepair(tr.state) === undefined) view.dispatch(tr);
  }
  if (view.root.activeElement === view.contentDOM &&
      planRootCaretRepair(view.state) !== undefined) view.contentDOM.blur();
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
      !state.selection.ranges.some(range => range.empty &&
        obstructedRange(state, range.head, state.selection.ranges.length > 1))) return;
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
