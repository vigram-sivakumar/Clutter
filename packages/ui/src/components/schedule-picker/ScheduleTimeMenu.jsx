import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Menu } from '../menu/Menu';
import { MenuGroupTitle } from '../menu/MenuGroupTitle';
import { MenuItem } from '../menu/MenuItem';
import { Input } from '../input/Input.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { InlineMessage } from '../inline-message/InlineMessage.jsx';
import { allowsInputCommand } from '../../interaction/keyboardEvent';
import { resolveTimeInput, timePresets } from './timePresets.mjs';

/** onChange stages a selection; onBack alone leaves this view. */
export function ScheduleTimeMenu({ value, onChange, onBack }) {
  const id = useId();
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const edited = useRef(false);
  // After an arrow key, Enter activates the highlighted row; after typing, it commits the draft.
  const browsing = useRef(false);
  const [draft, setDraft] = useState(value ?? '');
  const [touched, setTouched] = useState(false);
  const [valid, setValid] = useState(true);

  // Native input validity owns syntax; an unfinished prefix also needs an
  // available choice before it can replace the last selected time.
  useLayoutEffect(() => {
    setValid(inputRef.current.validity.valid && resolveTimeInput(draft) !== undefined);
  }, [draft]);

  // The input owns focus with the caret at the end, so typing extends the prefilled time.
  useEffect(() => {
    const input = inputRef.current;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, []);

  // Place the selected state at the top of the list, followed by the remaining 15-minute slots.
  const orderedTimes = value ? [value, ...timePresets.filter(t => t !== value)] : timePresets;
  const selectedId = value ? `${id}-${value}` : `${id}-none`;

  useEffect(() => {
    if (!listRef.current) return;
    const now = new Date();
    const nearby = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const nearest = timePresets.find(t => t >= nearby) ?? timePresets.at(-1);
    const targetId = !edited.current && !value ? `${id}-${nearest}` : selectedId;
    const target = Array.from(listRef.current.children).find(row => row.id === targetId);
    if (target) listRef.current.scrollTop = target.offsetTop;
  }, [id, value, selectedId, draft]);

  function updateDraft(event) {
    const next = event.currentTarget.value;
    edited.current = true;
    browsing.current = false;
    setDraft(next);
    setTouched(false);
    if (event.nativeEvent.isComposing || !event.currentTarget.validity.valid) return;
    const match = resolveTimeInput(next);
    if (match !== undefined) onChange(match);
  }

  function chooseTime(time) {
    onChange(time);
    onBack();
  }

  function commitDraft() {
    const match = inputRef.current.validity.valid ? resolveTimeInput(draft) : undefined;
    if (match === undefined) {
      setTouched(true);
      return;
    }
    chooseTime(match);
  }

  return <Menu className="schedule-picker__submenu" aria-label="Time options" onBack={onBack}
    autoFocus={false} preferredActiveId={selectedId}>
    <MenuGroupTitle onDismiss={onBack} dismissLabel="Back to calendar">Time</MenuGroupTitle>
    <div className="menu__divider" role="separator" />
    <div className="schedule-picker__time-input-row">
      <Input ref={inputRef} hasBorder={false} className="schedule-picker__time-input" aria-label="Time" placeholder="Add time (e.g. 09:30)"
        value={draft} type="text" pattern="([01]?[0-9]|2[0-3])(:[0-5][0-9]?)?" maxLength={5}
        title="24-hour time, for example 9 or 09:10" autoComplete="off" spellCheck={false}
        aria-controls={`${id}-options`} aria-activedescendant={selectedId}
        aria-invalid={!valid || undefined} aria-describedby={!valid && touched ? `${id}-error` : undefined}
        onChange={updateDraft} onCompositionEnd={updateDraft}
        onBlur={() => setTouched(true)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') browsing.current = true;
          if (event.key === 'Enter' && allowsInputCommand(event) && !browsing.current) {
            event.preventDefault();
            event.stopPropagation();
            commitDraft();
          }
        }} />
      {!valid && touched && <InlineMessage id={`${id}-error`} className="schedule-picker__error">Use a time such as 09:10.</InlineMessage>}
    </div>
    <div id={`${id}-options`} ref={listRef} className="schedule-picker__time-options">
      <MenuItem id={`${id}-none`} selected={!value} hideTrailingOnHover={false}
        leading={<AppIcon icon="tick" className={!value ? undefined : 'schedule-picker__tick--hidden'} />}
        onClick={() => chooseTime('')}>No time</MenuItem>
      {orderedTimes.map(time => <MenuItem key={time} id={`${id}-${time}`} selected={value === time} hideTrailingOnHover={false}
        leading={<AppIcon icon="tick" className={value === time ? undefined : 'schedule-picker__tick--hidden'} />}
        onClick={() => chooseTime(time)}>{time}</MenuItem>)}
    </div>
  </Menu>;
}
