import React from 'react';

/** Features supply the notice and action contents; Page supplies its layout. */
export function PageBanner({ message, variant = 'neutral', actions, layout = 'full-width' }) {
  return (
    <div className={`page-banner page-banner--${layout} page-banner--${variant}`}>
      <div className="page-banner__content">
        <span className="page-banner__message">{message}</span>
        {actions != null && actions !== false && (
          <div className="page-banner__actions">{actions}</div>
        )}
      </div>
    </div>
  );
}
