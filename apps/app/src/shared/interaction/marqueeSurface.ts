import { NESTED_INTERACTIVE_SELECTOR } from './buildActivationProps';
import { physicalScrollBounds, clipScrollBounds, type ScrollViewportBounds } from './scrollViewportBounds';

/** Exclude the actual interaction owner, never a layout wrapper merely
 * because it contains controls. Editor lines and collection items retain
 * their own additional domain-specific ownership rules. */
export const MARQUEE_INTERACTIVE_SELECTOR = [
  NESTED_INTERACTIVE_SELECTOR,
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="combobox"], [role="listbox"], [role="option"], [role="slider"], [role="spinbutton"]',
  '[data-no-marquee], [draggable="true"], [data-selection-id]',
  '.page-cover__image, .page__cover[data-repositioning]',
].join(', ');

export function isPageMarqueeBackground(page: HTMLElement, target: Element, x: number, y: number): boolean {
  if (!page.contains(target) || target.closest(MARQUEE_INTERACTIVE_SELECTOR)) return false;
  // Client geometry excludes native scrollbars. A zero-layout fixture
  // (or a not-yet-measured surface) cannot establish a scrollbar hit.
  if (page.clientWidth > 0 && page.clientHeight > 0) {
    const rect = physicalScrollBounds(page);
    if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return false;
  }
  return true;
}

/** Visual paint is clipped to the physical document, including the top
 * bar and fade. This is deliberately NOT the usable auto-scroll viewport.
 * Side covers, sidebar and other pages are outside the document shell. */
export function marqueePaintBounds(origin: HTMLElement, scrollport: HTMLElement | null): ScrollViewportBounds | null {
  const shell = origin.closest<HTMLElement>('.page__document');
  const surface = shell ?? scrollport;
  if (!surface) return null;
  const win = surface.ownerDocument.defaultView;
  return win ? clipScrollBounds(physicalScrollBounds(surface), win.innerWidth, win.innerHeight) : null;
}
