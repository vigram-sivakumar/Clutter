import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { RoundIconButton } from '../../components/button/RoundIconButton';

/** Non-editable task chrome. hasContent is supplied presentation, not inferred document state. */
export function TaskBlockActions({
  hasContent = false, isRevealed = false, showOpen = true, showRetry = false, disabled = false, onOpen, onRetry,
}) {
  return <>
    <RoundIconButton className={['task-open', !isRevealed && !hasContent && 'task-open--concealed'].filter(Boolean).join(' ')}
      size="xs" appearance={isRevealed ? 'foreground' : 'foreground-secondary'}
      icon={isRevealed || !hasContent ? 'arrowRight' : 'description'}
      aria-label="Open task page" title="Open task page" disabled={disabled}
      hidden={!showOpen} onClick={onOpen} />
    <Button className="task-retry" size="xs" hidden={!showRetry} onClick={onRetry}>
      Retry task
    </Button>
  </>;
}
