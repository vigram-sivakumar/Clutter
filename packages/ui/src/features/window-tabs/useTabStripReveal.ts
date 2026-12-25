import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

/** How long the hidden tab strip stays open after the pointer leaves it, so a quick pass does not flicker it (ms). */
export const TAB_STRIP_HIDE_DELAY = 80;
/** A pointer that leaves the window within this many px of its top edge was heading for the strip: keep it open. */
export const TAB_STRIP_TOP_REACH = 16;

/**
 * Shows the window's tab strip while the pointer is on it, and holds it open when the pointer leaves the window through the top
 * edge (a fast upward flick can jump past the trigger). The hold ends when the pointer comes back below the strip.
 * Keyboard focus and an open tab menu are kept by the stylesheet (`:has`), not here. `ref` goes on the strip; spread the pointer
 * handlers onto it and set `data-revealed` from `revealed`.
 */
export function useTabStripReveal() {
  const [revealed, setRevealed] = useState(false);
  const strip = useRef<HTMLDivElement | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const inside = useRef(false);
  const nativeNear = useRef(false);
  const held = useRef(false);
  const lastY = useRef(Number.POSITIVE_INFINITY);

  const cancelHide = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = undefined;
  }, []);

  const scheduleHide = useCallback(() => {
    cancelHide();
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = undefined;
      if (!held.current && !inside.current && !nativeNear.current) setRevealed(false);
    }, TAB_STRIP_HIDE_DELAY);
  }, [cancelHide]);

  useEffect(() => {
    const host = globalThis as typeof globalThis & {
      __clutterTabStripProximity?: (near: boolean) => void;
    };
    host.__clutterTabStripProximity = (near: boolean) => {
      nativeNear.current = near;
      if (near) {
        cancelHide();
        setRevealed(true);
      } else if (!inside.current && !held.current) {
        scheduleHide();
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      lastY.current = event.clientY;
      // Back below the strip: the overshoot hold ends and the strip closes after the grace delay.
      const bottom = strip.current?.getBoundingClientRect().bottom ?? 0;
      if (held.current && event.clientY > bottom) {
        held.current = false;
        scheduleHide();
      }
    };
    // `relatedTarget` is null only when the pointer leaves the window itself.
    // Check `event.clientY` directly (not the last `pointermove` Y): a fast upward flick can jump from y=80 straight to y<=0.
    const onMouseOut = (event: MouseEvent) => {
      if (event.relatedTarget !== null) return;
      const exitedTop =
        event.clientY <= TAB_STRIP_TOP_REACH &&
        event.clientX >= 0 &&
        event.clientX <= window.innerWidth;
      if (!exitedTop) return;
      held.current = true;
      cancelHide();
      setRevealed(true);
    };
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('mouseout', onMouseOut);
    return () => {
      delete host.__clutterTabStripProximity;
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseout', onMouseOut);
      cancelHide();
    };
  }, [cancelHide, scheduleHide]);

  const onPointerEnter = useCallback(() => {
    inside.current = true;
    cancelHide();
    setRevealed(true);
  }, [cancelHide]);

  const onPointerLeave = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      inside.current = false;
      lastY.current = event.clientY;
      if (!held.current && !nativeNear.current) scheduleHide();
    },
    [scheduleHide],
  );

  return { ref: strip, revealed, onPointerEnter, onPointerLeave };
}
