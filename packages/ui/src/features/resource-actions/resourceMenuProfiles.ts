import type { CreateActionId, HelpActionId, ResourceActionId, SpaceActionId } from './resourceActions.ts';

export const createMenuProfile = {
  title: 'Create new',
  actions: [
    'new-note',
    'open-todays-daily-note',
    'new-task',
    'new-folder',
    'new-tag',
    'new-template',
    'upload',
  ] as const satisfies readonly CreateActionId[],
};

export const spaceMenuProfile = {
  title: 'Spaces',
  actions: ['new-space', 'open-settings'] as const satisfies readonly SpaceActionId[],
};

export const helpMenuProfile = {
  title: 'Help',
  actions: [
    'open-keyboard-shortcuts',
    'open-markdown-guide',
    'contact-support',
    'open-privacy-policy',
  ] as const satisfies readonly HelpActionId[],
};

export const pageHeaderMenuProfile = [
  'change-icon',
  'add-cover-image',
  'show-cover-image',
  'add-description',
  'add-property',
] as const satisfies readonly ResourceActionId[];

export const pageCoverMenuProfile = [
  'change-cover-image', 'cover-right', 'cover-top', 'reposition-cover-image',
  'copy-cover-image', 'copy-cover-url', 'download', 'hide-cover-image', 'remove-cover-image',
] as const satisfies readonly ResourceActionId[];

/** Profiles choose membership. The catalog supplies the order and dividers. */
export const resourceMenuProfiles = {
  note: [
    'rename',
    'change-icon',
    'toggle-favorite',
    'duplicate',
    'move-to',
    'create-template',
    'reveal-in-finder',
    'copy-path',
    'archive',
  ],
  folder: [
    'rename',
    'change-icon',
    'toggle-favorite',
    'move-to',
    'sort-by',
    'reveal-in-finder',
    'copy-path',
    'archive',
  ],
  'daily-note': [
    'change-icon',
    'create-template',
    'reveal-in-finder',
    'copy-path',
    'archive',
  ],
  task: ['edit', 'open-in-note', 'change-due-date', 'duplicate', 'delete'],
  tag: ['rename', 'change-icon', 'toggle-pin', 'delete'],
  'tag-line': ['open-in-note'],
  asset: [
    'rename',
    'move-to',
    'reveal-in-finder',
    'copy-path',
    'download',
    'archive',
  ],
} as const satisfies Record<string, readonly ResourceActionId[]>;

export type ResourceKind = keyof typeof resourceMenuProfiles;
