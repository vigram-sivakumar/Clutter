import { toDate } from './toDate';
import { toISODate } from './toISODate';
import type { ISODate } from './types';

/**
 * Adds days to a date.
 */
export function addDays(date: ISODate, days: number) {
  const currentDate = toDate(date);

  currentDate.setDate(currentDate.getDate() + days);

  return toISODate(currentDate);
}

/**
 * Adds weeks to a date.
 */
export function addWeeks(date: ISODate, weeks: number) {
  return addDays(date, weeks * 7);
}
