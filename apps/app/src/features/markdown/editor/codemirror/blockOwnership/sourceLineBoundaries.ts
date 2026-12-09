import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { isStandaloneEmbed } from '../embed/embedBlockBoundaries';

/** Stable facts for a parsed text/list unit. Physical lines are CM6
 * document lines, never wrapped visual rows. A boundary number refers
 * to the newline AFTER that physical line. No caret, DOM or spacing
 * tokens participate. The caller must have a complete syntax tree.
 */
export interface SourceLineBoundaries {
  readonly joinedAfter: ReadonlySet<number>;
  readonly standaloneMedia: ReadonlyMap<number, 'Embed' | 'Image'>;
}

/** Paragraph and Task containers describe Markdown grammar, not editor
 * ownership. Their children can carry stronger constraints: explicit
 * hard breaks, multiline inline syntax, or nested structural nodes.
 * Preserve any other spanning child conservatively, including unknown
 * extension nodes, so a block operation cannot cut that construct.
 */
export function sourceLineBoundaries(state: EditorState, owner: SyntaxNode): SourceLineBoundaries {
  const joinedAfter = new Set<number>();
  const standaloneMedia = new Map<number, 'Embed' | 'Image'>();
  const last = state.doc.lineAt(owner.to - 1).number;

  function visit(node: SyntaxNode): void {
    if (node.from >= node.to) return;
    if (node.name === 'Paragraph' || node.name === 'Task') {
      for (let child = node.firstChild; child; child = child.nextSibling) visit(child);
      return;
    }
    const first = state.doc.lineAt(node.from).number;
    const end = state.doc.lineAt(node.to - 1).number;
    if (node.name === 'HardBreak') {
      if (first < last) joinedAfter.add(first);
    }
    for (let n = first; n < end; n++) joinedAfter.add(n);
    if ((node.name === 'Embed' || node.name === 'Image') && isStandaloneEmbed(state, node)) {
      standaloneMedia.set(first, node.name);
    }
  }

  for (let child = owner.firstChild; child; child = child.nextSibling) visit(child);
  return { joinedAfter, standaloneMedia };
}
