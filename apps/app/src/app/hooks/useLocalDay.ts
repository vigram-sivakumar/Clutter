import { useEffect, useState } from 'react';
import { toISODate } from '@shared/time/helpers/toISODate';
import { subscribeLocalDay } from '@shared/time/subscribeLocalDay';

/** Refresh date-dependent UI at local midnight, and catch up after sleep, focus or visibility changes. */
export function useLocalDay(): string {
  const [day, setDay] = useState(() => toISODate(new Date()));
  useEffect(() => subscribeLocalDay(setDay), []);
  return day;
}
