export const timePresets = Array.from({ length: 96 }, (_, index) =>
  `${String(Math.floor(index / 4)).padStart(2, '0')}:${String((index % 4) * 15).padStart(2, '0')}`);

/** Native input validity checks syntax first. This only projects an admitted
 * hour/minute prefix onto choices; a complete custom time remains supported. */
export function resolveTimeInput(input) {
  if (!input) return '';
  const [hour, minutePrefix = ''] = input.split(':');
  const prefix = `${hour.padStart(2, '0')}:${minutePrefix}`;
  return timePresets.find(time => time.startsWith(prefix))
    ?? (minutePrefix.length === 2 ? prefix : undefined);
}
