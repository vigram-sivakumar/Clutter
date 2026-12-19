import { Fault } from './contracts.ts';
import type { Folder, FolderStatus } from './contracts.ts';

/** Own flags are retained; ancestors determine visibility without rewriting descendants. */
export function resolveFolderStatuses(folders: readonly Folder[]): Map<string, FolderStatus> {
  const byId = new Map(folders.map(folder => [folder.folderId, folder]));
  const result = new Map<string, FolderStatus>();
  for (const folder of folders) {
    const path: Folder[] = [], seen = new Set<string>();
    let current: Folder | undefined = folder;
    while (current && !result.has(current.folderId)) {
      if (seen.has(current.folderId)) throw new Fault('FOLDER_CYCLE');
      seen.add(current.folderId); path.push(current);
      current = current.parentFolderId ? byId.get(current.parentFolderId) : undefined;
    }
    let inherited: FolderStatus = current ? result.get(current.folderId)! : 'active';
    for (const item of path.reverse()) {
      inherited = inherited === 'trashed' || item.trashedAt ? 'trashed'
        : inherited === 'archived' || item.archivedAt ? 'archived' : 'active';
      result.set(item.folderId, inherited);
    }
  }
  return result;
}
