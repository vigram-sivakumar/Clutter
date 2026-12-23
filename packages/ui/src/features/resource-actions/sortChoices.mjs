import { FOLDER_COLLECTION, defaultCollectionSort, propertyLabel, propertySortKey, resolveProperties } from '@clutter/core';

/** The choices inside the catalog's Sort by action (a folder's order, shared by the notes sidebar, the folder top bar
 * menu and the folder page's Preferences menu). They are the keys of Core's `CollectionSort`: the sortable properties
 * the folder offers, in the property registry's order and with its labels, then Manual (a saved order, not a property).
 * The catalog owns the action and where it appears; the registry owns what the choices are. */
const sortChoices = [
  ...resolveProperties(FOLDER_COLLECTION, 'table').sortable.map(id => ({ id: propertySortKey(id), label: propertyLabel(id) })),
  { id: 'manual', label: 'Manual' },
];

export const sortKeys = sortChoices.map(choice => choice.id);

/** The key a Sort by panel item stands for (`sort:name` -> `name`), or undefined for anything that is not a sort key. */
export function sortKeyFromAction(action) {
  const key = typeof action === 'string' && action.startsWith('sort:') ? action.slice('sort:'.length) : undefined;
  return sortKeys.includes(key) ? key : undefined;
}

export function folderSortMenu(sort = defaultCollectionSort, heading = false) {
  return sortChoices.map((choice, index) => {
    const active = choice.id === sort.key;
    return {
      ...choice, id: `sort:${choice.id}`,
      groupTitle: heading && index === 0 ? 'Sort by' : undefined,
      icon: active ? 'tick' : undefined,
      trailing: !active || choice.id === 'manual' ? undefined
        : choice.id === 'name' ? sort.descending ? 'Z → A' : 'A → Z'
        : sort.descending ? 'Newest first' : 'Oldest first',
      reserveIconSpace: true,
    };
  });
}
