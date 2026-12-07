import type { SyntaxNode, Tree } from '@lezer/common';
import type { SourceRange } from './getTagOccurrenceRanges';

/** The authoritative containing cell for a source occurrence, not a split on pipes.
 * Header and body cells are independent contexts; delimiter rows are not cells. */
export function tableCellForRange(tree: Tree | undefined, range: SourceRange): SyntaxNode | undefined {
  if (!tree || range.to <= range.from || range.from < 0 || range.to > tree.length) return undefined;
  let node: SyntaxNode | null = tree.resolveInner(range.from, 1);
  for (; node; node = node.parent) {
    if (node.name === 'TableCell' && range.from >= node.from && range.to <= node.to &&
        (node.parent?.name === 'TableHeader' || node.parent?.name === 'TableRow') &&
        node.parent.parent?.name === 'Table') return node;
  }
  return undefined;
}
