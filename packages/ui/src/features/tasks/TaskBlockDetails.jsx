import React, { useId, useRef, useState } from 'react';
import { Progress } from '../../components/progress/Progress.jsx';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { Overlay } from '../../components/overlay/Overlay';
import { Menu } from '../../components/menu/Menu';
import { MenuGroupTitle } from '../../components/menu/MenuGroupTitle';
import { MenuItem } from '../../components/menu/MenuItem';

const PRIORITIES = [
  { value: null, label: 'None' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

/** Controlled task priority input. Core owns the accepted value and write. */
function TaskPriority({ value, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const anchor = useRef(null);
  const priority = value ?? null;
  const icon = priority ? 'flagFilled' : 'flag';
  const label = PRIORITIES.find(item => item.value === priority)?.label ?? 'None';

  return <>
    <Button ref={anchor} className={`task-priority__trigger task-priority__trigger--${priority ?? 'none'}`}
      size="xs" variant="ghost" isIconOnly isActive={open} disabled={disabled}
      aria-label={`Priority: ${label}`} title={`Priority: ${label}`}
      aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(true)}>
      <AppIcon icon={icon} size={14} />
    </Button>
    <Overlay modal open={open} onClose={() => setOpen(false)} anchorRef={anchor} returnFocusRef={anchor}
      aria-label="Task priority" side="bottom" alignment="start">
      <Menu className="schedule-picker__submenu" aria-label="Priority options"
        preferredActiveId={`${id}-${priority ?? 'none'}`}>
        <MenuGroupTitle>Priority</MenuGroupTitle>
        <div className="menu__divider" role="separator" />
        {PRIORITIES.map(item => <MenuItem key={item.value ?? 'none'} id={`${id}-${item.value ?? 'none'}`}
          hideTrailingOnHover={false}
          leading={<AppIcon icon="tick" className={priority === item.value ? undefined : 'schedule-picker__tick--hidden'} />}
          onClick={() => { onChange?.(item.value); setOpen(false); }}>
          {item.label}
        </MenuItem>)}
      </Menu>
    </Overlay>
  </>;
}

/** Optional presentation only. The caller supplies counts; this never reads a task body. */
export function TaskBlockDetails({ progress, priority, onPriorityChange, disabled = false, children }) {
  return <>
    {progress && <Progress value={progress.value} max={progress.max}
      label={progress.label ?? 'Tasks completed'} />}
    <TaskPriority value={priority} onChange={onPriorityChange} disabled={disabled} />
    {children}
  </>;
}
