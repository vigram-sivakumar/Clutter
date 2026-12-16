import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { ownedListEndLine } from '../block-ownership/sourceLineBoundaries';
import { isQuoteNodeName } from '@core/vault/ingest/grammar/quoteNodes';

/**
 * The Markdown block a paste lands in, when that block changes what the pasted content may become:
 * `code` (a fenced or indented code block — content is literal), `list` (a list item — a top-level block would
 * break it) or `quote` (a blockquote — a block would lose its `>`). Innermost wins; null is ordinary text.
 */
export type PasteContext = 'code' | 'list' | 'quote';

const CONTEXT_BY_NODE: Readonly<Record<string, PasteContext>> = {
  FencedCode: 'code',
  CodeBlock: 'code',
  ListItem: 'list',
};

export function pasteContextAt(state: EditorState, pos: number): PasteContext | null {
  // A whole-block selection is a top-level replacement target, not an
  // insertion inside the selected code/list/quote.
  if (inSemanticBlockMode(state)) return null;
  const line = state.doc.lineAt(pos);
  // At the start of a physical line, resolve towards its own content.
  // Else retain the established left bias at an editable trailing edge.
  const bias = pos === line.from && line.length > 0 ? 1 : -1;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, bias); node; node = node.parent) {
    if (isQuoteNodeName(node.name)) return 'quote';
    const context = CONTEXT_BY_NODE[node.name];
    if (!context) continue;
    // Parser ancestry is an upper bound, not visual list ownership.
    // A detached suffix uses ordinary prose admission even if a later
    // paragraph is indented. Actual protected structural content retains
    // its existing context.
    if (context === 'list' && line.number > ownedListEndLine(state, node)) continue;
    return context;
  }
  return null;
}
