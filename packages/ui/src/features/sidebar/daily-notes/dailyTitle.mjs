/** The fixed title of a Daily Note, from its stored day: "Tuesday, 22 December". */
export function dailyTitle(day) {
  const [year, month, date] = day.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, date));
  const part = options => new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(value);
  return part({ weekday: 'long' }) + ', ' + part({ day: 'numeric' }) + ' ' + part({ month: 'long' });
}
