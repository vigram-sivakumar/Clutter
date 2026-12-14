import type { ReactNode } from 'react';
import { showsDescriptionSnippet } from './toNoteTagContent';
import { CardTitleSection } from '@features/collection/components/card/CardTitleSection';
import type { CollectionCardProps } from '@features/collection/components/card/CollectionCard';
import { CollectionImage } from '@features/collection/components/media/CollectionImage';
import type { CollectionGridColumns } from '@features/collection/components/grid/CollectionGrid';
import type { CollectionEntryModel } from '../../page/CollectionEntryModel';
import type { PropertyId } from '@core/properties/collectionProperties';
import { cardMetadataLines } from '../../properties/cardMetadata';
import { resolveNoteCoverUrl, type NotePreviewResolvers } from './notePreviewResolvers';
import { NotePreviewBody } from '@features/collection/components/note/preview/NotePreviewBody';

/** The notes card grid: cards between 200px and 1/5 of the row wide. */
export const NOTE_GRID: CollectionGridColumns = { min: 200, max: 5 };

/** A note card's fixed shape (width / height) — the page canvas fills what the cover and header leave. */
export const NOTE_CARD_ASPECT_RATIO = '4 / 5';

/** Shared card content composition: one unscaled cover banner, then the
 * body-only preview. Callers decide cover admission and empty-state copy. */
export function noteCardContent({ pageId, markdown, coverUrl, coverPositionAbove, resolvers, emptyBody }: {
  pageId: string | null;
  markdown?: string;
  coverUrl?: string | null;
  coverPositionAbove?: number;
  resolvers?: NotePreviewResolvers;
  emptyBody?: ReactNode;
}): ReactNode {
  return (
    <>
      {pageId !== null && coverUrl && (
        <CollectionImage className="collection-image--banner" src={coverUrl} positionY={coverPositionAbove} />
      )}
      {pageId === null || (emptyBody !== undefined && !markdown?.trim()) ? emptyBody :
        <NotePreviewBody pageId={pageId} markdown={markdown} resolvers={resolvers} />}
    </>
  );
}

export interface NoteCardOptions {
  /**
   * The visible properties (from the resolved view). A note card draws the Cover image, the Description, the
   * Created date and the Last edited date; every other property it simply does not draw (see the
   * characterization tests — known gaps, not decisions).
   */
  readonly visible: readonly PropertyId[];
  /** Resolves the cover and the Markdown's links/embeds for the page canvas. */
  readonly resolvers?: NotePreviewResolvers;
  /** Draws a rule between the header and the page. The page decides whether to show it (the header-separator setting); the mapper only draws it. */
  readonly divider?: boolean;
}

/** A note supplies its details, optional inset divider, rounded cover and body
 * to the generic card. Cover stays independent of the preview body.
 */
export function toNoteCardProps(
  entry: CollectionEntryModel,
  { visible, resolvers, divider }: NoteCardOptions
): CollectionCardProps {
  // Every visible plain-value property the note has a value for (Created, Edited), each one plain line.
  const dates = cardMetadataLines(entry.values, visible).map((line) => `${line.label} ${line.value}`);
  // The cover is a property like any other: turned off in the view, the card draws no cover.
  const coverUrl = visible.includes('cover') ? resolveNoteCoverUrl(entry.values.cover, false, resolvers) : null;

  return {
    header: (selection) => (
      <CardTitleSection
        selection={selection}
        icon="note"
        emoji={entry.emoji ?? undefined}
        iconImage={entry.iconImage}
        title={entry.values.name}
        description={showsDescriptionSnippet(entry, visible) ? entry.values.description : undefined}
        metadata={dates}
      />
    ),
    divider,
    children: noteCardContent({
      pageId: entry.noteId ?? entry.id, markdown: entry.markdown, coverUrl,
      coverPositionAbove: entry.coverPositionAbove, resolvers,
    }),
    aspectRatio: NOTE_CARD_ASPECT_RATIO,
    isSelected: entry.selected,
    onClick: entry.onClick,
  };
}
