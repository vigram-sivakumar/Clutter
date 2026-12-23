// Temporary sample notes for the folder table stories (mock data uses food emoji).
/** Sample folder source for `folderNotes`. The two cover images are supplied by the caller (a story's offline data URIs). */
export const folderSource = ({ wide, square }) => ({
  folderId: 'fruit',
  pages: [
    { pageId: 'a', kind: 'note', title: 'Fruit', cover: { provider: 'link', src: wide } },
    { pageId: 'b', kind: 'note', title: 'Garden plan', cover: { provider: 'link', src: square } },
    { pageId: 'c', kind: 'note', title: 'Reading list' },
    { pageId: 'd', kind: 'note', title: 'An older note from last year' },
  ],
  pageMetadata: [
    { pageId: 'a', parentFolderId: 'fruit', description: 'Apples, pears and plums', icon: null },
    { pageId: 'b', parentFolderId: 'fruit', description: 'Beds, soil and watering', icon: { type: 'emoji', emoji: '🥕' } },
    { pageId: 'c', parentFolderId: 'fruit', description: null, icon: null },
    { pageId: 'd', parentFolderId: 'fruit', description: null, icon: null },
  ],
  resourceMetadata: [
    { resourceType: 'page', resourceId: 'a', createdAt: '2026-12-02T09:00:00Z', lastEditedAt: '2026-12-21T09:00:00Z', lastOpenedAt: '2026-12-22T09:00:00Z' },
    { resourceType: 'page', resourceId: 'b', createdAt: '2026-11-28T09:00:00Z', lastEditedAt: '2026-12-20T09:00:00Z', lastOpenedAt: '2026-12-20T10:00:00Z' },
    { resourceType: 'page', resourceId: 'c', createdAt: '2026-10-03T09:00:00Z', lastEditedAt: '2026-12-14T09:00:00Z', lastOpenedAt: null },
    { resourceType: 'page', resourceId: 'd', createdAt: '2025-03-01T09:00:00Z', lastEditedAt: '2025-03-02T09:00:00Z', lastOpenedAt: '2025-03-02T09:00:00Z' },
  ],
});

/** Sample subfolders of the `fruit` folder for the folder card stories (the counts come from `childFolders`). */
export const subfolderSource = {
  folderId: 'fruit',
  folders: [
    { folderId: 'fruit', parentFolderId: null, name: 'Fruit', status: 'active' },
    { folderId: 'berries', parentFolderId: 'fruit', name: 'Berries', icon: { type: 'emoji', emoji: '🍓' }, status: 'active' },
    { folderId: 'citrus', parentFolderId: 'fruit', name: 'Citrus', icon: { type: 'emoji', emoji: '🍋' }, status: 'active' },
    { folderId: 'stone', parentFolderId: 'fruit', name: 'Stone fruit with a much longer name than fits on one line', icon: null, status: 'active' },
    { folderId: 'wild', parentFolderId: 'berries', name: 'Wild', status: 'active' },
  ],
  pages: [{ pageId: 'x', kind: 'note' }, { pageId: 'y', kind: 'note' }, { pageId: 'z', kind: 'note' }],
  pageMetadata: [
    { pageId: 'x', parentFolderId: 'berries' }, { pageId: 'y', parentFolderId: 'berries' }, { pageId: 'z', parentFolderId: 'citrus' },
  ],
  resourceMetadata: [],
};
