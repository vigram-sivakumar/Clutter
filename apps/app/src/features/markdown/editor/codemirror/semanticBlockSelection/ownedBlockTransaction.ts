import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { Transaction, type ChangeSpec, type EditorState, type StateEffect } from '@codemirror/state';
import { sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { inSemanticBlockMode } from './semanticBlockMode';
import { semanticSelectionTransition } from './semanticBlockHistory';
import { intersectsSemanticFold, selectedSemanticBlocks } from './semanticBlockRanges';
import {
  blockOwnsMutationSource, ownedBlockMutation, selectionAfterOwnedBlockMutation,
  type OwnedBlockSource, type OwnedBlockScope, type OwnedBlockTargetPolicy,
} from './ownedBlockMutation';

export interface OwnedBlockEditRequest {
  /** Exact snapshot captured or re-resolved by the command owner. */
  readonly before: OwnedBlockSource;
  readonly scope: OwnedBlockScope;
  readonly targetPolicy: OwnedBlockTargetPolicy;
  readonly kind?: string;
  readonly transition?: 'embed-to-wikilink';
  readonly changes: ChangeSpec;
  readonly effects?: readonly StateEffect<unknown>[];
  readonly userEvent: string;
  /** Optional stronger model-specific round-trip expectation. */
  readonly expectedDocument?: string;
}

/** One producer-facing entry for in-place edits during semantic selection.
 * It never dispatches, moves focus, scrolls, or silently falls back to an
 * unvalidated edit. Domain-specific serializers remain with their owners.
 * A null result means refuse/no-op. The caller must still use host admission.
 */
export function createOwnedBlockMutationTransaction(state: EditorState, request: OwnedBlockEditRequest): Transaction | null {
  if (state.readOnly || !inSemanticBlockMode(state) ||
      !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const roles = sourceBoundaryRoles(state);
  const selected = selectedSemanticBlocks(state);
  const target = roles?.editable.find(unit => (request.kind === undefined || unit.kind === request.kind) &&
    blockOwnsMutationSource(state, unit, request.before, request.scope));
  if (!selected || !target ||
      (request.targetPolicy !== 'preserve-other-selection' && !selected.includes(target)) ||
      intersectsSemanticFold(state, target.from, target.to)) return null;
  const changes = state.changes(request.changes);
  if (changes.empty) return null;
  let outside = false;
  changes.iterChangedRanges((from, to) => {
    if (from < request.before.from || to > request.before.to) outside = true;
  });
  if (outside) return null;
  const expected = changes.apply(state.doc);
  if (expected.eq(state.doc) ||
      (request.expectedDocument !== undefined && expected.toString() !== request.expectedDocument)) return null;
  const from = changes.mapPos(request.before.from, -1);
  const to = changes.mapPos(request.before.to, 1);
  const intent = ownedBlockMutation.of({
    kind: target.kind, scope: request.scope, targetPolicy: request.targetPolicy,
    ...(request.transition ? { transition: request.transition } : {}),
    before: request.before, after: { from, to, source: expected.sliceString(from, to) },
  });
  const tr = state.update({
    changes, effects: request.effects, userEvent: request.userEvent,
    annotations: [intent, isolateHistory.of('full')], scrollIntoView: false,
  });
  // Inspect the final transaction after every existing normalizer and
  // selection sanitizer; a valid intermediate result is not sufficient.
  if (!tr.newDoc.eq(expected) || tr.annotation(ownedBlockMutation) !== intent.value ||
      tr.annotation(Transaction.userEvent) !== request.userEvent ||
      tr.annotation(Transaction.addToHistory) === false ||
      tr.annotation(isolateHistory) !== 'full' || tr.scrollIntoView ||
      request.effects?.some(effect => !tr.effects.includes(effect)) ||
      !inSemanticBlockMode(tr.state)) return null;
  const selection = selectionAfterOwnedBlockMutation(tr);
  const transition = tr.effects.find(effect => effect.is(semanticSelectionTransition));
  if (!selection || !tr.newSelection.eq(selection) || !transition?.is(semanticSelectionTransition) ||
      !transition.value.before?.eq(state.selection) || !transition.value.after?.eq(selection)) return null;
  return tr;
}
