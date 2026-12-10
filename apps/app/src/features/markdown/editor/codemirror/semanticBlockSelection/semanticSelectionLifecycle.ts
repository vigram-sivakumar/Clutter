import { ensureSyntaxTree } from '@codemirror/language';
import { StateEffect, Transaction, type Transaction as EditorTransaction } from '@codemirror/state';
import { selectedSemanticBlocks } from './semanticBlockRanges';

/** Intent only; native EditorSelection is the sole range store.
 * Keep the established effect identity/shape for existing producers and
 * native history replay. All state transitions are resolved below. */
export const setSemanticBlockMode = StateEffect.define<boolean>();

export type SelectionLifecycleDecision = 'inactive' | 'enter' | 'preserve' | 'remap' | 'reconcile' | 'exit';

/** Resolve explicit intent before implicit transaction characteristics.
 * A remap is permitted only after the existing admission owner has
 * proved the source/selection; this function is NOT mutation admission.
 * Unmigrated document edits conservatively invalidate intent rather
 * than guess identity from a coincidentally canonical mapped range.
 */
export function selectionLifecycleDecision(active: boolean, tr: EditorTransaction): SelectionLifecycleDecision {
  // Native history can carry legacy boolean effects and bypass filters.
  // A replayed source edit never enters semantic mode from that flag;
  // the exact, source-proven paired history owner re-admits it afterward.
  if (tr.docChanged && (tr.isUserEvent('undo') || tr.isUserEvent('redo'))) return 'exit';
  let explicit: boolean | undefined;
  for (const effect of tr.effects) {
    if (effect.is(setSemanticBlockMode)) explicit = effect.value;
  }
  if (explicit === false) return 'exit';
  if (explicit === true) return !active ? 'enter' : tr.docChanged ? 'remap' : 'preserve';
  if (!active) return 'inactive';
  if (tr.docChanged) return 'reconcile';
  if (tr.selection !== undefined) {
    // A passive, untagged reassertion of an unchanged nonempty range is
    // not a caret-placement gesture. BlankLine selection is deliberately
    // excluded: identical zero-width positions can mean different intent.
    if (tr.annotation(Transaction.userEvent) === undefined &&
        tr.newSelection.eq(tr.startState.selection) &&
        tr.newSelection.ranges.every(range => !range.empty)) return 'preserve';
    return 'exit';
  }
  return 'preserve';
}

/** State field reducer. Canonical membership is still the final gate
 * for entry, remapping, effects-only updates and folding. */
export function resolveSelectionLifecycle(active: boolean, tr: EditorTransaction): boolean {
  const decision = selectionLifecycleDecision(active, tr);
  if (decision === 'inactive' || decision === 'exit' || decision === 'reconcile') return false;
  return !!ensureSyntaxTree(tr.state, tr.newDoc.length, 100) &&
    selectedSemanticBlocks(tr.state) !== null;
}

export type UnclaimedMutationPolicy = 'refuse' | 'legacy-reconcile';

/** Called ONLY after the explicit semantic operation, clipboard,
 * creation and block-owned admission paths have had their opportunity.
 * Compatibility during migration: ordinary input/deletion is refused;
 * untagged legacy commands and sync retain current behaviour until
 * their producer has a validated lifecycle contract. No generic
 * preservation based solely on an event label or mapped range.
 */
export function unclaimedMutationPolicy(tr: EditorTransaction): UnclaimedMutationPolicy {
  return tr.isUserEvent('input') || tr.isUserEvent('delete') ? 'refuse' : 'legacy-reconcile';
}
