import React, { useEffect, useId, useRef, useState } from 'react';
import { MenuItem } from '../menu/MenuItem';
import { MenuContext, useMenuContext } from '../menu/menuContext';
import { useMenuKeyboard } from '../menu/useMenuKeyboard';
import { useOverlayBackAction } from '../overlay/OverlayBackContext';
import { Entry } from '../entry/Entry.jsx';
import { Input } from '../input/Input.jsx';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { InlineMessage } from '../inline-message/InlineMessage.jsx';

const times = Array.from({ length: 96 }, (_, index) =>
  `${String(Math.floor(index / 4)).padStart(2, '0')}:${String((index % 4) * 15).padStart(2, '0')}`);

function TimeContents({ value, disabled, onChange, onValidityChange, open, setOpen, keyboard }) {
  const { activeId, setActiveId } = useMenuContext();
  const id = useId();
  const field = useRef(null);
  const list = useRef(null);
  const [touched, setTouched] = useState(false);
  const [valid, setValid] = useState(true);
  useEffect(() => {
    const isValid = field.current?.validity.valid ?? true;
    setValid(isValid);
    onValidityChange(isValid);
  }, [value, disabled, onValidityChange]);
  // Scroll the existing menu's active row; the shared menu owns keys/activation.
  // With no active row, initially browse around the entered/current wall time.
  useEffect(() => {
    if (!open) return;
    const now = new Date();
    const nearby = value || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const nearest = times.find(time => time >= nearby) ?? times.at(-1);
    const target = Array.from(list.current?.children ?? []).find(row => row.id === (activeId ?? `${id}-${nearest}`));
    if (target && list.current) {
      const top = target.offsetTop;
      if (top < list.current.scrollTop || top + target.offsetHeight > list.current.scrollTop + list.current.clientHeight)
        list.current.scrollTop = top;
    }
  }, [open, activeId, id, value]);

  function choose(time) {
    onChange(time);
    setValid(true);
    onValidityChange(true);
    setOpen(false);
    setActiveId(undefined);
  }

  return <>
    <Entry hideTrailingOnHover={false} leading={<AppIcon icon="clock" />} trailing={
      <div className="schedule-picker__time-controls">
        <Input ref={field} className="schedule-picker__time-input" aria-label="Time" placeholder="Add time"
          value={value} disabled={disabled} type="text" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" maxLength={5}
          title="24-hour time, for example 09:10" autoComplete="off" spellCheck={false}
          aria-controls={open ? `${id}-times` : undefined}
          aria-activedescendant={open ? activeId : undefined} aria-invalid={!valid || undefined}
          aria-describedby={!valid && touched ? `${id}-error` : undefined}
          onKeyDown={event => {
            // The same input adapter as Search/PickerList, preserving text-editing keys.
            keyboard.handleInputKeyDown(event);
          }}
          trailing={<Button size="xs" isIconOnly disabled={disabled} aria-label="Time suggestions"
            aria-haspopup="menu" aria-expanded={open} aria-controls={open ? `${id}-times` : undefined}
            onMouseDown={event => event.preventDefault()}
            onClick={() => { field.current?.focus(); setOpen(!open); }}><AppIcon icon="caretDown" /></Button>}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onChange={event => {
            const isValid = event.currentTarget.validity.valid;
            setValid(isValid);
            onValidityChange(isValid);
            onChange(event.currentTarget.value);
            setActiveId(undefined);
            setOpen(true);
          }} onBlur={() => setTouched(true)} />
        {value && <Button size="xs" isIconOnly aria-label="Clear time" disabled={disabled}
          onClick={() => choose('')}><AppIcon icon="dismiss" /></Button>}
      </div>
    }>Time</Entry>
    {!valid && touched && <InlineMessage id={`${id}-error`} className="schedule-picker__error">Use a time such as 09:10.</InlineMessage>}
    {open && <div id={`${id}-times`} role="menu" ref={list} className="schedule-picker__time-options" aria-label="15-minute suggestions">
      {times.map(time => <MenuItem key={time} id={`${id}-${time}`} hideTrailingOnHover={false}
        trailing={value === time ? <AppIcon icon="check" /> : undefined}
        onClick={() => choose(time)}>{time}</MenuItem>)}
    </div>}
  </>;
}

/** Native text validation and the existing Menu input adapter; no second keyboard implementation. */
export function ScheduleTimeField({ value, disabled, onChange, onValidityChange }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const keyboard = useMenuKeyboard(menuRef);
  useOverlayBackAction(open ? () => setOpen(false) : undefined);
  return <MenuContext.Provider value={keyboard}><div ref={menuRef} {...keyboard.listProps} className="schedule-picker__time-menu"
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
    <TimeContents value={value} disabled={disabled} onChange={onChange} onValidityChange={onValidityChange}
      open={open} setOpen={setOpen} keyboard={keyboard} />
  </div></MenuContext.Provider>;
}
