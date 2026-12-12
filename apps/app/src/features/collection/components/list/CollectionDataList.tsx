import type { HTMLAttributes, ReactNode } from 'react';
import { AppIcon, type SystemIcon } from '@shared/icon';
import { CollectionMedia, type CollectionMediaProps } from '../media/CollectionMedia';
import { CollectionEntry } from '../entry/CollectionEntry';
import { CollectionEntryProperties } from '../entry/CollectionEntryProperties';
import type { CollectionEntryAttributes } from '../entry/collectionEntryAttributes';
import type { CollectionItemSelection } from '../entry/CollectionSelectionCheckbox';
import { COLLECTION_CREATE_ID, collectionNavigationId } from '../../selection/collectionNavigation';
import './CollectionDataList.css';

/** One item of a collection list, described by data only. */
export interface CollectionDataListItem {
  readonly id: string;

  readonly icon?: SystemIcon;
  readonly emoji?: string;
  readonly iconImage?: string;
  /** Replaces the icon/emoji — a thumbnail (`CollectionMedia`), a checkbox — in front of the title, for one. */
  readonly leading?: ReactNode;

  readonly title: string;
  /** Replaces the plain-text title — an inline rename editor, most commonly. */
  readonly titleContent?: ReactNode;

  readonly description?: string;

  /** Drawn right after the title and description, as the body's sibling (see `CollectionEntry`'s `actions`). */
  readonly actions?: ReactNode;

  /** The muted trailing values (dates, a kind label), one per entry; none draws no metadata. */
  readonly metadata?: readonly string[];

  /** A custom node after the metadata values in the entry's trailing slot (a link to somewhere, say), in its own `CollectionEntryProperties`. */
  readonly trailing?: ReactNode;

  /** A thumbnail in the entry's trailing run, in the shared media frame. */
  readonly media?: CollectionMediaProps;
  /** How many `metadata` values come before the thumbnail; absent, the thumbnail follows them all. */
  readonly mediaIndex?: number;

  readonly isSelected?: boolean;

  /** Makes the item selectable: a checkbox takes whatever leads the row (its icon, an asset's thumbnail) on hover, and stays while checked. */
  readonly selection?: CollectionItemSelection;

  /** Opens the item (click / Enter / Space). */
  readonly onClick?: () => void;

  /** Extra `data-*` / ARIA attributes for the row. */
  readonly props?: CollectionEntryAttributes;
}

export interface CollectionDataListProps extends HTMLAttributes<HTMLDivElement> {
  readonly items: readonly CollectionDataListItem[];

  /** A trailing "New …" row (`label` is its whole title); absent, none is drawn. */
  readonly newItem?: {
    readonly label: string;
    readonly onClick: () => void;
  };
}

/**
 * A list from data: one `CollectionEntry` per item in a flush column. The
 * caller supplies values only; this draws them. It knows nothing about what
 * an item is.
 *
 * `description` is the line under the title; everything else the item carries (its `metadata` values,
 * a custom `trailing` node, the `media` thumbnail) is drawn in the entry's `trailing` slot, each in its own
 * `CollectionEntryProperties`.
 */
export function CollectionDataList({ items, newItem, className, ...props }: CollectionDataListProps) {
  return (
    <div {...props} className={['collection-list', className].filter(Boolean).join(' ')}>
      {items.map((item) => (
        <CollectionEntry
          {...item.props}
          key={item.id}
          navigationId={collectionNavigationId(item.id)}
          layout="list"
          leading={item.leading ?? (item.icon || item.emoji || item.iconImage ? <AppIcon icon={item.icon} emoji={item.emoji} iconImage={item.iconImage} /> : undefined)}
          selection={item.selection}
          title={item.title}
          titleContent={item.titleContent}
          description={item.description}
          actions={item.actions}
          trailing={trailingOf(item)}
          isSelected={item.isSelected || item.selection?.checked}
          onClick={item.onClick ? () => item.onClick?.() : undefined}
        />
      ))}
      {newItem && (
        <CollectionEntry
          className="collection-entry--new"
          navigationId={COLLECTION_CREATE_ID}
          layout="list"
          leading={<AppIcon icon="plus" />}
          title={newItem.label}
          onClick={newItem.onClick}
        />
      )}
    </div>
  );
}

/** An item's trailing run — its metadata values and thumbnail (at `mediaIndex`), then any custom node — or nothing at all. */
function trailingOf(item: CollectionDataListItem): ReactNode {
  const hasMetadata = item.metadata !== undefined && item.metadata.length > 0;

  if (!hasMetadata && !item.trailing && !item.media) {
    return undefined;
  }

  const values = item.metadata ?? [];
  const mediaAt = Math.min(item.mediaIndex ?? values.length, values.length);
  const media = item.media && (
    <CollectionEntryProperties key="media">
      <CollectionMedia onClick={item.media.onClick} label={item.media.label}>
        {item.media.children}
      </CollectionMedia>
    </CollectionEntryProperties>
  );
  const valueNodes = values.map((value, index) => (
    <CollectionEntryProperties key={`${index}:${value}`}>{value}</CollectionEntryProperties>
  ));

  return (
    <>
      {valueNodes.slice(0, mediaAt)}
      {media}
      {valueNodes.slice(mediaAt)}
      {item.trailing && <CollectionEntryProperties>{item.trailing}</CollectionEntryProperties>}
    </>
  );
}
