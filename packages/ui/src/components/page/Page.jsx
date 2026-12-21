import React, { useRef } from 'react';
import { usePageScrollClearance } from '../../interaction/usePageScrollClearance';

/** Set scrollable to false when the children own their scroll areas. */
export function Page({ children, scrollable = true, topBar, banner, topCover, sideCover, coverPlacement }) {
  const viewport = useRef(null);
  usePageScrollClearance(viewport, scrollable);
  return (
    <div className="page" data-cover-placement={coverPlacement}>
      <div className="page__document">
        {topBar}
        <div
          ref={scrollable ? viewport : undefined}
          className="page__content"
          data-scroll-viewport={scrollable ? '' : undefined}
        >
          {banner}
          {topCover}
          {children}
        </div>
      </div>
      {sideCover}
    </div>
  );
}
