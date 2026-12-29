import React, { useLayoutEffect, useRef, useState } from 'react';
import { Calendar } from '../calendar/Calendar.jsx';
import { Button } from '../button/Button.jsx';
import { Entry } from '../entry/Entry.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { ScheduleTimeMenu } from './ScheduleTimeField.jsx';
import { ScheduleRepeatMenu } from './ScheduleRepeatEditor.jsx';
import { repeatSentence } from './schedulePresets.mjs';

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
  const [mode, setMode] = useState('month');
  const [view, setView] = useState('calendar');
  const timeTrigger = useRef(null);
  const repeatTrigger = useRef(null);
  const returnFocusTarget = useRef(null);

  useLayoutEffect(() => {
    if (view === 'calendar' && returnFocusTarget.current) {
      const target = returnFocusTarget.current;
      returnFocusTarget.current = null;
      target.current?.focus({ preventScroll: true });
    }
  }, [view]);

  function backToCalendar(targetRef) {
    returnFocusTarget.current = targetRef;
    setView('calendar');
  }
  function chooseTime(nextTime) {
    setTime(nextTime);
    backToCalendar(timeTrigger);
  }
  function chooseRepeat(rule) {
    setRepeat(rule);
    backToCalendar(repeatTrigger);
  }

  return <div className="schedule-picker">
    {view === 'time' ? <ScheduleTimeMenu value={time} onChange={chooseTime} onBack={() => backToCalendar(timeTrigger)} />
      : view === 'repeat' ? <ScheduleRepeatMenu day={day} value={repeat} onChange={chooseRepeat}
        onBack={() => backToCalendar(repeatTrigger)} />
      : <>
        <div className="schedule-picker__calendar">
          <Calendar mode={mode} onModeChange={setMode} weekStart={weekStart} selectedDate={day}
            onSelectedDateChange={setDay} />
        </div>
        <div className="menu__divider" role="separator" />
        <Entry ref={timeTrigger} leading={<AppIcon icon="clock" />} hideTrailingOnHover={false}
          trailing={time
            ? <Button size="xs" isIconOnly aria-label="Clear time" onClick={event => { event.stopPropagation(); setTime(''); }}><AppIcon icon="dismiss" /></Button>
            : <AppIcon icon="caretRight" />}
          disabled={!day} aria-haspopup="menu" aria-expanded={false}
          onClick={() => setView('time')}>
          <span className="schedule-picker__repeat-label">{time ? `Time ${time}` : 'Time'}</span>
        </Entry>
        <Entry ref={repeatTrigger} leading={<AppIcon icon="refresh" />} hideTrailingOnHover={false}
          trailing={repeat
            ? <Button size="xs" isIconOnly aria-label="Clear repeat" onClick={event => { event.stopPropagation(); setRepeat(undefined); }}><AppIcon icon="dismiss" /></Button>
            : <AppIcon icon="caretRight" />}
          disabled={!day} aria-haspopup="menu" aria-expanded={false}
          onClick={() => setView('repeat')}>
          <span className="schedule-picker__repeat-label">{repeatSentence(day, repeat)}</span>
        </Entry>
        <div className="menu__divider" role="separator" />
        <div className="schedule-picker__footer">
          <Button size="large" variant="outline" onClick={() => { setDay(undefined); setTime(''); setRepeat(undefined); }}>Clear</Button>
          <Button size="large" variant="filled" onClick={() => onApply(day
            ? { date: day, ...(time ? { time } : {}), ...(repeat ? { repeat } : {}) } : {})}>Done</Button>
        </div>
      </>}
  </div>;
}
