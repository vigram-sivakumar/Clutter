import type { SortDirection } from '@core/properties/collectionSort';
import { classifyDueDate } from './taskDueDate';

/** Exact task calendar-date groups (due or completed); stable rows, oldest first by default, missing/invalid last. */
export function groupByTaskDueDate<T>(
  items: readonly T[],
  dueDateOf: (item: T) => string | undefined,
  direction: SortDirection = 'up',
) {
  const byDate = new Map<string, T[]>();
  for (const item of items) {
    const dueDate = dueDateOf(item);
    const date = classifyDueDate(dueDate) === 'unscheduled' ? '' : dueDate!;
    const group = byDate.get(date);
    if (group) group.push(item);
    else byDate.set(date, [item]);
  }
  return [...byDate.keys()]
    .sort((a, b) => a === '' ? 1 : b === '' ? -1 : direction === 'down' ? b.localeCompare(a) : a.localeCompare(b))
    .map((date) => ({ date, items: byDate.get(date)! }));
}
