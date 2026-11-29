import type { TaskOccurrence } from '@core/vault/models/occurrences';

/**
 * Every completed task, regardless of when it was completed, sorted
 * newest-completed-first (Completed collection view). Consumes the
 * existing `completedAt` metadata only; a completed task with no
 * `completedAt` (e.g. hand-edited markdown that checked the box without
 * the metadata) sorts last rather than being dropped.
 */
export function getCompletedTasks<T extends TaskOccurrence>(
  tasks: readonly T[]
): readonly T[] {
  return tasks
    .filter((task) => task.completed)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
}
