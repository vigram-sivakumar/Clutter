import { folderPath } from '../collection/collectionDescriptors.mjs';

/** Where a page or folder lives, outermost first, as plain entries: `{ kind: 'view', id }`, `{ kind: 'folder', folder }` or
 * `{ kind: 'page', pageId }`. It only reads saved records; the caller names, draws and opens each entry. */

/** A folder's path, ending with the folder itself. A Templates folder's path starts at the Templates view. */
export function folderLocation(folderRecords, folderId) {
  const folders = folderPath(folderRecords, folderId);
  return [
    ...(folders.at(-1)?.area === 'templates' ? [{ kind: 'view', id: 'templates' }] : []),
    ...folders.map((folder) => ({ kind: 'folder', folder })),
  ];
}

/** What contains a note: its folders, else the view that lists notes with no folder. A Daily Note has no container, and a note
 * whose metadata has not loaded has no known one. */
function noteParents(folderRecords, metadata) {
  if (!metadata || metadata.role === 'daily-note') return [];
  if (metadata.parentFolderId) return folderLocation(folderRecords, metadata.parentFolderId);
  return [{ kind: 'view', id: metadata.role === 'template' ? 'templates' : 'unsorted' }];
}

/** What contains a page. A task has no folder of its own: its parent is the note that owns it (`ownerNoteId`), under that
 * note's own parents. A task with no owner note has no parent. */
export function pageParents({ folderRecords, metadataFor, pageId, kind, ownerNoteId }) {
  if (ownerNoteId) return [...noteParents(folderRecords, metadataFor(ownerNoteId)), { kind: 'page', pageId: ownerNoteId }];
  return kind === 'task' ? [] : noteParents(folderRecords, metadataFor(pageId));
}
