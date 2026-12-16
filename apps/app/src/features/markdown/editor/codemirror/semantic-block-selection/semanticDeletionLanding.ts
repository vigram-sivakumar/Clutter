import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, Transaction, type ChangeSet, type EditorState } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { isDividerNode } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { blockIndexAt, isAtomicSourceBlockKind, openTerminalFenceFrom, sourceBoundaryRoles, sourceScopeAt } from '../block-ownership/sourceBlockPartition';
import { safeTextPosition } from './semanticBlockMode';
import { planTerminalEditableLine } from '../block-ownership/terminalEditableLine';

/** Post-deletion entry is root text, not a deliberate nested/code entry.
 * Unlike general caret dismissal, even revealed atomic source is excluded.
 * Only the existing explicit boundary-blank edit can retain an engaged
 * divider's native source position. Ordinary deletion landing cannot. */
export function isSafeDeletionCaret(state: EditorState, position: number,
  retainDividerSource = false): boolean {
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return false;
  const roles = sourceBoundaryRoles(state);
  if (!roles || !safeTextPosition(state, position)) return false;
  if (!state.doc.length) return position === 0;
  const openFence = openTerminalFenceFrom(state);
  if (openFence !== null && position >= openFence) return false;
  const root = roles.raw[blockIndexAt(roles.raw, position)];
  if (!root || roles.structural.has(root)) return false;
  const unit = root.kind === 'ListItem' ? sourceScopeAt(state, position)?.range ?? root : root;
  return !isAtomicSourceBlockKind(unit.kind) && (retainDividerSource || !isDividerNode(unit.kind));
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

/** Direct removal owners already prove their exact source and cleanup
 * span. Keep that contract, adding only the shared EOF affordance.
 * Retain an unrelated native text range; collapsed root entry must land
 * on an actual editable line. No second document or history write. */
export function planDirectRootRemoval(state: EditorState, changes: ChangeSet): Transaction | null {
  if (state.readOnly || changes.empty) return null;
  const mapped = state.selection.map(changes);
  const collapsed = mapped.ranges.length === 1 && mapped.main.empty;
  const landing = collapsed ? planSemanticDeletionLanding(state, changes, mapped.main.head) : null;
  const terminal = collapsed ? null : planTerminalEditableLine(state, changes);
  if (collapsed ? !landing : !terminal) return null;
  const final = landing?.changes ?? terminal!.changes;
  const selection = landing ? EditorSelection.cursor(landing.caret) : mapped;
  const tr = state.update({ changes: final, selection,
    annotations: isolateHistory.of('full'), scrollIntoView: false });
  if (!tr.docChanged || !tr.newDoc.eq(final.apply(state.doc)) ||
      tr.annotation(Transaction.addToHistory) === false ||
      tr.annotation(isolateHistory) !== 'full' ||
      (collapsed && (!tr.newSelection.main.empty ||
        !isSafeDeletionCaret(tr.state, tr.newSelection.main.head)))) return null;
  return tr;
}
