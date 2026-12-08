import type { ReactNode } from 'react';
import './Alert.css';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';

export interface AlertProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  isDismissible?: boolean;
  isCollapsed?: boolean;
  onDismiss?: () => void;
}

/** A compact, reusable in-app alert with optional actions and dismissal. */
export function Alert({
  title,
  description,
  actions,
  isDismissible = false,
  isCollapsed = false,
  onDismiss,
}: AlertProps) {
  return (
    <section
      className={`alert${isCollapsed ? ' alert--collapsed' : ''}`}
      role="status"
    >
      <div className="alert__header">
        <div className="alert__content">
          <div className="alert__title">{title}</div>
        </div>
        {isDismissible && onDismiss && (
          <Button
            className="alert__dismiss"
            isIconOnly
            size="small"
            interaction="subtle"
            aria-label="Dismiss"
            onClick={onDismiss}
          >
            <AppIcon icon="dismiss" />
          </Button>
        )}
      </div>
      <div className="alert__details">
        {description && <div className="alert__description">{description}</div>}
        <span className="alert__border" />
        {actions && <div className="alert__actions">{actions}</div>}
      </div>
    </section>
  );
}
