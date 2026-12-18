import { toDate } from './toDate';
import { toISODate } from './toISODate';
import type { ISODate } from './types';

/**
 * Returns today's date.
 */
function getToday() {
  return new Date();
}

/**
 * Checks whether the date is today.
 */
export function isToday(date: ISODate) {
  return isSame(date, toISODate(getToday()));
}


/**
 * Checks whether two dates are the same.
 */
export function isSame(first: ISODate, second: ISODate) {
  const firstDate = toDate(first);
  const secondDate = toDate(second);

  return (
    firstDate.getFullYear() === secondDate.getFullYear() &&
    firstDate.getMonth() === secondDate.getMonth() &&
    firstDate.getDate() === secondDate.getDate()
  );
}
