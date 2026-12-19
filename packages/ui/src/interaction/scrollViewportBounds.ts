/** Shared scroll geometry. Layout declares interaction insets; native
 * scroll extent is independent. Nested ports never inherit an inset by accident. */
export interface ScrollViewportBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}
export function findVerticalScrollOwner(
  from: HTMLElement | null,
  requireOverflow = false
): HTMLElement | null {
  for (
    let node = from?.parentElement ?? null;
    node && node !== from?.ownerDocument.body;
    node = node.parentElement
  ) {
    const overflow =
      node.ownerDocument.defaultView?.getComputedStyle(node).overflowY;
    if (
      (overflow === 'auto' ||
        overflow === 'scroll' ||
        overflow === 'overlay') &&
      (!requireOverflow || node.scrollHeight > node.clientHeight)
    )
      return node;
  }
  return null;
}
function px(value: string | undefined): number {
  const n = Number.parseFloat(value ?? '');
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}
export function scrollViewportInsets(scroller: HTMLElement): {
  top: number;
  bottom: number;
} {
  if (!scroller.hasAttribute('data-scroll-viewport'))
    return { top: 0, bottom: 0 };
  const style = scroller.ownerDocument.defaultView?.getComputedStyle(scroller);
  return {
    top: px(style?.getPropertyValue('--scroll-viewport-top-inset')),
    bottom: px(style?.getPropertyValue('--scroll-viewport-bottom-inset')),
  };
}
export function physicalScrollBounds(
  scroller: HTMLElement
): ScrollViewportBounds {
  const rect = scroller.getBoundingClientRect();
  const left = rect.left + scroller.clientLeft,
    top = rect.top + scroller.clientTop;
  return {
    left,
    top,
    right: scroller.clientWidth > 0 ? left + scroller.clientWidth : rect.right,
    bottom:
      scroller.clientHeight > 0 ? top + scroller.clientHeight : rect.bottom,
  };
}
export function scrollViewportBounds(
  scroller: HTMLElement
): ScrollViewportBounds {
  const bounds = physicalScrollBounds(scroller);
  const inset = scrollViewportInsets(scroller);
  const height = Math.max(0, bounds.bottom - bounds.top);
  const scale =
    inset.top + inset.bottom > height ? height / (inset.top + inset.bottom) : 1;
  return {
    ...bounds,
    top: bounds.top + inset.top * scale,
    bottom: bounds.bottom - inset.bottom * scale,
  };
}

export function clipScrollBounds(bounds: ScrollViewportBounds, width: number, height: number): ScrollViewportBounds | null {
  const clipped = {left:Math.max(0,bounds.left),right:Math.min(width,bounds.right),
    top:Math.max(0,bounds.top),bottom:Math.min(height,bounds.bottom)};
  return clipped.right-clipped.left>2 && clipped.bottom-clipped.top>2 ? clipped : null;
}
export function visibleUsableScrollBounds(scroller: HTMLElement): ScrollViewportBounds | null {
  const win = scroller.ownerDocument.defaultView;
  return win ? clipScrollBounds(scrollViewportBounds(scroller),win.innerWidth,win.innerHeight) : null;
}
