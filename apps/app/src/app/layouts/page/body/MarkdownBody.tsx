import { useRef, type ReactNode } from 'react';
import { PageBody } from './Page.Body';
import { WikiLinkHoverPreview, type ResolveWikiLinkPreview } from './WikiLinkHoverPreview';

export interface MarkdownBodyProps {
  children: ReactNode;
  resolveWikiLinkPreview?: ResolveWikiLinkPreview;
  previewPageId?: string;
}

export function MarkdownBody({ children, resolveWikiLinkPreview, previewPageId }: MarkdownBodyProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  return (
    <PageBody ref={bodyRef} className="markdown__editor">
      {children}
      {/* The editor sibling already uses the raw page id as its key. Give
          this independent lifetime its own namespace, even when gated off. */}
      {resolveWikiLinkPreview && <WikiLinkHoverPreview key={`wikilink-hover:${previewPageId ?? ''}`} bodyRef={bodyRef} resolvePreview={resolveWikiLinkPreview} />}
    </PageBody>
  );
}
