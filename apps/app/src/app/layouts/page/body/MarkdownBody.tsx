import { useRef, type ReactNode } from 'react';
import { PageBody } from './Page.Body';
import { WikiLinkHoverPreview, type ResolveWikiLinkPreview } from './WikiLinkHoverPreview';

export interface MarkdownBodyProps {
  children: ReactNode;
  resolveWikiLinkPreview?: ResolveWikiLinkPreview;
}

export function MarkdownBody({ children, resolveWikiLinkPreview }: MarkdownBodyProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  return (
    <PageBody ref={bodyRef} className="markdown__editor">
      {children}
      {resolveWikiLinkPreview && <WikiLinkHoverPreview bodyRef={bodyRef} resolvePreview={resolveWikiLinkPreview} />}
    </PageBody>
  );
}
