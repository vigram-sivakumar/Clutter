import { sortResources } from '@clutter/core';
import { formatDailyTitle } from '../../../components/calendar/dates/dateDisplay.mjs';

/** Presentation groups of Core's open-task projection. Inbox is not a note. */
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
        title: note?.role === 'daily-note' ? formatDailyTitle(note.day, now) : page?.title || 'New note', tasks: [] });
    }
    groups.get(id).tasks.push(task);
  }
  return sortResources([...groups.values()], { key: 'name', descending: false });
}
