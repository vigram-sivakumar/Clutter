import React from 'react';
import { useCalendarDay } from '../../calendar/dates/dateClock.mjs';
import { toDate } from '../../calendar/dates/toDate';
/**
 * Figma “Calendar with date” (node 2086:36932): reuses the `calendar-blank` frame and solid header band, plus the live day `<text>` (7.5px; a two-digit day is condensed to fit with a 1px margin inside the frame).
 * Stroke and digit use `currentColor` — set `style={{ color: 'var(--foreground-secondary)' }}` when you need Figma’s muted treatment.
 */
export const CalendarTodayIcon = ({ date, ...svgProps }) => {
  const today = useCalendarDay();
  const day = new Intl.DateTimeFormat('en', { day: 'numeric' }).format(
    date ?? toDate(today)
  );
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 16 16"
      fill="none"
      {...svgProps}
      aria-hidden
    >
      <rect x={2} y={2} width={12} height={12} rx={1.5} stroke="currentColor" />
      <path d="M2 5V3.5C2 2.67157 2.67157 2 3.5 2H12.5C13.3284 2 14 2.67157 14 3.5V5Z" fill="currentColor" />
      <rect x={4.125} y={0.25} width={1.75} height={3.25} rx={0.875} fill="currentColor" /><rect x={10.125} y={0.25} width={1.75} height={3.25} rx={0.875} fill="currentColor" />
      <text
        x={8}
        y={11.9}
        textAnchor="middle"
        fill="currentColor"
        fontSize={7.5}
        fontWeight={600}
        textLength={day.length > 1 ? 8.2 : undefined}
        lengthAdjust="spacingAndGlyphs"
        letterSpacing={0}
        fontFamily="var(--font-sans, Inter, system-ui, sans-serif)"
      >
        {day}
      </text>
    </svg>
  );
};
