import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';

/** Group already-admitted canonical file actions without changing their
 * ids, handlers, dividers, permissions or existing Copy path submenu. */
export function mediaFileMenuPanel(items: OverflowMenuItemConfig[]): OverflowMenuItemConfig[] {
  if (!items.length) return [];
  return [{
    id: 'media-file', label: 'File', icon: 'folder',
    panel: { title: 'File', closeOnSelect: true, items: items.map((item, index) => ({
      ...item, separatorBefore: index > 0 && item.separatorBefore,
    })) },
  }];
}
