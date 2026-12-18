import React from 'react';
import { CalendarDate } from './CalendarDate.jsx';
export function CalendarWeek({
  dates,
  isCurrentWeek,
  notedDates,
  dateProps,
  onSelectedDateChange,
}) {
  return (
    <div
      role="row"
      className={`calendar-week-row ${isCurrentWeek ? 'current-week' : ''}`}
    >
      {dates.map((date) => (
        <CalendarDate
          key={date.fullDate}
          navigation={dateProps?.(date.fullDate)}
          fullDate={date.fullDate}
          date={date.date}
          isToday={date.isToday}
          isSelected={date.isSelected}
          isOutsideMonth={date.isOutsideMonth}
          indicator={
            notedDates?.has(date.fullDate) ? (
              <span className="calendar-cell__dot" />
            ) : undefined
          }
          onClick={onSelectedDateChange}
        />
      ))}
    </div>
  );
}
