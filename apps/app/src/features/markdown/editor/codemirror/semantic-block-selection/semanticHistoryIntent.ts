import { ensureSyntaxTree, foldedRanges } from '@codemirror/language';
import type { FoldRange } from '../fold/foldSemantics';
import { Annotation, StateEffect, type EditorSelection, type EditorState, type Transaction } from '@codemirror/state';
import { selectedSemanticBlocks, type SelectionProjection } from './semanticBlockRanges';
import { sourceAncestorMarkers, type SourceAncestorMarker } from '../block-ownership/sourceBlockPartition';

/** Transient assertion from an existing structural admission owner
 * after proving a composed deletion and its mapped root caret. The
 * final inversion owner alone captures a safe landing for replay;
 * this annotation holds no position, revision or independent history.
 * Keep the original native userEvent rather than trying to replace its
 * first annotation in a sequential filter spec. */
export const explicitRootCaretLanding = Annotation.define<true>();

export interface SemanticHistoryMember {
  readonly from: number;
  readonly to: number;
  readonly kind: string;
  readonly source: string;
  /** Only nested members need the exact enclosing marker evidence.
   * Root records retain the existing shape and replay semantics. */
  readonly ancestors?: readonly SourceAncestorMarker[];
  /** Evidence of the actual native folds whose opening belongs to this
   * selected member. Never used to create a fold on replay. */
  readonly folds?: readonly FoldRange[];
}
export interface SemanticHistoryTransition {
  readonly before: EditorSelection | null;
  readonly after: EditorSelection | null;
  /** Produced only by the final native-history inversion owner. Command
   * effects may assert ranges but cannot supply replay authority. */
  readonly beforeProof?: readonly SemanticHistoryMember[];
  readonly afterProof?: readonly SemanticHistoryMember[];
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
 * not a coincidentally whole-looking native selection. When whole folds
 * are admitted, require the same actual collapse coverage at replay;
 * a missing/changed fold invalidates intent, never triggers restoration.
 * No separate fold history, effect or persisted presentation snapshot. */
export function semanticHistoryProof(state: EditorState, selection: EditorSelection | null,
  projection: SelectionProjection = 'hierarchical', wholeFolds = true): readonly SemanticHistoryMember[] | undefined {
  if (!selection || !ensureSyntaxTree(state, state.doc.length, 100)) return undefined;
  const members = selectedSemanticBlocks(state, selection, projection, wholeFolds);
  if (!members) return undefined;
  const proof: SemanticHistoryMember[] = [];
  for (const unit of members) {
    const ancestors = projection === 'hierarchical' ? sourceAncestorMarkers(state, unit) : [];
    if (!ancestors) return undefined;
    const folds: FoldRange[] = [];
    // Membership was already proved above. Read native presentation
    // only at the opening's owning selected member, including a nested
    // fold inside an independently selected containing subtree.
    if (wholeFolds) {
      foldedRanges(state).between(unit.from, Math.min(state.doc.length, unit.to + 1), (from, to) => {
        const opening = state.doc.lineAt(from).from;
        if (unit.from <= opening && opening < unit.to) folds.push({ from, to });
      });
      folds.sort((a, b) => a.from - b.from || a.to - b.to);
    }
    proof.push({ ...unit, source: state.sliceDoc(unit.from, unit.to),
      ...(ancestors.length ? { ancestors } : {}), ...(folds.length ? { folds } : {}) });
  }
  return proof;
}

export function matchesSemanticHistoryProof(state: EditorState, selection: EditorSelection,
  expected: readonly SemanticHistoryMember[] | undefined, projection: SelectionProjection = 'hierarchical',
  wholeFolds = true): boolean {
  if (!expected?.length || selection.ranges.some(range => range.from < 0 || range.to > state.doc.length)) return false;
  const actual = semanticHistoryProof(state, selection, projection, wholeFolds);
  return !!actual && actual.length === expected.length &&
    actual.every((unit, i) => {
      const member = expected[i]!;
      const ancestors = unit.ancestors ?? [], recorded = member.ancestors ?? [];
      const folds = unit.folds ?? [], recordedFolds = member.folds ?? [];
      return folds.length === recordedFolds.length && folds.every((fold, j) =>
        fold.from === recordedFolds[j]!.from && fold.to === recordedFolds[j]!.to) &&
        unit.from === member.from && unit.to === member.to &&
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
  | { readonly kind: 'semantic'; readonly selection: EditorSelection };

export function semanticReplayIntent(tr: Transaction,
  projection: SelectionProjection = 'hierarchical', wholeFolds = true): SemanticReplayIntent {
  const records = tr.effects.filter(effect => effect.is(semanticSelectionTransition));
  if (!records.length) return { kind: 'unrecorded' };
  if (records.length !== 1) return { kind: 'invalid' };
  const record = records[0]!;
  if (!record.is(semanticSelectionTransition)) return { kind: 'invalid' };
  const { after, afterProof, afterInvalidated, afterRootCaret } = record.value;
  if (afterInvalidated) return { kind: 'invalid' };
  if (!after) return afterProof === undefined
    ? afterRootCaret === undefined ? { kind: 'native' } : { kind: 'native', rootCaret: afterRootCaret }
    : { kind: 'invalid' };
  return matchesSemanticHistoryProof(tr.state, after, afterProof, projection, wholeFolds)
    ? { kind: 'semantic', selection: after } : { kind: 'invalid' };
}

/** Native replay already carries a selection. If it is exactly the proven
 * semantic destination, admit it in the same state transition. Otherwise
 * the existing view reconciliation owner may restore the exact ranges. */
export function admitsNativeSemanticReplay(tr: Transaction,
  projection: SelectionProjection = 'hierarchical', wholeFolds = true): boolean {
  const intent = semanticReplayIntent(tr, projection, wholeFolds);
  return intent.kind === 'semantic' && tr.newSelection.eq(intent.selection);
}
