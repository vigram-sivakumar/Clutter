import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { type ChangeSet, type EditorState } from '@codemirror/state';
import { blockIndexAt, sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { safeTextPosition, setSemanticBlockMode } from './semanticBlockMode';

const rootAtomicKinds = new Set(['Embed', 'Image', 'Table', 'FencedCode']);

/** A newline after an unclosed fence is code, not an editable root line.
 * Never complete or modify an unselected fence as a side effect of deletion. */
function openTerminalFenceFrom(state: EditorState): number | null {
  const last = syntaxTree(state).topNode.lastChild;
  return last?.name === 'FencedCode' && last.getChildren('CodeMark').length < 2
    ? last.from : null;
}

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
  return !!unit && !rootAtomicKinds.has(unit.kind) && !roles.structural.has(unit);
}

/** Plan source and caret together, before the command's ordinary filtered
 * transaction. The final owner still checks the actual filtered partition,
 * every surviving unit and the admitted caret. No dispatch or new history. */
export function planSemanticDeletionLanding(state: EditorState, changes: ChangeSet, preferred: number): {
  readonly changes: ChangeSet;
  readonly caret: number;
  readonly addedTrailingLine: boolean;
} | null {
  const preview = (edit: ChangeSet) => state.update({
    changes: edit, effects: setSemanticBlockMode.of(false), filter: false,
  }).state;
  let next = preview(changes);
  if (!ensureSyntaxTree(next, next.doc.length, 100)) return null;
  let roles = sourceBoundaryRoles(next);
  if (!roles) return null;

  let addedTrailingLine = false;
  const last = roles.raw[roles.raw.length - 1];
  if (last && rootAtomicKinds.has(last.kind) && openTerminalFenceFrom(next) === null) {
    const repair = next.changes({ from: next.doc.length, insert: '\n' });
    const composed = changes.compose(repair);
    const repaired = preview(composed);
    if (!ensureSyntaxTree(repaired, repaired.doc.length, 100)) return null;
    const checked = sourceBoundaryRoles(repaired);
    const trailing = checked?.raw[checked.raw.length - 1];
    // Verify that the new line really sits outside the last atomic unit,
    // rather than extending a fence/table or reinterpreting existing text.
    if (!checked || !trailing || trailing.kind !== 'BlankLine' ||
        trailing.from !== repaired.doc.length || checked.structural.has(trailing) ||
        checked.raw.length !== roles.raw.length + 1 ||
        roles.raw.some((unit, index) => {
          const after = checked.raw[index];
          return !after || after.kind !== unit.kind || after.from !== unit.from || after.to !== unit.to;
        })) return null;
    changes = composed;
    next = repaired;
    roles = checked;
    addedTrailingLine = true;
  }

  const candidates = [preferred, ...roles.editable.flatMap(unit => [unit.from, unit.to]), 0, next.doc.length];
  const caret = candidates.filter(position => isSafeDeletionCaret(next, position))
    .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred) || b - a)[0];
  return caret === undefined ? null : { changes, caret, addedTrailingLine };
}
