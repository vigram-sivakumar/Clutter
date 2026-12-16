import { Transaction, type EditorSelection, type EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { inSemanticBlockMode, safeTextPosition, setSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';

/** A browser double-click first delivers ordinary selection clicks. Retain
 * the pre-gesture writing position only for the same media gesture, never
 * as a second active selection or a second history owner. Keep only the
 * immutable source identity and selections, not complete EditorStates. */
interface MediaOpeningGesture {
  readonly from: number;
  readonly to: number;
  readonly doc: EditorState['doc'];
  readonly before: EditorSelection;
  readonly selected: EditorSelection;
}

const openingGestures = new WeakMap<EditorView, MediaOpeningGesture>();

function ordinaryClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.shiftKey && !event.metaKey &&
    !event.ctrlKey && !event.altKey;
}

function sameSelection(state: EditorState, gesture: MediaOpeningGesture): boolean {
  return state.doc === gesture.doc && state.selection.eq(gesture.selected) &&
    inSemanticBlockMode(state);
}

/** Single clicks still select the object exactly as before. A second
 * click may reassert that same selection, but must not replace its
 * original writing-position bookmark. */
export function trackMediaViewingClick<T>(
  view: EditorView, from: number, to: number, event: MouseEvent, select: () => T,
): T {
  const before = view.state;
  const previous = openingGestures.get(view);
  openingGestures.delete(view);
  const startsWritingGesture = ordinaryClick(event) && event.detail === 1 &&
    !before.readOnly && !view.composing && view.root.activeElement === view.contentDOM &&
    !inSemanticBlockMode(before) && before.selection.ranges.length === 1 &&
    before.selection.main.empty && safeTextPosition(before, before.selection.main.head);
  const continuing = ordinaryClick(event) && event.detail === 2 && previous &&
    previous.from === from && previous.to === to && sameSelection(before, previous);
  const result = select();
  const selected = view.state;
  if (selected.doc !== before.doc || !inSemanticBlockMode(selected)) return result;
  if (startsWritingGesture && selected.selection.ranges.length === 1 &&
      !selected.selection.main.empty && selected.selection.main.from <= from &&
      selected.selection.main.to >= to) {
    openingGestures.set(view, { from, to, doc: before.doc, before: before.selection, selected: selected.selection });
  } else if (continuing && previous && sameSelection(selected, previous)) {
    openingGestures.set(view, previous);
  }
  return result;
}

/** Restore the writing position as the viewing gesture finishes, before
 * the existing overlay takes DOM focus. Dismissal then returns to the
 * ordinary CodeMirror selection instead of a guessed nearby block edge.
 * Already-selected blocks, changed sources, modifier gestures and
 * passive previews keep their existing selection/activation contract. */
export function completeMediaViewingGesture(
  view: EditorView, from: number, to: number, event: MouseEvent,
): void {
  const gesture = openingGestures.get(view);
  openingGestures.delete(view);
  const state = view.state;
  if (!gesture || !ordinaryClick(event) || event.detail !== 2 ||
      gesture.from !== from || gesture.to !== to || state.readOnly || view.composing ||
      view.root.activeElement !== view.contentDOM || !sameSelection(state, gesture) ||
      !safeTextPosition(state, gesture.before.main.head)) return;
  const selection = gesture.before;
  const tr = state.update({
    selection,
    effects: setSemanticBlockMode.of(false),
    annotations: Transaction.addToHistory.of(false),
    userEvent: 'select.semanticBlock.exit',
    scrollIntoView: false,
  });
  if (!tr.docChanged && tr.newSelection.eq(selection) && !inSemanticBlockMode(tr.state) &&
      safeTextPosition(tr.state, selection.main.head)) view.dispatch(tr);
}
