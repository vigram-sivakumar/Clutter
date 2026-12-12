// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { writeWeekStart } from '@shared/helpers/time/weekStart';
import { Calendar } from './Calendar';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 6, 15));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderCalendar(
  mode: 'week' | 'month',
  onSelectedDateChange = vi.fn()
) {
  render(
    <Calendar
      mode={mode}
      selectedDate="2026-07-15"
      onSelectedDateChange={onSelectedDateChange}
      onModeChange={() => {}}
    />
  );
  return onSelectedDateChange;
}

const headers = () =>
  Array.from(document.querySelectorAll('.calendar-weekday')).map((el) =>
    el.getAttribute('title')
  );
const firstRow = () =>
  Array.from(
    document
      .querySelector('.calendar-month .calendar-week-row, .calendar-week-row')!
      .querySelectorAll('.calendar-cell__date')
  ).map((el) => el.textContent);

describe('Calendar week start', () => {
  it('is Sunday-first by default, in month mode', () => {
    renderCalendar('month');
    expect(headers()[0]).toBe('Sunday');
    expect(firstRow()).toEqual(['28', '29', '30', '1', '2', '3', '4']);
  });

  it('is Monday-first when saved, in month mode', () => {
    writeWeekStart('monday');
    renderCalendar('month');
    expect(headers()).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ]);
    expect(firstRow()).toEqual(['29', '30', '1', '2', '3', '4', '5']);
  });

  it('week mode follows the preference too', () => {
    renderCalendar('week');
    expect(firstRow()).toEqual(['12', '13', '14', '15', '16', '17', '18']);
    cleanup();
    writeWeekStart('monday');
    renderCalendar('week');
    expect(firstRow()).toEqual(['13', '14', '15', '16', '17', '18', '19']);
  });

  it('updates a mounted calendar when the preference changes', () => {
    renderCalendar('month');
    expect(headers()[0]).toBe('Sunday');
    act(() => writeWeekStart('monday'));
    expect(headers()[0]).toBe('Monday');
    act(() => writeWeekStart('sunday'));
    expect(headers()[0]).toBe('Sunday');
  });

  it.each(['sunday', 'monday'] as const)(
    'clicking a date reports the same date either way (%s-first)',
    (weekStart) => {
      writeWeekStart(weekStart);
      const onSelect = renderCalendar('month');
      fireEvent.click(
        screen
          .getAllByText('20')
          .find((el) =>
            el.closest('.calendar-cell:not(.calendar-cell--outside-month)')
          )!
      );
      expect(onSelect).toHaveBeenCalledWith('2026-07-20');
      fireEvent.click(
        screen
          .getAllByText('1')
          .find((el) =>
            el.closest('.calendar-cell:not(.calendar-cell--outside-month)')
          )!
      );
      expect(onSelect).toHaveBeenLastCalledWith('2026-07-01');
    }
  );

  it('an outside-month cell reports its own real date in either mode', () => {
    const onSelect = renderCalendar('month');
    // Sunday-first (the default) July 2026: the first row's first cell is June 28.
    fireEvent.click(
      document.querySelector('.calendar-month .calendar-cell--outside-month')!
    );
    expect(onSelect).toHaveBeenCalledWith('2026-06-28');
  });

  it.each(['sunday', 'monday'] as const)(
    'Today and previous/next navigation are unaffected (%s-first)',
    (weekStart) => {
      writeWeekStart(weekStart);
      const onSelect = renderCalendar('month');
      const [previous, today, next] = Array.from(
        document.querySelectorAll('.calendar-actions button')
      );
      fireEvent.click(next!);
      expect(
        document.querySelector('.calendar-header .calendar-month')
      ).toHaveTextContent('Aug');
      fireEvent.click(previous!);
      fireEvent.click(previous!);
      expect(
        document.querySelector('.calendar-header .calendar-month')
      ).toHaveTextContent('Jun');
      fireEvent.click(today!);
      expect(onSelect).toHaveBeenCalledWith('2026-07-15');
      expect(
        document.querySelector('.calendar-header .calendar-month')
      ).toHaveTextContent('Jul');
    }
  );
});

describe('calendar date-grid keyboard navigation', () => {
  const day = (date: string) => screen.getByRole('grid').querySelector<HTMLButtonElement>(
    `[data-roving-navigation-item="${date}"]`
  )!;
  const current = () => screen.getByRole('grid').querySelectorAll('[data-roving-navigation-item][tabindex="0"]');
  const focus = (date: string) => act(() => day(date).focus());
  const press = (date: string, key: string, init = {}) => fireEvent.keyDown(day(date), { key, ...init });

  it('has a single real date Tab stop, labelled grid cells and independent selected date', () => {
    const onSelect = renderCalendar('month');
    expect(screen.getAllByRole('columnheader')).toHaveLength(7);
    expect(screen.getAllByRole('gridcell')).toHaveLength(42);
    expect(current()).toHaveLength(1);
    expect(current()[0]).toBe(day('2026-07-15'));
    expect(day('2026-07-15')).toHaveAttribute('aria-current', 'date');
    expect(day('2026-07-15').closest('[role="gridcell"]')).toHaveAttribute('aria-selected', 'true');
    focus('2026-07-15');
    press('2026-07-15', 'ArrowRight');
    expect(day('2026-07-16')).toHaveFocus();
    press('2026-07-16', 'ArrowDown');
    expect(day('2026-07-23')).toHaveFocus();
    expect(current()[0]).toBe(day('2026-07-23'));
    expect(day('2026-07-23').closest('[role="gridcell"]')).toHaveAttribute('aria-selected', 'false');
    expect(day('2026-07-15').closest('[role="gridcell"]')).toHaveAttribute('aria-selected', 'true');
    expect(onSelect).not.toHaveBeenCalled();
    expect(press('2026-07-23', 'Enter', { repeat: true })).toBe(false);
    // jsdom does not synthesise the native button's keyboard click.
    fireEvent.click(day('2026-07-23'), { detail: 0 });
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('2026-07-23');
  });

  it.each([
    ['sunday', '2026-07-12', '2026-07-18'],
    ['monday', '2026-07-13', '2026-07-19'],
  ] as const)('Home/End follow %s-first week boundaries', (start, first, last) => {
    writeWeekStart(start);
    const onSelect = renderCalendar('month');
    focus('2026-07-15');
    press('2026-07-15', 'Home');
    expect(day(first)).toHaveFocus();
    press(first, 'End');
    expect(day(last)).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('crosses month boundaries in both directions, including rendered outside-month cells', () => {
    const onSelect = renderCalendar('month');
    focus('2026-07-31');
    press('2026-07-31', 'ArrowRight');
    expect(day('2026-08-01')).toHaveFocus();
    expect(day('2026-08-01')).not.toHaveClass('calendar-cell--outside-month');
    press('2026-08-01', 'ArrowLeft');
    expect(day('2026-07-31')).toHaveFocus();
    expect(day('2026-07-31')).not.toHaveClass('calendar-cell--outside-month');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('clamps month/year page movement rather than rolling over a short month', () => {
    const onSelect = vi.fn();
    render(<Calendar mode="month" selectedDate="2028-01-31" onSelectedDateChange={onSelect} onModeChange={() => {}} />);
    focus('2028-01-31');
    press('2028-01-31', 'PageDown');
    expect(day('2028-02-29')).toHaveFocus();
    press('2028-02-29', 'PageDown', { shiftKey: true });
    expect(day('2029-02-28')).toHaveFocus();
    press('2029-02-28', 'PageUp', { shiftKey: true });
    expect(day('2028-02-28')).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('moves to the adjacent week and keeps the actual browsing date in week mode', () => {
    const onSelect = renderCalendar('week');
    focus('2026-07-15');
    press('2026-07-15', 'PageDown');
    expect(day('2026-07-22')).toHaveFocus();
    press('2026-07-22', 'ArrowUp');
    expect(day('2026-07-15')).toHaveFocus();
    expect(screen.getAllByRole('gridcell')).toHaveLength(7);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('retains focus identity when a live week-start change rebuilds the projection', async () => {
    const onSelect = renderCalendar('month');
    focus('2026-07-19');
    press('2026-07-19', 'ArrowRight');
    expect(day('2026-07-20')).toHaveFocus();
    act(() => writeWeekStart('monday'));
    await waitFor(() => expect(day('2026-07-20')).toHaveFocus());
    expect(current()[0]).toBe(day('2026-07-20'));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('does not claim modifier or IME movement, or pull focus back from a header action', () => {
    const onSelect = renderCalendar('month');
    focus('2026-07-15');
    for (const init of [{ ctrlKey: true }, { shiftKey: true }, { isComposing: true, keyCode: 229 }]) {
      expect(press('2026-07-15', 'ArrowDown', init)).toBe(true);
      expect(day('2026-07-15')).toHaveFocus();
    }
    const next = screen.getByRole('button', { name: 'Next period' });
    act(() => next.focus());
    fireEvent.click(next);
    expect(next).toHaveFocus();
    expect(current()[0]).toBe(day('2026-08-15'));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([undefined, '2026-02-30'])('uses today only as entry, never a fabricated selected date (%s)', selectedDate => {
    const onSelect = vi.fn();
    render(<Calendar mode="month" selectedDate={selectedDate} onSelectedDateChange={onSelect} onModeChange={() => {}} />);
    expect(current()[0]).toBe(day('2026-07-15'));
    expect(screen.queryByRole('gridcell', { selected: true })).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });
});


describe('Calendar mode toggle focus geometry', () => {
  it.each(['week', 'month'] as const)('retains the native %s toggle and its decorative bar as one focus stop', mode => {
    const onModeChange = vi.fn();
    render(<Calendar mode={mode} selectedDate="2026-07-15" onSelectedDateChange={vi.fn()} onModeChange={onModeChange} />);
    const toggle = screen.getByRole('button', { name: mode === 'week' ? 'Show month' : 'Show week' });
    const bar = toggle.querySelector<HTMLElement>('.calendar-toggle--bar')!;
    expect(toggle.tabIndex).toBe(0);
    expect(bar.tabIndex).toBe(-1);
    act(() => toggle.focus());
    expect(toggle).toHaveFocus();
    fireEvent.click(toggle, { detail: 0 });
    expect(onModeChange).toHaveBeenCalledExactlyOnceWith(mode === 'week' ? 'month' : 'week');
  });

  it('paints the shared focus geometry on the animated capsule, not the button hit area', () => {
    const css = readFileSync(join(import.meta.dirname, 'Calendar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.calendar-toggle--button\s*\{[^}]*width:\s*64px;[^}]*height:\s*var\(--height-xs\);/);
    expect(css).toMatch(/\.calendar-toggle--bar\s*\{[^}]*--calendar-toggle-bar-height:\s*6px;[^}]*width:\s*48px;[^}]*height:\s*var\(--calendar-toggle-bar-height\);[^}]*border-radius:\s*calc\(var\(--calendar-toggle-bar-height\) \/ 2\);[^}]*transition:\s*width 300ms ease;/);
    expect(css).toMatch(/\.calendar-toggle--button:is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\) \.calendar-toggle--bar\s*\{\s*width:\s*40px;\s*\}/);
    expect(css).toMatch(/\.calendar-toggle--button:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\] \.overlay\) \.calendar-toggle--button:focus\s*\{\s*outline:\s*none;\s*\}/);
    expect(css).toMatch(/\.calendar-toggle--button:is\(:focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\) \.calendar-toggle--bar\s*\{\s*outline:\s*2px solid var\(--border-accent\);\s*outline-offset:\s*2px;\s*\}/);
  });
});
