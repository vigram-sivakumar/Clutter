import type { SystemIcon } from '@shared/icon';
import { CardTitleSection } from '@features/collection/components/card/CardTitleSection';
import { CollectionCard } from '@features/collection/components/card/CollectionCard';
import { NOTE_CARD_ASPECT_RATIO, noteCardContent } from '../toNoteCardProps';
import { resolveNoteCoverUrl, type NotePreviewResolvers } from '../notePreviewResolvers';
import '../../collectionTokens.css';
import './NotePreviewCard.css';

export interface NotePreviewCardProps {
  /** Resolved source-note identity; null is an unresolved link. Never use the display label as a cache key. */
  pageId: string | null;
  title: string;
  emoji?: string;
  iconImage?: string;
  icon?: SystemIcon;
  /** The note's body Markdown. Blank (or absent) shows the empty-note state — also what a WikiLink to a page that doesn't exist previews as. */
  markdown?: string;
  /** The persisted cover reference; resolved through `resolvers.resolveCoverImage`. */
  cover?: string | null;
  coverHidden?: boolean;
  coverPositionAbove?: number;
  /** Show the shared title section above the cover and body. Off by default. */
  showHeader?: boolean;
  resolvers?: NotePreviewResolvers;
}

/**
 * Floating note preview surface. Its body borrows the same Space service as
 * collection cards on desktop. Cover and title stay separate from raster
 * identity; only the non-native browser harness retains the existing canvas. This component does not own hover activation or editor interaction.
 * Empty/unresolved targets retain the existing "Empty note" presentation.
 */
export function NotePreviewCard({
  pageId,
  title,
  emoji,
  iconImage,
  icon = 'note',
  markdown = '',
  cover,
  coverHidden,
  coverPositionAbove,
  showHeader = false,
  resolvers,
}: NotePreviewCardProps) {
  return (
    <CollectionCard className="note-preview-card" aspectRatio={NOTE_CARD_ASPECT_RATIO}
      header={showHeader ? <CardTitleSection title={title} icon={icon} emoji={emoji} iconImage={iconImage} /> : undefined}>
      {noteCardContent({
        pageId, markdown, coverPositionAbove, resolvers,
        coverUrl: resolveNoteCoverUrl(cover ?? undefined, coverHidden, resolvers),
        emptyBody: <div className="note-preview-card__empty">Empty note</div>,
      })}
    </CollectionCard>
  );
}
