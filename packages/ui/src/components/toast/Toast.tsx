import React, { useEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Action content, or a render callback with a dismiss function scoped to this toast.
 * The callback's dismiss function is a no-op for a non-dismissable toast. Its owner
 * can always dismiss it through the API when the condition is resolved.
 */
export type ToastActionSize = 'small' | 'medium';
export type ToastActions = ReactNode | ((dismiss: () => void, size: ToastActionSize) => ReactNode);

export function hasToastActions(actions: ToastActions): boolean {
  return actions !== undefined && actions !== null && actions !== false && actions !== true;
}

export type ToastPosition = 'bottom-center' | 'bottom-right';
export type ToastLayout = 'horizontal' | 'vertical';

export interface ToastMessage {
  /** Changes per toast, so a new toast restarts the dismiss timer even when its text repeats. */
  readonly id: number;
  /**
   * Plain text, or text with a name in it. Put a name in typographic double quotes (“ ”), the same in every toast, as
   * everywhere else in Clutter, never straight ones and never bold. When the name can be long, set it in a
   * `<span className="toast__name">` between the quotes so it is cut with an ellipsis and the quotes stay.
   */
  readonly title: ReactNode;
  /** Optional decorative content before the message, supplied by the caller. */
  readonly leading?: ReactNode;
  /** Optional explanation or compact custom content. Internal spacing belongs to the caller. */
  readonly children?: ReactNode;
  /** Horizontal is the default; use vertical for richer contextual messages. */
  readonly layout?: ToastLayout;
  /** Optional separator before the vertical action footer. */
  readonly hasFooterDivider?: boolean;
  /** Neutral for feedback or expected restrictions; danger for failed operations or risk to work. */
  readonly type: 'neutral' | 'danger';
  /** Window-relative placement; defaults to bottom-center. */
  readonly position?: ToastPosition;
  /** Shared Buttons only: small for horizontal, medium for vertical. Render callbacks receive the correct size. */
  readonly actions?: ToastActions;
  readonly durationMs?: number;
  /** Defaults to true. False disables the timer and the slot's dismiss function. */
  readonly isDismissable?: boolean;
}

interface ToastProps {
  readonly toast: ToastMessage | null;
  readonly onDismiss: (id: number) => void;
  readonly durationMs?: number;
  /** The provider owns a shared portal; standalone Toasts retain their own portal. */
  readonly inHost?: boolean;
}

/** A toast is read at a glance; only an offered action needs extra time to reach. */
const SIMPLE_DURATION_MS = 5000;
const LONG_DURATION_MS = 8000;

export function defaultToastDuration(toast: Pick<ToastMessage, 'actions'>): number {
  return hasToastActions(toast.actions) ? LONG_DURATION_MS : SIMPLE_DURATION_MS;
}

/** Longest an exit animation is waited for before the toast is removed anyway (the token is 120ms). */
const EXIT_FALLBACK_MS = 600;

/**
 * A transient, non-blocking message at the bottom of the window; dismisses itself. It waits while the
 * pointer is over it or focus is inside it, and starts its full duration again once both have left.
 * An error is announced as an alert, anything else as a status.
 *
 * It slides up into view and, once `toast` goes `null`, slides down before it leaves the DOM. A toast that
 * replaces the one on screen changes in place — no exit, no second entrance — so notifications never overlap
 * or flicker. Where there is no animation (reduced motion, or no CSS) it leaves at once.
 */
export function Toast({ toast, onDismiss, durationMs, inHost = false }: ToastProps) {
  const id = toast?.id;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // The last toast shown: kept while the exit animation plays, after `toast` itself has gone.
  const [last, setLast] = useState<ToastMessage | null>(toast);
  const ref = useRef<HTMLDivElement>(null);
  const paused = hovered || focused;
  const visible = toast ?? last;
  const leaving = toast === null && last !== null;
  const duration =
    durationMs ??
    toast?.durationMs ??
    (toast ? defaultToastDuration(toast) : SIMPLE_DURATION_MS);

  useEffect(() => {
    if (toast) {
      setLast(toast);
    }
  }, [toast]);

  // A new toast starts unpaused: the pointer or focus that held the previous one says nothing about it.
  useEffect(() => {
    setHovered(false);
    setFocused(false);
  }, [id]);

  useEffect(() => {
    if (id === undefined || paused || toast?.isDismissable === false) {
      return;
    }
    const timer = window.setTimeout(() => onDismiss(id), duration);
    return () => window.clearTimeout(timer);
  }, [id, paused, duration, onDismiss, toast?.isDismissable]);

  // Leaving: wait for the exit animation to end, then remove the toast. With no animation running there is
  // nothing to wait for.
  useEffect(() => {
    if (!leaving) {
      return;
    }
    const node = ref.current;
    const animation = node
      ? window.getComputedStyle(node).animationName
      : 'none';
    if (!node || !animation || animation === 'none') {
      setLast(null);
      return;
    }
    const finish = (event: Event) => {
      if (event.target === node) {
        setLast(null);
      }
    };
    node.addEventListener('animationend', finish);
    const fallback = window.setTimeout(() => setLast(null), EXIT_FALLBACK_MS);
    return () => {
      node.removeEventListener('animationend', finish);
      window.clearTimeout(fallback);
    };
  }, [leaving]);

  if (!visible) {
    return null;
  }

  const actions = typeof visible.actions === 'function'
    ? visible.actions(() => {
        if (!leaving && visible.isDismissable !== false) onDismiss(visible.id);
      }, visible.layout === 'vertical' ? 'medium' : 'small')
    : visible.actions;
  const hasActions = hasToastActions(actions);
  const isError = visible.type === 'danger';
  const hasChildren = hasToastActions(visible.children);

  // Portaled to <body>, like Overlay, so it sits above overlays and dialogs instead of losing the DOM-order
  // tiebreak to a later-mounted one.
  const element = (
    <div
      ref={ref}
      className={`toast toast--${visible.position ?? 'bottom-center'} toast--${visible.type} toast--${visible.layout ?? 'horizontal'}${hasActions ? ' toast--with-action' : ''}${leaving ? ' toast--leaving' : ''}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-hidden={leaving || undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event: FocusEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      {visible.leading && <span className="toast__leading" aria-hidden="true">{visible.leading}</span>}
      <div className="toast__content">
        <div className="toast__title">{visible.title}</div>
        {hasChildren && <div className="toast__children">{visible.children}</div>}
      </div>
      {hasActions && visible.layout === 'vertical' && visible.hasFooterDivider && (
        <span className="toast__footer-divider" aria-hidden="true" />
      )}
      {hasActions && <div className="toast__actions">{actions}</div>}
    </div>
  );
  return inHost ? element : createPortal(element, document.body);
}
