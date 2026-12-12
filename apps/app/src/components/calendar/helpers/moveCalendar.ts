import { addMonthsClamped, addWeeks } from '@shared/helpers/time';
import type { CalendarMode } from '../models/CalendarMode';
import { isValidCalendarDate } from '@shared/helpers/time/helpers/isValidCalendarDate';

/**
 * Moves the calendar
 * by week or month.
 */
export function moveCalendar(
  date: string,
  direction: 'previous' | 'next',
  mode: CalendarMode
) {
  const value = direction === 'next' ? 1 : -1;

  if (!isValidCalendarDate(date)) return date;
  const next = mode === 'week' ? addWeeks(date, value) : addMonthsClamped(date, value);
  return isValidCalendarDate(next) ? next : date;
}
