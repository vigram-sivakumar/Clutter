import { sortResources } from '@clutter/core';
import { formatDailyTitle } from '../../../components/calendar/dates/dateDisplay.mjs';

/** Counts from Core's task projection. Keep notes with open tasks; Inbox is not a note. */
export function taskNoteGroups(tasks, pages, pageMetadata, now) {
  const savedPages = new Map(pages.map(page => [page.pageId, page]));
  const metadata = new Map(pageMetadata.map(note => [note.pageId, note]));
  const groups = new Map();
  for (const task of tasks) {
    const id = task.task.noteId;
    if (id === null) continue;
    if (!groups.has(id)) {
      const page = savedPages.get(id), note = metadata.get(id);
      groups.set(id, { ...note, id, pageId: id, resourceType: 'page', resourceId: id,
        title: note?.role === 'daily-note' ? formatDailyTitle(note.day, now) : page?.title || 'New note', completed: 0, total: 0 });
    }
    const group = groups.get(id);
    group.total += 1;
    if (task.task.completed) group.completed += 1;
  }
  return sortResources([...groups.values()].filter(note => note.completed < note.total), { key: 'name', descending: false });
}
