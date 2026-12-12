import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './Calendar.css';

import type { CalendarMode } from '../../models/CalendarMode';

import { CalendarHeader } from '../header/Header';
import { CalendarWeek } from '../week/Week';
import { CalendarMonth } from '../month/Month';
import { CalendarWeekdays } from '../weekdays/Weekdays';

import { getWeek } from '../../helpers/getWeek';
import { getMonth } from '../../helpers/getMonth';
import { moveCalendar } from '../../helpers/moveCalendar';
import { getCalendarTitle } from '../../helpers/getCalendarTitle';
import { toISODate } from '@shared/helpers/time/helpers/toISODate';
import { useWeekStart } from '@shared/helpers/time/weekStart';
import { isValidCalendarDate } from '@shared/helpers/time/helpers/isValidCalendarDate';
import { toDate } from '@shared/helpers/time/helpers/toDate';
import { getSystemLocale } from '@shared/helpers/time/dateLocale';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import { isFocusAvailable } from '@shared/interaction/focusAvailability';
import { calendarNavigationDestination } from '../../helpers/calendarNavigationDestination';

interface CalendarProps {
  mode: CalendarMode;
  // The active Daily Note's date, or undefined when the active page isn't
  // a Daily Note — the calendar never invents or remembers its own
  // selection, it only renders whatever this is (single source of truth
  // is the active page, not the calendar widget).
  selectedDate: string | undefined;
  notedDates?: Set<string>;
  onSelectedDateChange(date: string): void;
  onModeChange(mode: CalendarMode): void;
}

export function Calendar({
  mode,
  selectedDate,
  notedDates,
  onSelectedDateChange,
  onModeChange,
}: CalendarProps) {
  // The user's "Week starts on" choice; every calendar in the app renders through here, so all follow it.
  const weekStart = useWeekStart();

  // Date currently visible in the calendar. Purely a browsing position —
  // independent of selection — so it needs its own fallback when nothing
  // is selected yet.
  const validSelectedDate = selectedDate && isValidCalendarDate(selectedDate) ? selectedDate : undefined;
  const [visibleDate, setVisibleDate] = useState(
    () => validSelectedDate ?? toISODate(new Date())
  );

  // Follow the active Daily Note into view when one becomes active — but
  // don't jerk the visible month when selection is merely cleared (the
  // active page became a non-Daily-Note page), since the user may still
  // be browsing.
  useEffect(() => {
    if (validSelectedDate) {
      setVisibleDate(validSelectedDate);
    }
  }, [validSelectedDate]);

  // The same projection drives the grid and sequential eligibility.
  const weeks = mode === 'week'
    ? [getWeek(visibleDate, validSelectedDate, weekStart)]
    : getMonth(visibleDate, validSelectedDate, weekStart);
  const dates = weeks.flat();
  const gridRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ date: string; origin: Element | null } | null>(null);
  const navigation = useRovingNavigation(dates.map(date => date.fullDate), visibleDate, 'vertical', {
    recoverFocus: { enabled: () => !hasModalOverlay() },
    onNavigationKey: (id, key, shift, focusItem) => {
      const destination = calendarNavigationDestination(id, key, shift, mode, weekStart);
      if (destination === undefined) return false;
      const shown = dates.find(date => date.fullDate === destination);
      if (shown && !shown.isOutsideMonth) {
        focusItem(destination);
        // Keep the browsing cursor when changing mode or leaving the grid.
        // This does not change the controlled selected date.
        setVisibleDate(destination);
      } else {
        // A date outside the displayed period requires a render before
        // real focus can move. No selection callback or second date store.
        pendingFocus.current = { date: destination, origin: document.activeElement };
        setVisibleDate(destination);
      }
      return true;
    },
  });

  useLayoutEffect(() => {
    const request = pendingFocus.current;
    if (!request) return;
    pendingFocus.current = null;
    const grid = gridRef.current;
    if (!grid) return;
    const active = grid.ownerDocument.activeElement;
    if (active !== request.origin && active !== grid.ownerDocument.body &&
        active !== grid.ownerDocument.documentElement && active !== null) return;
    const target = Array.from(grid.querySelectorAll<HTMLElement>('[data-roving-navigation-item]'))
      .find(item => item.dataset.rovingNavigationItem === request.date);
    if (target && isFocusAvailable(target)) target.focus({ preventScroll: true });
  }, [visibleDate, mode, weekStart]);

  // Calendar title.
  const title = getCalendarTitle(visibleDate);

  function handleToggleMode() {
    onModeChange(mode === 'week' ? 'month' : 'week');
  }

  function handlePrevious() {
    setVisibleDate(date => moveCalendar(date, 'previous', mode));
  }

  function handleNext() {
    setVisibleDate(date => moveCalendar(date, 'next', mode));
  }

  function handleToday() {
    const today = toISODate(new Date());

    setVisibleDate(today);

    onSelectedDateChange(today);
  }

  return (
    <div className="calendar">
      <CalendarHeader
        month={title.month}
        year={title.year ?? ''}
        onPrevious={handlePrevious}
        onNext={handleNext}
        onToday={handleToday}
      />
      <div className="calendar-view">
        <div className="calendar-date-grid" ref={gridRef} role="grid"
          aria-label={new Intl.DateTimeFormat(getSystemLocale(), { month: 'long', year: 'numeric' }).format(toDate(visibleDate))}
          {...navigation.groupProps}>
          <CalendarWeekdays weekStart={weekStart} />
          {mode === 'week' ? (
            <CalendarWeek
              dates={weeks[0]!}
              dateProps={navigation.itemProps}
              isCurrentWeek
              notedDates={notedDates}
              onSelectedDateChange={onSelectedDateChange}
            />
          ) : (
            <CalendarMonth
              weeks={weeks}
              dateProps={navigation.itemProps}
              notedDates={notedDates}
              onSelectedDateChange={onSelectedDateChange}
            />
          )}
        </div>
        <div className="calendar-toggle">
          <button
            className="calendar-toggle--button"
            type="button"
            aria-label={mode === 'week' ? 'Show month' : 'Show week'}
            aria-expanded={mode === 'month'}
            onClick={handleToggleMode}
          >
            <span className="calendar-toggle--bar"></span>
          </button>
        </div>
      </div>
    </div>
  );
}
