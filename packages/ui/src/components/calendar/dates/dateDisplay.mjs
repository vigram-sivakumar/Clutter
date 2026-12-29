import { differenceInCalendarDays, differenceInHours, differenceInMinutes, differenceInMonths, format, isValid, parseISO, startOfDay } from 'date-fns';

/** English uses the approved day–month order. Other languages keep their own locale order. */
function displayLocale(locale = new Intl.DateTimeFormat().resolvedOptions().locale) {
  return new Intl.Locale(locale).language === 'en' ? 'en-GB' : locale;
}

function displayDate(value) {
  if (!value) return undefined;
  const date = value instanceof Date ? value : parseISO(value);
  return isValid(date) ? date : undefined;
}

function calendarLabel(date, now, locale, weekday = false) {
  return new Intl.DateTimeFormat(displayLocale(locale), {
    ...(weekday ? { weekday: 'long' } : {}),
    day: 'numeric', month: 'long',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date);
}

function relativeLabel(value, unit, locale, style = 'long', numeric = 'auto') {
  return new Intl.RelativeTimeFormat(displayLocale(locale), { numeric, style }).format(value, unit);
}

function capitalise(value, locale) {
  return value.charAt(0).toLocaleUpperCase(displayLocale(locale)) + value.slice(1);
}

/** A date or timestamp shown as a calendar date. ISO date-only inputs are local days, not UTC instants. */
export function formatDateDisplay(value, now = new Date(), locale) {
  const date = displayDate(value);
  return date && calendarLabel(date, now, locale);
}

/** Activity stays relative: full elapsed minutes/hours today, then local calendar days, weeks, months and years. */
export function formatActivityDate(value, now = new Date(), locale) {
  const date = displayDate(value);
  if (!date) return undefined;
  // Activity is in the past; clamp a newer timestamp than the minute snapshot (or clock skew) to now.
  const days = Math.max(0, differenceInCalendarDays(now, date));
  if (days >= 7) {
    const months = differenceInMonths(startOfDay(now), startOfDay(date));
    if (months >= 12) return relativeLabel(-Math.floor(months / 12), 'year', locale, 'long', 'always');
    if (months > 0) return relativeLabel(-months, 'month', locale, 'long', 'always');
    return relativeLabel(-Math.floor(days / 7), 'week', locale, 'long', 'always');
  }
  if (days > 0) return capitalise(relativeLabel(-days, 'day', locale), locale);
  const hours = differenceInHours(now, date);
  if (hours > 0) return relativeLabel(-hours, 'hour', locale);
  const minutes = differenceInMinutes(now, date);
  if (minutes > 0) return relativeLabel(-minutes, 'minute', locale, 'short');
  return displayLocale(locale) === 'en-GB' ? 'Just now' : capitalise(relativeLabel(0, 'second', locale), locale);
}

/** A fixed calendar day with an optional contextual prefix; never a moving stored date. */
export function formatDailyTitle(day, now = new Date(), locale) {
  const date = displayDate(day);
  if (!date) return undefined;
  const offset = differenceInCalendarDays(date, now);
  if (Math.abs(offset) <= 1)
    return `${capitalise(relativeLabel(offset, 'day', locale), locale)}, ${calendarLabel(date, now, locale)}`;
  if (displayLocale(locale) === 'en-GB') {
    // Intl's en-GB pattern omits the comma; the approved Daily Note title has one.
    const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(date);
    return `${weekday}, ${calendarLabel(date, now, locale)}`;
  }
  return calendarLabel(date, now, locale, true);
}

/** Inline date mentions keep their ISO value while the presentation follows the calendar day. */
export function formatDateMention(day, now = new Date(), locale) {
  const date = displayDate(day);
  if (!date) return undefined;
  const offset = differenceInCalendarDays(date, now);
  return Math.abs(offset) <= 1
    ? capitalise(relativeLabel(offset, 'day', locale), locale)
    : calendarLabel(date, now, locale);
}

/** Ordinal is an English-language decoration, not a universal calendar convention. */
export function formatOrdinalDay(date, locale) {
  return displayLocale(locale) === 'en-GB'
    ? format(date, 'do')
    : new Intl.DateTimeFormat(displayLocale(locale), { day: 'numeric' }).format(date);
}

/** Task deadlines share mention labels; timed deadlines display the fixed instant in the current local zone. */
export function formatTaskDue(due, now = new Date(), locale) {
  if (!due) return undefined;
  const date = displayDate(due.type === 'date' ? due.date : due.at);
  if (!date) return undefined;
  const day = formatDateMention(date, now, locale);
  return due.type === 'time'
    ? `${day}, ${new Intl.DateTimeFormat(displayLocale(locale), { timeStyle: 'short' }).format(date)}`
    : day;
}

/** Picker input is a calendar day and optional wall time, not a stored instant.
 * The fixed UTC clock below only localises the clock face without DST rollover;
 * it never assigns a zone/instant to the actual selected calendar day. */
export function formatScheduleDisplay(value, now = new Date(), locale) {
  const day = formatDateMention(value?.date, now, locale);
  if (!day) return undefined;
  if (!value.time) return day;
  const clock = displayDate(`2000-01-01T${value.time}:00Z`);
  return clock
    ? `${day}, ${new Intl.DateTimeFormat(displayLocale(locale), { timeStyle: 'short', timeZone: 'UTC' }).format(clock)}`
    : day;
}
