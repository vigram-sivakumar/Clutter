import React, { forwardRef } from 'react';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';

/** The page top bar. Back and Forward step through the active pane's history: the caller says whether there is somewhere to go
 * (`canGoBack`, `canGoForward`) and what a click does (`onBack`, `onForward`); a button with no way to go is disabled. */
export const PageTopBar = forwardRef(function PageTopBar({ leading, menu, trailing, titlebarOverlay = false, canGoBack = false, canGoForward = false, onBack, onForward }, ref) {
  return (
    <div ref={ref} className="page-topbar" data-tauri-drag-region={titlebarOverlay ? 'deep' : undefined}>
      <div className="page-topbar__leading">
        <div className="page-topbar__history" role="group" aria-label="Page history">
          <Button isIconOnly size="medium" variant="ghost" disabled={!canGoBack} onClick={onBack} aria-label="Back">
            <AppIcon icon="arrowLeft" />
          </Button>
          <Button isIconOnly size="medium" variant="ghost" disabled={!canGoForward} onClick={onForward} aria-label="Forward">
            <AppIcon icon="arrowRight" />
          </Button>
        </div>
        {leading}
      </div>
      {menu && <div className="page-topbar__menu">{menu}</div>}
      {trailing && <div className="page-topbar__trailing">{trailing}</div>}
    </div>
  );
});
