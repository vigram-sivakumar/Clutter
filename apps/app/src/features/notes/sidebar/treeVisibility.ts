import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { Workspace } from '@core/workspace/Workspace';
import type { Vault } from '@core/vault/models/Vault';
import type { VaultQuery } from '@core/vault/queries/VaultQuery';
import type { ClutterRevealTarget } from '@core/presentation/resource-actions/resourceActionTypes';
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
  return { items, visibleItems, capKey, isCapExpanded, hiddenCount: Math.max(0, items.length - folderItemLimit) };
}

/** Stable identity across draft persistence, reorder and cap changes. */
export function treeItemId(item: TreeLevelItem): string {
  return item.kind === 'folder' ? `folder:${item.folder.id}`
    : item.kind === 'resource' ? `asset:${item.resource.id}`
    : `note:${item.entry.id}`;
}

/** Drafts are reachable rows but not durable bulk-action targets. */
export function treeSelectionId(item: TreeLevelItem): string | undefined {
  return item.kind === 'page' && item.entry.isDraft ? undefined : treeItemId(item);
}

export function treeCapId(parentId: string | null): string {
  return `cap:${parentId ?? ROOT_FOLDER_CAP_KEY}`;
}

type TreeRowIdentity = {
  readonly id: string;
  readonly parentId: string | null;
  readonly selectionId?: string;
};

export type TreeNavigationRow = TreeRowIdentity & (
  | { readonly kind: 'folder'; readonly itemId: string; readonly isEmpty: boolean; readonly isExpanded: boolean }
  | { readonly kind: 'page' | 'resource'; readonly itemId: string }
  | { readonly kind: 'cap' }
);
type FolderRow = Extract<TreeNavigationRow, { kind: 'folder' }>;

export interface TreeProjection {
  readonly levels: ReadonlyMap<string | null, ReturnType<typeof treeLevel>>;
  readonly folders: ReadonlyMap<string, FolderRow>;
  readonly rows: readonly TreeNavigationRow[];
  readonly selectionIds: readonly string[];
}

/** One render-local snapshot of the actual reachable tree. Rendering reads
 * its levels and folder states; navigation reads its depth-first rows;
 * bulk selection is the durable-resource subset, not another traversal.
 * No cached or persisted expansion, ordering, or selection state. */
export function projectTree(
  options: TreeVisibility, workspace: Workspace, rootParentId: string | null = null, sectionExpanded = true
): TreeProjection {
  const levels = new Map<string | null, ReturnType<typeof treeLevel>>();
  const folders = new Map<string, FolderRow>();
  const rows: TreeNavigationRow[] = [];
  const root = treeLevel(options, rootParentId);
  levels.set(rootParentId, root);

  function visit(parentId: string | null, level: ReturnType<typeof treeLevel>) {
    for (const item of level.visibleItems) {
      const identity = { id: treeItemId(item), parentId, selectionId: treeSelectionId(item) };
      if (item.kind !== 'folder') {
        rows.push({ ...identity, kind: item.kind, itemId: item.kind === 'page' ? item.entry.id : item.resource.id });
        continue;
      }
      const folderId = item.folder.id;
      // Only expanded levels need sorting. For a collapsed folder, use
      // the same membership checks as its existing caret/empty policy.
      const child = workspace.isFolderExpanded(folderId) ? treeLevel(options, folderId) : undefined;
      const isEmpty = child ? child.items.length === 0
        : options.membershipSelector.getVisibleChildFolders(folderId).length === 0 &&
          options.membershipSelector.getNotesChildPages(folderId).length === 0 &&
          (!options.showAssets || options.membershipSelector.getVisibleChildResources(folderId).length === 0);
      const row: FolderRow = { ...identity, kind: 'folder', itemId: folderId, isEmpty, isExpanded: child !== undefined && !isEmpty };
      folders.set(folderId, row);
      rows.push(row);
      if (child && row.isExpanded) {
        levels.set(folderId, child);
        visit(folderId, child);
      }
    }
    if (level.hiddenCount > 0) {
      rows.push({ id: treeCapId(parentId), parentId, kind: 'cap' });
    }
  }

  if (sectionExpanded) visit(rootParentId, root);
  return { levels, folders, rows, selectionIds: rows.flatMap(row => row.selectionId === undefined ? [] : [row.selectionId]) };
}

/** One location plan for both admission and rendering, using the exact
 * tree level order (including files and the root's separate note list).
 * Missing/hidden/reserved rows never produce an impossible pending reveal. */
export function planTreeReveal(options: TreeVisibility, vault: Vault, query: VaultQuery, target: ClutterRevealTarget) {
  const entity = target.kind === 'page' ? vault.getPage(target.id) : vault.getResource(target.id);
  if (!entity) return null;
  const ancestorIds = query.getFolderAndAncestorIds(entity.parentId);
  const rowId = target.kind === 'page' ? `note:${target.id}` : `asset:${target.id}`;
  const steps: { parentId: string | null; index: number }[] = [];
  for (const id of ancestorIds) {
    const folder = vault.getFolder(id);
    if (!folder) return null;
    const index = treeLevel(options, folder.parentId).items.findIndex(item => treeItemId(item) === `folder:${id}`);
    if (index < 0) return null;
    steps.push({ parentId: folder.parentId, index });
  }
  if (entity.parentId !== null && ancestorIds[0] !== entity.parentId) return null;
  const index = treeLevel(options, entity.parentId).items.findIndex(item => treeItemId(item) === rowId);
  if (index < 0) return null;
  steps.push({ parentId: entity.parentId, index });
  return { ancestorIds, steps, rowId };
}
