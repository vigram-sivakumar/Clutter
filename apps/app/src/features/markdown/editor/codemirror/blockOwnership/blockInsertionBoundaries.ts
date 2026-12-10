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
