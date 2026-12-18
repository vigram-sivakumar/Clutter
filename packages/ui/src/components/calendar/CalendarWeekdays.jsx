import React from 'react';
import { weekdayNames } from './dates/weekStart';
export function CalendarWeekdays({ weekStart = 'sunday' }) {
  const narrow = weekdayNames(weekStart, undefined, 'narrow');
  return (
    <div className="calendar-weekdays-row" role="row">
      {weekdayNames(weekStart).map((name, index) => (
        <span
          key={name}
          className="calendar-weekday"
          role="columnheader"
          aria-label={name}
          title={name}
        >
          {narrow[index]}
        </span>
      ))}
    </div>
  );
}
