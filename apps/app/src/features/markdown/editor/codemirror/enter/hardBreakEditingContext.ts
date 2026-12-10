import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { parsedHardBreakEndingLine } from '../blockOwnership/parsedHardBreak';
import { isQuoteNodeName, quotePrefixOf, quoteIndentPrefixEnd } from '@core/vault/ingest/grammar/quoteNodes';

/** The hidden backslash ending `lineTo`'s line, or null when the line does not end in a backslash hard break. */
export function hardBreakBackslashEndingLine(
  state: EditorState,
  lineFrom: number,
  lineTo: number
): { readonly from: number; readonly to: number } | null {
  if (lineTo <= lineFrom || state.doc.sliceString(lineTo - 1, lineTo) !== '\\') {
    return null;
  }

  const parsed = parsedHardBreakEndingLine(state, state.doc.lineAt(lineTo));
  return parsed?.from === lineTo - 1 || isPendingBreak(state, lineFrom, lineTo)
    ? { from: lineTo - 1, to: lineTo }
    : null;
}

/** Quote owner at a physical line's end, including an empty marked continuation. */
function quoteOwnerAtLineEnd(state: EditorState, lineTo: number): SyntaxNode | null {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(lineTo, -1); node; node = node.parent) {
    if (isQuoteNodeName(node.name)) return node;
  }
  return null;
}

/**
 * An explicit backslash followed by an empty continuation: the new line is still empty, and a hard
 * break at the end of a block is not one yet to the parser (the backslash would be literal text), so the
 * tree has no `HardBreak`. The break is already the user's intent while the caret is on that new line,
 * so the backslash is hidden then — and only then: leave the line empty and the backslash is shown again,
 * because it really is a literal one.
 */
export function isPendingBreak(state: EditorState, lineFrom: number, lineTo: number): boolean {
  const { selection, doc } = state;
  const line = doc.lineAt(lineTo);
  if (line.number >= doc.lines || selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }

  const next = doc.line(line.number + 1);
  if (selection.main.head < next.from || selection.main.head > next.to ||
      quoteIndentPrefixEnd(next.text) !== next.text.length) {
    return false;
  }

  // A marker-only line in a different quote is not this paragraph's pending
  // continuation. Use the same parsed quote ownership for either syntax;
  // do not conceal a literal backslash across a real block boundary.
  if (quotePrefixOf(next.text).tokens.length > 0) {
    const previousQuote = quoteOwnerAtLineEnd(state, lineTo);
    const nextQuote = quoteOwnerAtLineEnd(state, next.to);
    if (!previousQuote || !nextQuote || previousQuote.name !== nextQuote.name ||
        previousQuote.from !== nextQuote.from || previousQuote.to !== nextQuote.to) {
      return false;
    }
  }

  // An odd run of backslashes ends the line (an even run is escaped, literal text), inside paragraph or task text.
  const trailing = /\\*$/.exec(doc.sliceString(lineFrom, lineTo))?.[0].length ?? 0;
  if (trailing % 2 === 0) {
    return false;
  }
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(lineTo, -1);
    node;
    node = node.parent
  ) {
    if (node.name === 'Paragraph' || node.name === 'Task') {
      return true;
    }
  }
  return false;
}

/**
 * The number of the line whose trailing backslash is a pending break right now (see {@link isPendingBreak}),
 * or null. Selection-dependent, unlike the document-derived spacing around it, so a spacing field that
 * uses it must also recompute when this changes.
 */
export function pendingBreakLineNumber(state: EditorState): number | null {
  const caretLine = state.doc.lineAt(state.selection.main.head);
  if (caretLine.number <= 1) {
    return null;
  }
  const prev = state.doc.line(caretLine.number - 1);
  return isPendingBreak(state, prev.from, prev.to) ? prev.number : null;
}

