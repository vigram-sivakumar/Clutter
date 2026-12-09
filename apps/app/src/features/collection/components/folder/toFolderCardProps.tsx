import { CardTitleSection } from '@features/collection/components/card/CardTitleSection';
import type { CollectionCardProps } from '@features/collection/components/card/CollectionCard';
import type { CollectionGridColumns } from '@features/collection/components/grid/CollectionGrid';
import type { CollectionEntryModel } from '../../page/CollectionEntryModel';
import { folderSummary } from './folderSummary';

/** Compact header-only cards: 20px title + 2px gap + 16px counts,
 * 12px padding on each side and two 1px edge allowances = 64px. */
export const FOLDER_GRID: { readonly columns: CollectionGridColumns; readonly rowHeight: number } = {
  columns: { min: 200, max: 5 },
  rowHeight: 64,
};

/** Map folder data to the same card and title section used by note and asset cards. */
export function toFolderCardProps(entry: CollectionEntryModel): CollectionCardProps {
  return {
    header: (selection) => (
      <CardTitleSection
        icon="folder"
        emoji={entry.emoji ?? undefined}
        iconImage={entry.iconImage}
        title={entry.values.name}
        description={folderSummary(entry, 'card')}
        selection={selection}
      />
    ),
    isSelected: entry.selected,
    onClick: entry.onClick,
  };
}
