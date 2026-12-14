import { StateField, Transaction, type EditorState, type StateEffect } from '@codemirror/state';
import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { focusEditorIfNeeded } from '../editorFocus';
import { findVerticalScrollOwner, scrollViewportBounds, selectedCellRevealDelta } from '@shared/interaction';
import { semanticBlockBounds } from './semanticBlockGeometry';
import { concealedMediaSources } from '../blockRangeSelection';
import { revealedMediaSourceAtSelection, setImageUiState } from '../image/imageUiState';
import { tableAtCaret } from '../table/tableRootSelectionSnap';
import { adjacentNonStructuralLineEdge, isStructuralSeparatorAt } from '../blockOwnership/sourceBlockPartition';
import { ensureSyntaxTree } from '@codemirror/language';
import { atomicBlockForSource, semanticBlockSpan, logicalSemanticBlocks, semanticBlocks, selectedSemanticBlocks, toggleSemanticBlock, intersectsSemanticFold } from './semanticBlockRanges';

import { resolveSelectionLifecycle, setSemanticBlockMode } from './semanticSelectionLifecycle';
export { setSemanticBlockMode } from './semanticSelectionLifecycle';

export const semanticBlockMode = StateField.define<boolean>({
  create: () => false,
  update: resolveSelectionLifecycle,
  provide: field => EditorView.editorAttributes.from(field, active => ({
    'data-semantic-block-selection': active ? 'active' : 'inactive',
    'data-overlay-focus-scope': 'editor',
  })),
});

export function inSemanticBlockMode(state: EditorState): boolean {
  return state.field(semanticBlockMode, false) === true && selectedSemanticBlocks(state) !== null;
}

/** Selection and scrolling are independent. Pointer selection, marquee,
 * select-all and history repair preserve the viewport; keyboard navigation
 * explicitly requests reveal through CM6's existing scroll owner. */
type SemanticSelectionScroll = 'preserve' | 'reveal';

export function applySemanticSelection(view: EditorView, selection: EditorSelection | null, scroll: SemanticSelectionScroll = 'preserve', recordSelectionHistory = true,
  effects: readonly StateEffect<unknown>[] = []): boolean {
  if (!selection || view.state.field(semanticBlockMode, false) === undefined || view.composing) return false;
  // Let the existing table/token selection filters inspect the exact
  // proposed selection before publishing it. Never enter semantic
  // mode with a different selection than the requested block span.
  const tr = view.state.update({
    selection,
    effects: [...effects, setSemanticBlockMode.of(true)],
    userEvent: 'select.semanticBlock',
    annotations: recordSelectionHistory && !view.state.readOnly ? undefined : Transaction.addToHistory.of(false),
    // Standalone CM6 surfaces retain their native scroll owner.
    scrollIntoView: scroll === 'reveal' && !findVerticalScrollOwner(view.dom),
  });
  if (!tr.state.selection.eq(selection) || !inSemanticBlockMode(tr.state)) return false;
  view.dispatch(tr);
  const admitted = inSemanticBlockMode(view.state) && view.state.selection.eq(selection);
  if (admitted && scroll === 'reveal') revealSemanticHead(view);
  return admitted;
}

/** Reveal the actual moving block, not the concealed source caret. */
const semanticRevealKey = {};
function revealSemanticHead(view: EditorView): void {
  const owner = findVerticalScrollOwner(view.dom);
  if (!owner) return;
  const state = view.state;
  const blocks = selectedSemanticBlocks(state);
  const main = state.selection.main;
  const head = blocks?.find(block => main.anchor <= main.head ? block.to === main.to : block.from === main.from);
  if (!head) return;
  const current = () => view.dom.isConnected && view.root.activeElement === view.contentDOM && view.state.doc === state.doc &&
    view.state.selection.eq(state.selection) && inSemanticBlockMode(view.state) &&
    findVerticalScrollOwner(view.dom) === owner;
  view.requestMeasure({
    key:semanticRevealKey,
    read(){
      if(!current())return null;
      const bounds=scrollViewportBounds(owner),block=semanticBlockBounds(view,head);
      if(bounds.bottom<=bounds.top)return null;
      const target={start:view.documentTop+block.top,end:view.documentTop+block.bottom};
      return Math.max(0,Math.min(owner.scrollHeight-owner.clientHeight,
        owner.scrollTop+selectedCellRevealDelta({start:bounds.top,end:bounds.bottom},target)));
    },
    write(top){if(top!==null&&current()&&Math.abs(owner.scrollTop-top)>0.5)owner.scrollTop=top;}
  });
}

/** Dismiss explicit media source editing. Park the internal CM6
 * position without text focus; existing root caret admission repairs
 * it on deliberate re-entry. */
export function dismissMediaSourceEditing(view: EditorView): boolean {
  const before = view.state;
  const source = !before.readOnly && before.facet(EditorView.editable)
    ? revealedMediaSourceAtSelection(before) : null;
  if (!source) return false;
  // Blur may synchronously flush/reconfigure the view. Plan against its
  // live state afterwards, not a transaction from the retired state.
  if (view.root.activeElement === view.contentDOM) view.contentDOM.blur();
  const state = view.state;
  if (state.doc !== before.doc || !state.selection.eq(before.selection) ||
      state.readOnly || !state.facet(EditorView.editable) || view.composing) return true;
  const current = revealedMediaSourceAtSelection(state);
  if (!current || current.from !== source.from || current.to !== source.to) return true;
  view.dispatch({
    effects: [setImageUiState.of({ pos: current.from, to: current.to, state: { ...current.ui, revealed: false } }), setSemanticBlockMode.of(false)],
    selection: EditorSelection.cursor(state.selection.main.head),
    annotations: Transaction.addToHistory.of(false),
    userEvent: 'select.mediaSource.dismiss',
    scrollIntoView: false,
  });
  return true;
}

/** Ordinary Escape intentionally enters block selection. */
export function enterSemanticBlockMode(view: EditorView): boolean {
  const { ranges, main } = view.state.selection;
  return ranges.length === 1 && main.empty &&
    applySemanticSelection(view, semanticBlockSpan(view.state, main.head, main.head), 'preserve');
}

/** Fixed anchor for Shift navigation; ordinary navigation selects the
 * adjacent head unit. Direction reverses when crossing the anchor. */
export function nextSemanticSelection(
  state: EditorState, direction: -1 | 1, extend: boolean,
): EditorSelection | null {
  if (!inSemanticBlockMode(state)) return null;
  const blocks = logicalSemanticBlocks(state);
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
  const blocks = logicalSemanticBlocks(state);
  if (!blocks?.length) return null;
  return semanticBlockSpan(state, blocks[0]!.from, blocks[blocks.length - 1]!.from);
}

/** A caret is valid at an ordinary source edge, including editable
 * revealed media, but not on a replaced media/table occurrence.
 * Query the actual target rather than any widget elsewhere in the note. */
export function safeTextPosition(state: EditorState, position: number): boolean {
  return Number.isInteger(position) && position >= 0 && position <= state.doc.length &&
    !intersectsSemanticFold(state, position, position) &&
    !isStructuralSeparatorAt(state, position) && !tableAtCaret(state, position) &&
    !concealedMediaSources(state, position, position).length;
}

/** Nearest safe source edge for reconciliation/history after a source
 * or visibility change. An unavailable canonical partition must not
 * authorize a hidden caret via guessed source positions. */
export function nearestSemanticTextEdge(state: EditorState, head: number): number | null {
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const blocks = logicalSemanticBlocks(state);
  if (!blocks) return null;
  return [head, ...blocks.flatMap(unit => [unit.from, unit.to]), 0, state.doc.length]
    .filter(position => safeTextPosition(state, position))
    .sort((a, b) => Math.abs(a - head) - Math.abs(b - head) || a - b)[0] ?? null;
}

/** Common exit policy for Enter, Escape, blur and background dismissal.
 * Keep the original direction and immediate adjacent-line preference.
 * Never create a line just to dismiss a selection. */
export function semanticExitPosition(state: EditorState): number | null {
  const main = state.selection.main;
  if (safeTextPosition(state, main.head)) return main.head;
  const before = adjacentNonStructuralLineEdge(state, main.from, -1);
  const after = adjacentNonStructuralLineEdge(state, main.to, 1);
  for (const position of main.anchor <= main.head ? [after, before] : [before, after]) {
    if (position !== null && safeTextPosition(state, position)) return position;
  }
  return null;
}

/** Clear semantic paint and return to a real caret, or park an
 * unfocused position if there is no safe adjacent editable edge. */
export function leaveSemanticBlockMode(view: EditorView, scrollIntoView = false): boolean {
  if (!inSemanticBlockMode(view.state)) return false;
  const position = semanticExitPosition(view.state);
  view.dispatch({
    selection: EditorSelection.cursor(position ?? view.state.selection.main.head),
    effects: setSemanticBlockMode.of(false),
    userEvent: 'select.semanticBlock.exit',
    scrollIntoView: scrollIntoView && position !== null,
  });
  if (position === null && view.hasFocus) view.contentDOM.blur();
  return true;
}

/** One modifier-toggle owner. Null from the range resolver can also mean
 * a protected fold; only explicitly toggling the sole selected unit
 * dismisses the selection. */
export function toggleSemanticSelection(view: EditorView, position: number): boolean {
  const selected = selectedSemanticBlocks(view.state);
  if (!inSemanticBlockMode(view.state) || !selected?.length) return false;
  if (selected.length === 1 && position >= selected[0]!.from && position <= selected[0]!.to) {
    return leaveSemanticBlockMode(view);
  }
  const selection = toggleSemanticBlock(view.state, position);
  if (selection) applySemanticSelection(view, selection, 'preserve');
  return true;
}

/** Shared widget entry point. A widget supplies source provenance, not
 * independent selection state. Modifier gestures use the same resolver
 * as the root selection lane. */
export function selectAtomicBlock(view: EditorView, from: number, to: number,
  gesture?: Pick<MouseEvent, 'metaKey' | 'ctrlKey' | 'shiftKey'>): boolean {
  if (view.state.field(semanticBlockMode, false) === undefined) return false;
  // The root owns this gesture even if it cannot safely resolve a block
  // right now. Never arm a legacy deletion target during composition or
  // while the parser has not established the source's ownership.
  if (view.composing || !ensureSyntaxTree(view.state, view.state.doc.length, 100) ||
      !semanticBlocks(view.state)) return true;
  const block = atomicBlockForSource(view.state, { from, to });
  if (!block) return false; // genuinely noncanonical: existing owner retains its contract
  const active = inSemanticBlockMode(view.state);
  if (active && (gesture?.metaKey || gesture?.ctrlKey) && !gesture.shiftKey) {
    return toggleSemanticSelection(view, block.from);
  }
  const selection = active && gesture?.shiftKey
    ? semanticBlockSpan(view.state, view.state.selection.main.anchor, block.from)
    : semanticBlockSpan(view.state, block.from, block.from);
  if (!selection) return true; // canonical ownership claimed; never bypass a fold guard
  // Publish the actual target before acquiring focus. Re-focusing first
  // synchronizes the previous (potentially offscreen) native selection.
  // Keyboard boundary/navigation commands still request an explicit reveal.
  if (applySemanticSelection(view, selection, gesture ? 'preserve' : 'reveal')) {
    focusEditorIfNeeded(view);
  }
  // A later filter or host admission may reject the proposal. A canonical
  // occurrence still belongs to this owner; don't resurrect legacy state.
  return true;
}

// Compatibility export for existing semantic pointer consumers. The actual
// focus admission policy belongs to the shared editor focus owner.
export { focusEditorIfNeeded as focusSemanticPointerRoot } from '../editorFocus';
