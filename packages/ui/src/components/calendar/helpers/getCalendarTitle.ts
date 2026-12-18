import { formatDate } from '../dates/format';

/**
 * Returns the calendar title.
 */
export function getCalendarTitle(visibleDate: string) {
  return {
    month: formatDate(visibleDate, 'monthLong'),
    year: formatDate(visibleDate, 'year'),
  };
}
