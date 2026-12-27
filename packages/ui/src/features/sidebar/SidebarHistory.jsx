import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';

/** Active-pane history; the window supplies its existing navigation callbacks and availability. */
export function SidebarHistory({ canGoBack = false, canGoForward = false, onBack, onForward }) {
  return <div className="sidebar__history" role="group" aria-label="Page history">
    <Button isIconOnly size="medium" variant="ghost" disabled={!canGoBack} onClick={onBack} aria-label="Back">
      <AppIcon icon="arrowLeft" />
    </Button>
    <Button isIconOnly size="medium" variant="ghost" disabled={!canGoForward} onClick={onForward} aria-label="Forward">
      <AppIcon icon="arrowRight" />
    </Button>
  </div>;
}
