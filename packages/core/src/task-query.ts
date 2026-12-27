import { Fault, parseTimeZone, parseUtcTimestamp } from './contracts.ts';
import type { TaskList, TaskListCommand, TaskState, TaskSummary } from './contracts.ts';
import type { PageEngine, SpaceStore } from './ports.ts';
import { taskDueDay, taskDueStatus } from './task-dates.ts';
import { taskOwnerAllowsDiscovery } from './task-visibility.ts';

/** One membership policy for Core projection and peer reply validation. */
export function taskMatchesQuery(task: TaskState, query: Pick<TaskListCommand, 'filter' | 'completed'>, context: TaskList['context']): boolean {
  if (!task.active || (query.completed !== undefined && task.completed !== query.completed)) return false;
  const filter = query.filter;
  if (!filter || filter.type === 'all') return true;
  if (filter.type === 'inbox') return task.noteId === null;
  if (filter.type === 'note') return task.noteId === filter.noteId;
  if (filter.type === 'day') return taskDueDay(task.due, context.timeZone) === filter.day;
  const status = taskDueStatus(task, context);
  return !task.completed && (status.dueToday || status.overdue);
}

/** Read accepted roots through the existing owner. No retained index or body copy.
 * Identity ordering is transport pagination; screens own their display ordering.
 */
export function queryTasks(store: SpaceStore, engine: PageEngine, query: TaskListCommand, value: TaskList['context']): TaskList {
  const context = { now: parseUtcTimestamp(value.now), timeZone: parseTimeZone(value.timeZone) };
  if (query.filter?.type === 'focus' && query.completed === true) throw new Fault('INVALID_REQUEST');
  const notes = new Map<string, boolean>();
  const visibleNote = (noteId: string) => {
    if (!notes.has(noteId)) notes.set(noteId, store.noteStatus(noteId) === 'active' && taskOwnerAllowsDiscovery(noteId, store));
    return notes.get(noteId)!;
  };
  if (query.filter?.type === 'note') {
    const note = store.load(query.filter.noteId);
    if (!note) throw new Fault('NOT_FOUND');
    if (note.kind !== 'note') throw new Fault('NOTE_REQUIRED');
    if (!visibleNote(note.pageId)) return { tasks: [], context };
  }
  const limit = query.limit ?? 50, tasks: TaskSummary[] = [];
  let after = query.afterId ?? '';
  for (;;) {
    const roots = store.list(after, 100);
    for (const root of roots) {
      after = root.pageId;
      if (root.kind !== 'task') continue;
      const fields = engine.project(root), task = fields.task;
      if (!task) throw new Fault('TASKS_UNAVAILABLE');
      if (!taskMatchesQuery(task, query, context) || (task.noteId !== null && !visibleNote(task.noteId))) continue;
      if (tasks.length === limit) return { tasks, context, next: tasks.at(-1)!.pageId };
      tasks.push({ pageId: root.pageId, kind: 'task', title: fields.title, head: root.head, sequence: root.sequence,
        task, ...taskDueStatus(task, context), ...(fields.cover ? { cover: fields.cover } : {}) });
    }
    if (roots.length < 100) return { tasks, context };
  }
}
