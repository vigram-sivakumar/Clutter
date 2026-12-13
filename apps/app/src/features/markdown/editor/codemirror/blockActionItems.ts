import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';

/** Occurrence actions, deliberately separate from source-resource actions.
 * A host binds the exact live block transaction; these are presentation facts only. */
export const REMOVE_BLOCK_ACTION = { id: 'remove-embed', label: 'Remove', icon: 'trash', variant: 'danger' } as const satisfies OverflowMenuItemConfig;
export const CONVERT_NOTE_EMBED_ACTION = { id: 'turn-into-wikilink', label: 'Turn into WikiLink', icon: 'link' } as const satisfies OverflowMenuItemConfig;

export function editSourceAction(label: 'Edit source' | 'Hide source'): OverflowMenuItemConfig {
  return { id: 'edit-source', label, icon: 'edit' };
}
