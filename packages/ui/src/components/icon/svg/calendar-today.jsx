import React from 'react';
/**
 * Figma “Calendar with date” (node 2086:36932): reuses the `calendar-blank` frame and solid header band, plus the live day `<text>` (7.5px; a two-digit day is condensed to fit with a 1px margin inside the frame).
 * Stroke and digit use `currentColor` — set `style={{ color: 'var(--foreground-secondary)' }}` when you need Figma’s muted treatment.
 */
export const CalendarTodayIcon = ({ date, ...svgProps }) => {
  const day = new Intl.DateTimeFormat('en', { day: 'numeric' }).format(
    date ?? new Date()
  );
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 16 16"
      fill="none"
      {...svgProps}
      aria-hidden
    >
      <rect x={2} y={2} width={12} height={12} rx={3} stroke="currentColor" />
      <path d="M2 5C2 3.34315 3.34315 2 5 2H11C12.6569 2 14 3.34315 14 5Z" fill="currentColor" />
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
