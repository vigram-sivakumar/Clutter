import type { NavigationItem } from '@app/layouts/sidebar/navigation/NavigationItem';

// Both shortcuts are local actions, not navigation intents.
export const tagsShortcuts = [
  { id: 'create-tag', title: 'New', icon: 'plus', disabled: false },
  // Like 'create-tag', handled locally by TagsShortcuts: opens the Tidy up menu
  // (Remove unused, then one-time Style restyle) — never dispatched through
  // NavigationRouter, and nothing it does is remembered.
  { id: 'tidy-up', title: 'Tidy up', icon: 'brush', disabled: false },
] as const satisfies readonly NavigationItem[];

export type TagsShortcutId = (typeof tagsShortcuts)[number]['id'];
