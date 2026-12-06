import { SnapshotNoteBody } from './SnapshotNoteBody';
import type { NotePreviewBodyProps } from './notePreviewPresentation';

/** Desktop composition: only source identity, body presence and presentation
 * reach the raster consumer. Browser-only resolvers are not used here. */
export function NotePreviewBody({ pageId, markdown, coverUrl, coverPositionAbove, className, inset }: NotePreviewBodyProps) {
  return <SnapshotNoteBody pageId={pageId} markdown={markdown} coverUrl={coverUrl}
    coverPositionAbove={coverPositionAbove} className={className} inset={inset} />;
}
