/** What a collection page shows, as plain data. The shell draws a part only when its value is present, so
 * a view that has no icon, name editing or menu simply leaves that field out. */

const notFound = { title: 'Folder not found', missing: true };

/** A folder: its own name, icon and trash state. `folder` is the Core folder record, or undefined when the
 * saved layout points at a folder that no longer exists. */
export function folderDescriptor(folder) {
  if (!folder) return notFound;
  const trashed = folder.status === 'trashed';
  return {
    title: folder.name,
    // A trashed folder is read-only: the page offers Restore instead of editing.
    titleEditable: !trashed,
    icon: folder.icon,
    iconEditable: !trashed,
    description: folder.description?.trim() || undefined,
    descriptionEditable: !trashed,
    banner: trashed ? { variant: 'danger', message: 'This folder is in Trash.', action: 'restore' } : undefined,
    resource: { kind: 'folder', id: folder.folderId, favorite: folder.favorite, status: folder.status, revision: folder.revision, icon: folder.icon },
  };
}

/** System views are fixed: a label only, no icon, no rename, no description and no menu for now. Anything a
 * later view needs (an icon, actions, a body) is one more field here, drawn by the same shell. */
const systemViews = {
  unsorted: { title: 'Inbox', glyph: 'tray' },
  templates: { title: 'Templates', glyph: 'template' },
  assets: { title: 'Assets', glyph: 'layers' },
  'task-inbox': { title: 'Inbox', glyph: 'tray' },
  'task-today': { title: 'Today', glyph: 'calendarToday' },
  'task-week': { title: 'Week', glyph: 'calendarDots' },
  tasks: { title: 'Tasks', glyph: 'circleTick' },
  'new-tab': { title: 'New tab', glyph: 'plus' },
};

/** A system view by its location ID, or a not-found page for an ID this build does not know. */
export function viewDescriptor(viewId) {
  return Object.hasOwn(systemViews, viewId) ? { ...systemViews[viewId] } : { title: 'View not found', missing: true };
}

/** The breadcrumb path of a folder: its ancestors outermost first, then the folder itself. */
export function folderPath(folders, folderId) {
  const path = [];
  for (let at = folders.find(item => item.folderId === folderId), guard = 0; at && guard < 100; guard++) {
    path.unshift(at);
    at = at.parentFolderId ? folders.find(item => item.folderId === at.parentFolderId) : undefined;
  }
  return path;
}
