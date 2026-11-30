import type { ReactNode } from 'react';
import { renderRichMarkdownSpans, type RichMarkdownResolvers } from './renderRichMarkdownSpans';
import { tokenizeCompactMarkdown } from './tokenizeCompactMarkdown';

/** Transitional compact adapter: rich span rendering belongs to the rich
 * preview owner. M3d replaces this adapter with a pure string projection. */
export type CompactMarkdownResolvers = RichMarkdownResolvers;

export function renderCompactMarkdown(text: string, resolvers: CompactMarkdownResolvers = {}): ReactNode {
  const spans = tokenizeCompactMarkdown(text, resolvers.onOpenLink ? { includeLinkDestination: true } : undefined);
  return <span className="compact-markdown">{renderRichMarkdownSpans(spans, resolvers)}</span>;
}
