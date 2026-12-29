import { formatDate } from '../calendar/dates/format';
import { formatOrdinalDay } from '../calendar/dates/dateDisplay.mjs';
import { toDate } from '../calendar/dates/toDate';

export const repeatWeekdays = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/** Labels and rule inputs only. Core owns recurrence calculation. */
export function schedulePresets(day) {
  const date = toDate(day);
  const weekday = formatDate(day, 'weekday');
  const weekdays = [repeatWeekdays[(date.getDay() || 7) - 1]];
  const ordinal = formatOrdinalDay(date);
  return [
    { id: 'none', label: 'Doesn’t repeat', rule: undefined },
    { id: 'daily', label: 'Daily', rule: { frequency: 'daily', interval: 1 } },
    { id: 'weekly', label: `Weekly on ${weekday}`, rule: { frequency: 'weekly', interval: 1, weekdays } },
    { id: 'fortnightly', label: `Every 2 weeks on ${weekday}`, rule: { frequency: 'weekly', interval: 2, weekdays } },
    { id: 'weekdays', label: 'Every weekday', rule: { frequency: 'weekly', interval: 1, weekdays: repeatWeekdays.slice(0, 5) } },
    { id: 'monthly', label: `Monthly on the ${ordinal}`, rule: { frequency: 'monthly', interval: 1, invalidDate: 'previous' } },
    { id: 'yearly', label: `Yearly on ${ordinal} ${formatDate(day, 'monthLong')}`, rule: { frequency: 'yearly', interval: 1, invalidDate: 'previous' } },
  ];
}

export function sameRepeatRule(left, right) {
  if (!left || !right) return left === right;
  return left.frequency === right.frequency && left.interval === right.interval
    && (left.invalidDate ?? 'omit') === (right.invalidDate ?? 'omit')
    && repeatWeekdays.every(day => Boolean(left.weekdays?.includes(day)) === Boolean(right.weekdays?.includes(day)))
    && JSON.stringify(left.end) === JSON.stringify(right.end);
}

export function repeatLabel(day, rule) {
  if (!rule) return 'Doesn’t repeat';
  return schedulePresets(day).find(preset => sameRepeatRule(preset.rule, rule))?.label
    ?? `Every ${rule.interval} ${rule.frequency === 'daily' ? 'day' : rule.frequency === 'weekly' ? 'week' : rule.frequency === 'monthly' ? 'month' : rule.frequency === 'yearly' ? 'year' : 'hour'}${rule.interval === 1 ? '' : 's'}`;
}
