import { syntaxTree } from '@codemirror/language';
import type { EditorState, Line } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { getLeadingWhitespaceWidthPx } from '../../../../../design-system/markdownIndent';
import { listIndentWidthPx, listLineIndentSource, type ListIndentSource } from '../list/listLineDecoration';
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

/** Paint one bar at the outer presented quote's opening column, not one
 * bar per marker or a different offset for each lazy continuation.
 * The source fact is safe to retain in a measured separator widget;
 * pixel resolution uses the same mounted list/indent metrics as text. */
export type QuoteBarIndent = Readonly<{ leading: string; list: ListIndentSource | null }>;

export function quoteBarOwner(state: EditorState, line: Line): SyntaxNode | null {
  let owner = presentedQuoteAt(state, line.from + line.text.length - line.text.trimStart().length);
  if (!owner) return null;
  for (let node = owner.parent; node; node = node.parent) {
    if (isPresentedQuoteNode(state, node)) owner = node;
  }
  return owner;
}

export function sameQuoteBarOwner(a: SyntaxNode | null, b: SyntaxNode | null): boolean {
  return !!a && !!b && a.name === b.name && a.from === b.from && a.to === b.to;
}

export function quoteBarIndent(state: EditorState, owner: SyntaxNode): QuoteBarIndent {
  const line = state.doc.lineAt(owner.from);
  return { leading: /^[ \t]*/.exec(line.text)![0], list: listLineIndentSource(state, line)?.source ?? null };
}

export function quoteBarOffsetPx(view: EditorView, indent: QuoteBarIndent): number {
  return indent.list ? listIndentWidthPx(view, indent.list) : getLeadingWhitespaceWidthPx(indent.leading);
}
