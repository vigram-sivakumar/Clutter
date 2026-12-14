import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { RowNavigationBoundary } from '@shared/interaction/rowNavigation';

import { TauriDragStrip } from '../tauri-drag-strip/TauriDragStrip';
import type { OverlayProps } from './Overlay.types';
import { OverlayBackContext } from './OverlayBackContext';
import { useEscape, captureOverlayOrigin, mayRestoreOverlayFocus, ownsOverlayBackdrop, repairRemainingModalFocus } from './hooks/useEscape';
import { useOverlayPosition } from './hooks/useOverlayPosition';
import { useOverlayCenteredPosition } from './hooks/useOverlayCenteredPosition';
import { useOverlayFocus } from './hooks/useOverlayFocus';
import { registerOverlayFocusScope } from './overlayFocusScope';

import './Overlay.css';

const CENTERED_ANCHOR_PLACEHOLDER: RefObject<HTMLElement> = { current: null };

// Context expresses the outlet's React lifetime, not interaction ancestry.
// The actual opening origin must also be inside that outlet. An independent
// overlay or a successor anchored outside it keeps its own body lifetime.
const ModalOutletContext = createContext<RefObject<HTMLDivElement> | null>(null);

interface PortalOpening {
  target: HTMLElement;
  parentPortal?: HTMLElement | null;
}

// Pointer travel (screen px) between press and click above which the gesture was a window drag, not a click.
const DRAG_MOVE_THRESHOLD_PX = 4;
// How long a drag-region click waits for a second press before it counts as a single click.
const DOUBLE_CLICK_WINDOW_MS = 350;

function isInDragRegion(target: EventTarget): boolean {
  return target instanceof Element && target.closest('[data-tauri-drag-region]') !== null;
}

export function Overlay(props: OverlayProps) {
  const {
    open,
    onClose,
    onEscape,
    escapeToMenuRoot,
    children,
    backdrop = 'transparent',
    scrim = 'default',
    animate = true,
    className,
    returnFocusRef,
    suppressReturnFocusRef,
    dismissible = true,
    dismissOnContextMenu = true,
    dragRegion = true,
    modal = false,
    viewportControls,
    'aria-label': ariaLabel,
  } = props;

  const isCentered = props.position === 'centered';
  const isViewport = props.position === 'viewport';
  const isAnchored = props.position !== 'centered' && props.position !== 'viewport';
  const surfaceRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const backActionRef = useRef<(() => void) | undefined>(undefined);
  const inheritedOutlet = useContext(ModalOutletContext);
  const [opening, setOpening] = useState<PortalOpening | 'retry' | null>(null);
  const anchorRef = isAnchored ? props.anchorRef : undefined;
  // Explicit modal eligibility (even false) uses an independent root,
  // including when the caller changes eligibility without closing.
  const canUseOutlet = isAnchored && props.modal === undefined && inheritedOutlet !== null;
  const settled = opening !== null && opening !== 'retry' ? opening : null;
  const portalTarget = open ? settled?.target ?? (canUseOutlet ? null : document.body) : null;
  const mountedOpen = portalTarget !== null;

  useLayoutEffect(() => {
    if (!open) {
      if (opening !== null) setOpening(null);
      return;
    }
    if (settled) return;
    if (!canUseOutlet) {
      setOpening({ target: document.body });
      return;
    }
    const outlet = inheritedOutlet?.current;
    const origin = captureOverlayOrigin(anchorRef, returnFocusRef);
    // An initially open child may run before an ancestor or later
    // sibling's ref attaches. Retry once after that commit, before paint.
    if (opening !== 'retry' && (!outlet?.isConnected || origin === undefined)) {
      setOpening('retry');
      return;
    }
    setOpening({
      target: outlet?.isConnected && origin && outlet.contains(origin) ? outlet : document.body,
      parentPortal: origin?.closest<HTMLElement>('.overlay') ?? null,
    });
    // A mounted opening keeps the same portal container. React would
    // otherwise remount its contents if the geometry anchor changed.
  }, [open, opening, settled, canUseOutlet, inheritedOutlet, anchorRef, returnFocusRef]);

  const pressRef = useRef<{ screenX: number; screenY: number } | null>(null);
  const dragRegionDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const clearDragRegionDismissal = () => {
    if (dragRegionDismissTimerRef.current !== null) {
      clearTimeout(dragRegionDismissTimerRef.current);
      dragRegionDismissTimerRef.current = null;
    }
  };
  // A pending dismissal must not outlive the overlay (closed by Escape, a menu item, or unmount).
  useEffect(() => clearDragRegionDismissal, [open]);

  const focusRestoreRef = isAnchored ? (returnFocusRef ?? props.anchorRef) : returnFocusRef;

  // Capture the opening focus before modal registration makes the
  // background inert and the browser blurs its active control.
  const openingFocusRef = useOverlayFocus({
    open: mountedOpen,
    modal,
    portalRef,
    mayRestoreFocus: mayRestoreOverlayFocus,
    repairRemainingFocus: repairRemainingModalFocus,
    returnFocusRef: focusRestoreRef,
    implicitAnchorReturn: isAnchored && returnFocusRef === undefined,
    suppressReturnFocusRef,
  });

  // Register the actual return owner before modal registration makes
  // the background inert and moves focus. Explicit null return refs
  // remain opt-outs; anchored overlays keep their existing origin.
  useLayoutEffect(() => {
    if (!mountedOpen || !portalRef.current) return;
    const implicitModalOrigin = !isAnchored && modal && !returnFocusRef &&
      openingFocusRef.current instanceof HTMLElement ? openingFocusRef.current : null;
    return registerOverlayFocusScope(portalRef.current,
      isAnchored ? props.anchorRef.current : implicitModalOrigin, returnFocusRef?.current);
    // The opening instance, not later anchor identity, owns this scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mountedOpen]);

  useEscape({
    open: mountedOpen,
    onClose,
    onEscape,
    escapeToMenuRoot,
    backActionRef,
    dismissible,
    dismissOnContextMenu,
    hasBackdrop: backdrop !== false,
    anchorRef,
    returnFocusRef: focusRestoreRef,
    openingParentPortal: settled?.parentPortal,
    modal,
    portalRef,
    surfaceRef,
    blocksBackgroundEscape: !isAnchored && backdrop !== false,
  });

  const anchoredPosition = useOverlayPosition({
    open: mountedOpen && isAnchored,
    anchorRef: isAnchored ? props.anchorRef : CENTERED_ANCHOR_PLACEHOLDER,
    surfaceRef,
    side: isAnchored ? (props.side ?? 'bottom') : 'bottom',
    alignment: isAnchored ? (props.alignment ?? 'start') : 'start',
    offset: isAnchored ? (props.offset ?? 6) : 6,
  });

  const centeredPosition = useOverlayCenteredPosition({
    open: mountedOpen && isCentered,
    surfaceRef,
    top: isCentered ? props.top : undefined,
  });

  const overlayLayout = isAnchored ? anchoredPosition : centeredPosition;

  if (!mountedOpen || !portalTarget) {
    return null;
  }

  return createPortal(
    <div className="overlay" ref={portalRef}>
      {backdrop !== false && (
        <div
          className={[
            'overlay__backdrop',
            `overlay__backdrop--${backdrop}`,
            scrim === 'strong' && 'overlay__backdrop--scrim-strong',
          ]
            .filter(Boolean)
            .join(' ')}
          onPointerDown={(event) => {
            // A second press inside the double-click window is the other half of a maximise/restore: cancel the
            // dismissal the first click scheduled.
            clearDragRegionDismissal();
            pressRef.current = isInDragRegion(event.target)
              ? { screenX: event.screenX, screenY: event.screenY }
              : null;
          }}
          onClick={(event) => {
            event.stopPropagation();
            // The press is what counts, not the click's target: the native window drag moves the window under the
            // pointer mid-gesture, so the resulting click can land on the backdrop itself.
            const press = pressRef.current;
            pressRef.current = null;
            if (!press && !isInDragRegion(event.target)) {
              if (dismissible && ownsOverlayBackdrop(portalRef.current)) {
                onClose();
              }
              return;
            }
            // Drag region: a click is window chrome unless it is a plain, stationary single click. A drag moves the
            // pointer in screen space (the window moves with it), so it is skipped here.
            const moved =
              press !== null &&
              Math.hypot(event.screenX - press.screenX, event.screenY - press.screenY) > DRAG_MOVE_THRESHOLD_PX;
            if (!dismissible || !ownsOverlayBackdrop(portalRef.current) || moved || event.detail >= 2) {
              return;
            }
            // The first click of a double-click is indistinguishable from a single click, so dismissal waits out the
            // double-click window; a second press cancels it (see `onPointerDown`).
            clearDragRegionDismissal();
            dragRegionDismissTimerRef.current = setTimeout(() => {
              dragRegionDismissTimerRef.current = null;
              if (ownsOverlayBackdrop(portalRef.current)) onCloseRef.current();
            }, DOUBLE_CLICK_WINDOW_MS);
          }}
        >
          {dragRegion && <TauriDragStrip />}
        </div>
      )}

      <div
        ref={surfaceRef}
        className="overlay__surface"
        tabIndex={modal ? -1 : undefined}
        data-overlay-modal={modal ? '' : undefined}
        role={modal ? 'dialog' : undefined}
        aria-modal={modal ? true : undefined}
        aria-label={modal ? ariaLabel : undefined}
        style={isViewport ? { inset: 0 } : {
          top: overlayLayout.top,
          bottom: overlayLayout.bottom,
          left: overlayLayout.left,
        }}
      >
        <RowNavigationBoundary>
        <ModalOutletContext.Provider value={modal ? surfaceRef :
          portalTarget === document.body ? null : inheritedOutlet}>
          <div
            className={[
              'overlay__content',
              className,
              animate && 'overlay__content--animated',
              animate && `overlay__content--${overlayLayout.placement}`,
            ]
              .filter(Boolean)
              .join(' ')}
            style={{
              transformOrigin: overlayLayout.transformOrigin,
            }}
          >
            <OverlayBackContext.Provider value={backActionRef}>
              {children}
            </OverlayBackContext.Provider>
          </div>
          {viewportControls}
        </ModalOutletContext.Provider>
        </RowNavigationBoundary>
      </div>
    </div>,
    portalTarget
  );
}
