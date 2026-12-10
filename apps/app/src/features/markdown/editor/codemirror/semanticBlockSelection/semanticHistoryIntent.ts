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
}

/** The two sides refer to different document revisions. A general
 * ChangeDesc cannot prove a correct mapping of both of them. Discard
 * semantic replay on nonempty rebases instead of guessing an occurrence.
 * Native document history remains intact and continues to own undo/redo. */
export const semanticSelectionTransition = StateEffect.define<SemanticHistoryTransition>({
  map: (value, changes) => changes.empty ? value : undefined,
});

export function isSemanticHistoryReplay(tr: Transaction): boolean {
  return (tr.isUserEvent('undo') || tr.isUserEvent('redo')) &&
    tr.effects.some(effect => effect.is(semanticSelectionTransition));
}
