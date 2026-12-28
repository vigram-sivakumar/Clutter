import { toDate } from './toDate';
import { toISODate } from './toISODate';
import type { ISODate } from './types';
import { addDays as addCalendarDays, addWeeks as addCalendarWeeks } from 'date-fns';

/**
 * Adds days to a date.
 */
export function addDays(date: ISODate, days: number) {
  return toISODate(addCalendarDays(toDate(date), days));
}

/**
 * Adds weeks to a date.
 */
export function addWeeks(date: ISODate, weeks: number) {
  return toISODate(addCalendarWeeks(toDate(date), weeks));
}
