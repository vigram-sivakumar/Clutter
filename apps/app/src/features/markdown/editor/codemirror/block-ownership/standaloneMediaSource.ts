import type { EditorState } from '@codemirror/state';

/** A block widget may replace an Embed or Image only when it owns the physical source
 * line. Horizontal whitespace at either edge is not another inline object.
 * This is a presentation/admission rule, not a second Markdown grammar. */
export function isStandaloneEmbed(state: EditorState, node: { readonly from: number; readonly to: number }): boolean {
  const line = state.doc.lineAt(node.from);
  return node.to <= line.to &&
    /^[ \t]*$/.test(state.sliceDoc(line.from, node.from)) &&
    /^[ \t]*$/.test(state.sliceDoc(node.to, line.to));
}

