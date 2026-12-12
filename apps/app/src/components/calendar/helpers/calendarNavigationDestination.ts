import { addDays, addYearsClamped } from '@shared/helpers/time';
import { toDate } from '@shared/helpers/time/helpers/toDate';
import { toISODate } from '@shared/helpers/time/helpers/toISODate';
import { isValidCalendarDate } from '@shared/helpers/time/helpers/isValidCalendarDate';
import { startOfWeek, type WeekStart } from '@shared/helpers/time/weekStart';
import type { CalendarMode } from '../models/CalendarMode';
import { moveCalendar } from './moveCalendar';

/** Date identity, not the position of a cell in the current projection.
 * Page keys browse the displayed period; shifted page keys browse a year.
 * Home/End respect the very same week-start owner as the rendered grid. */
export function calendarNavigationDestination(date: string, key: string, shift: boolean,
  mode: CalendarMode, weekStart: WeekStart): string | undefined {
  if (!isValidCalendarDate(date)) return undefined;
  let destination: string;
  if (key === 'PageUp' || key === 'PageDown') {
    const direction = key === 'PageUp' ? -1 : 1;
    destination = shift ? addYearsClamped(date, direction)
      : moveCalendar(date, direction === -1 ? 'previous' : 'next', mode);
  } else {
    if (shift) return undefined;
    switch (key) {
      case 'ArrowLeft': destination = addDays(date, -1); break;
      case 'ArrowRight': destination = addDays(date, 1); break;
      case 'ArrowUp': destination = addDays(date, -7); break;
      case 'ArrowDown': destination = addDays(date, 7); break;
      case 'Home': destination = toISODate(startOfWeek(toDate(date), weekStart)); break;
      case 'End': destination = addDays(toISODate(startOfWeek(toDate(date), weekStart)), 6); break;
      default: return undefined;
    }
  }
  // At the supported calendar range, consume the movement but stay put.
  return isValidCalendarDate(destination) ? destination : date;
}
