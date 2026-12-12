import type { RefObject } from 'react';
import type { TaskOperations } from '@core/application/task/TaskOperations';
import type { SourcedTask } from '@core/application/page/EffectivePageState';
import { formatTaskTitle } from '../helpers/formatTaskTitle';
import { NewTaskDialog } from './NewTaskDialog';

/**
 * The Edit task modal for one task — the one existing edit path, opened from a task's Edit button in the Task
 * Collection and from Edit in a task's menu (sidebar and collection alike). It edits the task's own line in
 * place (ADR-044 — a due date never moves it).
 */
export function EditTaskDialog({
  task,
  taskOperations,
  onClose,
  returnFocusRef,
}: {
  readonly task: SourcedTask;
  readonly taskOperations: Pick<TaskOperations, 'update'>;
  readonly onClose: () => void;
  readonly returnFocusRef?: RefObject<HTMLElement>;
}) {
  return (
    <NewTaskDialog
      open
      onClose={onClose}
      returnFocusRef={returnFocusRef}
      editing={{ title: formatTaskTitle(task.text, task.dueDate, task.dueTime), dueDate: task.dueDate }}
      onSaveTask={(title, dueDate) => taskOperations.update(task, { title, dueDate })}
    />
  );
}
