import React, { forwardRef } from 'react';

/** The page top bar hosts location and page actions. Sidebar controls own history navigation. */
export const PageTopBar = forwardRef(function PageTopBar({ leading, menu, trailing, titlebarOverlay = false }, ref) {
  return (
    <div ref={ref} className="page-topbar" data-tauri-drag-region={titlebarOverlay ? 'deep' : undefined}>
      <div className="page-topbar__leading">
        {leading}
      </div>
      {menu && <div className="page-topbar__menu">{menu}</div>}
      {trailing && <div className="page-topbar__trailing">{trailing}</div>}
    </div>
  );
});
