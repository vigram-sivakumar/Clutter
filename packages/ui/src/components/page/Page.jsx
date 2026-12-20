import React, { useRef } from 'react';
import { usePageScrollClearance } from '../../interaction/usePageScrollClearance';

/** Set scrollable to false when the children own their scroll areas. */
export function Page({ children, scrollable = true, topBar, banner, cover, coverPlacement = 'side' }) {
  const viewport = useRef(null);
  usePageScrollClearance(viewport, scrollable);
  return (
    <div className="page" data-cover-placement={cover ? coverPlacement : undefined}>
      <div className="page__document">
        {topBar}
        <div
          ref={scrollable ? viewport : undefined}
          className="page__content"
          data-scroll-viewport={scrollable ? '' : undefined}
        >
          {banner}
          {coverPlacement === 'above' && cover}
          {children}
        </div>
      </div>
      {coverPlacement === 'side' && cover}
    </div>
  );
}
