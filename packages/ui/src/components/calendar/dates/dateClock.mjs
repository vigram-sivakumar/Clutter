import { useSyncExternalStore } from 'react';
import { toISODate } from './toISODate.ts';

/** One wall-clock subscription per UI realm. Refresh on the minute, and immediately when returning to the app.
 * Snapshot is stable between notifications; day-only subscribers don't render every minute. Nothing is persisted. */
export function createDateClock({ now = Date.now, schedule = setTimeout, cancel = clearTimeout, window = globalThis.window } = {}) {
  let time = now(), timer;
  const listeners = new Set();
  function refresh() {
    if (timer !== undefined) cancel(timer);
    time = now();
    for (const notify of [...listeners]) notify();
    if (listeners.size) timer = schedule(refresh, 60_000 - time % 60_000);
  }
  function subscribe(notify) {
    listeners.add(notify);
    if (listeners.size === 1) {
      window?.addEventListener('focus', refresh);
      window?.document.addEventListener('visibilitychange', refresh);
      refresh();
    }
    return () => {
      listeners.delete(notify);
      if (listeners.size) return;
      if (timer !== undefined) cancel(timer);
      timer = undefined;
      window?.removeEventListener('focus', refresh);
      window?.document.removeEventListener('visibilitychange', refresh);
    };
  }
  const getTime = () => time;
  const getDay = () => toISODate(new Date(getTime()));
  function subscribeDay(notify) {
    let day = getDay();
    return subscribe(() => {
      const next = getDay();
      if (next === day) return;
      day = next;
      notify();
    });
  }
  return { subscribe, getTime, getDay, subscribeDay };
}

const clock = createDateClock();
export const watchCalendarDay = clock.subscribeDay;
export function useDateClock() {
  return useSyncExternalStore(clock.subscribe, clock.getTime, clock.getTime);
}
export function useCalendarDay() {
  return useSyncExternalStore(clock.subscribe, clock.getDay, clock.getDay);
}
