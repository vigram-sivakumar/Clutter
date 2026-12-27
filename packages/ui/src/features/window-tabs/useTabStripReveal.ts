import { useEffect, useRef, useState } from 'react';
import { hasOpenOverlay } from '../../components/overlay/hooks/useOverlayInteractions';

/**
 * Temporary hover state only: the saved auto-hide preference stays with the
 * window model. The real page and topbar bounds follow the flex transition.
 * Keyboard focus and an open tab menu keep the strip visible through CSS.
 */
export function useTabStripReveal(ownerDocument: Document, enabled: boolean) {
  const area = useRef<HTMLElement | null>(null);
  const strip = useRef<HTMLDivElement | null>(null);
  const topBar = useRef<HTMLDivElement | null>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setRevealed(false);
      return;
    }

    const element = area.current;
    const viewport = ownerDocument.defaultView;
    if (!element || !viewport) return;
    // Workspace.css owns the page gutter (currently 6px), including the reveal band's height.
    const hoverHeight = Number.parseFloat(viewport.getComputedStyle(element).marginTop);

    let showing = false;
    const show = (next: boolean) => {
      if (showing === next) return;
      showing = next;
      setRevealed(next);
    };
    const overPage = (x: number) => {
      const rect = area.current?.getBoundingClientRect();
      return Boolean(rect && x >= rect.left && x <= rect.right);
    };
    // An open overlay owns its anchor geometry; hover must not move it.
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons !== 0 || hasOpenOverlay()) return;
      const { clientX: x, clientY: y } = event;
      // While hidden, ordinary editor pointer moves have no geometry to read.
      if (y < 0 || (!showing && y >= hoverHeight) || !overPage(x)) {
        show(false);
        return;
      }
      if (y < hoverHeight) {
        show(true);
        return;
      }
      // Once shown, the whole strip AND the topbar form the keep-open region,
      // including their gap. Do not steal the editor's pointer events.
      const bottom = Math.max(
        strip.current?.getBoundingClientRect().bottom ?? 0,
        topBar.current?.getBoundingClientRect().bottom ?? 0);
      show(y <= bottom);
    };
    const onPointerOut = (event: PointerEvent) => {
      if (event.relatedTarget !== null || event.pointerType === 'touch' || event.buttons !== 0 || hasOpenOverlay()) return;
      // Preserve a fast exit through the top edge using the actual exit event.
      // No sampling of the cursor outside the window is needed.
      show(overPage(event.clientX) && event.clientY <= hoverHeight);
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
  }, [ownerDocument, enabled]);

  return { area, strip, topBar, revealed: enabled && revealed };
}
