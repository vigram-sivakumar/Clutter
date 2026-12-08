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
  const titleRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const previousGeometry = useRef<{ title: DOMRect; height: number } | null>(null);
  const motion = useRef<Animation[]>([]);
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

  // Alignment itself is discrete in CSS. Animate the actual rendered title
  // from its previous position, and the card from its previous height.
  useLayoutEffect(() => {
    const previous = previousGeometry.current;
    previousGeometry.current = null;
    motion.current.forEach((animation) => animation.cancel());
    motion.current = [];
    const titleNode = titleRef.current;
    const cardNode = cardRef.current;
    if (!previous || !titleNode || !cardNode || typeof titleNode.animate !== 'function' ||
        typeof cardNode.animate !== 'function' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const style = window.getComputedStyle(cardNode);
    const durationToken = style.getPropertyValue('--duration-interaction').trim();
    const duration = Number.parseFloat(durationToken) * (durationToken.endsWith('ms') ? 1 : 1000);
    if (!Number.isFinite(duration) || duration <= 0) return;
    const options = { duration, easing: style.getPropertyValue('--easing-interaction').trim() || 'ease' };
    const next = titleNode.getBoundingClientRect();
    const height = cardNode.getBoundingClientRect().height;
    const dx = previous.title.left - next.left;
    const dy = previous.title.top - next.top;
    if (dx || dy) {
      motion.current.push(titleNode.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }], options,
      ));
    }
    if (previous.height !== height) {
      motion.current.push(cardNode.animate(
        [{ height: `${previous.height}px`, overflow: 'clip' }, { height: `${height}px`, overflow: 'clip' }], options,
      ));
    }
  }, [collapsed]);

  useLayoutEffect(() => () => {
    motion.current.forEach((animation) => animation.cancel());
  }, []);

  const toggle = () => {
    if (titleRef.current && cardRef.current) {
      previousGeometry.current = {
        title: titleRef.current.getBoundingClientRect(),
        height: cardRef.current.getBoundingClientRect().height,
      };
    }
    restoreFocus.current = document.activeElement === toggleRef.current;
    setMinimised(!collapsed);
  };

  return (
    <section ref={cardRef} className={`alert${collapsed ? ' alert--collapsed' : ''}`} aria-label={title}>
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
          <span className="alert__title"><span ref={titleRef} className="alert__title-text">{title}</span></span>
        </button>
      ) : (
        <div className="alert__header">
          <div className="alert__title" role="status"><span ref={titleRef} className="alert__title-text">{title}</span></div>
          {(hasDetails || (isDismissible && onDismiss)) && (
            <div className="alert__controls">
              {hasDetails && (
                <Button
                  ref={toggleRef}
                  variant="ghost"
                  isIconOnly
                  size="xs"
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
                <Button variant="ghost" isIconOnly size="xs" interaction="subtle" aria-label="Dismiss" onClick={onDismiss}>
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
