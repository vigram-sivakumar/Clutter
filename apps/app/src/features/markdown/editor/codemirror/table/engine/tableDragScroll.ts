export { edgeScroll, visibleScrollBounds, dragScrollTarget } from '../../selectionDragScroll';

import { advanceVerticalDragScroll, visibleUsableScrollBounds, NOMINAL_FRAME_MS, type DragScrollIntent } from '@shared/interaction';
import { findVerticalScrollAncestor } from '../../selectionDragScroll';

/** The root page owns vertical scrolling; the table owns horizontal overflow. */
export function tableSelectionPage(widget: HTMLElement): HTMLElement | null {
  const editor = widget.closest<HTMLElement>('.cm-editor');
  return editor ? findVerticalScrollAncestor(editor) : null;
}

export function tablePageBounds(page: HTMLElement) {
  return visibleUsableScrollBounds(page);
}

/** Share the app-wide vertical speed policy. Stop at the last row instead
 * of continuing into unrelated document blocks. The caller owns the gesture. */
export function scrollTableSelectionPage(page: HTMLElement | null, table: HTMLElement, x: number, y: number, elapsedMs = NOMINAL_FRAME_MS, intent?: DragScrollIntent): boolean {
  if (!page?.isConnected || !page.contains(table)) return false;
  const bounds = tablePageBounds(page);
  return !!bounds && advanceVerticalDragScroll(page, {x,y}, bounds, elapsedMs, table.getBoundingClientRect(), intent);
}
