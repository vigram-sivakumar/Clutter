import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { RoundIconButton } from '../../components/button/RoundIconButton';

/** Non-editable task chrome. hasContent is supplied presentation, not inferred document state. */
export function TaskBlockActions({
  hasContent = false, showOpen = true, showRetry = false, disabled = false, onOpen, onRetry,
}) {
  return <>
    <RoundIconButton className="task-open" size="small" appearance="foreground"
      icon={hasContent ? 'description' : 'arrowRight'}
      aria-label="Open task page" title="Open task page" disabled={disabled}
      hidden={!showOpen} onClick={onOpen} />
    <Button className="task-retry" size="small" hidden={!showRetry} onClick={onRetry}>
      Retry task
    </Button>
  </>;
}
