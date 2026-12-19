import { defaultCollectionSort } from '@clutter/core';

const sortChoices = [
  { id: 'name', label: 'Name' },
  { id: 'created', label: 'Created' },
  { id: 'updated', label: 'Last edited' },
  { id: 'opened', label: 'Last opened' },
  { id: 'manual', label: 'Manual' },
];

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
