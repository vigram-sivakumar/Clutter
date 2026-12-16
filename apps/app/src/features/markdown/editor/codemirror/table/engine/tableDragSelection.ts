import { createDragFrameLoop, createDragScrollIntent, NOMINAL_FRAME_MS } from '@shared/interaction';
import { dragScrollTarget, edgeScroll, visibleScrollBounds, tableSelectionPage, tablePageBounds, scrollTableSelectionPage } from './tableDragScroll';
import type { CellAddress } from './tableCellTransaction';
import { suppressTableQuickAdd } from '../integration/tableControlTargets';

const sameCell = (a: CellAddress, b: CellAddress) => a.row === b.row && a.col === b.col;

/** A transient pointer gesture, not a second selection owner. The controller
 * owns the range; this helper only hit-tests and delivers anchor/head pairs.
 * Do not capture the pointer while native cell text selection owns it.
 */
export class TableDragSelection {
  private gesture: { widget: HTMLElement; abort: AbortController } | null = null;
  private suppressClickWidget: HTMLElement | null = null;

  constructor(
    private readonly onRange: (widget: HTMLElement, anchor: CellAddress, head: CellAddress) => boolean,
    private readonly onFinish: (widget: HTMLElement) => void,
  ) {}

  get inProgress(): boolean { return this.gesture !== null; }

  cancel(widget?: HTMLElement): void {
    if (!widget || this.gesture?.widget === widget) {
      this.gesture?.abort.abort();
      this.gesture = null;
    }
    if (!widget || this.suppressClickWidget === widget) this.suppressClickWidget = null;
  }

  consumeClick(widget: HTMLElement, event: MouseEvent): void {
    if (this.suppressClickWidget !== widget) return;
    this.suppressClickWidget = null;
    event.preventDefault();
    event.stopPropagation();
  }

  begin(event: PointerEvent, widget: HTMLElement, host: HTMLElement, anchor: CellAddress): void {
    this.cancel();
    if (event.button !== 0 || !event.isPrimary || event.shiftKey || event.pointerType === 'touch') return;
    const doc = widget.ownerDocument;
    const win = doc.defaultView;
    const scrollport = widget.querySelector<HTMLElement>('.cm-table-scroll');
    const page = tableSelectionPage(widget);
    const table = widget.querySelector('table');
    if (!win || !scrollport) return;
    const abort = new AbortController();
    this.gesture = { widget, abort };
    const pointer = event.pointerId;
    const originX = event.clientX, originY = event.clientY;
    let x = originX, y = originY;
    const scrollIntent = createDragScrollIntent({x,y});
    let head = anchor;
    let moved = false;
    const listenerOptions = { capture: true, signal: abort.signal };

    const hit = (cx: number, cy: number) => {
      const element = doc.elementFromPoint(cx, cy);
      // The padded area of a cell is part of its hit target too.
      const target = element?.closest<HTMLElement>('[data-cell]') ??
        element?.closest('td, th')?.querySelector<HTMLElement>(':scope > [data-cell]');
      if (!target || target.closest('[data-table-engine-cells="true"]') !== widget) return;
      const [row, col] = target.dataset.cell!.split(',').map(Number);
      if (!Number.isInteger(row) || !Number.isInteger(col)) return;
      const next = { row: row!, col: col! };
      if (sameCell(next, head)) return;
      // Once we leave the anchor, selection belongs to the table. Remove
      // the native text range before the nested editor is unmounted.
      if (!moved) {
        const selection = doc.getSelection();
        if (selection?.anchorNode && host.contains(selection.anchorNode)) selection.removeAllRanges();
      }
      // Transfer capture to the stable widget before the active cell's
      // nested editor is destroyed. Hit testing remains coordinate-based.
      if (!moved) {
        try { widget.setPointerCapture?.(pointer); } catch { /* synthetic or ended pointer */ }
      }
      if (!this.onRange(widget, anchor, next)) return;
      head = next;
      if (!moved) {
        const wrapper = widget.querySelector<HTMLElement>(':scope > .cm-table-wrapper');
        if (wrapper) abort.signal.addEventListener('abort', suppressTableQuickAdd(wrapper), { once: true });
      }
      moved = true;
      this.suppressClickWidget = widget;
    };

    const bounds = () => visibleScrollBounds(scrollport.getBoundingClientRect(),
      scrollport.clientWidth, scrollport.clientHeight, win.innerWidth, win.innerHeight);

    const loop = createDragFrameLoop(win, elapsed => {
      if (abort.signal.aborted) return false;
      if (!widget.isConnected) { this.cancel(widget); return false; }
      const dragged = Math.hypot(x - originX, y - originY) >= 5;
      const pageBounds = page && tablePageBounds(page);
      const vertical = !!(table && pageBounds && (moved || (dragged && (y <= pageBounds.top || y >= pageBounds.bottom))) &&
        scrollTableSelectionPage(page, table, x, y, elapsed, scrollIntent));
      const visible = bounds();
      if (visible) {
        const dx = edgeScroll(x, visible.left, visible.right, 48, 28);
        // Permit a wide anchor cell to scroll before the first crossing,
        // but never scroll merely because of a stationary click at an edge.
        const outside = x <= visible.left || x >= visible.right;
        const before = scrollport.scrollLeft;
        if (scrollIntent.allows('x',dx) && (moved || (dragged && outside))) scrollport.scrollLeft += dx * elapsed / NOMINAL_FRAME_MS;
        if (vertical || scrollport.scrollLeft !== before) {
          const updated = bounds();
          const pageVisible = page && tablePageBounds(page);
          const clipped = updated && pageVisible ? {
            left: Math.max(updated.left, pageVisible.left), right: Math.min(updated.right, pageVisible.right),
            top: Math.max(updated.top, pageVisible.top), bottom: Math.min(updated.bottom, pageVisible.bottom),
          } : updated;
          if (clipped && clipped.right - clipped.left > 2 && clipped.bottom - clipped.top > 2) {
            const target = dragScrollTarget(x, y, clipped);
            hit(target.x, target.y);
          }
        }
      }
      return !abort.signal.aborted;
    });
    loop.start();
    abort.signal.addEventListener('abort', () => {
      loop.stop();
      try {
        if (widget.hasPointerCapture?.(pointer)) widget.releasePointerCapture(pointer);
      } catch { /* pointer has already ended */ }
    }, { once: true });

    const finish = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return;
      abort.abort();
      if (this.gesture?.abort !== abort) return;
      this.gesture = null;
      if (next.type === 'pointercancel') this.suppressClickWidget = null;
      if (moved && widget.isConnected) this.onFinish(widget);
    };
    doc.addEventListener('pointermove', next => {
      if (next.pointerId !== pointer) return;
      if (!(next.buttons & 1)) { finish(next); return; }
      x = next.clientX; y = next.clientY;
      scrollIntent.move({x,y});
      hit(x, y);
      if (moved) { next.preventDefault(); next.stopPropagation(); }
    }, listenerOptions);
    // Native text selection stays intact inside the initial cell; prevent
    // compatibility mousemove from restarting it after a range is active.
    doc.addEventListener('mousemove', next => {
      if (moved) { next.preventDefault(); next.stopPropagation(); }
    }, listenerOptions);
    host.addEventListener('dragstart', next => next.preventDefault(), listenerOptions);
    doc.addEventListener('pointerup', finish, listenerOptions);
    doc.addEventListener('pointercancel', finish, listenerOptions);
    doc.addEventListener('keydown', next => {
      if (next.key !== 'Escape' || !moved || this.gesture?.abort !== abort) return;
      next.preventDefault(); next.stopPropagation();
      this.cancel(widget);
      if (widget.isConnected) this.onFinish(widget);
    }, listenerOptions);
    win.addEventListener('blur', () => {
      if (this.gesture?.abort !== abort) return;
      this.cancel(widget);
      if (moved && widget.isConnected) this.onFinish(widget);
    }, { signal: abort.signal });
  }
}
