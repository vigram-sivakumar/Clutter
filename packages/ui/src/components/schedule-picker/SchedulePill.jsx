import React, { useRef, useState } from 'react';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Overlay } from '../overlay/Overlay';
import { useDateClock } from '../calendar/dates/dateClock.mjs';
import { formatScheduleDisplay } from '../calendar/dates/dateDisplay.mjs';
import { SchedulePicker } from './SchedulePicker.jsx';

/** Controlled scheduling input. The caller owns the value and any eventual write. */
export function SchedulePill({ value = {}, onChange, disabled = false }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const now = new Date(useDateClock());
  const label = formatScheduleDisplay(value, now);
  const dated = Boolean(label);
  function openPicker(event) {
    anchor.current = event.currentTarget;
    setOpen(true);
  }

  return <>
    <span className={`schedule-pill schedule-pill--${dated ? 'dated' : 'empty'}`}>
      <Button className="schedule-pill__trigger" size="xs" variant="filled"
        isIconOnly={!dated} disabled={disabled}
        leading={dated ? <AppIcon icon="calendar" size={12} /> : undefined}
        aria-label={dated ? `Reschedule: ${label}` : 'Schedule task'} title={dated ? label : 'Schedule task'}
        aria-haspopup="dialog" aria-expanded={open} onClick={openPicker}>
        {dated ? <span className="schedule-pill__label">{label}</span> : <AppIcon icon="calendar" size={12} />}
      </Button>
      {dated && value.repeat && <Button size="xs" variant="filled" isIconOnly disabled={disabled}
        aria-label="Repeats" title="Edit repeating schedule" aria-haspopup="dialog" aria-expanded={open}
        onClick={openPicker}>
        <AppIcon icon="refresh" size={12} />
      </Button>}
    </span>
    <Overlay modal open={open} onClose={() => setOpen(false)} anchorRef={anchor} returnFocusRef={anchor}
      aria-label="Schedule task" side="bottom" alignment="start">
      <SchedulePicker initialValue={value} onApply={next => { if (!disabled) onChange(next); setOpen(false); }} />
    </Overlay>
  </>;
}
