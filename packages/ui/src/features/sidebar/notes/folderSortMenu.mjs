const sortChoices = [
  { id: 'name', label: 'Name' },
  { id: 'created', label: 'Created', disabled: true },
  { id: 'updated', label: 'Last edited', disabled: true },
  { id: 'manual', label: 'Manual' },
];

export const defaultSampleSort = { key: 'manual', descending: false };

export function sampleSortMenu(sort = defaultSampleSort, heading = false) {
  return sortChoices.map((choice, index) => {
    const active = choice.id === sort.key;
    return {
      ...choice,
      id: `sort:${choice.id}`,
      groupTitle: heading && index === 0 ? 'Sort by' : undefined,
      icon: active ? 'tick' : undefined,
      trailing:
        active && choice.id === 'name'
          ? sort.descending
            ? 'Z → A'
            : 'A → Z'
          : undefined,
      reserveIconSpace: true,
    };
  });
}
