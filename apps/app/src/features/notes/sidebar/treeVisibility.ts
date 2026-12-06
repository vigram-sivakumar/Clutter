import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { Workspace } from '@core/workspace/Workspace';
import type { VaultResource } from '@core/vault/models/VaultResource';
import type { SidebarSort } from '@core/properties/sidebarSort';
import { levelEntries, type LevelEntry } from './sidebarSort';

export const ROOT_FOLDER_CAP_KEY = '__root__';
export type TreeLevelItem = LevelEntry | { readonly kind: 'resource'; readonly resource: VaultResource };
export interface TreeVisibility {
  membershipSelector: MembershipSelector;
  showAssets: boolean;
  folderItemLimit: number;
  expandedFolders: readonly string[];
  dragRevealedCaps: readonly string[];
  getFolderSort?(parentId: string | null): SidebarSort | undefined;
  getLevelOrder?(parentId: string | null): readonly string[] | undefined;
}

/** The tree's actual ordered level and cap. Both rendering and selection consume this projection. */
export function treeLevel(options: TreeVisibility, parentId: string | null) {
  const { membershipSelector, showAssets, folderItemLimit, expandedFolders, dragRevealedCaps, getFolderSort, getLevelOrder } = options;
  const sort = getFolderSort?.(parentId);
  const resources = !showAssets ? [] : parentId === null
    ? membershipSelector.getRootResources() : membershipSelector.getVisibleChildResources(parentId);
  const items: TreeLevelItem[] = [
    ...levelEntries(membershipSelector, parentId, sort, sort?.key === 'manual' ? getLevelOrder?.(parentId) : undefined),
    ...(parentId === null ? membershipSelector.getNotesChildPages(null).map((entry): TreeLevelItem => ({ kind: 'page', entry })) : []),
    ...resources.map((resource): TreeLevelItem => ({ kind: 'resource', resource })),
  ];
  const capKey = parentId ?? ROOT_FOLDER_CAP_KEY;
  const isCapExpanded = expandedFolders.includes(capKey) || dragRevealedCaps.includes(capKey);
  const visibleItems = isCapExpanded ? items : items.slice(0, folderItemLimit);
  return { items, visibleItems, capKey, isCapExpanded };
}

/** Drafts are not durable bulk-action targets; kind-prefixed ids keep the tree's namespaces distinct. */
export function treeSelectionId(item: TreeLevelItem): string | undefined {
  return item.kind === 'folder' ? `folder:${item.folder.id}`
    : item.kind === 'resource' ? `asset:${item.resource.id}`
    : item.entry.isDraft ? undefined : `note:${item.entry.id}`;
}

/** Depth-first displayed order, not hidden descendants or the rows behind a cap. */
export function visibleTreeSelectionIds(options: TreeVisibility, workspace: Workspace, sectionExpanded: boolean): string[] {
  if (!sectionExpanded) return [];
  const ids: string[] = [];
  const visit = (parentId: string | null) => {
    for (const item of treeLevel(options, parentId).visibleItems) {
      const id = treeSelectionId(item);
      if (id !== undefined) ids.push(id);
      if (item.kind === 'folder' && workspace.isFolderExpanded(item.folder.id)) visit(item.folder.id);
    }
  };
  visit(null);
  return ids;
}
