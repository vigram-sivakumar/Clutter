import type { TaskOccurrence } from '@core/vault/models/occurrences';
import { classifyDueDate } from './taskDueDate';
import { formatTaskTitle } from './formatTaskTitle';

export type TaskGroups = {
  today: readonly TaskOccurrence[];
  // Due before today. The sidebar only groups incomplete tasks.
  overdue: readonly TaskOccurrence[];
  upcoming: readonly TaskOccurrence[];
  // The unplanned subset of `upcoming`, exposed as its own sidebar section.
  unscheduled: readonly TaskOccurrence[];
};

/**
 * Display preferences shared with the task collection renderer. The sidebar
 * now always excludes completed tasks; only `hiddenGroups` affects its
 * presentation. The legacy completion fields remain readable for existing
 * Inbox collection preferences.
 */
export interface TaskDisplayConfig {
  readonly showCompleted: boolean;
  readonly autoSortCompleted: boolean;
  /**
   * Sidebar sections hidden by the saved sidebar display preference. Presentation only:
   * `groupTasks` ignores it (membership is unchanged) and `renderTasksByDate` reads it.
   * Absent means every group is shown.
   */
  readonly hiddenGroups?: readonly TaskGroupId[];
}

/** The collapsible sections the Tasks sidebar groups tasks into, in display order. */
export const TASK_GROUP_IDS = ['today', 'overdue', 'upcoming', 'unscheduled'] as const;
export type TaskGroupId = (typeof TASK_GROUP_IDS)[number];
/**
 * What a sidebar list's "N more" expansion is keyed by: a whole section (`overdue`), or — with Group by due date on — one
 * date group inside it (`overdue:2026-08-01`). Each key expands on its own.
 */
export type TaskExpansionKey = TaskGroupId | `${TaskGroupId}:${string}`;
/**
 * The groups the Tasks settings page lets the user switch off — every group but Today, which always stays
 * visible. Anything else (a stale persisted `today`, a hand-edited file) is ignored on load, so Today
 * can never end up hidden with no way to bring it back.
 */
export const HIDEABLE_TASK_GROUP_IDS: readonly TaskGroupId[] = TASK_GROUP_IDS.filter((id) => id !== 'today');

/**
 * Default presentation: all task groups except Unplanned are shown in the sidebar.
 */
export const DEFAULT_TASK_DISPLAY_CONFIG: TaskDisplayConfig = {
  showCompleted: true,
  autoSortCompleted: false,
  hiddenGroups: ['unscheduled'],
};

// Due-date interpretation is centralized in taskDueDate.ts; each active task
// is classified once below, using the same rules as the collection datasets.
// Case-insensitive A→Z, against the same displayed-title string the
// sidebar row itself renders (formatTaskTitle — hides the one bare-date
// occurrence that produced dueDate, leaves everything else, including
// other Markdown syntax, untouched) rather than raw `text`, so sort order
// matches what's actually on screen. Array.prototype.sort's stability
// (guaranteed since ES2019) is what preserves existing relative order for
// identical titles — no explicit tie-break needed here.
function byTitle(a: TaskOccurrence, b: TaskOccurrence): number {
  return formatTaskTitle(a.text, a.dueDate, a.dueTime).localeCompare(
    formatTaskTitle(b.text, b.dueDate, b.dueTime),
    undefined,
    { sensitivity: 'base' }
  );
}

// Time ascending, a timed task always before a time-less one on the same
// date (the explicit boolean check below, not a string-sort trick — never
// invented by treating a missing time as midnight), falling through to
// byTitle for a further tie. Never invents a time for an undated task:
// this only ever compares tasks that already share a due date
// (byDueDateThenTitle's tie-break, and Today's own sort, where every
// member shares today's date by construction).
function byTimeThenTitle(a: TaskOccurrence, b: TaskOccurrence): number {
  const aHasTime = a.dueTime !== undefined;
  const bHasTime = b.dueTime !== undefined;

  if (aHasTime !== bHasTime) {
    return aHasTime ? -1 : 1;
  }

  const timeComparison = aHasTime && bHasTime ? a.dueTime.localeCompare(b.dueTime) : 0;

  return timeComparison !== 0 ? timeComparison : byTitle(a, b);
}

// Due date ascending, then time (byTimeThenTitle, which also carries the
// title tie-break) — the Group → Due date → Time → Title hierarchy every
// dated section (Overdue, Upcoming's scheduled tasks) sorts by.
function byDueDateThenTitle(a: TaskOccurrence, b: TaskOccurrence): number {
  const dateComparison = a.dueDate!.localeCompare(b.dueDate!);

  return dateComparison !== 0 ? dateComparison : byTimeThenTitle(a, b);
}

/**
 * Groups only active tasks into the Tasks sidebar's Today/Overdue/Upcoming sections
 * (plus Upcoming's Unplanned subset). Completed tasks are available in the Tasks
 * collection's dedicated Completed tab and never appear in the sidebar.
 *
 * Ordering follows Group → Due date → Time → Title. Today sorts by time then title;
 * Overdue and Upcoming's scheduled tasks sort chronologically by due date, then
 * time and title. Unplanned tasks retain their source order at the end of Upcoming.
 */

export function groupTasks(
  tasks: readonly TaskOccurrence[],
  _config?: TaskDisplayConfig
): TaskGroups {
  const today: TaskOccurrence[] = [];
  const overdue: TaskOccurrence[] = [];
  const scheduled: TaskOccurrence[] = [];
  const unscheduled: TaskOccurrence[] = [];

  for (const task of tasks) {
    if (task.completed) continue;

    switch (classifyDueDate(task.dueDate)) {
      case 'today': today.push(task); break;
      case 'past': overdue.push(task); break;
      case 'future': scheduled.push(task); break;
      case 'unscheduled': unscheduled.push(task); break;
    }
  }

  return {
    today: today.sort(byTimeThenTitle),
    overdue: overdue.sort(byDueDateThenTitle),
    upcoming: [...scheduled.sort(byDueDateThenTitle), ...unscheduled],
    unscheduled,
  };
}
