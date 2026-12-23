/**
 * The right-click menu for a selection of several notes and subfolders. It mirrors the selection group in the title actions
 * slot (`CollectionSelectionActions`): the checkbox row with the count ("4 selected", half selected while some are selected,
 * checked when all are; choosing it selects all or deselects all), then Add to or Remove from favorites, Move to… and Move to
 * Trash. The labels are the single-item menus' own.
 */
export function buildSelectionMenu({ count, total, allFavorite, onSelectAll, onClear, onFavorite, onMove, onTrash }) {
  const all = count >= total;
  const items = [
    { id: 'select-all', label: `${count} selected`, icon: all ? 'checkboxChecked' : 'checkboxIndeterminate' },
    { id: 'toggle-favorite', label: allFavorite ? 'Remove from favorites' : 'Add to favorites', icon: allFavorite ? 'favouriteFilled' : 'favouriteOutline', separatorBefore: true },
    { id: 'move-to', label: 'Move to…', icon: 'arrowDownRight' },
    { id: 'trash', label: 'Move to Trash', icon: 'trash', variant: 'danger', separatorBefore: true },
  ];
  const handlers = { 'select-all': all ? onClear : onSelectAll, 'toggle-favorite': onFavorite, 'move-to': onMove, trash: onTrash };
  return { items, onSelect: id => handlers[id]?.(), menuLabel: `${count} selected` };
}
