import { ensureSyntaxTree } from '@codemirror/language';
import type { ChangeSet, EditorState, Text } from '@codemirror/state';
import { blankRunEnd, blankRunStart, blockIndexAt, requiresStructuralSeparator, sourceBoundaryRoles, structuralSeparatorSide } from './sourceBlockPartition';

/** Source-only planning for a block that needs an independent Markdown
 * paragraph boundary. Never rewrite existing whitespace or insert an
 * artificial blank at a document edge. A whole-block replacement can
 * retain its existing admitted boundaries; the caller still validates
 * the resulting parse. No rendering, selection or transaction policy. */
export function planSeparatedBlockInsertion(source: string, from: number, to: number,
  body: string, preserveBoundaries = false, state?: EditorState) {
  const before = source.slice(0, from);
  const after = source.slice(to);
  let left = preserveBoundaries || !before || /\n[ \t]*\n$/.test(before) ||
    (!before.trim() && before.endsWith('\n')) ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  let right = preserveBoundaries || !after || /^\n[ \t]*\n/.test(after) ||
    (!after.trim() && after.startsWith('\n')) ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  // When a new table is placed beside an existing intentional blank
  // run, do not silently appropriate one of its editable members as
  // the table's structural separator. Source consumers without a
  // canonical state retain their previous insertion contract.
  const roles = state && state.doc.toString() === source ? sourceBoundaryRoles(state) : null;
  if (roles && !preserveBoundaries) {
    const beforeUnits = roles.raw.filter(unit => unit.to < from);
    const afterUnits = roles.raw.filter(unit => unit.from > to);
    const needsExtra = (units: readonly (typeof roles.raw)[number][], reverse: boolean) => {
      let blankCount = 0, reserved = false;
      for (const unit of reverse ? [...units].reverse() : units) {
        if (unit.kind !== 'BlankLine') return blankCount > 0 && !reserved;
        blankCount++;
        reserved ||= roles.structural.has(unit);
      }
      return false; // leading/trailing intentional whitespace stays editable
    };
    if (!left && state!.doc.lineAt(from).from === from && needsExtra(beforeUnits, true)) left = '\n';
    if (!right && state!.doc.lineAt(to).to === to && needsExtra(afterUnits, false)) right = '\n';
  }
  const at = from + left.length;
  const insert = left + body + right;
  return { from, to, at, insert, expected: before + insert + after,
    trailingBoundary: right, suffixStartsWithNewline: after.startsWith('\n') };
}

/** Plan the exceptional Enter where an ordinary newline would be
 * reserved as a structural separator instead of creating an editable
 * line. A compact imported table boundary is left byte-for-byte intact
 * until an explicit edit needs to create a real blank. Also support an
 * explicitly addressed reserved blank during the projection migration.
 * Null delegates to the normal Markdown Enter command.
 */
export function planEditableLineAtStructuralBoundary(state: EditorState, position: number):
  { from: number; insert: string; anchor: number } | null {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  const index = blockIndexAt(roles.raw, position);
  const unit = roles.raw[index];
  if (!unit) return null;
  if (roles.structural.has(unit)) {
    const first = blankRunStart(roles.raw, index);
    const end = blankRunEnd(roles.raw, index);
    const side = structuralSeparatorSide(roles.raw[first - 1]?.kind, roles.raw[end]?.kind, end - first > 1);
    // Insert before a separator owned by the following table, or after
    // one owned by the preceding table. Preserve its exact whitespace.
    if (side === 'before') return { from: unit.from, insert: '\n', anchor: unit.from };
    if (side === 'after') return { from: unit.to, insert: '\n', anchor: unit.to + 1 };
    return null;
  }
  // An existing compact EOF writing line must not disappear visually
  // when Enter creates the first reservable gap.
  if (unit.kind === 'BlankLine' && index === roles.raw.length - 1 &&
      structuralSeparatorSide(roles.raw[index - 1]?.kind, undefined, true) === 'after' &&
      position === unit.to) {
    return { from: position, insert: '\n\n', anchor: position + 2 };
  }
  // Explicit Enter at the start of independent prose after a compact
  // trailing boundary creates an editable blank as well as separation.
  if (unit.kind === 'Paragraph' && position === unit.from &&
      structuralSeparatorSide(roles.raw[index - 1]?.kind, undefined, true) === 'after') {
    return { from: position, insert: '\n\n', anchor: position + 2 };
  }
  // Explicit Enter at the end of root prose or selected media, followed
  // by a compact table without an intervening blank. Two newlines
  // produce one editable blank plus the now-required separator.
  if (position === unit.to && ['Paragraph', 'Embed', 'Image'].includes(unit.kind) &&
      requiresStructuralSeparator(roles.raw[index + 1]?.kind, 'before')) {
    return { from: position, insert: '\n\n', anchor: position + 1 };
  }
  return null;
}

/** Preserve an already editable root line after a boundary owner (currently
 * a table with GFM lazy row continuation). Derive the repair from the OLD
 * source ownership, never the potentially absorbed new parse. Returned
 * coordinates address the proposed source. Null delegates to normal admission.
 */
export function planStructuralExitLineEdit(state: EditorState, changes: ChangeSet, next: Text) {
  let edit: { from: number; to: number; fromB: number; toB: number } | undefined;
  let count = 0;
  changes.iterChanges((from, to, fromB, toB) => {
    count++;
    edit = { from, to, fromB, toB };
  });
  if (count !== 1 || !edit) return null;
  const line = state.doc.lineAt(edit.from);
  if (line.number === 1 || edit.to > line.to) return null;
  const mappedStart = changes.mapPos(line.from, -1);
  const nextLine = next.lineAt(mappedStart);
  const wasBlank = /^[ \t]*$/.test(line.text);
  const nowBlank = /^[ \t]*$/.test(nextLine.text);
  const fills = wasBlank && !nowBlank;
  const clears = !wasBlank && nowBlank && edit.toB <= nextLine.to;
  if (!fills && !clears) return null;
  // Only a proven local blank transition needs a complete old parse.
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return null;

  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  const index = blockIndexAt(roles.raw, line.from);
  const unit = roles.raw[index];
  if (!unit || unit.from !== line.from || unit.to !== line.to ||
      roles.structural.has(unit) || (fills ? unit.kind !== 'BlankLine' : unit.kind !== 'Paragraph')) return null;
  const first = blankRunStart(roles.raw, index);
  const owner = roles.raw[first - 1];
  if (!owner || !requiresStructuralSeparator(owner.kind, 'after')) return null;
  const blanks = roles.raw.slice(first, index);
  const reserved = blanks.find(blank => roles.structural.has(blank));

  if (fills && !reserved) {
    // Preserve ALL earlier editable blanks, even when an EOF run
    // becomes interior. Insert before its first member, or before the
    // target if it immediately follows the boundary owner.
    const at = changes.mapPos(blanks[0]?.from ?? line.from, -1);
    return { owner, change: { from: at, to: at, insert: '\n' } };
  }
  if (clears && reserved && structuralSeparatorSide(owner.kind, undefined, true) === null &&
      /^[ \t\n]*$/.test(next.sliceString(nextLine.to))) {
    // The final content has disappeared. No interior structural boundary
    // remains; remove only the formerly reserved line, leaving the
    // target and every earlier intentional blank editable.
    return { owner, change: {
      from: changes.mapPos(reserved.from, -1),
      to: changes.mapPos(reserved.to + 1, -1),
      insert: '',
    } };
  }
  return null;
}
