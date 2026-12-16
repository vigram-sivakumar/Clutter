import { useSyncExternalStore } from 'react';
import { createStoredPreference } from './storedPreference';
import {
  parseItemLimitChoice,
  toFolderItemLimit,
  type FolderItemLimitChoice,
} from './folderItemLimitPreference';

/**
 * How many tasks each Tasks sidebar list shows before the rest sit behind its "N more" row: the same choices the folder
 * "Show" setting offers (5, 10, 15, 20 or `'all'`), kept as its own app-wide choice (raw per-value localStorage, with a
 * change notification, like the folder one). The list is a section, or — with Group by due date on — each date group; the
 * one choice applies to both, so switching grouping never resets it. The default is 5, and what a missing, cleared or
 * unrecognised stored value means; choosing it removes the saved value.
 */
export type TaskItemLimitChoice = FolderItemLimitChoice;

export const DEFAULT_TASK_ITEM_LIMIT_CHOICE: TaskItemLimitChoice = 5;

const STORAGE_KEY = 'clutter-task-item-limit';

export const {
  read: readTaskItemLimitChoice,
  write: writeTaskItemLimitChoice,
  subscribe: subscribeTaskItemLimitChoice,
} = createStoredPreference<TaskItemLimitChoice>(STORAGE_KEY, DEFAULT_TASK_ITEM_LIMIT_CHOICE, (stored) =>
  parseItemLimitChoice(stored, DEFAULT_TASK_ITEM_LIMIT_CHOICE)
);

/** The cap as a count: `Infinity` for "Show all", so `length > limit` is never true. */
export function useTaskItemLimit(): number {
  return toFolderItemLimit(useSyncExternalStore(subscribeTaskItemLimitChoice, readTaskItemLimitChoice));
}
