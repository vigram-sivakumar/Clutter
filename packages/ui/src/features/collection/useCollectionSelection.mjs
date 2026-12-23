import { useItemSelection } from '../../interaction/useItemSelection';

/**
 * The folder page's selection: one selection across the subfolder cards and the notes, in the order they are drawn (subfolders
 * first), so a Shift range crosses from one section to the other. Ids are `folder:<id>` and `note:<id>`. Nothing is saved.
 * `selectionFor(id, label)` is the `selection` an item carries (see `SelectableLeading`); `scopeProps` go on the body that holds
 * the items, which is what Select all and Escape are scoped to.
 */
export function useCollectionSelection(ids) {
  const selection = useItemSelection(ids);
  return {
    ...selection,
    selectionFor: (id, label) => ({
      id,
      checked: selection.isChecked(id),
      active: selection.active,
      onToggle: () => selection.toggle(id),
      onActivate: event => selection.handleItemClick(id, event),
      label: `Select ${label}`,
    }),
  };
}
