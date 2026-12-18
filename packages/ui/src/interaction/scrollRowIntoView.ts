import {
  findVerticalScrollOwner,
  scrollViewportBounds,
} from './scrollViewportBounds';
import { centeredRevealDelta } from './scrollReveal';
/**
 * Scrolls `node` into view within its nearest scrolling ancestor — only
 * moving the scroll position when it isn't already fully visible
 * (`scrollIntoView` itself has no "only if needed" mode, it always
 * re-centers), and respecting `prefers-reduced-motion` (falls back to an
 * instant jump instead of a smooth scroll). Extracted from
 * DailyNotesList.tsx's identical original implementation — the one
 * "scroll a sidebar row into view" primitive, reused by any sidebar list
 * that needs this (Daily Notes' calendar-driven reveal, the Tags
 * sidebar's "Reveal in Clutter" note action), rather than each
 * reimplementing the same reduced-motion/already-visible checks.
 */
export function scrollRowIntoView(node: HTMLElement): void {
  const scrollParent = findVerticalScrollOwner(node, true);
  if (!scrollParent) return;
  const behavior = node.ownerDocument.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)'
  ).matches
    ? 'auto'
    : 'smooth';
  if (scrollParent) {
    const rect = node.getBoundingClientRect(),
      viewport = scrollViewportBounds(scrollParent);
    const delta = centeredRevealDelta(
      { start: viewport.top, end: viewport.bottom },
      { start: rect.top, end: rect.bottom }
    );
    if (!delta) return;
    if (typeof scrollParent.scrollTo === 'function') {
      scrollParent.scrollTo({
        top: Math.max(
          0,
          Math.min(
            scrollParent.scrollHeight - scrollParent.clientHeight,
            scrollParent.scrollTop + delta
          )
        ),
        behavior,
      });
      return;
    }
  }
  node.scrollIntoView?.({ block: 'center', behavior });
}
