import React from 'react';

/**
 * One banner for every page. The feature supplies the message, variant and
 * actions; Page owns the geometry through `layout`: `inset` when a top cover
 * follows (only the banner's backing extends behind the cover) and
 * `full-width` otherwise.
 */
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
