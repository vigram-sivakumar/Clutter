import { toISODate } from './helpers/toISODate';

/** Shared local-day refresh lifecycle: midnight, and catch-up after sleep/focus/visibility changes. */
export function subscribeLocalDay(onDay: (day: string) => void): () => void {
  let day: string | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const refresh = () => {
    const now = new Date();
    const nextDay = toISODate(now);
    const next = new Date(now);
    next.setHours(24, 0, 0, 0);
    clearTimeout(timer);
    timer = setTimeout(refresh, next.getTime() - now.getTime() + 1);
    if (day !== nextDay) {
      day = nextDay;
      onDay(nextDay);
    }
  };
  refresh();
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('focus', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
}
