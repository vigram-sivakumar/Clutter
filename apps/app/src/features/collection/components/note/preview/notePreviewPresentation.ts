import type { NotePreviewResolvers } from '../notePreviewResolvers';

/** Shared viewport inputs, independent of either rendering implementation. */
export interface NotePreviewPresentation {
  coverUrl?: string | null;
  coverPositionAbove?: number;
  className?: string;
  inset?: string;
}

/** Shared build-entry contract; resolvers are used by the browser harness only. */
export interface NotePreviewBodyProps extends NotePreviewPresentation {
  pageId: string;
  markdown?: string;
  resolvers?: NotePreviewResolvers;
}
