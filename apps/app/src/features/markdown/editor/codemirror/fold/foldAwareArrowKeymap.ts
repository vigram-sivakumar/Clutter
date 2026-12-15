import { foldedRanges } from '@codemirror/language';
import { EditorSelection, RangeSet, type SelectionRange } from '@codemirror/state';
import { Direction, type Command, type EditorView, type KeyBinding } from '@codemirror/view';
import { enclosingFold } from './foldSemantics';

/** Bare arrows must not unfold concealed source by landing inside it.
 * Use CM6's own candidate motion (including bidi, visual wrapping,
 * vertical goal column and collapse of a nonempty range). Redirect
 * only a candidate inside a native fold, to its visible boundary.
 * Every unaffected motion falls through to the native keymap.
 * Shift/modified arrows and deliberate pointer/source entry are not
 * owned here. Native fold state remains the sole visibility owner.
 */
function candidateMotion(view: EditorView, range: SelectionRange, forward: boolean,
  vertical: boolean): SelectionRange {
  if (!range.empty) return EditorSelection.cursor(forward ? range.to : range.from);
  if (!vertical) return view.moveByChar(range, forward);
  const moved = view.moveVertically(range, forward);
  return moved.head !== range.head ? moved : view.moveToLineBoundary(range, forward);
}

function cursorNeverEnteringFolds(view: EditorView, forward: boolean, vertical = false): boolean {
  const state = view.state;
  if (foldedRanges(state).size === 0) return false;

  let redirected = false;
  const ranges = state.selection.ranges.map(range => {
    let candidate = candidateMotion(view, range, forward, vertical);
    // Strict interior containment means every redirect advances in
    // the requested source direction, including nested folds. There
    // is no arbitrary fold-count limit or intermediate transaction.
    for (let fold = enclosingFold(state, candidate.head); fold;
      fold = enclosingFold(state, candidate.head)) {
      redirected = true;
      candidate = EditorSelection.cursor(forward ? fold.to : fold.from,
        vertical ? candidate.assoc : 0, undefined, vertical ? candidate.goalColumn : undefined);
    }
    return candidate;
  });

  if (!redirected) return false;
  const selection = EditorSelection.create(ranges, state.selection.mainIndex);
  // A redirected candidate may equal the original caret. Consume
  // that boundary no-op rather than letting native motion unfold it.
  if (!selection.eq(state.selection, true)) {
    const tr = state.update({ selection, scrollIntoView: true, userEvent: 'select' });
    // A later selection snap must not redirect the caret back into
    // concealed source or remove a fold as an incidental side effect.
    if (!tr.docChanged && tr.newSelection.eq(selection, true) &&
        RangeSet.eq([foldedRanges(state)], [foldedRanges(tr.state)])) view.dispatch(tr);
  }
  return true;
}

function ltrAtCursor(view: EditorView): boolean {
  return view.textDirectionAt(view.state.selection.main.head) === Direction.LTR;
}

const foldAwareCursorLeft: Command = view => cursorNeverEnteringFolds(view, !ltrAtCursor(view));
const foldAwareCursorRight: Command = view => cursorNeverEnteringFolds(view, ltrAtCursor(view));
const foldAwareCursorUp: Command = view => cursorNeverEnteringFolds(view, false, true);
const foldAwareCursorDown: Command = view => cursorNeverEnteringFolds(view, true, true);

export const foldAwareArrowKeymap: readonly KeyBinding[] = [
  { key: 'ArrowLeft', run: foldAwareCursorLeft },
  { key: 'ArrowRight', run: foldAwareCursorRight },
  { key: 'ArrowUp', run: foldAwareCursorUp },
  { key: 'ArrowDown', run: foldAwareCursorDown },
];
