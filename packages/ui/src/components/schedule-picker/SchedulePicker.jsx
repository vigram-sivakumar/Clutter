import React, { useLayoutEffect, useRef, useState } from 'react';
import { Calendar } from '../calendar/Calendar.jsx';
import { Button } from '../button/Button.jsx';
import { Entry } from '../entry/Entry.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { formatDateDisplay } from '../calendar/dates/dateDisplay.mjs';
import { ScheduleTimeField } from './ScheduleTimeField.jsx';
import { ScheduleRepeatEditor, ScheduleRepeatMenu } from './ScheduleRepeatEditor.jsx';
import { repeatLabel } from './schedulePresets.mjs';

/**
 * A disposable scheduling draft. Mount inside the shared Overlay; dismissing
 * discards it, and only Done calls onApply. Remount for a different value.
 * initialValue/onApply: { date?: ISO day, time?: HH:mm, repeat?: RecurrenceRule }.
 * Wall time is UI input, not a stored instant. The eventual caller owns that
 * conversion and command admission; this control never writes Core data.
 */
export function SchedulePicker({ initialValue = {}, onApply, weekStart }) {
  const [day, setDay] = useState(initialValue.date);
  const [time, setTime] = useState(initialValue.date ? initialValue.time ?? '' : '');
  const [repeat, setRepeat] = useState(initialValue.date ? initialValue.repeat : undefined);
  const [timeValid, setTimeValid] = useState(true);
  const [mode, setMode] = useState('month');
  const [view, setView] = useState('calendar');
  const repeatTrigger = useRef(null);
  const returnToRepeat = useRef(false);
  useLayoutEffect(() => {
    if (view === 'calendar' && returnToRepeat.current) {
      returnToRepeat.current = false;
      repeatTrigger.current?.focus({ preventScroll: true });
    }
  }, [view]);
  function backToCalendar() {
    returnToRepeat.current = true;
    setView('calendar');
  }
  function chooseRepeat(rule) {
    setRepeat(rule);
    backToCalendar();
  }

  return <div className="schedule-picker">
    {view === 'repeat' ? <ScheduleRepeatMenu day={day} value={repeat} onChange={chooseRepeat}
      onBack={backToCalendar} onCustom={() => setView('custom')} />
      : view === 'custom' ? <ScheduleRepeatEditor day={day} value={repeat}
        onChange={chooseRepeat} onBack={() => setView('repeat')} />
      : <>
        <div className="schedule-picker__calendar">
          <Calendar mode={mode} onModeChange={setMode} weekStart={weekStart} selectedDate={day}
            onSelectedDateChange={setDay} />
        </div>
        <div className="menu__divider" role="separator" />
        <ScheduleTimeField value={time} onChange={setTime} disabled={!day} onValidityChange={setTimeValid} />
        <Entry ref={repeatTrigger} leading={<AppIcon icon="refresh" />} hideTrailingOnHover={false}
          trailing={<AppIcon icon="caretRight" />} disabled={!day} aria-haspopup="menu" aria-expanded={false}
          onClick={() => setView('repeat')}>
          <span className="schedule-picker__repeat-label">{repeat ? repeatLabel(day, repeat) : 'Repeat…'}</span>
        </Entry>
        <div className="schedule-picker__summary" aria-live="polite">
          {day ? formatDateDisplay(day) : 'Choose a date to add time or repeat.'}
        </div>
        <div className="menu__divider" role="separator" />
        <div className="schedule-picker__footer">
          {day && <Button size="small" onClick={() => { setDay(undefined); setTime(''); setRepeat(undefined); setTimeValid(true); }}>No date</Button>}
          <Button size="large" variant="filled" disabled={!timeValid} onClick={() => onApply(day
            ? { date: day, ...(time ? { time } : {}), ...(repeat ? { repeat } : {}) } : {})}>Done</Button>
        </div>
      </>}
  </div>;
}
