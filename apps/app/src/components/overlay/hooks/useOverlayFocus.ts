import { useEffect, useLayoutEffect, useRef } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { isFocusAvailable } from '@shared/interaction/focusAvailability';

interface UseOverlayFocusOptions {
  open: boolean;
  modal?: boolean;
  portalRef?: RefObject<HTMLElement>;
  mayRestoreFocus?: (target: HTMLElement) => boolean;
  repairRemainingFocus?: () => void;
  returnFocusRef?: RefObject<HTMLElement>;
  /**
   * Set `.current = true` right before the state change that closes the
   * overlay, to skip *this one* restoration — the escape hatch for a menu
   * action that intentionally hands focus somewhere else (e.g. a "Rename"
   * item mounting an inline `EditableText`) rather than wanting it back on
   * the trigger. Consumed (reset to `false`) the moment this effect
   * observes it, so it can never suppress a later, unrelated close —
   * every other close (Escape, outside click, an ordinary menu item)
   * keeps restoring focus exactly as before. `MutableRefObject`, not
   * `RefObject`, since this hook writes back to it (the "consume" half of
   * consume-and-reset) — the caller's `useRef(false)` already gives it a
   * mutable ref for free.
   */
  suppressReturnFocusRef?: MutableRefObject<boolean>;
}

type InputModality = 'pointer' | 'keyboard';

/**
 * The most recent kind of user input, tracked once for the whole document (capture phase, so nothing can stop
 * it): a pointer press or right-click, or a key. The same modality is exposed to overlay focus styling because
 * programmatic Tab navigation cannot depend on WebKit inferring :focus-visible. This is not another focus
 * owner or selected-control state: CSS still uses the real DOM :focus.
 */
let lastInputModality: InputModality = 'keyboard';
let modalityTracked = false;

/** Read the existing input-modality owner when a transient opens. */
export function getLastInputModality(): InputModality {
  return lastInputModality;
}

function trackInputModality(): void {
  if (modalityTracked || typeof document === 'undefined') {
    return;
  }
  modalityTracked = true;
  const setModality = (modality: InputModality) => {
    lastInputModality = modality;
    document.documentElement.dataset.overlayInput = modality;
  };
  setModality(lastInputModality);
  const pointer = () => setModality('pointer');
  const keyboard = () => setModality('keyboard');
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('mousedown', pointer, true);
  document.addEventListener('contextmenu', pointer, true);
  // The modal dispatcher guards background keys at window capture.
  // Modality must be observed before that guard can consume the key.
  window.addEventListener('keydown', keyboard, true);
}

export function useOverlayFocus({
  open,
  modal = false,
  portalRef,
  mayRestoreFocus,
  repairRemainingFocus,
  returnFocusRef,
  suppressReturnFocusRef,
}: UseOverlayFocusOptions) {
  const wasOpen = useRef(open);
  trackInputModality();
  // How the overlay was OPENED (the input just before it): a menu opened with the mouse hands nothing back to
  // its trigger when it closes, so no keyboard-style focus ring is drawn around a button the user only clicked.
  const openedByRef = useRef<InputModality>('keyboard');
  const openingFocusRef = useRef<Element | null>(null);
  const latest = useRef({ modal, portalRef, mayRestoreFocus, repairRemainingFocus, returnFocusRef, suppressReturnFocusRef });
  latest.current = { modal, portalRef, mayRestoreFocus, repairRemainingFocus, returnFocusRef, suppressReturnFocusRef };
  useLayoutEffect(() => {
    if (open) {
      openedByRef.current = lastInputModality;
      openingFocusRef.current = document.activeElement;
    }
  }, [open]);

  // One restoration path for controlled close and unmount. Respect explicit
  // null return targets (Search navigation), and never steal newer focus.
  const restore = useRef(() => {
    const options = latest.current;
    if (options.suppressReturnFocusRef?.current) {
      options.suppressReturnFocusRef.current = false;
      return;
    }
    const opening = openingFocusRef.current;
    const target = options.returnFocusRef
      ? options.returnFocusRef.current
      : options.modal && opening instanceof HTMLElement ? opening : null;
    const keyboardInteraction = openedByRef.current === 'keyboard' && lastInputModality === 'keyboard';
    const isTextEntry = target?.matches('input, textarea, [contenteditable="true"]') ?? false;
    // Modal keyboard navigation may begin after pointer opening. Restore
    // on keyboard close for modals; retain anchored overlay modality rules.
    if (target && isFocusAvailable(target) && (keyboardInteraction || isTextEntry ||
        (options.modal && lastInputModality === 'keyboard')) &&
        (options.mayRestoreFocus?.(target) ?? true)) {
      const doc = target.ownerDocument;
      const active = doc.activeElement;
      const newerOwner = active !== null && active !== doc.body &&
        active !== doc.documentElement && active !== opening;
      if (active !== target && !newerOwner) target.focus({ preventScroll: true });
    }
    options.repairRemainingFocus?.();
  });

  useEffect(() => {
    if (wasOpen.current && !open) restore.current();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const portal = portalRef?.current;
    return () => {
      // Actual unmount removes the portal; StrictMode's effect replay
      // keeps it connected. The controlled-close effect runs synchronously
      // and clears wasOpen before this deferred unmount fallback.
      queueMicrotask(() => {
        if (portal && !portal.isConnected && wasOpen.current && !latest.current.portalRef?.current) {
          wasOpen.current = false;
          restore.current();
        }
      });
    };
  }, [open, portalRef]);
}
