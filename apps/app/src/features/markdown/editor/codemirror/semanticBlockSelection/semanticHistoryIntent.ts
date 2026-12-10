import { ensureSyntaxTree } from '@codemirror/language';
import { StateEffect, type EditorSelection, type EditorState, type Transaction } from '@codemirror/state';
import { selectedSemanticBlocks } from './semanticBlockRanges';

export interface SemanticHistoryMember {
  readonly from: number;
  readonly to: number;
  readonly kind: string;
  readonly source: string;
}
export interface SemanticHistoryTransition {
  readonly before: EditorSelection | null;
  readonly after: EditorSelection | null;
  /** Produced only by the final native-history inversion owner. Command
   * effects may assert ranges but cannot supply replay authority. */
  readonly beforeProof?: readonly SemanticHistoryMember[];
  readonly afterProof?: readonly SemanticHistoryMember[];
  /** A rebase invalidated the coordinates, but not the root's ownership. */
  readonly beforeInvalidated?: boolean;
  readonly afterInvalidated?: boolean;
}

/** The two sides refer to different document revisions. A general
 * ChangeDesc cannot prove a correct mapping of both of them. Discard
 * coordinates and proofs on nonempty rebases, retaining only which side
 * lost semantic intent. This prevents a competing selection owner from
 * interpreting the history event as its own. Native history owns undo/redo. */
export const semanticSelectionTransition = StateEffect.define<SemanticHistoryTransition>({
  map: (value, changes) => changes.empty ? value : {
    before: null, after: null,
    beforeInvalidated: !!value.before || value.beforeInvalidated === true,
    afterInvalidated: !!value.after || value.afterInvalidated === true,
  },
});

export function isSemanticHistoryReplay(tr: Transaction): boolean {
  return (tr.isUserEvent('undo') || tr.isUserEvent('redo')) &&
    tr.effects.some(effect => effect.is(semanticSelectionTransition));
}

/** The one proof contract for history capture, state admission and fallback
 * re-admission. Compare canonical members against the restored source,
 * not a coincidentally whole-looking native selection. */
export function semanticHistoryProof(state: EditorState, selection: EditorSelection | null): readonly SemanticHistoryMember[] | undefined {
  if (!selection || !ensureSyntaxTree(state, state.doc.length, 100)) return undefined;
  return selectedSemanticBlocks(state, selection)?.map(unit => ({
    ...unit, source: state.sliceDoc(unit.from, unit.to),
  }));
}

export function matchesSemanticHistoryProof(state: EditorState, selection: EditorSelection,
  expected: readonly SemanticHistoryMember[] | undefined): boolean {
  if (!expected?.length || selection.ranges.some(range => range.from < 0 || range.to > state.doc.length)) return false;
  const actual = semanticHistoryProof(state, selection);
  return !!actual && actual.length === expected.length &&
    actual.every((unit, i) => unit.from === expected[i]!.from && unit.to === expected[i]!.to &&
      unit.kind === expected[i]!.kind && unit.source === expected[i]!.source);
}

/** Native replay already carries a selection. If it is exactly the proven
 * semantic destination, admit it in the same state transition. Otherwise
 * the existing view reconciliation owner may restore the exact ranges. */
export function admitsNativeSemanticReplay(tr: Transaction): boolean {
  const record = tr.effects.find(effect => effect.is(semanticSelectionTransition));
  if (!record?.is(semanticSelectionTransition)) return false;
  const { after, afterProof, afterInvalidated } = record.value;
  return !afterInvalidated && !!after && tr.newSelection.eq(after) &&
    matchesSemanticHistoryProof(tr.state, after, afterProof);
}
