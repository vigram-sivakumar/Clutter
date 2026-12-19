import type { Folder } from './contracts.ts';
import { folderNameKey } from './contracts.ts';

/** Read-only move policy shared by destination feedback and the storage transaction. */
export function folderMoveError(folder: Folder, folders: readonly Folder[], destinationSpaceId: string, parentFolderId: string | null):
  'FOLDER_CYCLE' | 'FOLDER_PARENT_NOT_FOUND' | 'FOLDER_NAME_EXISTS' | null {
  const byId = new Map(folders.map(item => [item.folderId, item]));
  if (parentFolderId) {
    const parent = byId.get(parentFolderId);
    if (!parent || parent.spaceId !== destinationSpaceId || parent.area !== folder.area) return 'FOLDER_PARENT_NOT_FOUND';
    const seen = new Set<string>();
    let current: Folder | undefined = parent;
    while (current) {
      if (current.folderId === folder.folderId || seen.has(current.folderId)) return 'FOLDER_CYCLE';
      seen.add(current.folderId);
      current = current.parentFolderId ? byId.get(current.parentFolderId) : undefined;
    }
  }
  return folders.some(item => item.folderId !== folder.folderId && item.spaceId === destinationSpaceId &&
    item.area === folder.area && item.parentFolderId === parentFolderId && folderNameKey(item.name) === folderNameKey(folder.name))
    ? 'FOLDER_NAME_EXISTS' : null;
}
