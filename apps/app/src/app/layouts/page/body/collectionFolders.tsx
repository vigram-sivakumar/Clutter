import type { CollectionEntryModel } from '@features/collection/page/CollectionEntryModel';
import { CollectionGrid } from '@features/collection/components/grid/CollectionGrid';
import { CollectionCard } from '@features/collection/components/card/CollectionCard';
import { CreateCard } from './collectionCreate';
import type { CollectionItemSelection } from '@features/collection/components/entry/CollectionSelectionCheckbox';
import { FOLDER_GRID, toFolderCardProps } from '@features/collection/components/folder/toFolderCardProps';

/**
 * The folders section every collection that holds folders draws at the top: one generic card per
 * folder, and — when a folder can be created here — a trailing empty "+" card that opens the New folder
 * dialog. (The caller draws it only once there is at least one folder: a section offers Create only
 * after it has an item.)
 */
export function renderFolderGrid(
  entries: readonly CollectionEntryModel[],
  onCreateFolder?: () => void,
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
          {...toFolderCardProps(entry)}
          selection={selectionFor?.(entry)}
          {...dragProps?.(entry)}
        />
      ))}
      {onCreateFolder && (
        <CreateCard label="New folder" onCreate={onCreateFolder} />
      )}
    </CollectionGrid>
  );
}
