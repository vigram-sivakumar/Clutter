import type { EditorState } from '@codemirror/state';
import { blockIndexAt, sourceBoundaryRoles, structuralSeparatorSide } from './sourceBlockPartition';

/** Source-only planning for a block that needs an independent Markdown
 * paragraph boundary. Never rewrite existing whitespace or insert an
 * artificial blank at a document edge. A whole-block replacement can
 * retain its existing admitted boundaries; the caller still validates
 * the resulting parse. No rendering, selection or transaction policy. */
export function planSeparatedBlockInsertion(source: string, from: number, to: number,
  body: string, preserveBoundaries = false) {
  const before = source.slice(0, from);
  const after = source.slice(to);
  const left = preserveBoundaries || !before || /\n[ \t]*\n$/.test(before) ||
    (!before.trim() && before.endsWith('\n')) ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const right = preserveBoundaries || !after || /^\n[ \t]*\n/.test(after) ||
    (!after.trim() && after.startsWith('\n')) ? '' : after.startsWith('\n') ? '\n' : '\n\n';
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
export function planEditableLineAtTableBoundary(state: EditorState, position: number):
  { from: number; insert: string; anchor: number } | null {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  const index = blockIndexAt(roles.raw, position);
  const unit = roles.raw[index];
  if (!unit) return null;
  if (roles.structural.has(unit)) {
    let first = index, last = index;
    while (first > 0 && roles.raw[first - 1]!.kind === 'BlankLine') first--;
    while (last + 1 < roles.raw.length && roles.raw[last + 1]!.kind === 'BlankLine') last++;
    const side = structuralSeparatorSide(roles.raw[first - 1]?.kind, roles.raw[last + 1]?.kind);
    // Insert before a separator owned by the following table, or after
    // one owned by the preceding table. Preserve its exact whitespace.
    if (side === 'before') return { from: unit.from, insert: '\n', anchor: unit.from };
    if (side === 'after') return { from: unit.to, insert: '\n', anchor: unit.to + 1 };
    return null;
  }
  // Explicit Enter at the end of root prose or selected media, followed
  // by a compact table without an intervening blank. Two newlines
  // produce one editable blank plus the now-required separator.
  if (position === unit.to && ['Paragraph', 'Embed', 'Image'].includes(unit.kind) &&
      roles.raw[index + 1]?.kind === 'Table') {
    return { from: position, insert: '\n\n', anchor: position + 1 };
  }
  return null;
}
