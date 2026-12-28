import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { hasOpenOverlay } from '../../components/overlay/hooks/useOverlayInteractions';

/** The left 20 CSS px of the window admit a pointer reveal when collapsed. */
export const SIDEBAR_HOVER_WIDTH = 20;

const HANDLE_SLACK = 12;

/**
 * Temporary hover-to-float state for a collapsed sidebar.
 * Saved visibility stays with WindowWorkspace; clicking the toggle docks it.
 */
export function useSidebarReveal(
  ownerDocument: Document,
  enabled: boolean,
  sidebarSlot: RefObject<HTMLElement | null>,
) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setRevealed(false);
      return;
    }

    let showing = false;
    const show = (next: boolean) => {
      if (showing === next) return;
      showing = next;
      setRevealed(next);
    };

    const isDraggingItem = () =>
      ownerDocument.documentElement.hasAttribute('data-pointer-drag');
    const isResizing = () =>
      Boolean(ownerDocument.querySelector('.sidebar-resize-handle[data-resizing]'));
    const hasFocusInside = () => {
      const active = ownerDocument.activeElement;
      return Boolean(active?.matches(':focus-visible') && sidebarSlot.current?.contains(active));
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || hasOpenOverlay() || isResizing()) return;
      if (event.buttons !== 0 && !isDraggingItem()) return;
      const x = event.clientX;
      if (!showing && x >= SIDEBAR_HOVER_WIDTH) {
        if (!hasFocusInside()) show(false);
        return;
      }
      if (x < SIDEBAR_HOVER_WIDTH) {
        show(true);
        return;
      }
      // The slot is zero-width when collapsed; the panel inside it carries the floating geometry.
      const right = (sidebarSlot.current?.firstElementChild?.getBoundingClientRect().right ?? 0) + HANDLE_SLACK;
      if (x <= right || hasFocusInside()) {
        show(true);
      } else {
        show(false);
      }
    };

    const onPointerOut = (event: PointerEvent) => {
      if (
        event.relatedTarget !== null ||
        event.pointerType === 'touch' ||
        hasOpenOverlay() ||
        isResizing()
      ) {
        return;
      }
      if (event.buttons !== 0 && !isDraggingItem()) return;
      // Native titlebar buttons live above the WebView. Entering their
      // region is a pointerout, not an exit from the application window.
      const header = sidebarSlot.current?.querySelector('.sidebar__header')?.getBoundingClientRect();
      const overHeader = showing && header && event.clientX >= 0 &&
        event.clientX <= header.right && event.clientY >= 0 && event.clientY <= header.bottom;
      show(Boolean(event.clientX <= SIDEBAR_HOVER_WIDTH || overHeader || hasFocusInside()));
    };

    const onBlur = () => show(false);

    ownerDocument.addEventListener('pointermove', onPointerMove, true);
    ownerDocument.addEventListener('pointerout', onPointerOut, true);
    ownerDocument.defaultView?.addEventListener('blur', onBlur);
    return () => {
      ownerDocument.removeEventListener('pointermove', onPointerMove, true);
      ownerDocument.removeEventListener('pointerout', onPointerOut, true);
      ownerDocument.defaultView?.removeEventListener('blur', onBlur);
    };
  }, [ownerDocument, enabled, sidebarSlot]);

  return enabled && revealed;
}
