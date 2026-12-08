import type { NavigationItem } from '@app/layouts/sidebar/navigation/NavigationItem';

export const tagsShortcuts = [
  { id: 'create-tag', title: 'New', icon: 'plus', disabled: false },
] as const satisfies readonly NavigationItem[];

export type TagsShortcutId = (typeof tagsShortcuts)[number]['id'];
