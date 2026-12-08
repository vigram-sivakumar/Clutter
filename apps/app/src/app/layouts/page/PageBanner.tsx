import type { ReactNode } from 'react';
import './PageBanner.css';

export type PageBannerVariant = 'inset' | 'full-width';

interface PageBannerProps {
  readonly message: string;
  readonly action?: ReactNode;
  readonly variant?: PageBannerVariant;
  readonly tone?: 'neutral' | 'danger';
  readonly className?: string;
  readonly messageClassName?: string;
}

/** Shared page-content banner geometry; callers own the condition and action. */
export function PageBanner({
  message, action, variant = 'full-width', tone = 'neutral', className, messageClassName,
}: PageBannerProps) {
  return (
    <div className={['page-banner', `page-banner--${variant}`, `page-banner--${tone}`, className].filter(Boolean).join(' ')}>
      <span className={['page-banner__message', messageClassName].filter(Boolean).join(' ')}>{message}</span>
      {action}
    </div>
  );
}
