import type { Folder } from './contracts.ts';

/** Read-only move policy shared by destination feedback and the storage transaction. */
export function folderMoveError(folder: Folder, folders: readonly Folder[], destinationSpaceId: string, parentFolderId: string | null):
  'FOLDER_CYCLE' | 'FOLDER_PARENT_NOT_FOUND' | null {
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
  return null;
}
