import { useEffect, useLayoutEffect, useRef } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { isFocusAvailable } from '../../../interaction/focusAvailability';
import {
  captureRovingFocusPosition,
  rovingRecoveryCandidates,
  type RovingFocusPosition,
} from '../../../interaction/focusNavigation';
import {
  getLastInputModality,
  trackInputModality,
  type InputModality,
} from '../../../interaction/inputModality';
import { resolveOpenedBy } from './overlayOpenedBy';

interface UseOverlayFocusOptions {
  open: boolean;
  modal?: boolean;
  portalRef?: RefObject<HTMLElement>;
  mayRestoreFocus?: (target: HTMLElement) => boolean;
  repairRemainingFocus?: () => void;
  returnFocusRef?: RefObject<HTMLElement>;
  /** The trigger a menu or picker opened on. A handoff back to it keeps the menu's own opening modality. */
  anchorRef?: RefObject<HTMLElement>;
  /** An implicit geometry anchor may be unmounted. Unlike an explicit null return ref, that is not an opt-out. */
  implicitAnchorReturn?: boolean;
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

export function useOverlayFocus({
  open,
  modal = false,
  portalRef,
  mayRestoreFocus,
  repairRemainingFocus,
  returnFocusRef,
  anchorRef,
  implicitAnchorReturn = false,
  suppressReturnFocusRef,
}: UseOverlayFocusOptions) {
  const wasOpen = useRef(open);
  useLayoutEffect(trackInputModality, []);
  // How the overlay was OPENED (the input just before it): a menu opened with the mouse hands nothing back to
  // its trigger when it closes, so no keyboard-style focus ring is drawn around a button the user only clicked.
  const openedByRef = useRef<InputModality>('keyboard');
  const openingFocusRef = useRef<Element | null>(null);
  const openingReturn = useRef<
    { target: HTMLElement; position?: RovingFocusPosition } | undefined
  >(undefined);
  const latest = useRef({
    modal,
    portalRef,
    mayRestoreFocus,
    repairRemainingFocus,
    returnFocusRef,
    anchorRef,
    implicitAnchorReturn,
    suppressReturnFocusRef,
  });
  latest.current = {
    modal,
    portalRef,
    mayRestoreFocus,
    repairRemainingFocus,
    returnFocusRef,
    anchorRef,
    implicitAnchorReturn,
    suppressReturnFocusRef,
  };
  useLayoutEffect(() => {
    if (open) {
      // The options of the render that opened the overlay: latest is assigned during render, before this effect.
      const opening = latest.current;
      openedByRef.current = resolveOpenedBy(opening.anchorRef?.current, getLastInputModality());
      openingFocusRef.current = document.activeElement;
      const target = opening.returnFocusRef
        ? opening.returnFocusRef.current
        : opening.modal && openingFocusRef.current instanceof HTMLElement
          ? openingFocusRef.current
          : null;
      openingReturn.current = target
        ? { target, position: captureRovingFocusPosition(target) }
        : undefined;
    }
  }, [open]);

  // One restoration path for controlled close and unmount. Respect explicit
  // null return targets (Search navigation), and never steal newer focus.
  const restore = useRef(() => {
    const options = latest.current;
    if (options.suppressReturnFocusRef?.current) {
      options.suppressReturnFocusRef.current = false;
      openingReturn.current = undefined;
      return;
    }
    const opening = openingFocusRef.current;
    const target = options.returnFocusRef
      ? options.returnFocusRef.current
      : options.modal && opening instanceof HTMLElement
        ? opening
        : null;
    const keyboardInteraction =
      openedByRef.current === 'keyboard' &&
      getLastInputModality() === 'keyboard';
    // Modal keyboard navigation may begin after pointer opening. Restore
    // on keyboard close for modals; retain anchored overlay modality rules.
    const captured = openingReturn.current;
    openingReturn.current = undefined;
    // Explicit null means intentional no return. Only the implicit anchor
    // can disappear with its host ref during a structural unmount.
    const removedAnchor =
      !target &&
      options.implicitAnchorReturn &&
      captured &&
      !captured.target.isConnected
        ? captured.target
        : null;
    const origin = target ?? removedAnchor;
    // Preserve pointer-close return to a live text input, not to unrelated rows.
    const isTextEntry =
      !!target &&
      isFocusAvailable(target) &&
      target.matches('input, textarea, [contenteditable="true"]');
    if (
      origin &&
      (keyboardInteraction ||
        isTextEntry ||
        (options.modal && getLastInputModality() === 'keyboard'))
    ) {
      const doc = origin.ownerDocument;
      const canTransfer = () => {
        const active = doc.activeElement;
        return (
          active === null ||
          active === doc.body ||
          active === doc.documentElement ||
          active === opening
        );
      };
      const position =
        captured?.target === origin ? captured.position : undefined;
      const candidates = [
        origin,
        ...(position
          ? rovingRecoveryCandidates(position.root, position.id, position.ids)
          : []),
      ];
      for (const candidate of candidates) {
        if (doc.activeElement === candidate && isFocusAvailable(candidate))
          break;
        if (!canTransfer()) break;
        if (
          !isFocusAvailable(candidate) ||
          !(options.mayRestoreFocus?.(candidate) ?? true)
        )
          continue;
        candidate.focus({ preventScroll: true });
        if (doc.activeElement === candidate) break;
      }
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
    // The holder is created once and never reassigned; read it here so the cleanup does not look it up later.
    const restoreFocus = restore.current;
    return () => {
      // Actual unmount removes the portal; StrictMode's effect replay
      // keeps it connected. The controlled-close effect runs synchronously
      // and clears wasOpen before this deferred unmount fallback.
      queueMicrotask(() => {
        if (
          portal &&
          !portal.isConnected &&
          wasOpen.current &&
          !latest.current.portalRef?.current
        ) {
          wasOpen.current = false;
          restoreFocus();
        }
      });
    };
  }, [open, portalRef]);

  // The same opening DOM identity also establishes modal editor scope.
  // Expose the captured ref, not a new live-focus lookup after inert.
  return openingFocusRef;
}
