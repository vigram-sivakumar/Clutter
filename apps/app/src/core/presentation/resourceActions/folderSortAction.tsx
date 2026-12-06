import { sortDirectionLabel } from '@core/properties/collectionSort';
import { SIDEBAR_SORT_OPTIONS, effectiveSidebarSort, type SidebarSort } from '@core/properties/sidebarSort';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';

import type { ResourceActionContext, ResourceActionDefinition } from './resourceActionTypes';

/** The id prefix of a Sort by row (`sort:<property id>`), so a row's handler can tell it from an action. */
export const SORT_MENU_ID_PREFIX = 'sort:';

/**
 * A folder's Sort by: one row that swaps the menu for the sort choices (OverflowMenu's `panel`). One
 * key at a time; the active key shows the direction label, and picking it again flips the direction
 * (the same rule as the collection views' Configure menu). Present only when the surface supplies `sortAvailable` or a
 * saved `sort` — and, by the surface profiles, only on the sidebar.
 */
export const FOLDER_SORT_BY: ResourceActionDefinition = {
  id: 'sort-by',
  group: 'view',
  order: 10,
  label: 'Sort by',
  icon: 'arrowDown',
  availability: (context) => (context.sortAvailable || context.sort ? 'enabled' : 'hidden'),
  panel: (context) => ({
    title: 'Sort by',
    items: SIDEBAR_SORT_OPTIONS.map(({ key, label }) => {
      const sort = effectiveSidebarSort(context.sort);
      const isActive = sort.key === key;
      return {
        id: `${SORT_MENU_ID_PREFIX}${key}`,
        label,
        icon: isActive ? 'tick' : undefined,
        reserveIconSpace: true,
        trailing: isActive && key !== 'manual' && key !== 'kind'
          ? sortDirectionLabel(key, sort.direction)
          : undefined,
      };
    }),
  }),
};

/**
 * The sort choices as plain rows of a menu's own list, under a non-interactive "Sort by" heading — for a menu
 * that has no folder row to build the "Sort by" submenu from (the Folders section's own, which sorts the vault
 * root). The rows are the very ones the folder menu's panel lists (`FOLDER_SORT_BY`): same labels, same tick
 * and direction label for the active key.
 */
export function buildSortByMenuItems(sort?: SidebarSort): OverflowMenuItemConfig[] {
  const context: ResourceActionContext = { status: 'active', sort };
  const items = FOLDER_SORT_BY.panel?.(context).items ?? [];

  return items.map((item, index) => (index === 0 ? { ...item, groupTitle: 'Sort by' } : item));
}
