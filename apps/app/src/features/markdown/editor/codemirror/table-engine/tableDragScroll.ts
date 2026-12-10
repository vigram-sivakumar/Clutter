export { edgeScroll, visibleScrollBounds, dragScrollTarget } from '../selectionDragScroll';

import { autoScrollSpeed } from '@shared/interaction';
import { findVerticalScrollAncestor, visibleScrollBounds } from '../selectionDragScroll';

/** The root page owns vertical scrolling; the table owns horizontal overflow. */
export function tableSelectionPage(widget: HTMLElement): HTMLElement | null {
  const editor = widget.closest<HTMLElement>('.cm-editor');
  return editor ? findVerticalScrollAncestor(editor) : null;
}

export function tablePageBounds(page: HTMLElement) {
  const win = page.ownerDocument.defaultView;
  if (!win) return null;
  const rect = page.getBoundingClientRect();
  return visibleScrollBounds({ left: rect.left + page.clientLeft, top: rect.top + page.clientTop },
    page.clientWidth, page.clientHeight, win.innerWidth, win.innerHeight);
}

/** Share the app-wide vertical speed policy. Stop at the last row instead
 * of continuing into unrelated document blocks. The caller owns the gesture. */
export function scrollTableSelectionPage(page: HTMLElement | null, table: HTMLElement, x: number, y: number): boolean {
  if (!page?.isConnected || !page.contains(table)) return false;
  const bounds = tablePageBounds(page);
  if (!bounds) return false;
  const delta = autoScrollSpeed({ x, y }, bounds);
  const rect = table.getBoundingClientRect();
  const amount = delta < 0 ? -Math.min(-delta, Math.max(0, bounds.top - rect.top)) :
    Math.min(delta, Math.max(0, rect.bottom - bounds.bottom));
  if (!amount) return false;
  const before = page.scrollTop;
  page.scrollTop = Math.max(0, Math.min(page.scrollHeight - page.clientHeight, before + amount));
  return page.scrollTop !== before;
}
