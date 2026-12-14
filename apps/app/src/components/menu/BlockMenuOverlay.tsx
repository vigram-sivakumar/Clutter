import { useRef, type ReactNode, type RefObject, type MutableRefObject } from 'react';
import { Overlay } from '@components/overlay/Overlay';
import { getLastInputModality } from '@shared/interaction/inputModality';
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
  if (anchor && lastOpening.current !== anchor) {
    lastOpening.current = anchor;
    // Pointer dismissal must not regain the editor's old text caret.
    // The live trigger also proves the editor scope for coordinate menus.
    // Keyboard activation retains the stable editor return target.
    returnRef.current = getLastInputModality() === 'pointer'
      ? anchor.current : anchor.returnTarget ?? anchor.current;
  }
  // Placement and focus ownership are independent for both triggers.
  // Keep the opening's return policy independent of later geometry.
  // Overlay still owns modality, preventScroll and successor suppression;
  // semantic selection retains its existing editor-owned focus recovery.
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
