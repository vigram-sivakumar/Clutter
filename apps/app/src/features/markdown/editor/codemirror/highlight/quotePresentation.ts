import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { isQuoteNodeName } from '@core/vault/ingest/grammar/quoteNodes';

/**
 * Visual activation, not grammar: a standalone bare standard quote opener
 * is pending until its separator arrives, just like a bare list marker.
 * Keep CommonMark's parsed node and commands intact. A bare marker inside
 * a multi-line quote is a legitimate paragraph boundary, and established
 * nonempty CommonMark quotes (including compact/nested markers) are intact.
 */
export function isPresentedQuoteNode(state: EditorState, node: SyntaxNode): boolean {
  if (!isQuoteNodeName(node.name)) return false;
  if (node.name !== 'Blockquote') return true;

  const mark = node.firstChild;
  if (mark?.name !== 'QuoteMark' || mark.from !== node.from) return true;

  const line = state.doc.lineAt(mark.from);
  return !(mark.to === line.to && node.to <= line.to &&
    state.sliceDoc(mark.from, mark.to) === '>');
}

/** The same syntax-tree owner for line, content, and neighbour presentation. */
export function presentedQuoteAt(state: EditorState, pos: number): SyntaxNode | null {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
    node; node = node.parent) {
    if (isPresentedQuoteNode(state, node)) return node;
  }
  return null;
}
