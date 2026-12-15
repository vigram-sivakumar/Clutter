import { ensureSyntaxTree } from '@codemirror/language';
import { StateEffect, Transaction, type Transaction as EditorTransaction } from '@codemirror/state';
import { selectedSemanticBlocks, selectionForGesture, type SelectionProjection, type SemanticGesture } from './semanticBlockRanges';
import { admitsNativeSemanticReplay, semanticSelectionTransition } from './semanticHistoryIntent';

/** Intent only; native EditorSelection is the sole range store.
 * Boolean producers retain their established contract. The existing
 * mode may additionally retain a proven logical gesture when native
 * ancestor closure masks its endpoints; no independent state field. */
export type SemanticModeIntent = boolean | SemanticGesture;
export const setSemanticBlockMode = StateEffect.define<SemanticModeIntent>();

export type SelectionLifecycleDecision = 'inactive' | 'enter' | 'preserve' | 'remap' | 'reconcile' | 'exit';

/** Resolve explicit intent before implicit transaction characteristics.
 * A remap is permitted only after the existing admission owner has
 * proved the source/selection; this function is NOT mutation admission.
 * Unmigrated document edits conservatively invalidate intent rather
 * than guess identity from a coincidentally canonical mapped range.
 */
export function selectionLifecycleDecision(active: boolean, tr: EditorTransaction,
  projection: SelectionProjection = 'root'): SelectionLifecycleDecision {
  // Native history bypasses filters. Only the exact paired source proof
  // can admit semantic intent during replay; legacy boolean effects and
  // whole-looking native ranges are not authority. A mismatched native
  // range may be restored later by the existing history reconciliation.
  if (tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
    return admitsNativeSemanticReplay(tr, projection) ? (active ? 'remap' : 'enter') : 'exit';
  }
  let explicit: boolean | undefined;
  for (const effect of tr.effects) {
    if (effect.is(setSemanticBlockMode)) explicit = effect.value !== false;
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
export function resolveSelectionLifecycle(active: SemanticModeIntent, tr: EditorTransaction,
  projection: SelectionProjection = 'root'): SemanticModeIntent {
  const decision = selectionLifecycleDecision(active !== false, tr, projection);
  if (decision === 'inactive' || decision === 'exit' || decision === 'reconcile' ||
      !ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
      !selectedSemanticBlocks(tr.state, tr.newSelection, projection)) return false;
  if (tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
    // The decision already validated the single record and exact
    // native selection. Read its optional proven logical endpoints.
    const record = tr.effects.find(effect => effect.is(semanticSelectionTransition));
    return record?.is(semanticSelectionTransition) ? record.value.afterGesture ?? true : false;
  }
  let explicit: SemanticModeIntent | undefined;
  for (const effect of tr.effects) if (effect.is(setSemanticBlockMode)) explicit = effect.value;
  if (typeof explicit === 'object') {
    return projection === 'hierarchical' &&
      selectionForGesture(tr.state, explicit, projection)?.eq(tr.newSelection) ? explicit : false;
  }
  // A new explicit selection supersedes the old gesture. A source
  // mutation without a producer-proven new gesture also resets it:
  // never blindly map a hit to a different occurrence. Native range
  // selection remains admitted by the existing document command.
  if (explicit === true || tr.docChanged || typeof active !== 'object') return true;
  return projection === 'hierarchical' &&
    selectionForGesture(tr.state, active, projection)?.eq(tr.newSelection) ? active : true;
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
