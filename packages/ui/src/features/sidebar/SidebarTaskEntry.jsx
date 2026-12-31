import React from 'react';
import { Entry } from '../../components/entry/Entry.jsx';
import { Checkbox } from '../../components/checkbox/Checkbox.jsx';
import { TaskDueDate, TaskNoteDetail } from '../tasks/TaskRowDetails.jsx';

/** One Entry surface; its nested checkbox retains native completion activation. */
export function SidebarTaskEntry({
  task,
  navigationId = task.pageId,
  level = 0,
  selected = false,
  now,
  onOpen,
  onComplete,
  isBusy = false,
  disabled = false,
  isChecked = false,
  showDueDate = true,
  note,
  onOpenNote,
}) {
  const title = task.title || 'New task';
  const due = task.task.due;
  return (
    <Entry
      className="sidebar-task-entry"
      data-task-id={task.pageId}
      aria-busy={isBusy || undefined}
      navigationId={navigationId}
      level={level}
      selected={selected}
      disabled={disabled || isBusy || !onOpen}
      onClick={onOpen ? () => onOpen(task) : undefined}
      leading={<Checkbox
        ariaLabel={`${isChecked ? 'Reopen' : 'Complete'} task: ${title}`}
        isChecked={isChecked}
        disabled={disabled || isBusy || !onComplete}
        onCheckedChange={() => onComplete(task)}
      />}
      hideTrailingOnHover={false}
      trailing={(showDueDate && due) || note ? <span className="task-row-details">
        {showDueDate && due && <TaskDueDate due={due} now={now} overdue={task.overdue} />}
        {note && <TaskNoteDetail item={note} onOpen={disabled || isBusy ? undefined : onOpenNote} />}
      </span> : undefined}
    >
      <span className="truncate" title={title}>{title}</span>
    </Entry>
  );
}
