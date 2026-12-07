import { useRef, useState } from 'react';
import { CollectionEntryProperties } from '@features/collection/components/entry/CollectionEntryProperties';
import { TaskDatePicker } from '../sidebar/TaskDatePicker';
import { formatTaskDueDateLong, formatTaskDueTime } from '../helpers/formatTaskDueDate';

interface TaskDueDateButtonProps {
  /** The task's raw ISO `YYYY-MM-DD` due date. A task with no due date has no control at all (it gets one in the Edit task modal). */
  readonly date: string;
  readonly readOnly?: boolean;
  /** The task's `HH:MM` due time, if it has one: shown after the date, as the sidebar's rows do ("9 October, 4:00 PM"). */
  readonly time?: string;
  /** True only for an incomplete task whose due date is before today. */
  readonly isOverdue?: boolean;
  /** A date string sets it, null clears it — never moves the task (same contract as the row menu's Change due date). */
  readonly onChange: (date: string | null) => void;
}

/**
 * A dated task's due date control: a clickable `CollectionEntryProperties` value that reads the full date
 * ("9 Oct 2026") and opens the same calendar (TaskDatePicker) the task row menu used, with that date
 * selected, to change or clear it. Its hover pill is a `::before` that extends past the text, so the text
 * lines up with the column title. Clicking never opens the row's note.
 */
export function TaskDueDateButton({ date, time, isOverdue = false, readOnly = false, onChange }: TaskDueDateButtonProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);

  if (readOnly) return <CollectionEntryProperties className={`task-row__due${isOverdue ? ' is-overdue' : ''}`}>{time ? `${formatTaskDueDateLong(date)}, ${formatTaskDueTime(time)}` : formatTaskDueDateLong(date)}</CollectionEntryProperties>;

  return (
    <>
      <CollectionEntryProperties
        ref={anchorRef}
        className={`collection-entry-properties--action task-row__due${isOverdue ? ' is-overdue' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          // The row opens its note on click; this control only opens the calendar.
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {time ? `${formatTaskDueDateLong(date)}, ${formatTaskDueTime(time)}` : formatTaskDueDateLong(date)}
      </CollectionEntryProperties>
      <TaskDatePicker
        anchorRef={anchorRef}
        open={open}
        onClose={() => setOpen(false)}
        date={date}
        onSelect={(selected) => {
          setOpen(false);
          onChange(selected);
        }}
        onClear={() => {
          setOpen(false);
          onChange(null);
        }}
      />
    </>
  );
}
