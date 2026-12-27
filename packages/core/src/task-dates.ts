import { Fault, parseTaskState, parseTimeZone, parseUtcTimestamp } from './contracts.ts';
import type { TaskState } from './contracts.ts';

/** Derived facts only. Hosts supply the current instant/zone; no timer or overdue field is stored. */
export function taskDueStatus(value: TaskState, context: { now: string; timeZone: string }): { dueToday: boolean; overdue: boolean } {
  const task = parseTaskState(value), now = parseUtcTimestamp(context.now), timeZone = parseTimeZone(context.timeZone);
  if (!task.due || !task.active) return { dueToday: false, overdue: false };
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone, calendar: 'iso8601', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', era: 'short' });
  const localDay = (instant: string) => {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
    const year = parts.era === 'BC' ? 1 - Number(parts.year) : Number(parts.year);
    if (year < 0 || year > 9999) throw new Fault('INVALID_REQUEST');
    return String(year).padStart(4, '0') + '-' + parts.month + '-' + parts.day;
  };
  const today = localDay(now), dueDay = task.due.type === 'date' ? task.due.date : localDay(task.due.at);
  const past = task.due.type === 'date' ? dueDay < today : now > task.due.at;
  return { dueToday: dueDay === today, overdue: !task.completed && past };
}
