import React, { useRef, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { Overlay } from '../../components/overlay/Overlay';
import { Calendar } from '../../components/calendar/Calendar.jsx';

/** The Daily Note's calendar button, drawn in the title section row. Picking a day opens it through
 * `onOpenDay`, the same path as the sidebar calendar. */
export function DailyNoteNavControls({ day, onOpenDay, notedDates }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('month');
  const button = useRef(null);

  return (
    <div className="page-header-controls__daily">
      <Button ref={button} className="page-header-controls__daily-button" isIconOnly variant="ghost" size="small"
        aria-label="Open calendar" aria-haspopup="dialog" aria-expanded={open}
        isActive={open} onClick={() => setOpen(value => !value)}>
        <AppIcon icon="calendar" />
      </Button>
      <Overlay open={open} onClose={() => setOpen(false)} anchorRef={button}
        returnFocusRef={button} aria-label="Choose day" side="bottom" alignment="start">
        <div className="daily-notes-calendar">
          <Calendar mode={mode} onModeChange={setMode} selectedDate={day} notedDates={notedDates}
            onSelectedDateChange={date => { setOpen(false); onOpenDay(date); }} />
        </div>
      </Overlay>
    </div>
  );
}
