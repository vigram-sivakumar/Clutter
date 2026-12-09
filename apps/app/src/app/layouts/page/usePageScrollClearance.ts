import { useLayoutEffect, type RefObject } from 'react';

const FALLBACK_THRESHOLD = 112;

/** Use real content geometry, never scrollHeight (which includes our own tail).
 * A short, growing flex body ends exactly at the stop; a long body cannot
 * shrink below its content. Rounding matches the integer clientHeight API.
 */
export function pageContentNeedsScroll(contentEnd: number, viewportHeight: number, threshold: number): boolean {
  return Math.round(contentEnd + threshold) > viewportHeight;
}

/** The page body is the last real in-flow child; the CSS-generated tail is not
 * part of this measurement. Scroll position cancels out of the coordinates.
 */
export function updatePageScrollClearance(scroller: HTMLElement): void {
  const body = scroller.lastElementChild;
  if (!body?.classList.contains('page__body') || scroller.clientHeight === 0) return;

  const threshold = Number.parseFloat(
    getComputedStyle(scroller).getPropertyValue('--page-scroll-threshold')
  );
  const end = body.getBoundingClientRect().bottom
    - scroller.getBoundingClientRect().top
    - scroller.clientTop
    + scroller.scrollTop;

  scroller.toggleAttribute('data-page-scrollable', pageContentNeedsScroll(
    end, scroller.clientHeight, Number.isFinite(threshold) ? threshold : FALLBACK_THRESHOLD
  ));
}

/** One owner per page scrollport. Observe the viewport and its direct
 * content boxes, including header/cover changes that move a fixed-size
 * body. Schedule outside ResizeObserver delivery; changing the tail may
 * resize the growing body, but cannot change the intrinsic stop decision.
 */
export function usePageScrollClearance(ref: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    updatePageScrollClearance(scroller);
    if (typeof ResizeObserver === 'undefined') return;

    let frame: number | undefined;
    const schedule = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        updatePageScrollClearance(scroller);
      });
    };
    const resize = new ResizeObserver(schedule);
    const observeChildren = () => {
      resize.disconnect();
      resize.observe(scroller);
      for (const child of Array.from(scroller.children)) resize.observe(child);
      schedule();
    };
    const mutations = new MutationObserver(observeChildren);
    mutations.observe(scroller, { childList: true });
    observeChildren();

    return () => {
      resize.disconnect();
      mutations.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      scroller.removeAttribute('data-page-scrollable');
    };
  }, [ref]);
}
