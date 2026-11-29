import { formatDateDisplay, formatTimeDisplay } from '@shared/helpers/time';
import type { ISODate } from '@shared/helpers/time/types';
import { isValidCalendarDate } from '@shared/helpers/time/helpers/isValidCalendarDate';

/**
 * Renders a task's due date for the Tasks sidebar via the shared `'short'` style — the one place the month
 * is abbreviated: `Today`/`Tomorrow`/`Yesterday`, otherwise day + month with no year in the current year
 * (`2 Sep`), and the last two digits of the year in any other (`2 Sep 27`).
 */
export function formatTaskDueDate(dueDate: ISODate): string {
  // Preserve invalid input for correction rather than formatting a fabricated day.
  return isValidCalendarDate(dueDate) ? formatDateDisplay(dueDate, 'short') : dueDate;
}

/**
 * A task's due date as the shared `'long'` date (`2 September`; the year only in another year) — the same
 * label every other surface uses, with Today/Tomorrow/Yesterday still read by name. Used where there is room
 * for the full date (the All Tasks page), unlike `formatTaskDueDate`'s sidebar-sized label.
 */
export function formatTaskDueDateLong(dueDate: ISODate): string {
  return isValidCalendarDate(dueDate) ? formatDateDisplay(dueDate, 'long') : dueDate;
}

/**
 * Renders a task's `dueTime` (`HH:MM`) via the shared `formatTimeDisplay` — the same locale time-of-day
 * formatter and `new Date(2000, 0, 1, hour, minute)` construction `dateQueryResolver.ts`'s `formatTimeLabel`
 * already uses for an arbitrary time of day with no real calendar date attached.
 */
export function formatTaskDueTime(dueTime: string): string {
  const [hours, minutes] = dueTime.split(':').map(Number);

  return formatTimeDisplay(new Date(2000, 0, 1, hours, minutes));
}
