import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import './Alert.css';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';

export interface AlertProps {
  title: string;
  description?: string;
  /** Use shared Medium Buttons; the caller owns action emphasis and behavior. */
  actions?: ReactNode;
  isDismissible?: boolean;
  onDismiss?: () => void;
}

/** A persistent contextual notice, expanded by default and explicitly minimised. */
export function Alert({
  title,
  description,
  actions,
  isDismissible = false,
  onDismiss,
}: AlertProps) {
  const [minimised, setMinimised] = useState(false);
  const detailsId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const hasActions = actions !== undefined && actions !== null && actions !== false && actions !== true;
  const hasDetails = Boolean(description) || hasActions;
  const collapsed = minimised && hasDetails;

  // Preserve keyboard focus when switching between the two native controls.
  useLayoutEffect(() => {
    if (restoreFocus.current) {
      restoreFocus.current = false;
      toggleRef.current?.focus({ preventScroll: true });
    }
  }, [collapsed]);

  const toggle = () => {
    restoreFocus.current = document.activeElement === toggleRef.current;
    setMinimised(!collapsed);
  };

  return (
    <section className={`alert${collapsed ? ' alert--collapsed' : ''}`} aria-label={title}>
      {collapsed ? (
        <button
          ref={toggleRef}
          type="button"
          className="alert__expand"
          aria-label={`Expand: ${title}`}
          aria-expanded={false}
          aria-controls={detailsId}
          onClick={toggle}
        >
          <span className="alert__title">{title}</span>
          <span className="alert__expand-icon" aria-hidden="true"><AppIcon icon="arrowRight" /></span>
        </button>
      ) : (
        <div className="alert__header">
          <div className="alert__title" role="status">{title}</div>
          {(hasDetails || (isDismissible && onDismiss)) && (
            <div className="alert__controls">
              {hasDetails && (
                <Button
                  ref={toggleRef}
                  variant="ghost"
                  isIconOnly
                  size="small"
                  interaction="subtle"
                  aria-label="Minimise"
                  aria-expanded={true}
                  aria-controls={detailsId}
                  onClick={toggle}
                >
                  <AppIcon icon="minus" />
                </Button>
              )}
              {isDismissible && onDismiss && (
                <Button variant="ghost" isIconOnly size="small" interaction="subtle" aria-label="Dismiss" onClick={onDismiss}>
                  <AppIcon icon="dismiss" />
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {hasDetails && (
        <div id={detailsId} className="alert__details" hidden={collapsed}>
          {description && <div className="alert__description">{description}</div>}
          {hasActions && (
            <>
              <span className="alert__divider" aria-hidden="true" />
              <div className="alert__actions">{actions}</div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
