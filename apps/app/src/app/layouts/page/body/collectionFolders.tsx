import type { CollectionEntryModel } from '@features/collection/page/CollectionEntryModel';
import { CollectionGrid } from '@features/collection/components/grid/CollectionGrid';
import { CollectionCard } from '@features/collection/components/card/CollectionCard';
import { collectionNavigationId } from '@features/collection/selection/collectionNavigation';
import type { CollectionItemSelection } from '@features/collection/components/entry/CollectionSelectionCheckbox';
import { FOLDER_GRID, toFolderCardProps } from '@features/collection/components/folder/toFolderCardProps';

/** The shared folders section renders only existing folders; creation belongs to the header. */
export function renderFolderGrid(
  entries: readonly CollectionEntryModel[],
  /** Extra props per card (the Collection View's drag handlers and markers); absent, none. */
  dragProps?: (entry: CollectionEntryModel) => object | undefined,
  /** Each folder card's selection checkbox; absent, the cards have none. */
  selectionFor?: (entry: CollectionEntryModel) => CollectionItemSelection
) {
  return (
    <CollectionGrid {...FOLDER_GRID}>
      {entries.map((entry) => (
        <CollectionCard
          key={entry.id}
          navigationId={collectionNavigationId(entry.id)}
          {...toFolderCardProps(entry)}
          selection={selectionFor?.(entry)}
          {...dragProps?.(entry)}
        />
      ))}
    </CollectionGrid>
  );
}
