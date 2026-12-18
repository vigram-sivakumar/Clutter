import React from 'react';

/** Set scrollable to false when the children own their scroll areas. */
export function Page({ children, scrollable = true, topBar }) {
  return (
    <div className="page">
      <div className="page__document">
        {topBar}
        <div className="page__content" data-scroll-viewport={scrollable ? '' : undefined}>
          {children}
        </div>
      </div>
    </div>
  );
}
