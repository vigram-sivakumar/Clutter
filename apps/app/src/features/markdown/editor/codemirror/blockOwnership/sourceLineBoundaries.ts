import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { isStandaloneEmbed } from './standaloneMediaSource';
import { lastOwnedListLine } from '../list/listLineOwnership';
import { parsedHardBreakLine } from './parsedHardBreak';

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
    // List containers may themselves include lazily parsed, detached
    // prose. Descend to actual protected syntax instead of marking the
    // entire nested list's parser extent as an indivisible join.
    if (node.name === 'Paragraph' || node.name === 'Task' || node.name === 'ListItem' ||
        isListContainerNode(node.name)) {
      for (let child = node.firstChild; child; child = child.nextSibling) visit(child);
      return;
    }
    const first = state.doc.lineAt(node.from).number;
    const end = state.doc.lineAt(node.to - 1).number;
    const hardBreak = parsedHardBreakLine(state, node);
    if (hardBreak !== null && hardBreak < last) joinedAfter.add(hardBreak);
    for (let n = first; n < end; n++) joinedAfter.add(n);
    if ((node.name === 'Embed' || node.name === 'Image') && isStandaloneEmbed(state, node)) {
      standaloneMedia.set(first, node.name);
    }
  }

  for (let child = owner.firstChild; child; child = child.nextSibling) visit(child);
  return { joinedAfter, standaloneMedia };
}

// Spacing queries this endpoint for multiple physical lines of the
// same item. Cache by published tree and immutable source, never caret
// or view state. Nested items retain their own exact source keys.
const listEndpointCache = new WeakMap<ReturnType<typeof syntaxTree>, {
  doc: EditorState['doc']; endpoints: Map<string, number>;
}>();

/** Shared structural endpoint for selection, editing and spacing.
 * The parsed item bounds the scan; never cut a protected construct.
 * A detached line before later genuine descendants remains in the
 * conservative owned prefix rather than creating a disjoint parent. */
export function ownedListEndLine(state: EditorState, item: SyntaxNode,
  facts?: SourceLineBoundaries): number {
  const tree = syntaxTree(state);
  let cached = listEndpointCache.get(tree);
  if (!cached || cached.doc !== state.doc) {
    cached = { doc: state.doc, endpoints: new Map() };
    listEndpointCache.set(tree, cached);
  }
  const key = item.from + ':' + item.to;
  const previous = cached.endpoints.get(key);
  if (previous !== undefined) return previous;
  const last = state.doc.lineAt(item.to - 1).number;
  const boundaries = facts ?? sourceLineBoundaries(state, item);
  let owned = lastOwnedListLine(state, item);
  while (owned < last && boundaries.joinedAfter.has(owned)) owned++;
  cached.endpoints.set(key, owned);
  return owned;
}
