import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether the Tasks sidebar splits the tasks of each of its sections (Today, Overdue, Upcoming) into one group per due
 * date, oldest first, instead of one flat list. Off by default. App-wide, not per-Space, like the Show emoji and Date
 * format choices: raw per-value localStorage with a change notification so the sidebar follows a change made in Settings
 * without a restart.
 *
 * Presentation only: which tasks are in a section and their order come from `groupTasks` either way, and the collection
 * pages are never affected. Nothing is written to a task or a note.
 */
export const DEFAULT_GROUP_TASKS_BY_DUE_DATE = false;

const STORAGE_KEY = 'clutter-group-tasks-by-due-date';

export const {
  read: readGroupTasksByDueDate,
  write: writeGroupTasksByDueDate,
  subscribe: subscribeGroupTasksByDueDate,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_GROUP_TASKS_BY_DUE_DATE);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function useGroupTasksByDueDate(): boolean {
  return useSyncExternalStore(
    subscribeGroupTasksByDueDate,
    readGroupTasksByDueDate
  );
}
