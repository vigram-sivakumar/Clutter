import React, { useId, useState } from 'react';
import { parseRecurrenceRule } from '@clutter/core';
import { Button } from '../button/Button.jsx';
import { Input } from '../input/Input.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Menu } from '../menu/Menu';
import { MenuItem } from '../menu/MenuItem';
import { useOverlayBackAction } from '../overlay/OverlayBackContext';
import { repeatWeekdays, sameRepeatRule, schedulePresets } from './schedulePresets.mjs';

export function ScheduleRepeatMenu({ day, value, onChange, onBack, onCustom }) {
  const id = useId();
  const presets = schedulePresets(day);
  const selected = presets.find(preset => sameRepeatRule(preset.rule, value));
  return <Menu className="schedule-picker__repeat-menu" aria-label="Repeat options" onBack={onBack}
    preferredActiveId={selected ? `${id}-${selected.id}` : `${id}-custom`}>
    <div className="schedule-picker__header">
      <Button size="small" isIconOnly aria-label="Back to calendar" onClick={onBack}><AppIcon icon="arrowLeft" /></Button>
      <span>Repeat</span>
    </div>
    {presets.map(preset => <MenuItem key={preset.id} id={`${id}-${preset.id}`} hideTrailingOnHover={false}
      trailing={selected?.id === preset.id ? <AppIcon icon="check" /> : undefined}
      onClick={() => onChange(preset.rule)}>{preset.label}</MenuItem>)}
    <div className="menu__divider" role="separator" />
    <MenuItem id={`${id}-custom`} trailing={<AppIcon icon="caretRight" />} onClick={onCustom}>Repeat every…</MenuItem>
  </Menu>;
}

/** Edits existing Core rule fields. It never calculates an occurrence. */
export function ScheduleRepeatEditor({ day, value, onChange, onBack }) {
  useOverlayBackAction(onBack);
  const id = useId();
  const [interval, setInterval] = useState(String(value?.interval ?? 1));
  const [frequency, setFrequency] = useState(value?.frequency ?? 'weekly');
  const [weekdays, setWeekdays] = useState(value?.weekdays ?? schedulePresets(day)[2].rule.weekdays);
  const [endType, setEndType] = useState(value?.end?.type ?? 'never');
  const [count, setCount] = useState(String(value?.end?.type === 'count' ? value.end.count : 10));
  const [until, setUntil] = useState(value?.end?.type === 'until' && value.end.value.type === 'date' ? value.end.value.date : day);
  const candidate = {
    frequency, interval: Number(interval),
    ...(frequency === 'weekly' ? { weekdays } : {}),
    ...(['monthly', 'yearly'].includes(frequency) ? { invalidDate: 'previous' } : {}),
    ...(endType === 'count' ? { end: { type: 'count', count: Number(count) } } : {}),
    ...(endType === 'until' ? { end: { type: 'until', value: { type: 'date', date: until } } } : {}),
  };
  let rule;
  try { rule = parseRecurrenceRule(candidate); } catch { /* Incomplete fields remain a local draft. */ }
  const valid = Boolean(rule) && (frequency !== 'weekly' || weekdays.length > 0)
    && (endType !== 'until' || until >= day);

  return <div className="schedule-picker__repeat-menu" role="group" aria-label="Custom repeat">
    <div className="schedule-picker__header">
      <Button size="small" isIconOnly aria-label="Back to repeat options" onClick={onBack}><AppIcon icon="arrowLeft" /></Button>
      <span>Repeat every…</span>
    </div>
    <div className="schedule-picker__custom">
      <label htmlFor={`${id}-interval`}>Every</label>
      <div className="schedule-picker__interval">
        <Input id={`${id}-interval`} type="number" min={1} max={10000} step={1} autoFocus
          aria-label="Repeat interval" value={interval} onChange={event => setInterval(event.target.value)} />
        <select aria-label="Repeat unit" value={frequency} onChange={event => setFrequency(event.target.value)}>
          <option value="hourly">hours</option><option value="daily">days</option>
          <option value="weekly">weeks</option><option value="monthly">months</option><option value="yearly">years</option>
        </select>
      </div>
      {frequency === 'weekly' && <fieldset className="schedule-picker__weekdays">
        <legend>On</legend>
        {repeatWeekdays.map((weekday, index) => <Button key={weekday} size="small" variant={weekdays.includes(weekday) ? 'primary' : 'filled'}
          aria-label={['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][index]}
          aria-pressed={weekdays.includes(weekday)}
          onClick={() => setWeekdays(current => current.includes(weekday) ? current.filter(value => value !== weekday) : [...current, weekday])}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'][index]}
        </Button>)}
      </fieldset>}
      {['monthly', 'yearly'].includes(frequency) && <p className="schedule-picker__hint">Use the last day when the date is missing.</p>}
      <label htmlFor={`${id}-end`}>Ends</label>
      <select id={`${id}-end`} value={endType} onChange={event => setEndType(event.target.value)}>
        <option value="never">Never</option><option value="count">After a number of occurrences</option><option value="until">On a date</option>
      </select>
      {endType === 'count' && <Input type="number" min={1} max={10000} step={1} aria-label="Number of occurrences"
        value={count} onChange={event => setCount(event.target.value)} />}
      {endType === 'until' && <Input type="date" min={day} aria-label="Repeat end date"
        value={until} onChange={event => setUntil(event.target.value)} />}
      <Button variant="filled" size="large" disabled={!valid} onClick={() => { if (valid) onChange(rule); }}>Use repeat</Button>
    </div>
  </div>;
}
