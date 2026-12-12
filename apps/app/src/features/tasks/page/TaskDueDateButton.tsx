import { useRef, useState } from 'react';
import { Button } from '@components/button/Button';
import { CollectionEntryProperties } from '@features/collection/components/entry/CollectionEntryProperties';
import { TaskDatePicker } from '../sidebar/TaskDatePicker';
import { formatTaskDueDateLong, formatTaskDueTime } from '../helpers/formatTaskDueDate';

interface TaskDueDateButtonProps {
  /** The task's raw ISO `YYYY-MM-DD` due date. Undated tasks use the title calendar. */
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
 * The trailing date mention uses the shared Button and existing task date formatter.
 * It opens the same TaskDatePicker as the title calendar. Locked tasks show plain metadata.
 * The @ prefix is presentation only, not a change to Markdown or the stored date.
 */
export function TaskDueDateButton({ date, time, isOverdue = false, readOnly = false, onChange }: TaskDueDateButtonProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const label = `@${formatTaskDueDateLong(date)}${time ? `, ${formatTaskDueTime(time)}` : ''}`;
  const className = `task-row__due${isOverdue ? ' is-overdue' : ''}`;

  if (readOnly) return <CollectionEntryProperties className={className}>{label}</CollectionEntryProperties>;

  return (
    <>
      <Button
        ref={anchorRef}
        variant="ghost"
        size="xs"
        className={className}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          // The row opens its note on click; this control only opens the calendar.
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {label}
      </Button>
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
