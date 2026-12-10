import { ensureSyntaxTree } from '@codemirror/language';
import { type ChangeSet, type EditorState } from '@codemirror/state';
import { blockIndexAt, sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { safeTextPosition } from './semanticBlockMode';
import { isTerminalAtomicKind, openTerminalFenceFrom, planTerminalEditableLine } from '../blockOwnership/terminalEditableLine';

/** Post-deletion entry is root text, not a deliberate nested/code entry.
 * Unlike general caret dismissal, even revealed atomic source is excluded. */
export function isSafeDeletionCaret(state: EditorState, position: number): boolean {
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return false;
  const roles = sourceBoundaryRoles(state);
  if (!roles || !safeTextPosition(state, position)) return false;
  if (!state.doc.length) return position === 0;
  const openFence = openTerminalFenceFrom(state);
  if (openFence !== null && position >= openFence) return false;
  const unit = roles.raw[blockIndexAt(roles.raw, position)];
  return !!unit && !isTerminalAtomicKind(unit.kind) && !roles.structural.has(unit);
}

/** Plan source and caret together, before the command's ordinary filtered
 * transaction. The final owner still checks the actual filtered partition,
 * every surviving unit and the admitted caret. No dispatch or new history. */
export function planSemanticDeletionLanding(state: EditorState, changes: ChangeSet, preferred: number): {
  readonly changes: ChangeSet;
  readonly caret: number;
  readonly addedTrailingLine: boolean;
} | null {
  const terminal = planTerminalEditableLine(state, changes);
  if (!terminal) return null;
  const { preview: next, addedTrailingLine } = terminal;
  changes = terminal.changes;
  const roles = sourceBoundaryRoles(next);
  if (!roles) return null;

  const candidates = [preferred, ...roles.editable.flatMap(unit => [unit.from, unit.to]), 0, next.doc.length];
  const caret = candidates.sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred) || b - a)
    .find(position => isSafeDeletionCaret(next, position));
  return caret === undefined ? null : { changes, caret, addedTrailingLine };
}
