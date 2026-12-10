import { StateEffect, type EditorSelection, type Transaction } from '@codemirror/state';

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
