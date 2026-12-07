import { StateEffect, StateField, type EditorState } from '@codemirror/state';
import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { semanticBlockSpan, semanticBlocks, selectedSemanticBlocks, selectionForAtomicSources, toggleSemanticBlock } from './semanticBlockRanges';

/** Intent only. The selected ranges and their direction live exclusively
 * in EditorState.selection, never in this field. */
export const setSemanticBlockMode = StateEffect.define<boolean>();

export const semanticBlockMode = StateField.define<boolean>({
  create: () => false,
  update(active, tr) {
    if (tr.docChanged || tr.selection !== undefined) active = false;
    for (const effect of tr.effects) {
      if (effect.is(setSemanticBlockMode)) active = effect.value;
    }
    return active && !tr.state.readOnly && selectedSemanticBlocks(tr.state) !== null;
  },
  provide: field => EditorView.editorAttributes.from(field, active => ({
    'data-semantic-block-selection': active ? 'active' : 'inactive',
  })),
});

export function inSemanticBlockMode(state: EditorState): boolean {
  return state.field(semanticBlockMode, false) === true && selectedSemanticBlocks(state) !== null;
}

/** All entry and extension commands use the exact same source resolver. */
export function applySemanticSelection(view: EditorView, selection: EditorSelection | null): boolean {
  if (!selection || view.state.readOnly || view.composing) return false;
  // Let the existing table/token selection filters inspect the exact
  // proposed selection before publishing it. Never enter semantic
  // mode with a different selection than the requested block span.
  const tr = view.state.update({
    selection,
    effects: setSemanticBlockMode.of(true),
    userEvent: 'select.semanticBlock',
    scrollIntoView: true,
  });
  if (!tr.state.selection.eq(selection) || !inSemanticBlockMode(tr.state)) return false;
  view.dispatch(tr);
  return inSemanticBlockMode(view.state) && view.state.selection.eq(selection);
}

/** Existing ordinary text range is not silently converted: entry starts
 * from one caret. A second explicit action extends the semantic range. */
export function enterSemanticBlockMode(view: EditorView): boolean {
  const { ranges, main } = view.state.selection;
  return ranges.length === 1 && main.empty &&
    applySemanticSelection(view, semanticBlockSpan(view.state, main.head, main.head));
}

/** Fixed anchor for Shift navigation; ordinary navigation selects the
 * adjacent head unit. Direction reverses when crossing the anchor. */
export function nextSemanticSelection(
  state: EditorState, direction: -1 | 1, extend: boolean,
): EditorSelection | null {
  if (!inSemanticBlockMode(state)) return null;
  const blocks = semanticBlocks(state);
  const selected = selectedSemanticBlocks(state);
  if (!blocks || !selected?.length) return null;
  const main = state.selection.main;
  const forward = main.head >= main.anchor;
  const first = selected.find(block => block.from === main.from);
  const last = selected.find(block => block.to === main.to);
  if (!first || !last) return null;
  const anchor = forward ? first : last;
  const head = forward ? last : first;
  const index = blocks.indexOf(head) + direction;
  const next = blocks[index];
  if (!next) return null;
  return semanticBlockSpan(state, extend ? anchor.from : next.from, next.from);
}

export function allSemanticSelection(state: EditorState): EditorSelection | null {
  if (!inSemanticBlockMode(state)) return null;
  const blocks = semanticBlocks(state);
  if (!blocks?.length) return null;
  return semanticBlockSpan(state, blocks[0].from, blocks[blocks.length - 1].from);
}

/** Escape returns to ordinary native range selection, not a guessed
 * collapsed caret on a table or embed boundary. A subsequent normal
 * caret gesture is handled by the existing owner. */
export function leaveSemanticBlockMode(view: EditorView): boolean {
  if (!inSemanticBlockMode(view.state)) return false;
  // Leave at most the primary native range, never a parked multi-caret.
  const { main, ranges } = view.state.selection;
  view.dispatch({
    ...(ranges.length > 1 ? { selection: EditorSelection.create([main]) } : {}),
    effects: setSemanticBlockMode.of(false),
    userEvent: 'select.semanticBlock.exit',
  });
  return true;
}

/** Shared widget entry point. A widget supplies source provenance, not
 * independent selection state. Modifier gestures use the same resolver
 * as the root selection lane. */
export function selectAtomicBlock(view: EditorView, from: number, to: number,
  gesture?: Pick<MouseEvent, 'metaKey' | 'ctrlKey' | 'shiftKey'>): boolean {
  if (view.state.field(semanticBlockMode, false) === undefined || view.state.readOnly || view.composing) return false;
  const atomic = selectionForAtomicSources(view.state, [{ from, to }]);
  if (!atomic) return false;
  const active = inSemanticBlockMode(view.state);
  const selection = active && (gesture?.metaKey || gesture?.ctrlKey)
    ? toggleSemanticBlock(view.state, atomic.main.from)
    : active && gesture?.shiftKey
      ? semanticBlockSpan(view.state, view.state.selection.main.anchor, atomic.main.from)
      : atomic;
  if (!selection) return true; // last-member toggle or protected fold
  view.focus();
  return applySemanticSelection(view, selection);
}
