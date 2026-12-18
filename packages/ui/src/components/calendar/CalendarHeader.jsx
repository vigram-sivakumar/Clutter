import React from 'react';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
export function CalendarHeader({ month, year, onPrevious, onNext, onToday }) {
  return (
    <header className="calendar-header">
      {/* Calendar month */}
      <div className="calendar-title" aria-live="polite" aria-atomic="true">
        <span className="calendar-month">{month}</span>
        <span className="calendar-year">{year}</span>
      </div>

      {/* Navigation */}
      <div className="calendar-actions">
        <Button
          className="week-navigation"
          isIconOnly
          size="medium"
          variant="ghost"
          aria-label="Previous period"
          onClick={onPrevious}
        >
          <AppIcon icon="caretLeft" size={12} />
        </Button>
        <Button
          isIconOnly
          size="medium"
          variant="ghost"
          aria-label="Today"
          onClick={onToday}
        >
          <AppIcon icon="calendarDot" />
        </Button>
        <Button
          className="week-navigation"
          isIconOnly
          size="medium"
          variant="ghost"
          aria-label="Next period"
          onClick={onNext}
        >
          <AppIcon icon="caretRight" size={12} />
        </Button>
      </div>
    </header>
  );
}
