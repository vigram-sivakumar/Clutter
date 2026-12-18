import React from 'react';

/** Set scrollable to false when the children own their scroll areas. */
export function Page({ children, scrollable = true, topBar, cover, coverPlacement = 'side' }) {
  return (
    <div className="page" data-cover-placement={cover ? coverPlacement : undefined}>
      <div className="page__document">
        {topBar}
        <div className="page__content" data-scroll-viewport={scrollable ? '' : undefined}>
          {coverPlacement === 'above' && cover}
          {children}
        </div>
      </div>
      {coverPlacement === 'side' && cover}
    </div>
  );
}
