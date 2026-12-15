import { ensureSyntaxTree } from '@codemirror/language';
import { StateEffect, type EditorSelection, type EditorState, type Transaction } from '@codemirror/state';
import { selectedSemanticBlocks, selectionForGesture, type SelectionProjection, type SemanticGesture } from './semanticBlockRanges';
import { sourceAncestorMarkers, type SourceAncestorMarker } from '../blockOwnership/sourceBlockPartition';

export interface SemanticHistoryMember {
  readonly from: number;
  readonly to: number;
  readonly kind: string;
  readonly source: string;
  /** Only nested members need the exact enclosing marker evidence.
   * Root records retain the existing shape and replay semantics. */
  readonly ancestors?: readonly SourceAncestorMarker[];
}
export interface SemanticHistoryTransition {
  readonly before: EditorSelection | null;
  readonly after: EditorSelection | null;
  /** Produced only by the final native-history inversion owner. Command
   * effects may assert ranges but cannot supply replay authority. */
  readonly beforeProof?: readonly SemanticHistoryMember[];
  readonly afterProof?: readonly SemanticHistoryMember[];
  /** The existing native history effect carries only proven logical
   * gesture endpoints in the corresponding source revision. */
  readonly beforeGesture?: SemanticGesture;
  readonly afterGesture?: SemanticGesture;
  /** Validated final caret of an explicit root command, in the
   * corresponding revision. CM6 derives the opposite history selection
   * by mapping the original range(s), which need not collapse to this
   * destination. A nonempty rebase discards the caret with the proofs. */
  readonly beforeRootCaret?: number;
  readonly afterRootCaret?: number;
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
export function semanticHistoryProof(state: EditorState, selection: EditorSelection | null,
  projection: SelectionProjection = 'root'): readonly SemanticHistoryMember[] | undefined {
  if (!selection || !ensureSyntaxTree(state, state.doc.length, 100)) return undefined;
  const members = selectedSemanticBlocks(state, selection, projection);
  if (!members) return undefined;
  const proof: SemanticHistoryMember[] = [];
  for (const unit of members) {
    const ancestors = projection === 'hierarchical' ? sourceAncestorMarkers(state, unit) : [];
    if (!ancestors) return undefined;
    proof.push({ ...unit, source: state.sliceDoc(unit.from, unit.to),
      ...(ancestors.length ? { ancestors } : {}) });
  }
  return proof;
}

export function matchesSemanticHistoryProof(state: EditorState, selection: EditorSelection,
  expected: readonly SemanticHistoryMember[] | undefined, projection: SelectionProjection = 'root'): boolean {
  if (!expected?.length || selection.ranges.some(range => range.from < 0 || range.to > state.doc.length)) return false;
  const actual = semanticHistoryProof(state, selection, projection);
  return !!actual && actual.length === expected.length &&
    actual.every((unit, i) => {
      const member = expected[i]!;
      const ancestors = unit.ancestors ?? [], recorded = member.ancestors ?? [];
      return unit.from === member.from && unit.to === member.to &&
        unit.kind === member.kind && unit.source === member.source &&
        ancestors.length === recorded.length && ancestors.every((marker, j) => {
          const parent = recorded[j]!;
          return marker.from === parent.from && marker.to === parent.to &&
            marker.kind === parent.kind && marker.source === parent.source;
        });
    });
}

/** One replay classification for state admission and post-update
 * restoration. A missing proof for a semantic side is not native
 * intent. Duplicate records are ambiguous, never replay authority. */
export type SemanticReplayIntent =
  | { readonly kind: 'unrecorded' }
  | { readonly kind: 'native'; readonly rootCaret?: number }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'semantic'; readonly selection: EditorSelection; readonly gesture?: SemanticGesture };

export function semanticReplayIntent(tr: Transaction,
  projection: SelectionProjection = 'root'): SemanticReplayIntent {
  const records = tr.effects.filter(effect => effect.is(semanticSelectionTransition));
  if (!records.length) return { kind: 'unrecorded' };
  if (records.length !== 1) return { kind: 'invalid' };
  const record = records[0]!;
  if (!record.is(semanticSelectionTransition)) return { kind: 'invalid' };
  const { after, afterProof, afterInvalidated, afterRootCaret, afterGesture } = record.value;
  if (afterInvalidated) return { kind: 'invalid' };
  if (!after) return afterProof === undefined && afterGesture === undefined
    ? afterRootCaret === undefined ? { kind: 'native' } : { kind: 'native', rootCaret: afterRootCaret }
    : { kind: 'invalid' };
  if (!matchesSemanticHistoryProof(tr.state, after, afterProof, projection) ||
      (afterGesture && (projection !== 'hierarchical' ||
        !selectionForGesture(tr.state, afterGesture, projection)?.eq(after)))) return { kind: 'invalid' };
  return { kind: 'semantic', selection: after, ...(afterGesture ? { gesture: afterGesture } : {}) };
}

/** Native replay already carries a selection. If it is exactly the proven
 * semantic destination, admit it in the same state transition. Otherwise
 * the existing view reconciliation owner may restore the exact ranges. */
export function admitsNativeSemanticReplay(tr: Transaction,
  projection: SelectionProjection = 'root'): boolean {
  const intent = semanticReplayIntent(tr, projection);
  return intent.kind === 'semantic' && tr.newSelection.eq(intent.selection);
}
