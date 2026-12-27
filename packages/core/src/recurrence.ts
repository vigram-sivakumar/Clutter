import { RRuleTemporal } from 'rrule-temporal';
import { Temporal } from 'temporal-polyfill';
import { Fault, isCalendarDay, parseDateValue, parseRecurrenceInput, parseUtcTimestamp, parseTimeZone } from './contracts.ts';
import type { DateValue, RecurrenceInput } from './contracts.ts';

const frequencies = { hourly: 'HOURLY', daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' } as const;
const zoned = (value: DateValue) => value.type === 'date'
  ? Temporal.PlainDate.from(value.date).toZonedDateTime('UTC')
  : Temporal.Instant.from(value.at).toZonedDateTimeISO(value.timeZone);

/** Calendar-day extraction shared by task classification and completion. */
export function calendarDayAt(at: string, timeZone: string): string {
  const day = Temporal.Instant.from(parseUtcTimestamp(at)).toZonedDateTimeISO(parseTimeZone(timeZone)).toPlainDate().toString();
  parseDateValue({ type: 'date', date: day });
  return day;
}

/** One pure recurrence calculation for every client. Always retain the original
 * anchor; feeding a clamped next date back as the anchor would lose the 31st.
 * The caller supplies the cutoff and, for calendar edges, its explicit policy.
 * No clock, task/body mutation, timer, occurrence cache or calendar arithmetic.
 */
export function nextRecurrence(input: RecurrenceInput): DateValue | null {
  const { anchor, rule, after } = parseRecurrenceInput(input);
  const dateOnly = anchor.type === 'date';
  if ((dateOnly && (!isCalendarDay(after) || rule.frequency === 'hourly')) ||
      (rule.weekdays && (rule.frequency !== 'weekly' || !rule.weekdays.length || new Set(rule.weekdays).size !== rule.weekdays.length)) ||
      (rule.invalidDate && !['monthly', 'yearly'].includes(rule.frequency)) ||
      (rule.end?.type === 'until' && rule.end.value.type !== anchor.type)) throw new Fault('INVALID_REQUEST');
  if (!dateOnly) parseUtcTimestamp(after);
  try {
    const start = zoned(anchor);
    const cutoff = dateOnly ? zoned({ type: 'date', date: after })
      : Temporal.Instant.from(after).toZonedDateTimeISO(start.timeZoneId);
    const until = rule.end?.type === 'until' ? zoned(rule.end.value) : undefined;
    if (until && Temporal.ZonedDateTime.compare(until, start) < 0) throw new Fault('INVALID_REQUEST');
    const recurrence = new RRuleTemporal({
      freq: frequencies[rule.frequency], interval: rule.interval, dtstart: start,
      byDay: rule.weekdays, rscale: 'GREGORIAN', skip: rule.invalidDate === 'previous' ? 'BACKWARD' : 'OMIT',
      count: rule.end?.type === 'count' ? rule.end.count : undefined, until,
      allDay: dateOnly, strict: true, temporal: Temporal, cache: false,
      maxIterations: 10000, maxCandidateEvaluations: 100000,
    });
    const next = recurrence.next(cutoff, false);
    if (!next) return null;
    return parseDateValue(dateOnly ? { type: 'date', date: next.toPlainDate().toString() }
      : { type: 'time', at: next.toInstant().toString({ smallestUnit: 'millisecond' }), timeZone: anchor.type === 'time' ? anchor.timeZone : 'UTC' });
  } catch (error) {
    if (error instanceof Fault) throw error;
    // A bounded/unsupported calculation is a refusal, never a fabricated date
    // or a null claiming that the schedule has ended.
    throw new Fault('RECURRENCE_UNAVAILABLE');
  }
}
