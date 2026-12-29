import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { NoteCard } from '../../components/icon/NoteCard.jsx';

/** Non-editable task chrome. hasContent is supplied presentation, not inferred document state. */
export function TaskBlockActions({
  hasContent = false, isRevealed = false, showOpen = true, showRetry = false, disabled = false, onOpen, onRetry,
}) {
  return <>
    <Button className={['task-open', 'round-icon-button', isRevealed && 'round-icon-button--foreground',
      !isRevealed && !hasContent && 'task-open--concealed'].filter(Boolean).join(' ')}
      size="xs" variant={isRevealed ? 'filled' : 'ghost'} isIconOnly
      aria-label="Open task page" title="Open task page" disabled={disabled}
      hidden={!showOpen} onClick={onOpen}>
      {isRevealed || !hasContent ? <AppIcon icon="arrowRight" /> : <NoteCard variant="task" />}
    </Button>
    <Button className="task-retry" size="xs" hidden={!showRetry} onClick={onRetry}>
      Retry task
    </Button>
  </>;
}
