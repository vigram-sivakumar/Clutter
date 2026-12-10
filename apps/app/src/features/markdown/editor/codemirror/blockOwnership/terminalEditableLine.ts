import { ensureSyntaxTree } from '@codemirror/language';
import type { ChangeSet, EditorState } from '@codemirror/state';
import { sourceBoundaryRoles, requiresTerminalEditableLine, openTerminalFenceFrom, type SemanticBlockRange } from './sourceBlockPartition';

/** The partition is the sole authority for the reserved writing line. */
export function requiredTerminalEditableLine(state: EditorState): SemanticBlockRange | null {
  return sourceBoundaryRoles(state)?.terminal ?? null;
}

/** The writing affordance is not an ordinary movable neighbour. Keep
 * it at the end of a content reorder, even when extra blanks exist. */
export function displacesRequiredTerminalLine(state: EditorState, desired: readonly SemanticBlockRange[]): boolean {
  const required = requiredTerminalEditableLine(state);
  return !!required && desired.includes(required) && desired[desired.length - 1] !== required;
}

/** Source-only planner for explicit user mutations. The caller supplies
 * an unfiltered preview of its candidate edit and still owns final
 * transaction admission, exact member/selection checks and history.
 * No dispatch, global filter, source rewrite on open, or second writer. */
export function planTerminalEditableLine(state: EditorState, changes: ChangeSet): {
  readonly changes: ChangeSet;
  readonly preview: EditorState;
  readonly addedTrailingLine: boolean;
} | null {
  const preview = (edit: ChangeSet) => state.update({ changes: edit, filter: false }).state;
  const next = preview(changes);
  if (!ensureSyntaxTree(next, next.doc.length, 100)) return null;
  const roles = sourceBoundaryRoles(next);
  if (!roles) return null;
  const last = roles.raw[roles.raw.length - 1];
  if (!last || !requiresTerminalEditableLine(last.kind) || openTerminalFenceFrom(next) !== null) {
    return { changes, preview: next, addedTrailingLine: false };
  }
  const composed = changes.compose(next.changes({ from: next.doc.length, insert: '\n' }));
  const repaired = preview(composed);
  if (!ensureSyntaxTree(repaired, repaired.doc.length, 100)) return null;
  const checked = sourceBoundaryRoles(repaired);
  const trailing = checked?.raw[checked.raw.length - 1];
  if (!checked || !trailing || trailing.kind !== 'BlankLine' ||
      trailing.from !== repaired.doc.length || checked.structural.has(trailing) ||
      checked.raw.length !== roles.raw.length + 1 ||
      roles.raw.some((unit, index) => {
        const after = checked.raw[index];
        return !after || after.kind !== unit.kind || after.from !== unit.from || after.to !== unit.to;
      })) return null;
  return { changes: composed, preview: repaired, addedTrailingLine: true };
}

/** Legacy files acquire the missing line when an explicit in-place
 * mutation touches their terminal atomic owner, not on open, passive
 * presentation, unrelated text formatting or a no-op. Undefined is
 * outside this migration; null is a refused source repair. */
export function planTerminalOwnerEdit(state: EditorState, changes: ChangeSet) {
  if (state.readOnly || changes.empty || !ensureSyntaxTree(state, state.doc.length, 100)) return undefined;
  const roles = sourceBoundaryRoles(state);
  const last = roles?.raw[roles.raw.length - 1];
  if (!last || !requiresTerminalEditableLine(last.kind)) return undefined;
  let touches = false;
  changes.iterChangedRanges((from, to) => {
    if (from >= last.from && to <= last.to) touches = true;
  });
  return touches ? planTerminalEditableLine(state, changes) : undefined;
}

/** Decide whether an ordinary edit creates, changes or exposes the
 * terminal atom, rather than merely shifting an untouched legacy EOF.
 * Both positions and source bytes must agree to call it untouched.
 * If the old partition is unavailable, only a direct destination touch
 * is evidence; never normalize an unrelated legacy note on a guess. */
export function affectsTerminalOwner(old: EditorState, next: EditorState, changes: ChangeSet): boolean {
  if (!ensureSyntaxTree(next, next.doc.length, 100)) return false;
  const roles = sourceBoundaryRoles(next);
  const terminal = roles?.raw[roles.raw.length - 1];
  if (!terminal || !requiresTerminalEditableLine(terminal.kind)) return false;
  const before = ensureSyntaxTree(old, old.doc.length, 100) ? sourceBoundaryRoles(old) : null;
  const previous = before?.raw[before.raw.length - 1];
  if (previous && previous.kind === terminal.kind &&
      changes.mapPos(previous.from, 1) === terminal.from &&
      changes.mapPos(previous.to, -1) === terminal.to &&
      old.sliceDoc(previous.from, previous.to) === next.sliceDoc(terminal.from, terminal.to)) {
    return false;
  }
  if (before) return true;
  let touches = false;
  changes.iterChangedRanges((_from, _to, from, to) => {
    if (from <= terminal.to && to >= terminal.from) touches = true;
  });
  return touches;
}
