import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

type VisibleView = Pick<EditorView, 'state' | 'visibleRanges'>;
type StructuralKind = 'FencedCode' | 'ListItem' | 'TaskCompletionMetadata';
type StructuralNodes = Readonly<Record<StructuralKind, readonly SyntaxNode[]>>;
interface VisibleSnapshot {
  readonly tree: ReturnType<typeof syntaxTree>;
  readonly doc: EditorState['doc'];
  readonly ranges: readonly { from: number; to: number }[];
  readonly nodes: StructuralNodes;
}

const snapshots = new WeakMap<VisibleView, VisibleSnapshot>();

/**
 * Shared, viewport-bounded structural reads for independent fence, list
 * and task projections. The immutable published tree remains authoritative.
 * Cache only these explicitly requested node kinds, once per view, tree,
 * document and visible-range geometry. No widget, selection, DOM or
 * resolver state is retained. Copy the range coordinates so a changed
 * viewport cannot mutate the cache key.
 */
export function visibleStructuralNodes(view: VisibleView): StructuralNodes {
  const tree = syntaxTree(view.state);
  const doc = view.state.doc;
  const ranges = view.visibleRanges;
  const previous = snapshots.get(view);
  if (previous?.tree === tree && previous.doc === doc &&
      previous.ranges.length === ranges.length &&
      previous.ranges.every((range, i) => range.from === ranges[i]!.from && range.to === ranges[i]!.to)) {
    return previous.nodes;
  }

  const nodes: Record<StructuralKind, SyntaxNode[]> = {
    FencedCode: [], ListItem: [], TaskCompletionMetadata: [],
  };
  const seen = new Set<string>();
  for (const { from, to } of ranges) {
    tree.iterate({ from, to, enter(node) {
      if (node.name !== 'FencedCode' && node.name !== 'ListItem' &&
          node.name !== 'TaskCompletionMetadata') return;
      // Folded/disjoint visible ranges can visit the same enclosing node.
      const key = `${node.name}:${node.from}:${node.to}`;
      if (seen.has(key)) return;
      seen.add(key);
      nodes[node.name].push(node.node);
    } });
  }
  snapshots.set(view, { tree, doc, ranges: ranges.map(({ from, to }) => ({ from, to })), nodes });
  return nodes;
}
