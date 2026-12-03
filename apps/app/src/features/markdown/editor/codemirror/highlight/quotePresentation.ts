import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

/**
 * A standalone bare standard marker is valid CommonMark but not yet a
 * completed editing affordance. Match the list presentation gate without
 * changing the shared parser or the meaning of an imported quote.
 *
 * Existing bare continuation lines and nested marker chains keep their
 * established presentation. Read-only projections render Markdown as-is.
 */
export function isPendingStandaloneQuoteMarker(state: EditorState, quote: SyntaxNode): boolean {
  if (state.readOnly || quote.name !== 'Blockquote' ||
      state.sliceDoc(quote.from, quote.to) !== '>') return false;
  const line = state.doc.lineAt(quote.from);
  if (quote.to !== line.to || line.text.trimStart() !== '>') return false;
  for (let parent = quote.parent; parent; parent = parent.parent) {
    if (parent.name === 'Blockquote' || parent.name === 'ClutterQuote') return false;
  }
  return true;
}
