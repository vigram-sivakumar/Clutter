import React from 'react';
import { hasModalOverlay } from '../overlay/hooks/useOverlayInteractions';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CalendarHeader } from './CalendarHeader.jsx';
import { CalendarWeek } from './CalendarWeek.jsx';
import { CalendarMonth } from './CalendarMonth.jsx';
import { CalendarWeekdays } from './CalendarWeekdays.jsx';
import { getWeek } from './helpers/getWeek';
import { getMonth } from './helpers/getMonth';
import { moveCalendar } from './helpers/moveCalendar';
import { getCalendarTitle } from './helpers/getCalendarTitle';
import { useCalendarDay } from './dates/dateClock.mjs';
import { toISODate } from './dates/toISODate';
import { DEFAULT_WEEK_START } from './dates/weekStart';
import { isValidCalendarDate } from './dates/isValidCalendarDate';
import { toDate } from './dates/toDate';
import { getSystemLocale } from './dates/dateLocale';
import { useRovingNavigation } from '../../interaction/useRovingNavigation';
import { isFocusAvailable } from '../../interaction/focusAvailability';
import { calendarNavigationDestination } from './helpers/calendarNavigationDestination';
export function Calendar({
  mode,
  selectedDate,
  notedDates,
  onSelectedDateChange,
  onModeChange,
  weekStart = DEFAULT_WEEK_START,
  canRecoverFocus = () => !hasModalOverlay(),
}) {
  // Date currently visible in the calendar. Purely a browsing position —
  // independent of selection — so it needs its own fallback when nothing
  // is selected yet.
  const today = useCalendarDay();
  const validSelectedDate =
    selectedDate && isValidCalendarDate(selectedDate)
      ? selectedDate
      : undefined;
  const [visibleDate, setVisibleDate] = useState(
    () => validSelectedDate ?? today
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
  const weeks =
    mode === 'week'
      ? [getWeek(visibleDate, validSelectedDate, weekStart, today)]
      : getMonth(visibleDate, validSelectedDate, weekStart, today);
  const dates = weeks.flat();
  const gridRef = useRef(null);
  const pendingFocus = useRef(null);
  const navigation = useRovingNavigation(
    dates.map((date) => date.fullDate),
    visibleDate,
    'vertical',
    {
      recoverFocus: { enabled: canRecoverFocus },
      onNavigationKey: (id, key, shift, focusItem) => {
        const destination = calendarNavigationDestination(
          id,
          key,
          shift,
          mode,
          weekStart
        );
        if (destination === undefined) return false;
        const shown = dates.find((date) => date.fullDate === destination);
        if (shown && !shown.isOutsideMonth) {
          focusItem(destination);
          // Keep the browsing cursor when changing mode or leaving the grid.
          // This does not change the controlled selected date.
          setVisibleDate(destination);
        } else {
          // A date outside the displayed period requires a render before
          // real focus can move. No selection callback or second date store.
          pendingFocus.current = {
            date: destination,
            origin: document.activeElement,
          };
          setVisibleDate(destination);
        }
        return true;
      },
    }
  );
  useLayoutEffect(() => {
    const request = pendingFocus.current;
    if (!request) return;
    pendingFocus.current = null;
    const grid = gridRef.current;
    if (!grid) return;
    const active = grid.ownerDocument.activeElement;
    if (
      active !== request.origin &&
      active !== grid.ownerDocument.body &&
      active !== grid.ownerDocument.documentElement &&
      active !== null
    )
      return;
    const target = Array.from(
      grid.querySelectorAll('[data-roving-navigation-item]')
    ).find((item) => item.dataset.rovingNavigationItem === request.date);
    if (target && isFocusAvailable(target))
      target.focus({ preventScroll: true });
  }, [visibleDate, mode, weekStart]);
  // Calendar title.
  const title = getCalendarTitle(visibleDate);
  function handleToggleMode() {
    onModeChange(mode === 'week' ? 'month' : 'week');
  }
  function handlePrevious() {
    setVisibleDate((date) => moveCalendar(date, 'previous', mode));
  }
  function handleNext() {
    setVisibleDate((date) => moveCalendar(date, 'next', mode));
  }
  function handleToday() {
    const today = toISODate(new Date());
    setVisibleDate(today);
    onSelectedDateChange?.(today);
  }
  function handleDateClick(date) {
    if (!isValidCalendarDate(date)) return;
    if (
      mode === 'month' &&
      dates.some((cell) => cell.fullDate === date && cell.isOutsideMonth)
    ) {
      pendingFocus.current = {
        date,
        origin: gridRef.current?.ownerDocument.activeElement ?? null,
      };
    }
    setVisibleDate(date);
    onSelectedDateChange?.(date);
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
        <div
          className="calendar-date-grid"
          ref={gridRef}
          role="grid"
          aria-label={new Intl.DateTimeFormat(getSystemLocale(), {
            month: 'long',
            year: 'numeric',
          }).format(toDate(visibleDate))}
          {...navigation.groupProps}
        >
          <CalendarWeekdays weekStart={weekStart} />
          {mode === 'week' ? (
            <CalendarWeek
              dates={weeks[0]}
              dateProps={navigation.itemProps}
              isCurrentWeek
              notedDates={notedDates}
              onSelectedDateChange={handleDateClick}
            />
          ) : (
            <CalendarMonth
              weeks={weeks}
              dateProps={navigation.itemProps}
              notedDates={notedDates}
              onSelectedDateChange={handleDateClick}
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
