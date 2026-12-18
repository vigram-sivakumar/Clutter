import React from 'react';
import { CalendarWeek } from './CalendarWeek.jsx';
import { isToday } from './dates/compare';
export function CalendarMonth({
  weeks,
  notedDates,
  dateProps,
  onSelectedDateChange,
}) {
  return (
    <div className="calendar-month" role="rowgroup">
      {/* Calendar weeks */}
      {weeks.map((week, index) => {
        const isCurrentWeek = week.some((date) => isToday(date.fullDate));
        return (
          <CalendarWeek
            key={index}
            dates={week}
            dateProps={dateProps}
            notedDates={notedDates}
            onSelectedDateChange={onSelectedDateChange}
            isCurrentWeek={isCurrentWeek}
          />
        );
      })}
    </div>
  );
}
