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
  actions: ['new-space', 'open-settings', 'open-trash', 'open-help'] as const satisfies readonly SpaceActionId[],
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

/** A collection page's title row menu. Properties stay out until a collection has them. */
export const collectionHeaderMenuProfile = ['change-icon', 'add-description'] as const satisfies readonly ResourceActionId[];

/** The same menu for a collection page whose host owns a cover (a folder in the active pane). A pane without
 * a cover host keeps the profile above, so it never shows a cover item that has nothing to run. */
export const collectionCoverHeaderMenuProfile = ['change-icon', 'add-cover-image', 'show-cover-image', 'add-description'] as const satisfies readonly ResourceActionId[];

/** A collection page's Preferences menu (the settings button right of the title). The catalog supplies the order and
 * dividers: Layout, Properties, Sort by, Reset view. An entry with no handler is drawn unavailable. */
export const collectionPreferencesMenuProfile = [
  'layout-table', 'layout-gallery', 'layout-list', 'view-properties', 'sort-by', 'reset-view',
] as const satisfies readonly ResourceActionId[];

/** The right-click menu of a selection of several items on a collection page, and the labels of the selection group's buttons. */
export const collectionSelectionMenuProfile = ['select-all', 'toggle-favorite', 'move-to', 'trash'] as const satisfies readonly ResourceActionId[];

/** A Notes collection's creation dropdown; Default template remains a separate group. */
export const collectionCreateMenuProfile = [
  'empty-note', 'add-folder', 'from-template', 'select-default-template', 'edit-default-template', 'remove-default-template',
] as const satisfies readonly ResourceActionId[];

/** Templates pages create empty templates, folders or templates from existing templates. No default template settings. */
export const templatesCreateMenuProfile = [
  'empty-note', 'add-folder', 'from-template',
] as const satisfies readonly ResourceActionId[];

export const pageCoverMenuProfile = [
  'change-cover-image', 'cover-right', 'cover-top', 'reposition-cover-image',
  'copy-cover-image', 'copy-cover-url', 'download', 'hide-cover-image', 'remove-cover-image',
] as const satisfies readonly ResourceActionId[];

const folderCreationActions = ['empty-note', 'new-subfolder', 'from-template'] as const;

/** Profiles choose membership. The catalog supplies the order and dividers. */
export const resourceMenuProfiles = {
  note: [
    'edit',
    'change-icon',
    'toggle-favorite',
    'duplicate',
    'move-to',
    'create-template',
    'open-in-new-tab',
    'copy-path',
    'trash',
  ],
  // A template note: no Save as template (it already is one); New note from template takes its place.
  template: [
    'edit',
    'change-icon',
    'toggle-favorite',
    'duplicate',
    'move-to',
    'new-note-from-template',
    'open-in-new-tab',
    'copy-path',
    'trash',
  ],
  folder: [
    ...folderCreationActions,
    'edit',
    'change-icon',
    'toggle-favorite',
    'duplicate',
    'move-to',
    'sort-by',
    'open-in-new-tab',
    'copy-path',
    'trash',
  ],
  'daily-note': [
    'change-icon',
    'create-template',
    'open-in-new-tab',
    'copy-path',
    'trash',
  ],
  task: ['edit', 'open-in-note', 'change-due-date', 'duplicate', 'delete'],
  tag: ['rename', 'change-icon', 'toggle-pin', 'delete'],
  'tag-line': ['open-in-note'],
  asset: [
    'rename',
    'move-to',
    'copy-path',
    'download',
    'trash',
  ],
} as const satisfies Record<string, readonly ResourceActionId[]>;

/** The right-click menu of a note or a folder on a collection page (a table row, a list row or a card). Edit is the one identity
 * action: it changes the name, icon and description together, so there is no Rename or Change icon beside it. */
export const collectionItemMenuProfiles = {
  note: ['edit', 'toggle-favorite', 'duplicate', 'move-to', 'create-template', 'open-in-new-tab', 'copy-path', 'trash'],
  template: ['edit', 'toggle-favorite', 'duplicate', 'move-to', 'new-note-from-template', 'open-in-new-tab', 'copy-path', 'trash'],
  folder: [...folderCreationActions, 'edit', 'toggle-favorite', 'duplicate', 'move-to', 'open-in-new-tab', 'copy-path', 'trash'],
} as const satisfies Partial<Record<ResourceKind, readonly ResourceActionId[]>>;

/** The page top bar menu. The page already edits the title, icon and description in place, and the star
 * button owns Favorite, so Rename, Edit, Change icon and Favorite stay with the sidebar's lists above. */
export const pageMenuProfiles = {
  note: ['duplicate', 'move-to', 'create-template', 'copy-path', 'trash'],
  'daily-note': ['create-template', 'copy-path', 'trash'],
  template: ['duplicate', 'move-to', 'new-note-from-template', 'copy-path', 'trash'],
  // Copy link has no handler yet, as for notes. New subfolder and Sort by are in the page's title actions (Create and Preferences).
  folder: ['duplicate', 'move-to', 'copy-path', 'trash'],
} as const satisfies Partial<Record<keyof typeof resourceMenuProfiles, readonly ResourceActionId[]>>;

export type ResourceKind = keyof typeof resourceMenuProfiles;

export const trashedResourceMenuProfiles = { note:['restore','delete-permanently'],template:['restore','delete-permanently'],folder:['restore','delete-permanently'],'daily-note':['restore','delete-permanently'] } as const satisfies Partial<Record<ResourceKind,readonly ResourceActionId[]>>;
