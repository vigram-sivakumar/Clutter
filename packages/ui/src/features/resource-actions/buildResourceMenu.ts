import type { ReactNode } from 'react';
import type {
  OverflowMenuItemConfig,
  OverflowMenuPanelConfig,
} from '../../components/menu/OverflowMenu.tsx';
import {
  menuActions,
  type CreateActionId,
  type HelpActionId,
  type MenuActionId,
  type ResourceActionId,
  type ResourceMenuState,
  type SpaceActionId,
} from './resourceActions.ts';
import {
  collectionCreateMenuProfile,
  templatesCreateMenuProfile,
  collectionItemMenuProfiles,
  collectionPreferencesMenuProfile,
  collectionSelectionMenuProfile,
  createMenuProfile,
  helpMenuProfile,
  pageHeaderMenuProfile,
  pageCoverMenuProfile,
  pageMenuProfiles,
  resourceMenuProfiles,
  trashedResourceMenuProfiles,
  spaceMenuProfile,
  type ResourceKind,
} from './resourceMenuProfiles.ts';

interface ResourceMenuTarget extends ResourceMenuState {
  readonly id: string;
  readonly kind: ResourceKind;
}

type PanelChoice = Omit<OverflowMenuPanelConfig['items'][number], 'submenu'> & {
  submenu?: never;
};

interface ResourceActionPanel {
  panel: Omit<OverflowMenuPanelConfig, 'items'> & { items: PanelChoice[] };
  onSelect(resourceId: string, itemId: string): void;
}

export type ResourceActionHandlers = Partial<
  Record<ResourceActionId, ((resourceId: string) => void) | ResourceActionPanel>
>;

function resolveValue<T>(
  value: T | ((state: ResourceMenuState) => T),
  target: ResourceMenuState
): T {
  return typeof value === 'function'
    ? (value as (state: ResourceMenuState) => T)(target)
    : value;
}

function buildMenuItems<Id extends MenuActionId>(
  profile: readonly Id[],
  state: ResourceMenuState,
  hasHandler: (id: Id) => boolean
) {
  const items: (OverflowMenuItemConfig & { id: Id })[] = [];
  let previousGroup: (typeof menuActions)[number]['group'] | undefined;

  for (const action of menuActions) {
    const id = profile.find((id) => id === action.id);
    if (id === undefined) continue;
    const enabled = hasHandler(id);
    if (action.requiresHandler && !enabled) continue;

    const item: (typeof items)[number] = {
      id,
      label: resolveValue(action.label, state),
      icon: resolveValue(action.icon, state),
    };
    if (!enabled) item.disabled = true;
    if (id === 'rename' || id === 'edit') item.opensInlineEdit = true;
    if (action.variant) item.variant = action.variant;
    if (action.trailing) item.trailing = action.trailing(state);
    if (previousGroup && action.group !== previousGroup)
      item.separatorBefore = true;
    previousGroup = action.group;
    items.push(item);
  }
  return items;
}

export function buildResourceMenu(
  target: ResourceMenuTarget,
  handlers: ResourceActionHandlers = {}
) {
  const profile=target.status==='trashed'?trashedResourceMenuProfiles[target.kind as keyof typeof trashedResourceMenuProfiles]??[]:resourceMenuProfiles[target.kind];
  return buildTargetMenu(target,profile,handlers);
}

/** The right-click menu of a note or a folder on a collection page, or the shared Trash list for a trashed one. */
export function buildCollectionItemMenu(
  target: ResourceMenuTarget & { kind: keyof typeof collectionItemMenuProfiles },
  handlers: ResourceActionHandlers = {}
) {
  const profile = target.status === 'trashed'
    ? trashedResourceMenuProfiles[target.kind] ?? []
    : collectionItemMenuProfiles[target.kind];
  return buildTargetMenu(target, profile, handlers);
}

/** The menu in the page top bar: the page-specific list, or the shared Trash list for a trashed page. */
export function buildPageMenu(
  target: ResourceMenuTarget,
  handlers: ResourceActionHandlers = {}
) {
  const profile = target.status === 'trashed'
    ? trashedResourceMenuProfiles[target.kind as keyof typeof trashedResourceMenuProfiles] ?? []
    : pageMenuProfiles[target.kind as keyof typeof pageMenuProfiles] ?? resourceMenuProfiles[target.kind];
  return buildTargetMenu(target, profile, handlers);
}

export function buildPageHeaderMenu(
  target: ResourceMenuTarget,
  handlers: ResourceActionHandlers,
  hasCover: boolean,
  hasDescription = false,
  profileIds: readonly ResourceActionId[] = pageHeaderMenuProfile
) {
  if(target.status==='trashed')return buildTargetMenu(target,[],handlers);
  const profile = profileIds.filter((id) => {
    if (id === 'change-icon' || id === 'show-cover-image') return Boolean(handlers[id]);
    if (id === 'add-cover-image') return !hasCover;
    if (id === 'add-description') return !hasDescription;
    return true;
  });
  const menu = buildTargetMenu(target, profile, handlers);
  for (const item of menu.items) {
    if (item.id === 'change-icon' || item.id === 'add-cover-image' || item.id === 'add-description') item.opensInlineEdit = true;
  }
  return menu;
}

/** A collection page's Preferences menu. `layout` is the current layout (its row is the selected one). */
export function buildCollectionPreferencesMenu(
  target: ResourceMenuTarget,
  handlers: ResourceActionHandlers,
  layout: 'list' | 'table' | 'gallery' = 'list'
) {
  const menu = buildTargetMenu(target, collectionPreferencesMenuProfile, handlers);
  for (const item of menu.items) {
    if (item.id === `layout-${layout}`) item.selected = true;
    if (item.id === 'layout-table') item.groupTitle = 'Layout';
  }
  return menu;
}

/** The right-click menu of a selection of several items: the "N selected" checkbox row (select all or clear), Favorite, Move to and
 * Trash. `handlers` are keyed by action id; the labels are the single-item menus' own, so the selection group's buttons read the same. */
export function buildCollectionSelectionMenu(
  state: { count: number; total: number; allFavorite: boolean },
  handlers: ResourceActionHandlers
) {
  const target: ResourceMenuTarget = { id: 'selection', kind: 'folder', favorite: state.allFavorite, selectionCount: state.count, allSelected: state.count >= state.total };
  return { ...buildTargetMenu(target, collectionSelectionMenuProfile, handlers), menuLabel: `${state.count} selected` };
}

/** A Notes collection's Create menu: Empty note, New folder, From template, then the Default template group. */
export function buildCollectionCreateMenu(
  target: ResourceMenuTarget,
  handlers: ResourceActionHandlers,
  inTemplates = false,
  defaultTemplate?: { name: string; leading?: ReactNode } | null
) {
  // A Templates page has no default template to choose.
  const menu = buildTargetMenu({ ...target, area: inTemplates ? 'templates' : 'notes' }, inTemplates ? templatesCreateMenuProfile : collectionCreateMenuProfile, handlers);
  // With a default chosen, its own row replaces Select template (and opens the picker to change it) with Edit template and
  // Remove below it; with none, only Select template shows.
  menu.items = menu.items.filter(item =>
    (defaultTemplate || (item.id !== 'edit-default-template' && item.id !== 'remove-default-template')));
  for (const item of menu.items) {
    if (item.id === 'select-default-template') {
      item.groupTitle = 'Default template';
      if (defaultTemplate) { item.label = defaultTemplate.name; item.icon = 'template'; if (defaultTemplate.leading) item.leading = defaultTemplate.leading; }
    }
  }
  return menu;
}

export function buildPageCoverMenu(
  target: ResourceMenuTarget,
  placement: 'above' | 'side',
  handlers: ResourceActionHandlers,
  contextOnly = false
) {
  if(target.status==='trashed')return buildTargetMenu(target,[],handlers);
  const profile = contextOnly
    ? pageCoverMenuProfile.filter((id) => id === 'copy-cover-image' || id === 'copy-cover-url')
    : pageCoverMenuProfile;
  const menu = buildTargetMenu(target, profile, handlers);
  for (const item of menu.items) {
    if (item.id === 'change-cover-image') item.opensInlineEdit = true;
    if (item.id === 'cover-right') {
      item.groupTitle = 'Position';
      item.selected = placement === 'side';
    }
    if (item.id === 'cover-top') item.selected = placement === 'above';
  }
  return menu;
}

function buildTargetMenu(
  target: ResourceMenuTarget,
  profile: readonly ResourceActionId[],
  handlers: ResourceActionHandlers
) {
  const resourceId = target.id;
  const items = buildMenuItems<ResourceActionId>(
    profile,
    target,
    (id) => Boolean(handlers[id])
  );
  const selections = new Map<string, () => void>();
  for (const item of items) {
    const handler = handlers[item.id];
    if (typeof handler === 'function') {
      selections.set(item.id, () => handler(resourceId));
    } else if (handler) {
      item.panel = {
        ...handler.panel,
        items: handler.panel.items.map((choice) => {
          const id = `${item.id}:${choice.id}`;
          if (!choice.disabled) {
            selections.set(id, () => handler.onSelect(resourceId, choice.id));
          }
          return { ...choice, id };
        }),
      };
    }
  }

  return {
    items,
    onSelect(id: string) {
      selections.get(id)?.();
    },
  };
}

/** A launcher can host another catalogue-built menu using OverflowMenu's existing panel navigation. */
interface LauncherMenuPanel {
  readonly menuLabel: string;
  readonly items: OverflowMenuPanelConfig['items'];
  onSelect(id: string): void;
}

function buildLauncherMenu<Id extends MenuActionId>(
  profile: { title: string; actions: readonly Id[] },
  handlers: Partial<Record<Id, () => void>>,
  panels: Partial<Record<Id, LauncherMenuPanel>> = {}
) {
  const { title, actions } = profile;
  const items = buildMenuItems(actions, {}, (id) => Boolean(handlers[id] || panels[id]));
  for (const item of items) {
    const panel = panels[item.id];
    if (panel) item.panel = { title: panel.menuLabel, items: panel.items, closeOnSelect: true };
  }
  return {
    items,
    menuLabel: title,
    onSelect(id: string) {
      const item = items.find((item) => item.id === id);
      if (item) {
        if (!item.disabled) handlers[item.id]?.();
        return;
      }
      for (const parent of items) {
        const panel = panels[parent.id];
        if (!parent.disabled && panel?.items.some(choice => choice.id === id && !choice.disabled)) {
          panel.onSelect(id);
          return;
        }
      }
    },
  };
}

export function buildCreateMenu(
  handlers: Partial<Record<CreateActionId, () => void>> = {}
) {
  const menu = buildLauncherMenu(createMenuProfile, handlers);
  if (menu.items[0]) menu.items[0].groupTitle = menu.menuLabel;
  return menu;
}

export function buildSpaceMenu(
  handlers: Partial<Record<SpaceActionId, () => void>> = {},
  helpHandlers: Partial<Record<HelpActionId, () => void>> = {}
) {
  return buildLauncherMenu(spaceMenuProfile, handlers, { 'open-help': buildHelpMenu(helpHandlers) });
}

export function buildHelpMenu(
  handlers: Partial<Record<HelpActionId, () => void>> = {}
) {
  return buildLauncherMenu(helpMenuProfile, handlers);
}
