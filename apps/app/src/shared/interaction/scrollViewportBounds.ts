/** Layout-owned occlusion, independent of scroll extent and gesture state.
 * Only opt-in scrollports consume the inset; nested scrollports must not
 * inherit an ancestor's fade merely because CSS custom properties inherit. */
export interface ScrollViewportBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export function scrollViewportBounds(scroller: HTMLElement): ScrollViewportBounds {
  const rect = scroller.getBoundingClientRect();
  const left = rect.left + scroller.clientLeft;
  const top = rect.top + scroller.clientTop;
  const right = scroller.clientWidth > 0 ? left + scroller.clientWidth : rect.right;
  const physicalBottom = scroller.clientHeight > 0 ? top + scroller.clientHeight : rect.bottom;
  const raw = scroller.hasAttribute('data-scroll-viewport')
    ? Number.parseFloat(scroller.ownerDocument.defaultView?.getComputedStyle(scroller)
        .getPropertyValue('--scroll-viewport-bottom-inset') ?? '')
    : 0;
  const inset = Number.isFinite(raw) ? Math.max(0, raw) : 0;
  return { left, right, top, bottom: Math.max(top, physicalBottom - inset) };
}
