import { Fault } from './contracts.ts';
import type { DateValue, RecurrenceRule, TaskRepeat, TaskState } from './contracts.ts';
import { calendarDayAt, nextRecurrence } from './recurrence.ts';

/** Task configuration reuses the global engine; no per-preset calendar logic. */
export function configureTaskRepeat(due: DateValue | undefined, value: RecurrenceRule): TaskRepeat {
  if (!due) throw new Fault('TASK_DUE_REQUIRED');
  if (value.frequency === 'monthly' && value.invalidDate === 'omit') throw new Fault('INVALID_REQUEST');
  const rule = value.frequency === 'monthly' ? { ...value, invalidDate: 'previous' as const } : value;
  nextRecurrence({ anchor: due, rule, after: due.type === 'date' ? due.date : due.at });
  return { anchor: due, rule };
}

/** A completion changes only the accepted task fields. Existing root revisions
 * and receipts provide durability, without a separate completion log or Undo.
 */
export function completeRepeatingTask(task: TaskState, context: { now: string; timeZone: string }): TaskState {
  if (!task.active || !task.due || !task.repeat || task.due.type !== task.repeat.anchor.type)
    throw new Fault('INVALID_REQUEST');
  const current = task.due.type === 'date' ? task.due.date : task.due.at;
  const completed = task.due.type === 'date' ? calendarDayAt(context.now, context.timeZone) : context.now;
  const next = nextRecurrence({ ...task.repeat, after: current > completed ? current : completed });
  return next ? { ...task, due: next, completed: false } : { ...task, completed: true };
}
