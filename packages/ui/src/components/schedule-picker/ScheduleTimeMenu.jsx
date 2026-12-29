import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Menu } from '../menu/Menu';
import { MenuGroupTitle } from '../menu/MenuGroupTitle';
import { MenuItem } from '../menu/MenuItem';
import { Input } from '../input/Input.jsx';
import { RoundIconButton } from '../button/RoundIconButton';
import { AppIcon } from '../icon/AppIcon.jsx';
import { InlineMessage } from '../inline-message/InlineMessage.jsx';
import { allowsInputCommand } from '../../interaction/keyboardEvent';

const TIMES = Array.from({ length: 96 }, (_, index) =>
  `${String(Math.floor(index / 4)).padStart(2, '0')}:${String((index % 4) * 15).padStart(2, '0')}`);

export function ScheduleTimeMenu({ value, onChange, onBack }) {
  const id = useId();
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const [draft, setDraft] = useState(value ?? '');
  const [touched, setTouched] = useState(false);
  const [valid, setValid] = useState(true);

  // The native input pattern is the single validity rule, for typed and
  // programmatically cleared values alike.
  useLayoutEffect(() => {
    setValid(inputRef.current.validity.valid);
  }, [draft]);

  // Place the selected state at the top of the list, followed by the remaining 15-minute slots.
  const orderedTimes = value ? [value, ...TIMES.filter(t => t !== value)] : TIMES;

  useEffect(() => {
    if (value || !listRef.current) return;
    const now = new Date();
    const nearby = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const nearest = TIMES.find(t => t >= nearby) ?? TIMES.at(-1);
    const target = Array.from(listRef.current.children).find(row => row.id === `${id}-${nearest}`);
    if (target) listRef.current.scrollTop = target.offsetTop;
  }, [id, value]);

  function commitDraft() {
    if (!inputRef.current.validity.valid) {
      setTouched(true);
      return;
    }
    onChange(draft);
  }

  return <Menu className="schedule-picker__submenu" aria-label="Time options" onBack={onBack}
    preferredActiveId={value ? `${id}-${value}` : `${id}-none`}>
    <MenuGroupTitle onDismiss={onBack} dismissLabel="Back to calendar">Time</MenuGroupTitle>
    <div className="menu__divider" role="separator" />
    <div className="schedule-picker__time-input-row">
      <Input ref={inputRef} hasBorder={false} className="schedule-picker__time-input" aria-label="Time" placeholder="Add time (e.g. 09:30)"
        value={draft} type="text" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" maxLength={5}
        title="24-hour time, for example 09:10" autoComplete="off" spellCheck={false}
        aria-invalid={!valid || undefined} aria-describedby={!valid && touched ? `${id}-error` : undefined}
        trailing={draft ? <RoundIconButton icon="dismiss" aria-label="Clear time" onClick={() => { setDraft(''); setTouched(false); }} /> : undefined}
        onChange={event => { setDraft(event.target.value); setTouched(false); }}
        onBlur={() => setTouched(true)}
        onKeyDown={event => {
          if (event.key === 'Enter' && allowsInputCommand(event)) {
            event.preventDefault();
            commitDraft();
          }
        }} />
      {!valid && touched && <InlineMessage id={`${id}-error`} className="schedule-picker__error">Use a time such as 09:10.</InlineMessage>}
    </div>
    <div ref={listRef} className="schedule-picker__time-options">
      <MenuItem id={`${id}-none`} hideTrailingOnHover={false}
        leading={<AppIcon icon="tick" className={!value ? undefined : 'schedule-picker__tick--hidden'} />}
        onClick={() => onChange('')}>No time</MenuItem>
      {orderedTimes.map(time => <MenuItem key={time} id={`${id}-${time}`} hideTrailingOnHover={false}
        leading={<AppIcon icon="tick" className={value === time ? undefined : 'schedule-picker__tick--hidden'} />}
        onClick={() => onChange(time)}>{time}</MenuItem>)}
    </div>
  </Menu>;
}
