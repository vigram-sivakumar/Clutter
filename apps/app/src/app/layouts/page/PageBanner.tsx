import type { ReactNode } from 'react';
import './PageBanner.css';

/** The feature supplies meaning and action contents, never page geometry. */
export interface PageBannerConfig {
  readonly message: string;
  readonly variant?: 'neutral' | 'danger';
  readonly actions?: ReactNode;
}

interface PageBannerProps extends PageBannerConfig {
  /** Owned by Page, not part of the feature-facing configuration. */
  readonly layout: 'inset' | 'full-width';
}

/** One banner for every page; the content row never participates in cover overlap. */
export function PageBanner({ message, variant = 'neutral', actions, layout }: PageBannerProps) {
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
