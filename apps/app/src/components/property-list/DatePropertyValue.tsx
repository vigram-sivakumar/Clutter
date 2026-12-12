import { useCallback, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';

import { Input } from '@components/input/Input';
import { DatePickerOverlay, focusDatePickerCalendar } from '@components/date-picker/DatePicker';
import { isComposingKey } from '@shared/interaction/keyboardEvent';
import { parseDateInput } from '@shared/helpers/time/parseDateInput';

import type { PropertyEditability } from './PropertyList.types';
import { PropertyValueCell } from './PropertyValueCell';
import { parseDatePropertyValue } from './formatDatePropertyValue';
import { useRejectShake } from './useRejectShake';

type DatePropertyValueProps = {
  /** The property's name — used only as the field's accessible label. */
  name: string;
  /** Raw stored value (a local `YYYY-MM-DD` date or an ISO timestamp), or null. */
  value: string | null;
  /** Display formatting for a raw value — supplied by the property type registry. */
  format(value: string): string;
} & PropertyEditability<string | null>;

/**
 * The `date` Property's value. `editable` (supplied by the adapter, never
 * inferred here) picks the state: read-only renders the formatted value as
 * plain text; editable renders a single-line Input that accepts a typed
 * date and opens the shared Calendar as an anchored overlay.
 */
export function DatePropertyValue(props: DatePropertyValueProps) {
  if (!props.editable) {
    return <PropertyValueCell>{props.value ? props.format(props.value) : ''}</PropertyValueCell>;
  }

  return (
    <DatePropertyEditor
      name={props.name}
      value={props.value}
      display={props.value ? props.format(props.value) : ''}
      onCommit={props.onCommit}
    />
  );
}

interface DatePropertyEditorProps {
  name: string;
  value: string | null;
  display: string;
  /** Fired with a local `YYYY-MM-DD` — from a typed valid date or a Calendar pick — or null when cleared. */
  onCommit(value: string | null): void;
}


/**
 * Editable state. Two entry paths, one canonical value (`value`, owned by
 * the caller):
 * - typing: the text stays exactly as typed while focused (`draft`). Each
 *   time it parses to a real date (parseDateInput), the Calendar previews
 *   that date (`previewDate`); incomplete/invalid text leaves the Calendar
 *   on the last valid one and resets nothing. Nothing commits while
 *   typing — deleting characters routinely passes through valid dates
 *   ("15 Sep 20" is 2020), which must never be saved.
 *   Enter or blur commits the draft if it is a valid date.
 * - the Calendar (the shared DatePicker, same as TaskDatePicker):
 *   a pick commits and drops the draft, so the input shows the formatted
 *   value; its "Clear" action commits null, emptying the value while the
 *   Calendar stays open.
 * After a commit the input shows the formatted canonical value, so any
 * typed form is normalized. Blur with an invalid draft discards it and
 * restores the last committed date; Enter with an invalid draft keeps the
 * text and focus and plays EditableText's reject shake. Only valid dates
 * (or null, via Clear) ever reach `onCommit`.
 */
function DatePropertyEditor({ name, value, display, onCommit }: DatePropertyEditorProps) {
  // The native field — where focus returns when the calendar closes.
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  // Input's wrapper — the element that draws the border — so the calendar
  // aligns to the field's outer edge, not to the text inside its padding.
  const anchorRef = useRef<HTMLElement | null>(null);
  const setFieldRef = useCallback((node: HTMLInputElement | HTMLTextAreaElement | null) => {
    fieldRef.current = node;
    anchorRef.current = node?.parentElement ?? null;
  }, []);
  const [open, setOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [focusCalendarOnOpen, setFocusCalendarOnOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  // The last valid date typed in the current draft — what the Calendar
  // shows while typing. Never committed on its own; dropped with the draft.
  const [previewDate, setPreviewDate] = useState<string | null>(null);
  // Overlay hands focus back to the Input when it closes; without this,
  // that returning focus would immediately reopen the calendar. Consumed
  // by the next focus, and cleared on blur for a close where the Input
  // already had focus (no focus event follows).
  const ignoreNextFocusRef = useRef(false);
  // Set when the calendar closes because focus left the input, so Overlay
  // doesn't pull focus back from wherever the user moved it.
  const suppressReturnFocusRef = useRef(false);
  // Rejected-Enter feedback only — EditableText's same shake.
  const { shakeClassName, shake } = useRejectShake();

  const committedDate = value ? parseDatePropertyValue(value)?.isoDate : undefined;
  const calendarDate = previewDate ?? committedDate;

  function resetDraft() {
    setDraft(null);
    setPreviewDate(null);
  }

  /** Commits `text` if it is a valid date (and a change); returns whether it was valid. */
  function commitText(text: string): boolean {
    const isoDate = parseDateInput(text);

    if (isoDate === null) {
      return false;
    }

    if (isoDate !== committedDate) {
      onCommit(isoDate);
    }

    return true;
  }

  function close() {
    // Dismissing the calendar (including Escape) abandons the typed draft.
    // A later blur must not commit a date that the user already cancelled.
    resetDraft();
    ignoreNextFocusRef.current = true;
    setFocusCalendarOnOpen(false);
    setOpen(false);
  }

  function handleFocus() {
    if (ignoreNextFocusRef.current) {
      ignoreNextFocusRef.current = false;
      return;
    }

    setOpen(true);
  }

  function handleChange(text: string) {
    setDraft(text);
    // Typing again after Enter closed the Calendar brings it back, so the
    // preview below stays visible.
    setOpen(true);

    const isoDate = parseDateInput(text);

    if (isoDate !== null) {
      setPreviewDate(isoDate);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.defaultPrevented || isComposingKey(event.nativeEvent) || event.altKey ||
        event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (focusDatePickerCalendar(pickerRef.current)) return;
      setFocusCalendarOnOpen(true);
      setOpen(true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submitDraft();
    }
  }

  function submitDraft() {
    if (draft !== null && !commitText(draft)) {
      shake();
      return;
    }

    resetDraft();
    setFocusCalendarOnOpen(false);
    setOpen(false);
  }

  function finishBlur() {
    ignoreNextFocusRef.current = false;

    // A valid draft commits; an invalid one is simply discarded.
    if (draft !== null) {
      commitText(draft);
    }

    resetDraft();

    if (open) {
      suppressReturnFocusRef.current = true;
      setFocusCalendarOnOpen(false);
      setOpen(false);
    }
  }

  function handleBlur(event: FocusEvent<HTMLInputElement>) {
    if (event.relatedTarget && pickerRef.current?.contains(event.relatedTarget)) return;
    finishBlur();
  }

  function handlePickerBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    const root = event.currentTarget;
    if (next && (root.contains(next) || next === fieldRef.current)) return;
    if (next) {
      finishBlur();
      return;
    }
    // A date projection may replace the focused cell. Wait for that
    // commit; only a genuine departure from the still-mounted control
    // ends the property edit. The calendar owns structural recovery.
    const target = event.target;
    queueMicrotask(() => {
      if (pickerRef.current !== root || !target.isConnected) return;
      const active = root.ownerDocument.activeElement;
      if (active !== fieldRef.current && !root.contains(active)) finishBlur();
    });
  }

  function handleSelect(isoDate: string) {
    onCommit(isoDate);
    close();
  }

  // Stays open: the user can pick another date right away, or dismiss the
  // calendar themselves.
  function handleClear() {
    resetDraft();
    onCommit(null);
  }

  return (
    <>
      <Input
        ref={setFieldRef}
        className={[
          'property-list__value property-list__input property-list__date-input',
          shakeClassName,
        ]
          .filter(Boolean)
          .join(' ')}
        hasBackground={open}
        hasBorder={open}
        aria-label={name}
        aria-haspopup="dialog"
        aria-expanded={open}
        placeholder="Empty"
        value={draft ?? display}
        onChange={(event) => handleChange(event.target.value)}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={() => setOpen(true)}
        onKeyDown={handleKeyDown}
      />
      {/*
        No backdrop: a backdrop would cover the input and swallow a click
        meant to place the caret (same reason as TableHandleMenu). The
        input's blur closes the calendar on genuine departure. Pointer
        browsing keeps the input focused and typeable; ArrowDown explicitly
        transfers focus inside the same edit surface without committing.
      */}
      <DatePickerOverlay
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        returnFocusRef={fieldRef}
        backdrop={false}
        suppressReturnFocusRef={suppressReturnFocusRef}
        selectedDate={calendarDate}
        onSelectedDateChange={handleSelect}
        onClear={handleClear}
        clearDisabled={value === null}
        pickerRef={pickerRef}
        onBlur={handlePickerBlur}
        focusOnOpen={focusCalendarOnOpen}
        keepFocusOnPress
      />
    </>
  );
}
