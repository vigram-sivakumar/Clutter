import React, { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Toast, hasToastActions, type ToastMessage, type ToastPosition } from './Toast';

export interface ToastInput {
  /** Plain text or formatted title (see ToastMessage.title). */
  readonly title: ToastMessage['title'];
  readonly leading?: ToastMessage['leading'];
  readonly children?: ToastMessage['children'];
  readonly layout?: ToastMessage['layout'];
  readonly hasFooterDivider?: boolean;
  /** Default neutral. Danger indicates failed operations or risk to work and has priority. */
  readonly type?: ToastMessage['type'];
  /** Window-relative placement; defaults to bottom-center. */
  readonly position?: ToastMessage['position'];
  /** Action slot; actionable messages keep their existing priority and longer duration. */
  readonly actions?: ToastMessage['actions'];
  readonly durationMs?: number;
  /** Defaults to true; false stays until the owner dismisses it. */
  readonly isDismissable?: boolean;
}

export interface ToastApi {
  /**
   * Shows `input` and returns its handle, or `null` when it was not shown because an error or an
   * actionable toast is on screen in the requested position and `input` is a routine confirmation.
   */
  show(input: ToastInput): number | null;
  /** Reports a failure: an error toast, plus `error` to the console so the diagnostics are kept. */
  fail(text: string, error?: unknown): number | null;
  /** Dismisses the toast `id` named by `show`, if it is still the one on screen. */
  dismiss(id: number): void;
}

/**
 * Importance of what is on screen: an error beats an offered action, which beats a routine confirmation.
 * A toast replaces the current one unless it ranks lower.
 */
function rank(input: Pick<ToastInput, 'type' | 'actions'>): number {
  if (input.type === 'danger') {
    return 2;
  }
  return hasToastActions(input.actions) ? 1 : 0;
}

const noop: ToastApi = {
  show: () => null,
  fail: (text, error) => {
    if (error !== undefined) {
      console.error(text, error);
    }
    return null;
  },
  dismiss: () => {},
};

const ToastContext = createContext<ToastApi>(noop);

/** The one toast API. Outside a `ToastProvider` it shows nothing (and still logs `fail` diagnostics). */
export function useToast(): ToastApi {
  return useContext(ToastContext);
}

/**
 * One host, two independent positions, one toast per position and no queue.
 * Within a position an equal or higher priority replaces the current toast; a lower one is dropped.
 * Handles are globally unique, so dismissing one position cannot affect the other.
 */
export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<Record<ToastPosition, ToastMessage | null>>({
    'bottom-center': null, 'bottom-right': null,
  });
  const current = useRef<Record<ToastPosition, { readonly id: number; readonly rank: number } | null>>({
    'bottom-center': null, 'bottom-right': null,
  });
  const lastId = useRef(0);

  const show = useCallback((input: ToastInput): number | null => {
    const position = input.position ?? 'bottom-center';
    const incoming = rank(input);
    const previous = current.current[position];

    if (previous && incoming < previous.rank) {
      return null;
    }

    const id = ++lastId.current;
    current.current[position] = { id, rank: incoming };
    const message: ToastMessage = {
      id,
      title: input.title,
      ...(input.leading !== undefined ? { leading: input.leading } : {}),
      type: input.type ?? 'neutral',
      position,
      ...(input.children !== undefined ? { children: input.children } : {}),
      ...(input.layout ? { layout: input.layout } : {}),
      ...(input.hasFooterDivider ? { hasFooterDivider: true } : {}),
      ...(hasToastActions(input.actions) ? { actions: input.actions } : {}),
      ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
      ...(input.isDismissable === false ? { isDismissable: false } : {}),
    };
    setToasts((previous) => ({ ...previous, [position]: message }));
    return id;
  }, []);

  const dismiss = useCallback((id: number): void => {
    for (const position of ['bottom-center', 'bottom-right'] as const) {
      if (current.current[position]?.id === id) {
        current.current[position] = null;
        setToasts((previous) => ({ ...previous, [position]: null }));
        return;
      }
    }
  }, []);

  const fail = useCallback(
    (text: string, error?: unknown): number | null => {
      if (error !== undefined) {
        console.error(text, error);
      }
      return show({ type: 'danger', title: text });
    },
    [show]
  );

  const api = useMemo<ToastApi>(() => ({ show, fail, dismiss }), [show, fail, dismiss]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="toast-host">
          <Toast toast={toasts['bottom-center']} onDismiss={dismiss} inHost />
          <Toast toast={toasts['bottom-right']} onDismiss={dismiss} inHost />
        </div>,
        document.body
      )}
    </ToastContext.Provider>
  );
}
