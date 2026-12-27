import { calendarDayAt } from './recurrence.ts';
import { parseTaskState, parseTimeZone, parseUtcTimestamp } from './contracts.ts';
import type { TaskState } from './contracts.ts';

/** Derived facts only. Hosts supply the current instant/zone; no timer or overdue field is stored. */
export function taskDueStatus(value: TaskState, context: { now: string; timeZone: string }): { dueToday: boolean; overdue: boolean } {
  const task = parseTaskState(value), now = parseUtcTimestamp(context.now), timeZone = parseTimeZone(context.timeZone);
  if (!task.due || !task.active) return { dueToday: false, overdue: false };
  const today = calendarDayAt(now, timeZone), dueDay = task.due.type === 'date' ? task.due.date : calendarDayAt(task.due.at, timeZone);
  const past = task.due.type === 'date' ? dueDay < today : now > task.due.at;
  return { dueToday: dueDay === today, overdue: !task.completed && past };
}
