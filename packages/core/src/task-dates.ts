import { calendarDayAt } from './recurrence.ts';
import { parseTaskState, parseTimeZone, parseUtcTimestamp, parseDateValue } from './contracts.ts';
import type { TaskState, DateValue } from './contracts.ts';

/** Date-only remains a calendar day; timed due dates convert only for display/filtering. */
export function taskDueDay(value: DateValue | undefined, zone: string): string | undefined {
  const timeZone = parseTimeZone(zone);
  if (!value) return undefined;
  const due = parseDateValue(value);
  return due.type === 'date' ? due.date : calendarDayAt(due.at, timeZone);
}

/** Derived facts only. Hosts supply the current instant/zone; no timer or overdue field is stored. */
export function taskDueStatus(value: TaskState, context: { now: string; timeZone: string }): { dueToday: boolean; overdue: boolean } {
  const task = parseTaskState(value), now = parseUtcTimestamp(context.now), timeZone = parseTimeZone(context.timeZone);
  if (!task.due || !task.active) return { dueToday: false, overdue: false };
  const today = calendarDayAt(now, timeZone), dueDay = taskDueDay(task.due, timeZone)!;
  const past = task.due.type === 'date' ? dueDay < today : now > task.due.at;
  return { dueToday: dueDay === today, overdue: !task.completed && past };
}
