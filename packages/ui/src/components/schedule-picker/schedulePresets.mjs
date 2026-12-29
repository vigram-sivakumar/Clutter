import { formatDate } from '../calendar/dates/format';
import { formatOrdinalDay } from '../calendar/dates/dateDisplay.mjs';
import { toDate } from '../calendar/dates/toDate';

export const repeatWeekdays = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

const WEEKDAY_SHORT = { MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat', SU: 'Sun' };
const UNIT_NAME = { hourly: 'hour', daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };

/** Labels and rule inputs only. Core owns recurrence calculation. */
export function schedulePresets(day) {
  const date = toDate(day);
  const weekday = formatDate(day, 'weekday');
  const weekdays = [repeatWeekdays[(date.getDay() || 7) - 1]];
  const ordinal = formatOrdinalDay(date);
  const shortMonthDay = `${date.toLocaleDateString(undefined, { month: 'short' })} ${date.getDate()}`;
  return [
    { id: 'none', label: 'Never', rule: undefined },
    { id: 'daily', label: 'Every day', rule: { frequency: 'daily', interval: 1 } },
    { id: 'weekly', label: `Every ${weekday}`, rule: { frequency: 'weekly', interval: 1, weekdays } },
    { id: 'fortnightly', label: `Every 2 weeks on ${weekday}`, rule: { frequency: 'weekly', interval: 2, weekdays } },
    { id: 'weekdays', label: 'Every weekday', rule: { frequency: 'weekly', interval: 1, weekdays: repeatWeekdays.slice(0, 5) } },
    { id: 'monthly', label: `Every month on the ${ordinal}`, rule: { frequency: 'monthly', interval: 1, invalidDate: 'previous' } },
    { id: 'yearly', label: `Every year on ${shortMonthDay}`, rule: { frequency: 'yearly', interval: 1, invalidDate: 'previous' } },
  ];
}

export function sameRepeatRule(left, right) {
  if (!left || !right) return left === right;
  return left.frequency === right.frequency && left.interval === right.interval
    && (left.invalidDate ?? 'omit') === (right.invalidDate ?? 'omit')
    && repeatWeekdays.every(day => Boolean(left.weekdays?.includes(day)) === Boolean(right.weekdays?.includes(day)))
    && JSON.stringify(left.end) === JSON.stringify(right.end);
}

/** A custom rule that matches no preset, in the same sentence style: "every Mon, Wed, Fri", "every 2 weeks on Mon, Wed, Fri", "every 3 days". */
function customRepeatLabel(rule) {
  const unit = UNIT_NAME[rule.frequency] ?? 'hour';
  const days = rule.frequency === 'weekly' && rule.weekdays?.length
    ? repeatWeekdays.filter(weekday => rule.weekdays.includes(weekday)).map(weekday => WEEKDAY_SHORT[weekday]).join(', ')
    : '';
  if (days && rule.interval === 1) return `Every ${days}`;
  const every = rule.interval === 1 ? unit : `${rule.interval} ${unit}s`;
  return `Every ${every}${days ? ` on ${days}` : ''}`;
}

export function repeatLabel(day, rule) {
  if (!rule) return 'Never';
  return schedulePresets(day).find(preset => sameRepeatRule(preset.rule, rule))?.label ?? customRepeatLabel(rule);
}

/** The Repeat row's sentence: "Repeat never", "Repeat every day", "Repeat every Tuesday". */
export function repeatSentence(day, rule) {
  const label = repeatLabel(day, rule);
  return `Repeat ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
}
