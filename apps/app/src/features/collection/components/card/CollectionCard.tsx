import { forwardRef, type CSSProperties, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { buildActivationProps } from '@shared/interaction';
import { CollectionSelectionCheckbox, selectionCaptureProps, withSelectionToggle, type CollectionItemSelection } from '../entry/CollectionSelectionCheckbox';
import '../collectionTokens.css';
import './CollectionCard.css';

export interface CollectionCardProps
  extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'title' | 'onClick'> {
  /** Edge-to-edge media above the details. Fills available height. */
  media?: ReactNode;
  /** Padded details at natural height. */
  header?: ReactNode;
  /** Draw a separator between the header and the inset content. */
  divider?: boolean;
  /** Inset content filling the remaining space. */
  children?: ReactNode;

  /** The card's fixed shape: a width / height number, or a CSS ratio such as `'3 / 4'`. Omit and the card is as tall as its content. */
  aspectRatio?: number | string;

  isSelected?: boolean;

  /**
   * An empty slot-card (the "add something" card): a quieter surface, with its `children` centred
   * in the card — typically just a plus icon.
   */
  isEmpty?: boolean;

  /**
   * Makes the card selectable: a checkbox over its top-right corner while it is hovered or focused, and for as long
   * as it is checked — or, in selection mode, always. Positioned over the card, so it takes no room and moves nothing. Absent, the card has no checkbox.
   */
  selection?: CollectionItemSelection;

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
    media,
    header,
    divider = false,
    children,
    aspectRatio,
    isSelected = false,
    isEmpty = false,
    selection,
    onClick,
    className,
    style,
    role,
    tabIndex,
    ...props
  },
  ref
) {
  const cardStyle: CSSProperties = {
    ...(aspectRatio !== undefined && { aspectRatio: String(aspectRatio) }),
    ...style,
  } as CSSProperties;

  const hasContent = children !== undefined && children !== null && children !== false && children !== true;
  const hasHeader = header !== undefined && header !== null && header !== false && header !== true;

  return (
    <div
      {...props}
      {...buildActivationProps<HTMLDivElement>({ onActivate: withSelectionToggle(selection, onClick), role, tabIndex })}
      {...selectionCaptureProps(selection, onClick !== undefined)}
      ref={ref}
      data-selection-id={selection?.id}
      className={[
        'collection-card',
        isSelected && 'collection-card--selected',
        isEmpty && 'collection-card--empty',
        selection?.checked && 'collection-card--checked',
        selection?.active && 'collection-card--selecting',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={cardStyle}
    >
      {media && <div className="collection-card__media">{media}</div>}
      {(hasHeader || hasContent) && (
        <div className={['collection-card__main', hasContent && 'collection-card__main--content'].filter(Boolean).join(' ')}>
          {hasHeader && <div className="collection-card__header">{header}</div>}
          {hasHeader && hasContent && divider && <div className="collection-card__divider" role="separator" />}
          {hasContent && <div className="collection-card__content">{children}</div>}
        </div>
      )}
      {selection && (
        <div className="collection-card__selection">
          <CollectionSelectionCheckbox selection={selection} />
        </div>
      )}
    </div>
  );
});

CollectionCard.displayName = 'CollectionCard';
