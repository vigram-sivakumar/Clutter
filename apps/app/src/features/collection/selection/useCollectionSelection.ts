import { useItemSelection, type ItemSelection } from '@components/selection/useItemSelection';
import type { CollectionItemSelection } from '@features/collection/components/entry/CollectionSelectionCheckbox';

/** Collection's existing checkbox and marquee adapter over the shared item-selection owner. */
export interface CollectionSelection extends ItemSelection {
  selectionFor(id: string, label: string): CollectionItemSelection;
}

export function useCollectionSelection(ids: readonly string[]): CollectionSelection {
  const selection = useItemSelection(ids);
  return {
    ...selection,
    selectionFor: (id, label) => ({
      id, checked: selection.isChecked(id), active: selection.active,
      onToggle: () => selection.toggle(id),
      onActivate: (event) => selection.handleItemClick(id, event),
      label: `Select ${label}`,
    }),
  };
}
