import { forwardRef, type CSSProperties, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { buildActivationProps } from '@shared/interaction';
import { collectionRowAttributes, useCollectionRowNavigation } from '../../selection/collectionNavigation';
import { RowControls } from '@shared/interaction/rowNavigation';
import { CollectionSelectionCheckbox, CollectionSelectionLeading, selectionCaptureProps, withSelectionToggle, type CollectionItemSelection } from '../entry/CollectionSelectionCheckbox';
import '../collectionTokens.css';
import './CollectionCard.css';

export interface CollectionCardProps
  extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'title' | 'onClick'> {
  /** Edge-to-edge media above the details. Fills available height. */
  readonly navigationId?: string;
  media?: ReactNode;
  /** Fix the media's width-to-height ratio independently of the natural-height details. */
  mediaAspectRatio?: number | string;
  /** Padded details at natural height. A render function receives selection
   * for its existing leading slot; a plain header gets a selection-only slot. */
  header?: ReactNode | ((selection: CollectionItemSelection | undefined) => ReactNode);
  /** Draw a separator between the header and the inset content. */
  divider?: boolean;
  /** Inset content filling the remaining space. */
  children?: ReactNode;

  /** The card's fixed shape: a width / height number, or a CSS ratio such as `'3 / 4'`. Omit and the card is as tall as its content. */
  aspectRatio?: number | string;

  isSelected?: boolean;

  /**
   * Makes the card selectable: the leading slot swaps on hover/focus, while
   * checked, or throughout selection mode. No layout shift.
   */
  selection?: CollectionItemSelection;
  /** Optional corner placement for media-first cards; does not reserve header space. */
  selectionPlacement?: 'leading' | 'top-left';

  /** Opens the card. Without it the card is inert: no role, not focusable, no key handling. */
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
}

/** Shared card surface: optional media, then one padded main section with header,
 * divider and content. The caller supplies presentation; this shell owns layout
 * and shared activation/selection. Media and content both participate in normal
 * flex layout if supplied together. No domain-specific variants.
 */
export const CollectionCard = forwardRef<HTMLDivElement, CollectionCardProps>(function CollectionCard(
  {
    navigationId,
    media,
    mediaAspectRatio,
    header,
    divider = false,
    children,
    aspectRatio,
    isSelected = false,
    selection,
    selectionPlacement = 'leading',
    onClick,
    className,
    style,
    role,
    tabIndex,
    ...props
  },
  ref
) {
  const row = useCollectionRowNavigation(navigationId, !!onClick);
  const cardStyle: CSSProperties = {
    ...(aspectRatio !== undefined && { aspectRatio: String(aspectRatio) }),
    ...style,
  } as CSSProperties;

  const hasContent = children !== undefined && children !== null && children !== false && children !== true;
  const leadingSelection = selectionPlacement === 'leading' ? selection : undefined;
  const resolvedHeader = typeof header === 'function' ? header(leadingSelection) : leadingSelection ? (
    <div className="collection-card__plain-heading">
      <CollectionSelectionLeading leading={null} selection={leadingSelection} />
      {header}
    </div>
  ) : header;
  const hasHeader = resolvedHeader !== undefined && resolvedHeader !== null && resolvedHeader !== false && resolvedHeader !== true;

  return (
    <RowControls row={row}>
    <div
      {...props}
      {...buildActivationProps<HTMLDivElement>({ onActivate: withSelectionToggle(selection, onClick), role, tabIndex })}
      {...selectionCaptureProps(selection, onClick !== undefined)}
      {...collectionRowAttributes(row)}
      ref={ref}
      data-selection-id={selection?.id}
      className={[
        'collection-card',
        media != null && mediaAspectRatio !== undefined && 'collection-card--fixed-media',
        isSelected && 'collection-card--selected',
        selection?.checked && 'collection-card--checked',
        selection?.active && 'collection-card--selecting',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={cardStyle}
    >
      {media && (
        <div className="collection-card__media" style={mediaAspectRatio === undefined ? undefined : { aspectRatio: String(mediaAspectRatio) }}>
          {media}
        </div>
      )}
      {selectionPlacement === 'top-left' && selection && (
        <div className="collection-card__selection">
          <CollectionSelectionCheckbox selection={selection} filled />
        </div>
      )}
      {(hasHeader || hasContent) && (
        <div className={['collection-card__main', hasContent && 'collection-card__main--content'].filter(Boolean).join(' ')}>
          {hasHeader && <div className="collection-card__header">{resolvedHeader}</div>}
          {hasHeader && hasContent && divider && <div className="collection-card__divider" role="separator" />}
          {hasContent && <div className="collection-card__content">{children}</div>}
        </div>
      )}
    </div>
    </RowControls>
  );
});

CollectionCard.displayName = 'CollectionCard';
