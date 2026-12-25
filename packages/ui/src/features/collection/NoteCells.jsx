import React from 'react';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { IdentityImageContext } from '../../components/icon/IdentityImageContext';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';
import { useMediaUrl } from '../../components/image-picker/mediaUrl';
import { unsplashInitialDisplayUrl } from '../../components/image-picker/unsplashImageUrls';
import { TableThumbnail } from '../../components/table/Table.jsx';

// What a note shows in a folder's table or list, whichever layout draws it: its icon and its cover thumbnail.

/** The note's emoji or image icon (the note icon when it has none). */
export function NoteLeading({ note }) {
  const icon = note.role === 'template' ? 'template' : 'note';
  const image = useResourceIconSource(note.icon, { kind: 'page-icon', pageId: note.pageId });
  if (note.icon?.type !== 'image') return <AppIcon icon={icon} noteId={note.pageId} emoji={note.icon?.emoji} />;
  return (
    <IdentityImageContext.Provider value={() => image}>
      <AppIcon icon={icon} noteId={note.pageId} iconImage={note.icon.hash ?? note.icon.src} />
    </IdentityImageContext.Provider>
  );
}

/** A note's cover as a loadable address: an Unsplash cover uses the small size of the photo (the saved address is the very
 * large cover size), a link uses its address, an uploaded image resolves through the shared media URL owner. */
function useNoteCoverSrc(pageId, cover) {
  const stored = useMediaUrl(cover.provider === 'asset'
    ? { kind: 'page-attachment', pageId, attachmentId: cover.attachmentId, hash: cover.hash } : null);
  return cover.provider === 'asset' ? stored
    : cover.provider === 'unsplash' ? unsplashInitialDisplayUrl(cover.src, 'thumb') : cover.src;
}

/** The cover thumbnail. */
export function NoteCover({ pageId, cover, title }) {
  return <TableThumbnail src={useNoteCoverSrc(pageId, cover)} label={`Cover image for ${title}`} />;
}

/** The cover as a banner: the picture cropped to fill the width of its box (the card gives it a fixed height). A picture that
 * fails to load leaves the empty box rather than a broken image. */
export function NoteCoverBanner({ pageId, cover, title }) {
  const src = useNoteCoverSrc(pageId, cover);
  const [failed, setFailed] = React.useState(null);
  return (
    <span className="note-cover-banner">
      {src && failed !== src && <img src={src} alt={`Cover image for ${title}`} loading="lazy" draggable={false} onError={() => setFailed(src)} />}
    </span>
  );
}
