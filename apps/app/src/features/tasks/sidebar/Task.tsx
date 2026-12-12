import { useRef, useState } from 'react';
import { Entry, EntryProps } from '@components/entry/Entry';
import { Checkbox } from '@components/checkbox/Checkbox';
import {
  OverflowMenu,
  type OverflowMenuItemConfig,
} from '@components/menu/OverflowMenu';
import { buildTaskMenu } from '../helpers/buildTaskMenu';
import type { ResourceActionHandlers } from '@core/presentation/resourceActions/resourceActionTypes';
import { TaskDatePicker } from './TaskDatePicker';
import './Task.css';

interface TaskProps extends Omit<EntryProps, 'children'> {
  title?: string;
  dueDate?: string;
  isOverdue?: boolean;

  /**
   * The task's raw ISO `YYYY-MM-DD` date, distinct from `dueDate` (a
   * pre-formatted display string, e.g. "20 Aug" or "20 Aug, 2:30 PM" —
   * the date half drops when it's today or already shown by a date-grouped
   * heading, leaving only the time, if any; see renderTaskRow) — needed
   * as-is so the Change due date calendar can pre-select the currently
   * assigned date.
   */
  date?: string;

  isChecked: boolean;
  readOnly?: boolean;

  onCheckedChange?: (checked: boolean) => void;

  /** Opens the exact same Calendar used elsewhere (TaskDatePicker), to change only this task's due date. A date string sets it, null clears it. Omitted hides the menu item entirely. */
  onChangeDueDate?: (date: string | null) => void;
  /** Opens the task in the Edit task modal. Omitted hides the menu item entirely. */
  onEdit?: () => void;
  /** Opens the task's source note — same action as clicking the row itself. Omitted hides the menu item entirely. */
  onOpenInNote?: () => void;
  /** Inserts an exact copy of the task directly below the original in its source note. Omitted hides the menu item entirely. */
  onDuplicate?: () => void;
  /** Deletes the task's line from its source note. Omitted hides the menu item entirely. */
  onDelete?: () => void;

}

export function Task({
  title,
  dueDate,
  isOverdue,
  date,
  isChecked,
  readOnly = false,
  onCheckedChange,
  onChangeDueDate,
  onEdit,
  onOpenInNote,
  onDuplicate,
  onDelete,
  ...entryProps
}: TaskProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  // Shared by the OverflowMenu trigger and the Change due date calendar —
  // there's only one visible button on this row to anchor either overlay
  // to, so both anchor to it via OverflowMenu's own triggerRef override
  // rather than this component owning two separate trigger buttons.
  const menuAnchorRef = useRef<HTMLButtonElement>(null);

  // Each action is listed only when its caller supplied the operation; the handler map is that
  // same set (ADR-048).
  const handlers: ResourceActionHandlers = {
    ...(onChangeDueDate && { 'change-due-date': () => setIsDatePickerOpen(true) }),
    ...(onEdit && { edit: onEdit }),
    ...(onOpenInNote && { 'open-in-note': onOpenInNote }),
    ...(onDuplicate && { duplicate: onDuplicate }),
    ...(onDelete && { delete: onDelete }),
  };
  const menuItems: OverflowMenuItemConfig[] = buildTaskMenu(handlers, date, 'sidebar');

  return (
    <>
      <Entry
        {...entryProps}
        // Keeps the overflow trigger button visible (Entry's own hover-reveal
        // is pointer-position-based) while this row's menu or date picker is
        // open and the pointer may have moved onto the portaled overlay —
        // same reasoning Note.tsx/Folder.tsx already apply for their own
        // row-owned overlays.
        forceHover={entryProps.forceHover || menuOpen || isDatePickerOpen}
        leading={
          <Checkbox isChecked={isChecked} disabled={readOnly} onCheckedChange={onCheckedChange}
            tabIndex={entryProps.rowNavigation?.tabIndex}
            ariaLabel={entryProps.rowNavigation ? `Complete task: ${title ?? ''}` : undefined} />
        }
        trailing={
          dueDate && (
            <span className={`task__due-date ${isOverdue ? 'is-overdue' : ''}`}>
              {dueDate}
            </span>
          )
        }
        actions={
          <OverflowMenu
            buttonSize="xs"
            buttonProps={entryProps.rowNavigation ? { tabIndex: entryProps.rowNavigation.tabIndex, 'aria-label': 'More actions' } : undefined}
            items={menuItems}
            open={menuOpen}
            onOpenChange={setMenuOpen}
            triggerRef={menuAnchorRef}
            onSelect={(id) => handlers[id]?.()}
            side="bottom"
            alignment="start"
          />
        }
      >
        <span className={`task-title truncate ${isChecked ? 'is-completed' : ''}`}>
          {title ?? ''}
        </span>
      </Entry>

      {onChangeDueDate && (
        <TaskDatePicker
          anchorRef={menuAnchorRef}
          open={isDatePickerOpen}
          onClose={() => setIsDatePickerOpen(false)}
          date={date}
          onSelect={(selected) => {
            setIsDatePickerOpen(false);
            onChangeDueDate(selected);
          }}
          onClear={() => {
            setIsDatePickerOpen(false);
            onChangeDueDate(null);
          }}
        />
      )}
    </>
  );
}
