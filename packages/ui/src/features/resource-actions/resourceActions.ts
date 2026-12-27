import type { OverflowMenuItemConfig } from '../../components/menu/OverflowMenu.tsx';

export interface ResourceMenuState {
  readonly status?: 'active'|'trashed';
  readonly area?: 'notes' | 'templates';
  readonly favorite?: boolean;
  readonly pinned?: boolean;
  readonly dueDateLabel?: string;
  /** A multi-selection's menu: how many items are selected, and whether that is every item. */
  readonly selectionCount?: number;
  readonly allSelected?: boolean;
}

type ActionValue<T> = T | ((state: ResourceMenuState) => T);

const groupOrder = [
  'selection',
  'create',
  'create-extras',
  'default-template',
  'space',
  'preferences',
  'help',
  'identity',
  'organize',
  'layout',
  'properties',
  'view',
  'reset',
  'location',
  'lifecycle',
  'destructive',
] as const;

interface MenuActionDefinition<Id extends string> {
  id: Id;
  group: (typeof groupOrder)[number];
  label: ActionValue<string>;
  icon: ActionValue<NonNullable<OverflowMenuItemConfig['icon']>>;
  trailing?: (state: ResourceMenuState) => string | undefined;
  variant?: OverflowMenuItemConfig['variant'];
  requiresHandler?: boolean;
}

const creationDefinitions = [
  { id: 'new-note', label: 'Note', icon: 'note', group: 'create' },
  {
    id: 'open-todays-daily-note',
    label: 'Today’s daily note',
    icon: 'calendarToday',
    group: 'create',
  },
  { id: 'new-task', label: 'Task', icon: 'circleTick', group: 'create' },
  { id: 'new-folder', label: 'Folder', icon: 'folder', group: 'create' },
  { id: 'new-tag', label: 'Tag', icon: 'tag', group: 'create' },
  { id: 'new-template', label: 'Template', icon: 'template', group: 'create-extras' },
  { id: 'upload', label: 'Upload', icon: 'upload', group: 'create-extras' },
] as const satisfies readonly MenuActionDefinition<string>[];

const spaceDefinitions = [
  { id: 'new-space', label: 'New space', icon: 'plus', group: 'space' },
  { id: 'open-settings', label: 'Settings', icon: 'settings', group: 'preferences' },
  { id: 'open-trash', label: 'Trash', icon: 'trash', group: 'preferences' },
  { id: 'open-help', label: 'Help', icon: 'question', group: 'help' },
] as const satisfies readonly MenuActionDefinition<string>[];

const helpDefinitions = [
  { id: 'open-keyboard-shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard', group: 'help' },
  { id: 'open-markdown-guide', label: 'Markdown guide', icon: 'option', group: 'help' },
  { id: 'contact-support', label: 'Contact Us', icon: 'chat', group: 'help' },
  { id: 'open-privacy-policy', label: 'Privacy Policy', icon: 'lock', group: 'help' },
] as const satisfies readonly MenuActionDefinition<string>[];

/** Actions in the same group keep their relative order here. */
const resourceDefinitions = [
  // The multi-selection menu's checkbox row: "N selected", half checked until every item is selected (choosing it selects or clears all).
  { id: 'select-all', label: ({ selectionCount = 0 }) => `${selectionCount} selected`, icon: ({ allSelected }) => (allSelected ? 'checkboxChecked' : 'checkboxIndeterminate'), group: 'selection' },
  { id: 'empty-note', label: ({ area }) => area === 'templates' ? 'Empty template' : 'Empty note', icon: ({ area }) => area === 'templates' ? 'template' : 'note', group: 'create' },
  { id: 'new-subfolder', label: 'New subfolder', icon: 'plus', group: 'create' },
  // The collection Create menu (a folder page's caret): the page's own wording.
  { id: 'add-folder', label: 'New folder', icon: 'folder', group: 'create' },
  { id: 'from-template', label: 'From template', icon: 'template', group: 'create' },
  { id: 'select-default-template', label: 'Select template', icon: 'plus', group: 'default-template' },
  { id: 'edit-default-template', label: 'Edit template', icon: 'edit', group: 'default-template' },
  { id: 'remove-default-template', label: 'Remove', icon: 'dismiss', group: 'default-template' },
  // The collection Preferences menu (a folder page's settings button): Layout, Properties, Sort by, Reset view.
  { id: 'layout-table', label: 'Table', icon: 'table', group: 'layout' },
  { id: 'layout-gallery', label: 'Gallery', icon: 'card', group: 'layout' },
  { id: 'layout-list', label: 'List', icon: 'multiLine', group: 'layout' },
  { id: 'view-properties', label: 'Properties', icon: 'info', group: 'properties' },
  { id: 'reset-view', label: 'Reset view', icon: 'refresh', group: 'reset' },
  { id: 'rename', label: 'Rename', icon: 'notePencil', group: 'identity' },
  { id: 'edit', label: 'Edit', icon: 'edit', group: 'identity' },
  { id: 'change-icon', label: 'Change icon', icon: 'smile', group: 'identity' },
  { id: 'add-cover-image', label: 'Cover image', icon: 'image', group: 'identity' },
  { id: 'show-cover-image', label: 'Show cover image', icon: 'image', group: 'identity' },
  { id: 'change-cover-image', label: 'Change cover image', icon: 'image', group: 'identity' },
  { id: 'cover-right', label: 'Right', icon: 'positionRight', group: 'view' },
  { id: 'cover-top', label: 'Top', icon: 'positionTop', group: 'view' },
  { id: 'reposition-cover-image', label: 'Reposition', icon: 'move', group: 'view', requiresHandler: true },
  { id: 'add-description', label: 'Description', icon: 'description', group: 'identity' },
  { id: 'add-property', label: 'Properties', icon: 'info', group: 'identity' },
  {
    id: 'open-in-note',
    label: 'Show in note',
    icon: 'note',
    group: 'identity',
  },
  {
    id: 'toggle-favorite',
    label: ({ favorite }) =>
      favorite ? 'Remove from favorites' : 'Add to favorites',
    icon: ({ favorite }) => (favorite ? 'favouriteFilled' : 'favouriteOutline'),
    group: 'organize',
  },
  {
    id: 'toggle-pin',
    label: ({ pinned }) => (pinned ? 'Unpin' : 'Pin'),
    icon: 'pin',
    group: 'organize',
  },
  {
    id: 'change-due-date',
    label: 'Due date',
    icon: 'calendarDots',
    trailing: ({ dueDateLabel }) => dueDateLabel,
    group: 'organize',
  },
  {
    id: 'duplicate',
    label: 'Duplicate',
    icon: 'duplicate',
    group: 'organize',
  },
  {
    id: 'move-to',
    label: 'Move to…',
    icon: 'arrowDownRight',
    group: 'organize',
  },
  {
    id: 'create-template',
    label: 'Save as template',
    icon: 'template',
    group: 'organize',
  },
  // A template's own counterpart of Save as template: it makes an ordinary note from this template.
  { id: 'new-note-from-template', label: 'New note from template', icon: 'plus', group: 'organize' },
  {
    id: 'sort-by',
    label: 'Sort by',
    icon: 'arrowDown',
    group: 'view',
    requiresHandler: true,
  },
  // Opens the note, folder or template in a new tab. Shown only where the surface passes a handler.
  { id: 'open-in-new-tab', label: 'Open in new tab', icon: 'arrowUpRight', group: 'location', requiresHandler: true },
  { id: 'copy-path', label: 'Copy link', icon: 'link', group: 'location' },
  { id: 'copy-cover-image', label: 'Copy image', icon: 'copy', group: 'location', requiresHandler: true },
  { id: 'copy-cover-url', label: 'Copy URL', icon: 'link', group: 'location', requiresHandler: true },
  {
    id: 'download',
    label: 'Download',
    icon: 'download',
    group: 'location',
    requiresHandler: true,
  },
  { id:'restore',label:'Restore',icon:'restore',group:'lifecycle' },
  { id:'delete-permanently',label:'Delete permanently',icon:'delete',group:'destructive',variant:'danger' },
  { id: 'hide-cover-image', label: 'Hide', icon: 'hide', group: 'lifecycle' },
  { id: 'remove-cover-image', label: 'Remove', icon: 'delete', group: 'lifecycle', variant: 'danger' },
  {
    id: 'trash',
    label: 'Move to Trash',
    icon: 'trash',
    variant: 'danger',
    group: 'lifecycle',
  },
  {
    id: 'delete',
    label: 'Delete',
    icon: 'delete',
    variant: 'danger',
    group: 'destructive',
  },
] as const satisfies readonly MenuActionDefinition<string>[];

export type ResourceActionId = (typeof resourceDefinitions)[number]['id'];
export type CreateActionId = (typeof creationDefinitions)[number]['id'];
export type SpaceActionId = (typeof spaceDefinitions)[number]['id'];
export type HelpActionId = (typeof helpDefinitions)[number]['id'];
export type MenuActionId = ResourceActionId | CreateActionId | SpaceActionId | HelpActionId;
export const menuActions: readonly MenuActionDefinition<MenuActionId>[] =
  [...creationDefinitions, ...spaceDefinitions, ...helpDefinitions, ...resourceDefinitions].sort(
    (a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group)
  );
