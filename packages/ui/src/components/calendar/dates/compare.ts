import { toDate } from './toDate';
import type { ISODate } from './types';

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
