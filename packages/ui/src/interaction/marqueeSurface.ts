import { NESTED_INTERACTIVE_SELECTOR } from './buildActivationProps';
import { physicalScrollBounds, clipScrollBounds, type ScrollViewportBounds } from './scrollViewportBounds';

/** A press on any of these is never the start of a marquee: the actual interaction owner (an item, a control, a field, a handle),
 * never a layout wrapper merely because it contains controls. */
export const MARQUEE_INTERACTIVE_SELECTOR = [
  NESTED_INTERACTIVE_SELECTOR,
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="combobox"], [role="listbox"], [role="option"], [role="slider"], [role="spinbutton"]',
  '[data-no-marquee], [draggable="true"], [data-selection-id]',
].join(', ');

/** Empty page space: a non-interactive target inside the scroller's client area (a native scrollbar is outside it). */
export function isMarqueeBackground(scroller: HTMLElement, target: Element, x: number, y: number): boolean {
  if (!scroller.contains(target) || target.closest(MARQUEE_INTERACTIVE_SELECTOR)) return false;
  if (scroller.clientWidth > 0 && scroller.clientHeight > 0) {
    const rect = physicalScrollBounds(scroller);
    if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return false;
  }
  return true;
}

/** The rectangle is painted only over the scroller (never over the sidebar or other panes). */
export function marqueePaintBounds(scroller: HTMLElement): ScrollViewportBounds | null {
  const win = scroller.ownerDocument.defaultView;
  return win ? clipScrollBounds(physicalScrollBounds(scroller), win.innerWidth, win.innerHeight) : null;
}
