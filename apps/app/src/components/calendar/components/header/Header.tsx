import './Header.css';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';

interface CalendarHeaderProps {
  month: string;
  year: string;
  onPrevious(): void;
  onNext(): void;
  onToday(): void;
}

export function CalendarHeader({
  month,
  year,
  onPrevious,
  onNext,
  onToday,
}: CalendarHeaderProps) {
  return (
    <header className="calendar-header">
      {/* Calendar month */}
      <div className="calendar-title" aria-live="polite" aria-atomic="true">
        <span className="calendar-month">{month}</span>
        <span className="calendar-year">{year}</span>
      </div>

      {/* Navigation */}
      <div className="calendar-actions">
        <Button className='week-navigation' isIconOnly size="medium" variant="ghost" aria-label="Previous period" onClick={onPrevious}>
          <AppIcon icon="caretLeft" size={12} />
        </Button>
        <Button isIconOnly size="medium" variant="ghost" aria-label="Today" onClick={onToday}>
          <AppIcon icon="calendarDot" />
        </Button>
        <Button className='week-navigation' isIconOnly size="medium" variant="ghost" aria-label="Next period" onClick={onNext}>
          <AppIcon icon="caretRight" size={12} />
        </Button>
      </div>
    </header>
  );
}
