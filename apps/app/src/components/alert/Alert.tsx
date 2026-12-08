import type { ReactNode } from 'react';
import './Alert.css';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';

export interface AlertProps {
  title: string;
  description?: string;
  /** Shared Medium Buttons; the caller owns action emphasis and behaviour. */
  actions?: ReactNode;
  isDismissible?: boolean;
  isCollapsed?: boolean;
  onDismiss?: () => void;
}

/** Persistent contextual notice. Collapsible notices reveal details on hover or focus. */
export function Alert({
  title,
  description,
  actions,
  isDismissible = false,
  isCollapsed = false,
  onDismiss,
}: AlertProps) {
  const hasActions = actions !== undefined && actions !== null && actions !== false && actions !== true;
  const hasDetails = Boolean(description) || hasActions;
  const hasDismiss = isDismissible && Boolean(onDismiss);
  const collapsible = isCollapsed && (hasDetails || hasDismiss);

  return (
    <section
      className={`alert${collapsible ? ' alert--collapsed' : ''}`}
      role="status"
      tabIndex={collapsible ? 0 : undefined}
    >
      <div className="alert__header">
        <div className="alert__title">{title}</div>
        {hasDismiss && (
          <Button
            className="alert__dismiss"
            variant="ghost"
            isIconOnly
            size="xs"
            interaction="subtle"
            aria-label="Dismiss"
            onClick={onDismiss}
          >
            <AppIcon icon="dismiss" />
          </Button>
        )}
      </div>
      {hasDetails && (
        <div className="alert__details">
          <div className="alert__details-content">
            {description && <div className="alert__description">{description}</div>}
            {hasActions && (
              <>
                <span className="alert__divider" aria-hidden="true" />
                <div className="alert__actions">{actions}</div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
