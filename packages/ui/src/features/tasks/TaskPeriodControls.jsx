import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { ButtonGroup } from '../../components/button/ButtonGroup.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';

/** Title actions only; the owning pane supplies its browsing callbacks. */
export function TaskPeriodControls({ period, onPrevious, onCurrent, onNext, disabled = false }) {
  const week = period === 'week';
  const previous = week ? 'Previous week' : 'Previous day';
  const current = week ? 'Go to this week' : 'Go to today';
  const next = week ? 'Next week' : 'Next day';
  return <div className="task-period-controls" role="group" aria-label={week ? 'Week navigation' : 'Day navigation'}>
    <ButtonGroup>
      <Button variant="ghost" size="medium" isIconOnly disabled={disabled} aria-label={previous} title={previous} onClick={onPrevious}>
        <AppIcon icon="caretLeft" />
      </Button>
    </ButtonGroup>
    <Button variant="ghost" size="medium" isIconOnly disabled={disabled} aria-label={current} title={current} onClick={onCurrent}>
      <AppIcon icon={week ? 'calendarDots' : 'calendarToday'} />
    </Button>
    <ButtonGroup>
      <Button variant="ghost" size="medium" isIconOnly disabled={disabled} aria-label={next} title={next} onClick={onNext}>
        <AppIcon icon="caretRight" />
      </Button>
    </ButtonGroup>
  </div>;
}
