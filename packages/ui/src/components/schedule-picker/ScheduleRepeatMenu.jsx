import React, { useId, useState } from 'react';
import { parseRecurrenceRule } from '@clutter/core';
import { Button } from '../button/Button.jsx';
import { Input } from '../input/Input.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Menu } from '../menu/Menu';
import { MenuGroupTitle } from '../menu/MenuGroupTitle';
import { MenuItem } from '../menu/MenuItem';
import { OverflowMenu } from '../menu/OverflowMenu';
import { repeatWeekdays, sameRepeatRule, schedulePresets } from './schedulePresets.mjs';

const REPEAT_UNITS = [
  { value: 'hourly', label: 'Hour' },
  { value: 'daily', label: 'Day' },
  { value: 'weekly', label: 'Week' },
  { value: 'monthly', label: 'Month' },
  { value: 'yearly', label: 'Year' },
];

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function ScheduleRepeatMenu({ day, value, onChange, onBack }) {
  const id = useId();
  const presets = schedulePresets(day);
  const selected = value ? presets.find(preset => sameRepeatRule(preset.rule, value)) : undefined;
  const isCustomSelected = Boolean(value && !selected);
  const [customOpen, setCustomOpen] = useState(isCustomSelected);
  const [unitOpen, setUnitOpen] = useState(false);
  const [interval, setInterval] = useState(String(value?.interval ?? 1));
  const [frequency, setFrequency] = useState(value?.frequency ?? 'weekly');
  const [weekdays, setWeekdays] = useState(value?.weekdays ?? presets.find(preset => preset.id === 'weekly').rule.weekdays);

  const candidate = {
    frequency,
    interval: Number(interval),
    ...(frequency === 'weekly' ? { weekdays } : {}),
    ...(['monthly', 'yearly'].includes(frequency) ? { invalidDate: 'previous' } : {}),
  };
  let rule;
  try { rule = parseRecurrenceRule(candidate); } catch { /* Incomplete fields remain a local draft. */ }
  const valid = Boolean(rule) && (frequency !== 'weekly' || weekdays.length > 0);
  const unitLabel = REPEAT_UNITS.find(unit => unit.value === frequency)?.label ?? 'Week';

  return <Menu className="schedule-picker__submenu" aria-label="Repeat options" onBack={onBack}
    preferredActiveId={selected ? `${id}-${selected.id}` : isCustomSelected ? `${id}-custom` : undefined}>
    <MenuGroupTitle onDismiss={onBack} dismissLabel="Back to calendar">Repeat</MenuGroupTitle>
    <div className="menu__divider" role="separator" />
    {presets.map(preset => <MenuItem key={preset.id} id={`${id}-${preset.id}`} hideTrailingOnHover={false}
      leading={<AppIcon icon="tick" className={selected?.id === preset.id && !customOpen ? undefined : 'schedule-picker__tick--hidden'} />}
      onClick={() => onChange(preset.rule)}>{preset.label}</MenuItem>)}
    <div className="menu__divider" role="separator" />
    <MenuItem id={`${id}-custom`}
      className={customOpen ? 'schedule-picker__custom-row--open' : undefined}
      leading={<AppIcon icon="tick" className={customOpen || isCustomSelected ? undefined : 'schedule-picker__tick--hidden'} />}
      onClick={() => setCustomOpen(open => !open)}>{customOpen ? 'Repeat every' : 'Custom'}</MenuItem>
    {customOpen && <div className="schedule-picker__custom">
      <div className="schedule-picker__interval">
        <Input type="number" hasBackground={false} min={1} max={10000} step={1}
          aria-label="Repeat interval" value={interval} onChange={event => setInterval(event.target.value)} />
        <OverflowMenu
          open={unitOpen}
          onOpenChange={setUnitOpen}
          menuLabel="Repeat unit"
          buttonProps={{ 'aria-label': `Repeat unit: ${unitLabel}` }}
          alignment="start"
          items={REPEAT_UNITS.map(unit => ({
            id: unit.value,
            label: unit.label,
            trailing: frequency === unit.value ? <AppIcon icon="tick" /> : undefined,
          }))}
          onSelect={next => setFrequency(next)}
          renderTrigger={triggerProps => (
            <Button {...triggerProps} variant="outline" size="large" className="schedule-picker__unit-trigger"
              trailing={<AppIcon icon="caretDown" />}>
              {unitLabel}
            </Button>
          )}
        />
      </div>
      {frequency === 'weekly' && <div className="schedule-picker__weekdays" role="group" aria-label="Repeat on days">
        {repeatWeekdays.map((weekday, index) => <Button key={weekday} size="small"
          variant={weekdays.includes(weekday) ? 'primary' : 'outline'}
          aria-label={WEEKDAY_NAMES[index]}
          aria-pressed={weekdays.includes(weekday)}
          onClick={() => setWeekdays(current => current.includes(weekday) ? current.filter(v => v !== weekday) : [...current, weekday])}>
          {WEEKDAY_LETTERS[index]}
        </Button>)}
      </div>}
      <Button variant="filled" size="large" disabled={!valid} onClick={() => { if (valid) onChange(rule); }}>Done</Button>
    </div>}
  </Menu>;
}
