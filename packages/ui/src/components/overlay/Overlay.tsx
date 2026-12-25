import React from 'react';
import {
  Fragment,
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { RowNavigationBoundary } from '../../interaction/rowNavigation.jsx';

import type { OverlayProps, OverlaySide } from './Overlay.types';
import { OverlayBackContext } from './OverlayBackContext';
import { OverlayClosingContext, OverlayExitContext } from './OverlayExitContext';
import {
  useOverlayInteractions,
  captureOverlayOrigin,
  mayRestoreOverlayFocus,
  ownsOverlayBackdrop,
  repairRemainingModalFocus,
} from './hooks/useOverlayInteractions';
import { useOverlayPosition } from './hooks/useOverlayPosition';
import { useOverlayCenteredPosition } from './hooks/useOverlayCenteredPosition';
import { useOverlayFocus } from './hooks/useOverlayFocus';
import { getOverlayHandoffSide, hasOverlayHandoff, useOverlayMorph } from './hooks/useOverlayMorph';
import { COLLISION_PADDING } from './collisionPadding';
import { getLastInputModality } from '../../interaction/inputModality';

const CENTERED_ANCHOR_PLACEHOLDER: RefObject<HTMLElement> = { current: null };
export const OverlayBackdropChrome = createContext<ReactNode>(null);

// Context expresses the outlet's React lifetime, not interaction ancestry.
// The actual opening origin must also be inside that outlet. An independent
// overlay or a successor anchored outside it keeps its own body lifetime.
const ModalOutletContext = createContext<RefObject<HTMLDivElement> | null>(
  null
);

interface Presence {
  status: 'closed' | 'open' | 'closing';
  target: HTMLElement | null;
  animated: boolean;
  /** The side the outgoing menu actually opened on, so a handed-off picker stays on that side if it fits. */
  handoffSide?: OverlaySide;
  /** Counts openings: reopening during an exit reverses the surface but gives its content a fresh start. */
  generation: number;
}
const CLOSED: Presence = { status: 'closed', target: null, animated: false, generation: 0 };

interface PortalOpening {
  target: HTMLElement;
  parentPortal?: HTMLElement | null;
}

// Pointer travel (screen px) between press and click above which the gesture was a window drag, not a click.
const DRAG_MOVE_THRESHOLD_PX = 4;

function isInDragRegion(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    target.closest('.overlay__backdrop-chrome') !== null
  );
}

export function Overlay(props: OverlayProps) {
  const {
    open: requestedOpen,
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

  const parentClosing = useContext(OverlayClosingContext);
  const holdPresence = useContext(OverlayExitContext);
  const open = requestedOpen && !parentClosing;
  const isCentered = props.position === 'centered';
  const isViewport = props.position === 'viewport';
  const isAnchored =
    props.position !== 'centered' && props.position !== 'viewport';
  const surfaceRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const backActionRef = useRef<(() => void) | undefined>(undefined);
  const inheritedOutlet = useContext(ModalOutletContext);
  const backdropChrome = useContext(OverlayBackdropChrome);
  const [opening, setOpening] = useState<PortalOpening | 'retry' | null>(null);
  const anchorRef = isAnchored ? props.anchorRef : undefined;
  // Explicit modal eligibility (even false) uses an independent root,
  // including when the caller changes eligibility without closing.
  const canUseOutlet =
    isAnchored && props.modal === undefined && inheritedOutlet !== null;
  const settled = opening !== null && opening !== 'retry' ? opening : null;
  const portalTarget = open
    ? (settled?.target ?? (canUseOutlet ? null : document.body))
    : null;
  const mountedOpen = portalTarget !== null;

  // A closed overlay stays mounted, inert, until its exit has played. Decided during render, so the surface on screen is the
  // one that leaves: unmounting it first would restart its content. Keyboard use and a menu handoff have no entrance or exit.
  const [presence, setPresence] = useState<Presence>(CLOSED);
  let current = presence;
  const moves = () =>
    animate &&
    getLastInputModality() !== 'keyboard' &&
    !hasOverlayHandoff(anchorRef?.current);
  if (portalTarget) {
    if (presence.status !== 'open') {
      current = {
        status: 'open',
        target: portalTarget,
        animated: moves(),
        handoffSide: getOverlayHandoffSide(anchorRef?.current),
        generation: presence.generation + 1,
      };
    } else if (presence.target !== portalTarget) {
      current = { ...presence, target: portalTarget };
    }
  } else if (presence.status === 'open') {
    current = moves()
      ? { ...presence, status: 'closing', animated: true }
      : { ...CLOSED, generation: presence.generation };
  }
  if (current !== presence) setPresence(current);
  const closing = current.status === 'closing';
  const renderTarget = current.target;

  useLayoutEffect(() => {
    if (!closing) return;
    const release = holdPresence?.();
    // Focus leaves with the overlay, as it did when closing removed it, so the restore below sees no newer focus to respect.
    const active = document.activeElement;
    if (active instanceof HTMLElement && portalRef.current?.contains(active)) active.blur();
    let stale = false;
    const finish = () => {
      if (!stale) setPresence((value) => value.status === 'closing' ? { ...CLOSED, generation: value.generation } : value);
    };
    // No transition running (a host without them, or nothing left to fade) means there is nothing to wait for.
    const running = contentRef.current?.getAnimations?.() ?? [];
    if (running.length === 0) finish();
    else void Promise.allSettled(running.map((animation) => animation.finished)).then(finish);
    return () => { stale = true; release?.(); };
  }, [closing, holdPresence]);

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
      target:
        outlet?.isConnected && origin && outlet.contains(origin)
          ? outlet
          : document.body,
      parentPortal: origin?.closest<HTMLElement>('.overlay') ?? null,
    });
    // A mounted opening keeps the same portal container. React would
    // otherwise remount its contents if the geometry anchor changed.
  }, [
    open,
    opening,
    settled,
    canUseOutlet,
    inheritedOutlet,
    anchorRef,
    returnFocusRef,
  ]);

  const pressRef = useRef<{ screenX: number; screenY: number } | null>(null);

  const focusRestoreRef = isAnchored
    ? (returnFocusRef ?? props.anchorRef)
    : returnFocusRef;

  // Capture the opening focus before modal registration makes the
  // background inert and the browser blurs its active control.
  useOverlayFocus({
    open: mountedOpen,
    modal,
    portalRef,
    mayRestoreFocus: mayRestoreOverlayFocus,
    repairRemainingFocus: repairRemainingModalFocus,
    returnFocusRef: focusRestoreRef,
    anchorRef,
    implicitAnchorReturn: isAnchored && returnFocusRef === undefined,
    suppressReturnFocusRef,
  });

  useOverlayInteractions({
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
    side: isAnchored ? (current.handoffSide ?? props.side ?? 'bottom') : 'bottom',
    alignment: isAnchored ? (props.alignment ?? 'start') : 'start',
    offset: isAnchored ? (props.offset ?? 6) : 6,
  });

  const centeredPosition = useOverlayCenteredPosition({
    open: mountedOpen && isCentered,
    surfaceRef,
    top: isCentered ? props.top : undefined,
  });

  // After positioning, so a handoff measures where this surface will rest.
  useOverlayMorph({
    open: mountedOpen && isAnchored,
    anchorRef,
    portalRef,
    contentRef,
    side: anchoredPosition.placement !== 'center' ? anchoredPosition.placement : undefined,
  });

  const overlayLayout = isAnchored ? anchoredPosition : centeredPosition;

  if (!renderTarget) {
    return null;
  }

  return createPortal(
    <div
      className="overlay"
      ref={portalRef}
      data-closing={closing ? '' : undefined}
      data-animated={current.animated ? '' : undefined}
      {...(closing ? { inert: '' } : {})}
      style={
        {
          '--overlay-collision-padding': `${COLLISION_PADDING}px`,
        } as React.CSSProperties
      }
    >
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
            // A drag moves the pointer in screen space. Leave native press/release
            // handling alone, then dismiss a stationary click just like any outside click.
            const moved =
              press !== null &&
              Math.hypot(
                event.screenX - press.screenX,
                event.screenY - press.screenY
              ) > DRAG_MOVE_THRESHOLD_PX;
            if (dismissible && ownsOverlayBackdrop(portalRef.current) && !moved) {
              onClose();
            }
          }}
        >
          {dragRegion && backdropChrome && (
            <div className="overlay__backdrop-chrome">{backdropChrome}</div>
          )}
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
        style={
          isViewport
            ? { inset: 0 }
            : {
                top: overlayLayout.top,
                bottom: overlayLayout.bottom,
                left: overlayLayout.left,
              }
        }
      >
        <RowNavigationBoundary>
          <ModalOutletContext.Provider
            value={
              modal
                ? surfaceRef
                : renderTarget === document.body
                  ? null
                  : inheritedOutlet
            }
          >
            <div
              ref={contentRef}
              className={[
                'overlay__content',
                className,
                current.animated && 'overlay__content--animated',
                current.animated && `overlay__content--${overlayLayout.placement}`,
              ]
                .filter(Boolean)
                .join(' ')}
              style={{
                transformOrigin: overlayLayout.transformOrigin,
              }}
            >
              <OverlayClosingContext.Provider value={closing}>
                <OverlayBackContext.Provider value={backActionRef}>
                  <Fragment key={current.generation}>{children}</Fragment>
                </OverlayBackContext.Provider>
              </OverlayClosingContext.Provider>
            </div>
            {viewportControls}
          </ModalOutletContext.Provider>
        </RowNavigationBoundary>
      </div>
    </div>,
    renderTarget
  );
}
