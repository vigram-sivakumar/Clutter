// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { SHAKE_DURATION_MS } from '@components/editable-text/EditableText';

import { DatePropertyValue } from './DatePropertyValue';
import { PropertyList } from './PropertyList';
import { formatDatePropertyValue } from './formatDatePropertyValue';
import { pinDateFormat } from '@shared/testing/pinDateFormat';

pinDateFormat('full');

// Overlay positions itself with a ResizeObserver, which jsdom lacks —
// same local stub as Overlay.test.tsx.
class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

function getField(): HTMLInputElement {
  return screen.getByRole('textbox', { name: 'Due' }) as HTMLInputElement;
}

function getDay(day: number): HTMLElement {
  // In-month cells only — the month grid also shows neighboring months' days.
  const cells = [...document.querySelectorAll<HTMLElement>('.calendar-cell')].filter(
    (cell) =>
      !cell.classList.contains('calendar-cell--outside-month') && cell.textContent === String(day)
  );
  expect(cells).toHaveLength(1);
  return cells[0]!;
}

function calendarMonthYear(): string {
  const month = document.querySelector('.date-picker .calendar-month')?.textContent;
  const year = document.querySelector('.date-picker .calendar-year')?.textContent;
  return `${month} ${year}`;
}

function selectedDay(): string | null {
  return document.querySelector('.date-picker .calendar-cell--selected')?.textContent ?? null;
}

function type(text: string) {
  fireEvent.change(getField(), { target: { value: text } });
}

function isCalendarOpen(): boolean {
  return document.querySelector('.date-picker') !== null;
}

/** Holds the value in state the way a real adapter would, so a commit flows back into the field. */
function StatefulDate({ initial }: { initial: string | null }) {
  const [value, setValue] = useState(initial);
  return (
    <DatePropertyValue
      name="Due"
      value={value}
      format={formatDatePropertyValue}
      editable
      onCommit={setValue}
    />
  );
}

describe('DatePropertyValue — read-only', () => {
  it('renders the formatted value as plain text, with no input and no calendar', () => {
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable={false}
      />
    );

    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByText('15 September 2025'));
    expect(isCalendarOpen()).toBe(false);
  });
});

describe('DatePropertyValue — editable', () => {
  it('displays the current value in a single-line input via the format helper', () => {
    render(<StatefulDate initial="2025-09-15" />);

    const field = getField();
    expect(field.tagName).toBe('INPUT');
    expect(field.value).toBe(formatDatePropertyValue('2025-09-15'));
    expect(field.value).toBe('15 September 2025');
    expect(isCalendarOpen()).toBe(false);
  });

  it('opens the calendar overlay on click, initialized to the current date', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());

    expect(isCalendarOpen()).toBe(true);
    expect(getDay(15).closest('[role="gridcell"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('opens the calendar overlay on focus', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.focus(getField());

    expect(isCalendarOpen()).toBe(true);
  });

  it('commits the selected day as YYYY-MM-DD and closes the calendar', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    fireEvent.click(getField());
    fireEvent.click(getDay(20));

    expect(onCommit).toHaveBeenCalledExactlyOnceWith('2025-09-20');
    expect(isCalendarOpen()).toBe(false);
  });

  it('reflects the selected date in the input', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    fireEvent.click(getDay(20));

    expect(getField().value).toBe('20 September 2025');
  });

  it('does not reopen the calendar when focus returns to the input after selecting', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    fireEvent.click(getDay(20));

    // Overlay has handed focus back to the input — that focus must not reopen it.
    expect(document.activeElement).toBe(getField());
    expect(isCalendarOpen()).toBe(false);
  });

  it('shows the "Empty" placeholder when there is no value', () => {
    render(
      <DatePropertyValue
        name="Due"
        value={null}
        format={formatDatePropertyValue}
        editable
        onCommit={() => {}}
      />
    );

    expect(getField().value).toBe('');
    expect(getField().placeholder).toBe('Empty');
  });

  it('leaves an empty date empty when opened, with the calendar on the current month', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value={null}
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    fireEvent.click(getField());

    const today = new Date();
    expect(getField().value).toBe('');
    expect(onCommit).not.toHaveBeenCalled();
    expect(isCalendarOpen()).toBe(true);
    expect(selectedDay()).toBeNull();
    expect(calendarMonthYear()).toBe(
      `${today.toLocaleString('en', { month: 'long' })} ${today.getFullYear()}`
    );
  });
});

describe('DatePropertyValue — typing', () => {
  it('keeps the typed text exactly as typed and commits nothing while typing', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    fireEvent.click(getField());
    for (const text of ['1', '1/', '1/1', '1/1/', '1/1/2', '1 f', '01.feb']) {
      type(text);
      expect(getField().value).toBe(text);
    }

    expect(onCommit).not.toHaveBeenCalled();
  });

  it('progressively syncs the calendar to partial dates, whatever the separator', () => {
    render(<StatefulDate initial="2025-09-15" />);
    const year = new Date().getFullYear();
    const thisMonth = new Date().toLocaleString('en', { month: 'long' });

    fireEvent.click(getField());

    type('01');
    expect(calendarMonthYear()).toBe(`${thisMonth} ${year}`);
    expect(selectedDay()).toBe('1');

    for (const text of ['01.02', '01/02', '01-02', '01 02']) {
      type(text);
      expect(calendarMonthYear()).toBe(`February ${year}`);
      expect(selectedDay()).toBe('1');
    }

    type('01-02-27');
    expect(calendarMonthYear()).toBe('February 2027');
  });

  it('progressively syncs the calendar to month names', () => {
    render(<StatefulDate initial="2025-09-15" />);
    const year = new Date().getFullYear();

    fireEvent.click(getField());

    type('mar');
    expect(calendarMonthYear()).toBe(`March ${year}`);

    type('1 feb');
    expect(calendarMonthYear()).toBe(`February ${year}`);
    expect(selectedDay()).toBe('1');

    type('1 feb 27');
    expect(calendarMonthYear()).toBe('February 2027');

    type('20.dec.2028');
    expect(calendarMonthYear()).toBe('December 2028');
    expect(selectedDay()).toBe('20');
  });

  it('leaves the calendar on its last valid state while the text cannot be read', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    type('1 feb 27');
    type('1 feb 2');
    type('1 ma');

    expect(calendarMonthYear()).toBe('February 2027');
    expect(selectedDay()).toBe('1');
  });

  it('does not reset invalid input while typing', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    type('31/9/2026');

    expect(getField().value).toBe('31/9/2026');
    expect(calendarMonthYear()).toBe('September 2025');
    expect(selectedDay()).toBe('15');
  });

  it('previews a valid typed date in the calendar without committing it or rewriting the text', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    fireEvent.click(getField());
    type('1/1/2026');

    expect(onCommit).not.toHaveBeenCalled();
    expect(getField().value).toBe('1/1/2026');
    expect(calendarMonthYear()).toBe('January 2026');
    expect(selectedDay()).toBe('1');
  });

  it('commits a valid typed date when focus leaves the input', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    act(() => getField().focus());
    type('1/1/2026');
    act(() => getField().blur());

    expect(onCommit).toHaveBeenCalledExactlyOnceWith('2026-01-01');
  });

  it('never commits the valid dates passed through while deleting', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2026-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    act(() => getField().focus());
    // Backspacing "15 Sep 2026" passes through "15 Sep 20" (a valid 2020 date).
    for (const text of ['15 Sep 202', '15 Sep 20', '15 Sep 2', '15 Sep ']) {
      type(text);
    }
    act(() => getField().blur());

    expect(onCommit).not.toHaveBeenCalled();
    expect(getField().value).toBe(formatDatePropertyValue('2026-09-15'));
  });

  it('syncs the calendar month/year and selection to each valid typed date', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    type('1/1/2026');
    expect(calendarMonthYear()).toBe('January 2026');
    expect(selectedDay()).toBe('1');

    type('15.03.2027');
    expect(calendarMonthYear()).toBe('March 2027');
    expect(selectedDay()).toBe('15');

    type('20 Sep 2026');
    expect(calendarMonthYear()).toBe('September 2026');
    expect(selectedDay()).toBe('20');
  });

  it('interprets a two-digit year with the POSIX rule', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    type('1/1/29');

    expect(calendarMonthYear()).toBe('January 2029');
  });

  it('normalizes any typed form to the formatted value once editing ends', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    type('1-9-2026');
    fireEvent.blur(getField());
    expect(getField().value).toBe(formatDatePropertyValue('2026-09-01'));

    fireEvent.click(getField());
    type('15 September 2026');
    fireEvent.blur(getField());
    expect(getField().value).toBe(formatDatePropertyValue('2026-09-15'));
  });

  it('reverts a still-invalid draft to the formatted value on blur', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    type('1/1/2');
    fireEvent.blur(getField());

    expect(getField().value).toBe('15 September 2025');
  });

  it('keeps input and calendar in sync across typing then picking', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    type('1/1/2026');
    fireEvent.click(getDay(20));

    expect(getField().value).toBe(formatDatePropertyValue('2026-01-20'));

    fireEvent.click(getField());
    expect(calendarMonthYear()).toBe('January 2026');
    expect(selectedDay()).toBe('20');
  });
});

describe('DatePropertyValue — only valid dates commit', () => {
  function isShaking(): boolean {
    return getField().parentElement!.classList.contains('editable-text--shake');
  }

  it('Enter on an invalid date shakes, keeps the text and focus, and commits nothing', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    act(() => getField().focus());
    type('31/9/2026');
    fireEvent.keyDown(getField(), { key: 'Enter' });

    expect(isShaking()).toBe(true);
    expect(getField().value).toBe('31/9/2026');
    expect(document.activeElement).toBe(getField());
    expect(isCalendarOpen()).toBe(true);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('Enter on incomplete or emptied text is rejected the same way', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    act(() => getField().focus());
    type('1/1/2');
    fireEvent.keyDown(getField(), { key: 'Enter' });
    expect(isShaking()).toBe(true);

    type('');
    fireEvent.keyDown(getField(), { key: 'Enter' });
    expect(getField().value).toBe('');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('stops shaking after the shared shake duration', () => {
    vi.useFakeTimers();
    try {
      render(<StatefulDate initial="2025-09-15" />);

      act(() => getField().focus());
      type('1/1/2');
      fireEvent.keyDown(getField(), { key: 'Enter' });
      expect(isShaking()).toBe(true);

      act(() => vi.advanceTimersByTime(SHAKE_DURATION_MS));
      expect(isShaking()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Enter on a valid date commits it, shows it formatted, and closes the calendar', () => {
    render(<StatefulDate initial="2025-09-15" />);

    act(() => getField().focus());
    type('1/1/2026');
    fireEvent.keyDown(getField(), { key: 'Enter' });

    expect(isShaking()).toBe(false);
    expect(getField().value).toBe(formatDatePropertyValue('2026-01-01'));
    expect(isCalendarOpen()).toBe(false);
  });

  it('reopens the calendar when typing resumes after Enter closed it', () => {
    render(<StatefulDate initial="2025-09-15" />);

    act(() => getField().focus());
    type('1/1/2026');
    fireEvent.keyDown(getField(), { key: 'Enter' });
    expect(isCalendarOpen()).toBe(false);

    type('2/1/2026');
    expect(isCalendarOpen()).toBe(true);
    expect(selectedDay()).toBe('2');
  });

  it('leaving with invalid text discards it and restores the last valid date', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    act(() => getField().focus());
    type('31/9/2026');
    act(() => getField().blur());

    expect(getField().value).toBe('15 September 2025');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('keeps the calendar on the last valid typed date, but discards it all if left invalid', () => {
    render(<StatefulDate initial="2025-09-15" />);

    act(() => getField().focus());
    type('1/1/2026');
    type('1/1/2026x');
    expect(calendarMonthYear()).toBe('January 2026');
    expect(selectedDay()).toBe('1');

    act(() => getField().blur());
    expect(getField().value).toBe('15 September 2025');
  });
});

describe('DatePropertyValue — Clear', () => {
  it('shows a "Clear" action under the calendar', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());

    expect(screen.getByRole('button', { name: 'Clear' })).toBeTruthy();
  });

  it('clears the value: commits null and keeps the calendar open', () => {
    const onCommit = vi.fn();
    render(
      <DatePropertyValue
        name="Due"
        value="2025-09-15"
        format={formatDatePropertyValue}
        editable
        onCommit={onCommit}
      />
    );

    fireEvent.click(getField());
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(onCommit).toHaveBeenCalledExactlyOnceWith(null);
    expect(isCalendarOpen()).toBe(true);
  });

  it('empties the input and the calendar selection, leaving the month in view', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(getField().value).toBe('');
    expect(getField().placeholder).toBe('Empty');
    expect(selectedDay()).toBeNull();
    expect(calendarMonthYear()).toBe('September 2025');
  });

  it('lets a new date be picked straight after clearing', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    fireEvent.click(getDay(20));

    expect(getField().value).toBe('20 September 2025');
  });

  it('shows the dismiss icon on the Clear button', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());

    const clear = screen.getByRole('button', { name: 'Clear' });
    // Clear is an Entry (a role="button" row): its icon sits in the leading slot.
    expect(clear.querySelector('.entry__leading svg')).not.toBeNull();
  });

  it('also discards a typed draft', () => {
    render(<StatefulDate initial="2025-09-15" />);

    fireEvent.click(getField());
    type('1/1/');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(getField().value).toBe('');
  });

  it('is disabled when there is no date', () => {
    render(<StatefulDate initial={null} />);

    fireEvent.click(getField());

    expect(screen.getByRole('button', { name: 'Clear' }).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('DatePropertyValue — calendar dismissal', () => {
  it.each(['1/1/2026', '31/9/2026', ''])('Escape discards draft %j and a later blur cannot commit it', (draft) => {
    const onCommit = vi.fn();
    render(
      <>
        <DatePropertyValue name="Due" value="2025-09-15" format={formatDatePropertyValue} editable onCommit={onCommit} />
        <button type="button">elsewhere</button>
      </>
    );

    act(() => getField().focus());
    type(draft);
    fireEvent.keyDown(getField(), { key: 'Escape' });

    expect(isCalendarOpen()).toBe(false);
    expect(getField().value).toBe('15 September 2025');
    expect(document.activeElement).toBe(getField());
    act(() => screen.getByRole('button', { name: 'elsewhere' }).focus());
    expect(onCommit).not.toHaveBeenCalled();

    act(() => getField().focus());
    expect(isCalendarOpen()).toBe(true);
    expect(calendarMonthYear()).toBe('September 2025');
    expect(selectedDay()).toBe('15');
    type('20 September 2025');
    fireEvent.keyDown(getField(), { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('2025-09-20');
  });

  it('keeps focus in the input when pressing inside the calendar', () => {
    render(<StatefulDate initial="2025-09-15" />);

    act(() => getField().focus());
    const notCancelled = fireEvent.mouseDown(document.querySelector('.date-picker')!);

    expect(notCancelled).toBe(false);
    expect(isCalendarOpen()).toBe(true);
  });

  it('closes the calendar when the input loses focus, without pulling focus back', () => {
    render(
      <>
        <StatefulDate initial="2025-09-15" />
        <button type="button">elsewhere</button>
      </>
    );

    act(() => getField().focus());
    expect(isCalendarOpen()).toBe(true);

    const elsewhere = screen.getByRole('button', { name: 'elsewhere' });
    act(() => elsewhere.focus());

    expect(isCalendarOpen()).toBe(false);
    expect(document.activeElement).toBe(elsewhere);
  });
});

describe('PropertyList date Property', () => {
  it('renders a read-only date Property (like Created) as formatted text', () => {
    render(
      <PropertyList items={[{ name: 'Created', type: 'date', value: '2025-09-15', editable: false }]} />
    );

    expect(screen.getByText('15 September 2025')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('renders an editable date Property through the same component as an input', () => {
    render(
      <PropertyList
        items={[
          { name: 'Due', type: 'date', value: '2025-09-15', editable: true, onCommit: () => {} },
        ]}
      />
    );

    expect(getField().value).toBe('15 September 2025');
  });
});

describe('DatePropertyValue keyboard calendar handoff', () => {
  it('ArrowDown enters the previewed date without committing, then Escape cancels the whole draft and returns to the input', async () => {
    const onCommit = vi.fn();
    render(<DatePropertyValue name="Due" value="2025-09-15" format={formatDatePropertyValue} editable onCommit={onCommit} />);
    act(() => getField().focus());
    type('1/1/2026');
    fireEvent.keyDown(getField(), { key: 'ArrowDown' });
    expect(getDay(1)).toHaveFocus();
    expect(getField().value).toBe('1/1/2026');
    fireEvent.keyDown(getDay(1), { key: 'ArrowRight' });
    expect(getDay(2)).toHaveFocus();
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.keyDown(getDay(2), { key: 'Escape' });
    await waitFor(() => expect(getField()).toHaveFocus());
    expect(isCalendarOpen()).toBe(false);
    expect(getField().value).toBe('15 September 2025');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('activating a browsed date commits that date only, not the typed preview', async () => {
    const onCommit = vi.fn();
    render(<DatePropertyValue name="Due" value="2025-09-15" format={formatDatePropertyValue} editable onCommit={onCommit} />);
    act(() => getField().focus());
    type('1/1/2026');
    fireEvent.keyDown(getField(), { key: 'ArrowDown' });
    fireEvent.keyDown(getDay(1), { key: 'ArrowRight' });
    fireEvent.click(getDay(2), { detail: 0 });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('2026-01-02');
    await waitFor(() => expect(getField()).toHaveFocus());
    expect(isCalendarOpen()).toBe(false);
  });

  it('leaving the actual picker boundary commits a valid typed draft and preserves the destination focus', () => {
    const onCommit = vi.fn();
    render(<><DatePropertyValue name="Due" value="2025-09-15" format={formatDatePropertyValue} editable onCommit={onCommit} />
      <button type="button">Elsewhere</button></>);
    act(() => getField().focus());
    type('1/1/2026');
    fireEvent.keyDown(getField(), { key: 'ArrowDown' });
    expect(getDay(1)).toHaveFocus();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    act(() => elsewhere.focus());
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('2026-01-01');
    expect(isCalendarOpen()).toBe(false);
    expect(elsewhere).toHaveFocus();
  });
});
