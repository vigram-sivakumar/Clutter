import React from 'react';
import { getSystemLocale } from './dates/dateLocale';
import { toDate } from './dates/toDate';
export function CalendarDate({
  fullDate,
  date,
  isToday,
  isSelected,
  isOutsideMonth,
  indicator,
  navigation,
  onClick,
}) {
  const label = new Intl.DateTimeFormat(getSystemLocale(), {
    dateStyle: 'full',
  }).format(toDate(fullDate));
  return (
    <div
      className="calendar-grid-cell"
      role="gridcell"
      aria-selected={isSelected}
    >
      <button
        className={`calendar-cell ${isToday ? `calendar-cell--today` : ''} ${isSelected ? `calendar-cell--selected` : ''} ${isOutsideMonth ? 'calendar-cell--outside-month' : ''}`}
        type="button"
        aria-label={indicator ? `${label}, has note` : label}
        aria-current={isToday ? 'date' : undefined}
        {...navigation}
        onKeyDown={(event) => {
          // A held Enter must not activate a second date or newly opened surface.
          if (event.key === 'Enter' && event.repeat) event.preventDefault();
        }}
        onClick={() => onClick(fullDate)}
      >
        <span className="calendar-cell__date">{date}</span>
        {indicator && (
          <span className="calendar-cell__indicator">{indicator}</span>
        )}
      </button>
    </div>
  );
}
