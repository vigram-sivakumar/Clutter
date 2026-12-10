import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { ChangeSet, EditorState } from '@codemirror/state';
import { sourceBoundaryRoles, type SemanticBlockRange } from './sourceBlockPartition';

const atomicKinds = new Set(['Embed', 'Image', 'Table', 'FencedCode']);

export function isTerminalAtomicKind(kind: string): boolean {
  return atomicKinds.has(kind);
}

/** A newline inside an unfinished fence is code, not a root text line.
 * Never close a user's fence just to make an editable destination. */
export function openTerminalFenceFrom(state: EditorState): number | null {
  const last = syntaxTree(state).topNode.lastChild;
  return last?.name === 'FencedCode' && last.getChildren('CodeMark').length < 2
    ? last.from : null;
}

/** The sole blank after a terminal atom is an editing affordance, not a
 * table separator. Additional user blanks remain independent members.
 * Whitespace-only lines also count; do not strip their original bytes. */
export function requiredTerminalEditableLine(state: EditorState): SemanticBlockRange | null {
  const roles = sourceBoundaryRoles(state);
  if (!roles || roles.raw.length < 2) return null;
  const last = roles.raw[roles.raw.length - 1]!;
  const previous = roles.raw[roles.raw.length - 2]!;
  return last.kind === 'BlankLine' && !roles.structural.has(last) &&
    isTerminalAtomicKind(previous.kind) && openTerminalFenceFrom(state) === null ? last : null;
}

/** Moving the sole EOF affordance into the interior and immediately
 * recreating it would manufacture a new blank on every repeated move.
 * Refuse that swap; never silently drop or relocate an intentional blank. */
export function displacesRequiredTerminalLine(state: EditorState, desired: readonly SemanticBlockRange[]): boolean {
  const required = requiredTerminalEditableLine(state);
  const last = desired[desired.length - 1];
  return !!required && !!last && isTerminalAtomicKind(last.kind) &&
    desired.includes(required);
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
  if (!last || !isTerminalAtomicKind(last.kind) || openTerminalFenceFrom(next) !== null) {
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
  if (!last || !isTerminalAtomicKind(last.kind)) return undefined;
  let touches = false;
  changes.iterChangedRanges((from, to) => {
    if (from >= last.from && to <= last.to) touches = true;
  });
  return touches ? planTerminalEditableLine(state, changes) : undefined;
}
