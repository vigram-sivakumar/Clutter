import React from 'react';
import { CalendarWeek } from './CalendarWeek.jsx';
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
        const isCurrentWeek = week.some((date) => date.isToday);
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
