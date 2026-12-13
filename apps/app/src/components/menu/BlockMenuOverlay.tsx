import { useRef, type ReactNode, type RefObject, type MutableRefObject } from 'react';
import { Overlay } from '@components/overlay/Overlay';
import { MenuPointAnchor, type MenuPoint } from './MenuAnchor';

export interface BlockMenuAnchor {
  readonly current: HTMLElement;
  readonly point?: MenuPoint;
  readonly returnTarget?: HTMLElement;
  /** Editor-owned dismissal before the overlay releases focus. */
  readonly dismissEditorInteraction?: () => void;
}

/** One placement adapter for block actions. Never substitute pointer
 * geometry for the live occurrence anchor used by document commands. */
export function BlockMenuOverlay({ anchor, onClose, children, suppressReturnFocusRef }: {
  anchor: BlockMenuAnchor | null; onClose: () => void; children: ReactNode;
  suppressReturnFocusRef?: MutableRefObject<boolean>;
}) {
  const pointRef = useRef<HTMLSpanElement>(null);
  const lastOpening = useRef<BlockMenuAnchor | null>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  if (anchor) {
    lastOpening.current = anchor;
    returnRef.current = anchor.returnTarget ?? anchor.current;
  }
  // Placement and focus ownership are independent for both triggers.
  // Keep the stable editor return target when the occurrence or its
  // geometry disappears during the action. Overlay still owns modality,
  // preventScroll, and successor-focus suppression.
  const point = lastOpening.current?.point;
  return <>
    {anchor?.point && <MenuPointAnchor point={anchor.point} anchorRef={pointRef} />}
    <Overlay open={anchor !== null} onClose={onClose}
      onEscape={anchor?.dismissEditorInteraction ? () => {
        anchor.dismissEditorInteraction?.();
        // Overlay already admits a button return only for keyboard-opened
        // interactions. Pointer menus have no editor focus return on Escape.
        returnRef.current = anchor.point ? null : anchor.current;
        onClose();
      } : undefined}
      anchorRef={point ? pointRef : (anchor ?? { current: null }) as RefObject<HTMLElement>}
      returnFocusRef={returnRef}
      suppressReturnFocusRef={suppressReturnFocusRef}
      side="bottom" alignment={point ? 'start' : 'end'} offset={point ? 0 : undefined}>
      {children}
    </Overlay>
  </>;
}
