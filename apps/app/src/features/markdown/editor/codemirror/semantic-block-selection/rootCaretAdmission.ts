import { foldedRanges } from '@codemirror/language';
import { EditorSelection, Transaction, type EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { concealedMediaSources } from '../blockRangeSelection';
import { enclosingFold } from '../fold/foldSemantics';
import { embedObjectSelectionField } from '../embed/embedObjectSelection';
import { tableDeletionSelectionField } from '../table/integration/tableDeletionSelection';
import { snapStructuralSeparatorPosition, tableAtCaret } from '../table/integration/tableRootSelectionQueries';
import { isStructuralSeparatorAt } from '../block-ownership/sourceBlockPartition';
import { inSemanticBlockMode, nearestSemanticTextEdge, safeTextPosition, semanticBlockMode } from './semanticBlockMode';

/** A native text caret is different from the root position parked while
 * a table/grid, exact-object selection or semantic block selection owns
 * interaction. Only the editable, selectable root uses this admission. */
function ordinaryRootSelection(state: EditorState): boolean {
  return !state.readOnly && state.field(semanticBlockMode, false) !== undefined &&
    !inSemanticBlockMode(state) &&
    state.field(embedObjectSelectionField, false) == null &&
    state.field(tableDeletionSelectionField, false) == null;
}

/** Query the actual renderer's concealment policy, not syntax kind.
 * Explicitly revealed and pending-first-leave source remains editable.
 * Fold boundaries are valid native caret positions; only their strictly
 * hidden interiors are obstructed (same contract as foldAwareArrowKeymap).
 * Tables retain their existing parked-position focus owner. A reserved
 * separator is never a native text destination, even if it acquired
 * that role after the transaction's synchronous endpoint snap. */
export function obstructedRootTextCaret(state: EditorState, position: number): boolean {
  if (isStructuralSeparatorAt(state, position)) return true;
  const concealed = concealedMediaSources(state, position, position).length > 0;
  const insideFold = enclosingFold(state, position) !== null;
  return (concealed || insideFold) && !tableAtCaret(state, position);
}

/** Plan every obstructed collapsed or partial native range. Preserve
 * unaffected ranges, direction and original main range.
 * Table focus owns single-caret parking; multi-caret root editing cannot
 * use a parked table/structural position as one of its text targets. */
function obstructedRange(state: EditorState, position: number, multiple: boolean): boolean {
  return obstructedRootTextCaret(state, position) || (multiple && !!tableAtCaret(state, position));
}

/** Nonempty native selections may cover a whole concealed occurrence,
 * but not end inside its hidden bytes. For passive visibility/source
 * changes trim only the partially covered portion, never widen a native
 * range into a new block selection. Exact object and fold boundaries
 * remain legal native range endpoints. */
function nativeEndpoint(state: EditorState, position: number, inward: -1 | 1): number {
  let result = position;
  for (let n = 0; n < 50; n++) {
    const before = result;
    const hidden = concealedMediaSources(state, result, result);
    for (const source of hidden) {
      if (source.from < result && result < source.to) result = inward > 0 ? source.to : source.from;
    }
    const table = tableAtCaret(state, result);
    if (table && table.from < result && result < table.to) result = inward > 0 ? table.to : table.from;
    foldedRanges(state).between(result, result, (from, to) => {
      if (from < result && result < to) result = inward > 0 ? to : from;
    });
    if (isStructuralSeparatorAt(state, result)) {
      result = snapStructuralSeparatorPosition(state, result, inward);
    }
    if (result === before) break;
  }
  return result;
}

function hasPartialNativeEndpoint(state: EditorState, from: number, to: number): boolean {
  return nativeEndpoint(state, from, 1) !== from || nativeEndpoint(state, to, -1) !== to;
}

function needsRootSelectionRepair(state: EditorState): boolean {
  if (!ordinaryRootSelection(state)) return false;
  return state.selection.ranges.some(range => range.empty
    ? obstructedRange(state, range.head, state.selection.ranges.length > 1)
    : hasPartialNativeEndpoint(state, range.from, range.to));
}

export function planRootCaretRepair(state: EditorState, allowTableParking = true): EditorSelection | null | undefined {
  if (!ordinaryRootSelection(state)) return undefined;
  const previous = state.selection;
  const multiple = previous.ranges.length > 1 || !allowTableParking;
  let changed = false;
  const ranges = previous.ranges.map(range => {
    if (!range.empty) {
      const from = nativeEndpoint(state, range.from, 1);
      const to = nativeEndpoint(state, range.to, -1);
      if (from === range.from && to === range.to) return range;
      changed = true;
      // A wholly concealed partial range has no remaining native text
      // selection. Refuse rather than silently turning it into a caret
      // or broadening it to the entire occurrence.
      if (from >= to) return null;
      return range.anchor < range.head
        ? EditorSelection.range(from, to, range.goalColumn, range.bidiLevel ?? undefined)
        : EditorSelection.range(to, from, range.goalColumn, range.bidiLevel ?? undefined);
    }
    if (!obstructedRange(state, range.head, multiple)) return range;
    changed = true;
    // Reuse the same directional separator snap as synchronous root
    // admission. If that edge is obstructed too, use the established
    // safe-text resolver rather than parking a caret on another widget.
    const snapped = isStructuralSeparatorAt(state, range.head)
      ? snapStructuralSeparatorPosition(state, range.head) : null;
    const position = snapped !== null && safeTextPosition(state, snapped)
      ? snapped : nearestSemanticTextEdge(state, range.head);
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
export function repairRootTextCaret(view: EditorView, requireFocus = true, allowTableParking = true): boolean {
  const state = view.state;
  if (view.composing || (requireFocus && view.root.activeElement !== view.contentDOM)) return false;
  // A background replay may repair its single native caret, but must not
  // remap a multi-range position while another interaction owns focus.
  if ((state.selection.ranges.length > 1 || !state.selection.main.empty) &&
      view.root.activeElement !== view.contentDOM) return false;
  const selection = planRootCaretRepair(state, allowTableParking);
  if (selection === undefined) return false;
  if (selection) {
    const tr = state.update({
      selection, annotations: Transaction.addToHistory.of(false),
      userEvent: 'select.rootCaretRepair', scrollIntoView: false,
    });
    if (ordinaryRootSelection(tr.state) && tr.newSelection.eq(selection) &&
        planRootCaretRepair(tr.state, allowTableParking) === undefined) view.dispatch(tr);
  }
  if (view.root.activeElement === view.contentDOM &&
      planRootCaretRepair(view.state, allowTableParking) !== undefined) view.contentDOM.blur();
  return true;
}

/** Observe final admitted state, including effects-only presentation
 * refresh, incremental parse completion and filter-bypassing history.
 * Defer until all synchronous owners (including widget focus handoff
 * and semantic replay) have finished. Never overwrite a newer state or
 * steal nested/overlay focus. This is not another document/history owner. */
function scheduleRootCaretRepair(view: EditorView): void {
  const state = view.state;
  if (view.root.activeElement !== view.contentDOM || !needsRootSelectionRepair(state)) return;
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
