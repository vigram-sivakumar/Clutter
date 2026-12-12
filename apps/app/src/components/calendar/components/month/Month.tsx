import './Month.css';

import type { CalendarDate as CalendarDateModel } from '../../models/CalendarDate';
import { CalendarWeek } from '../week/Week';
import { isToday } from '@shared/helpers/time';
import type { ISODate } from '@shared/helpers/time';
import type { useRovingNavigation } from '@shared/interaction/useRovingNavigation';

interface CalendarMonthProps {
  weeks: CalendarDateModel[][];
  notedDates?: Set<string>;
  dateProps?: ReturnType<typeof useRovingNavigation>['itemProps'];
  onSelectedDateChange(fullDate: ISODate): void;
}

export function CalendarMonth({
  weeks,
  notedDates,
  dateProps,
  onSelectedDateChange,
}: CalendarMonthProps) {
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
