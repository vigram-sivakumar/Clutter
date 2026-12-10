import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { Transaction, type ChangeSpec, type EditorState, type StateEffect } from '@codemirror/state';
import { sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { planTerminalEditableLine } from '../blockOwnership/terminalEditableLine';
import { inSemanticBlockMode } from './semanticBlockMode';
import { semanticSelectionTransition } from './semanticBlockHistory';
import { intersectsSemanticFold, selectedSemanticBlocks } from './semanticBlockRanges';
import {
  blockOwnsMutationSource, ownedBlockMutation, ownedMutationTerminalBase, selectionAfterOwnedBlockMutation,
  type OwnedBlockSource, type OwnedBlockScope, type OwnedBlockTargetPolicy,
} from './ownedBlockMutation';

export interface OwnedBlockEditTarget {
  /** Exact snapshot captured or re-resolved by the command owner. */
  readonly before: OwnedBlockSource;
  readonly scope: OwnedBlockScope;
  readonly targetPolicy: OwnedBlockTargetPolicy;
  readonly kind?: string;
  readonly transition?: 'embed-to-wikilink';
}
export interface OwnedBlockEditRequest extends OwnedBlockEditTarget {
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
  return createOwnedBlockBatchTransaction(state, { ...request, targets: [request] });
}

export interface OwnedBlockBatchRequest {
  readonly targets: readonly OwnedBlockEditTarget[];
  readonly changes: ChangeSpec;
  readonly effects?: readonly StateEffect<unknown>[];
  readonly userEvent: string;
  readonly expectedDocument?: string;
}

/** One atomic history step for independent canonical owners. */
export function createOwnedBlockBatchTransaction(state: EditorState, request: OwnedBlockBatchRequest): Transaction | null {
  if (!request.targets.length || state.readOnly || !inSemanticBlockMode(state) ||
      !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const roles = sourceBoundaryRoles(state);
  const selected = selectedSemanticBlocks(state);
  if (!roles || !selected) return null;
  const changes = state.changes(request.changes);
  if (changes.empty) return null;
  let outside = false;
  changes.iterChangedRanges((from, to) => {
    if (!request.targets.some(target => from >= target.before.from && to <= target.before.to)) outside = true;
  });
  if (outside) return null;
  const expected = changes.apply(state.doc);
  if (expected.eq(state.doc) ||
      (request.expectedDocument !== undefined && expected.toString() !== request.expectedDocument)) return null;
  const intents: import('./ownedBlockMutation').OwnedBlockMutationIntent[] = [];
  const seen = new Set<number>();
  for (const candidate of request.targets) {
    const target = roles.editable.find(unit => (candidate.kind === undefined || unit.kind === candidate.kind) &&
      blockOwnsMutationSource(state, unit, candidate.before, candidate.scope));
    if (!target || seen.has(target.from) ||
        (candidate.targetPolicy !== 'preserve-other-selection' && !selected.includes(target)) ||
        intersectsSemanticFold(state, target.from, target.to)) return null;
    seen.add(target.from);
    const from = changes.mapPos(candidate.before.from, -1);
    const to = changes.mapPos(candidate.before.to, 1);
    intents.push({
      kind: target.kind, scope: candidate.scope, targetPolicy: candidate.targetPolicy,
      ...(candidate.transition ? { transition: candidate.transition } : {}),
      before: candidate.before, after: { from, to, source: expected.sliceString(from, to) },
    });
  }
  const intent = ownedBlockMutation.of(intents);
  // Only repair a terminal atom when its own domain edit touches it.
  // Unrelated formatting must not rewrite an imported legacy ending.
  const last = roles.raw[roles.raw.length - 1];
  const touchesTerminal = last !== undefined && intents.some(member =>
    member.before.from >= last.from && member.before.to <= last.to);
  const terminal = touchesTerminal ? planTerminalEditableLine(state, changes) : undefined;
  if (terminal === null) return null;
  const finalChanges = terminal?.changes ?? changes;
  const finalExpected = terminal?.preview.doc ?? expected;
  const tr = state.update({
    changes: finalChanges, effects: request.effects, userEvent: request.userEvent,
    annotations: [intent, isolateHistory.of('full'),
      ...(terminal?.addedTrailingLine ? [ownedMutationTerminalBase.of(changes)] : [])], scrollIntoView: false,
  });
  // Inspect the final transaction after every existing normalizer and
  // selection sanitizer; a valid intermediate result is not sufficient.
  if (!tr.newDoc.eq(finalExpected) || tr.annotation(ownedBlockMutation) !== intent.value ||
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

/** Resolve actual selected owners touched by a command's own change set.
 * No new edit outside selection, no atomic or structural/blank ownership. */
export function createSelectedTextBlockTransaction(state: EditorState, changes: ChangeSpec,
  userEvent: string, allowedKinds: readonly string[]): Transaction | null {
  const selected = selectedSemanticBlocks(state);
  if (!selected) return null;
  const changeSet = state.changes(changes);
  const targets = new Set<(typeof selected)[number]>();
  let invalid = false;
  changeSet.iterChangedRanges((from, to) => {
    const target = selected.find(unit => from >= unit.from && to <= unit.to && allowedKinds.includes(unit.kind));
    if (!target) invalid = true;
    else targets.add(target);
  });
  if (invalid || !targets.size) return null;
  return createOwnedBlockBatchTransaction(state, {
    changes: changeSet, userEvent,
    targets: [...targets].map(unit => ({
      kind: unit.kind, scope: 'canonical', targetPolicy: 'selected-only',
      before: { from: unit.from, to: unit.to, source: state.sliceDoc(unit.from, unit.to) },
    })),
  });
}
