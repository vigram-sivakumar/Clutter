import { StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { findVerticalScrollAncestor } from './selectionDragScroll';
import { scrollViewportBounds } from '@shared/interaction';

export type RevealDirection = 'forward' | 'backward';
export interface RevealBounds { readonly start: number; readonly end: number }

/** Directional block entry is transient reveal intent, not selection state. */
export const blockEntryReveal = StateEffect.define<RevealDirection>();

export function nearestRevealDelta(viewport: RevealBounds, target: RevealBounds): number {
  if (target.start < viewport.start) return target.start - viewport.start;
  if (target.end > viewport.end) return target.end - viewport.end;
  return 0;
}

/** Reserve the root caret clearance in the actual scrollport, not the
 * nested editor's height. Reduce it only to accommodate the caret. */
export function usableRevealBounds(viewport: RevealBounds, margin: number, caretSize: number): RevealBounds {
  const height = viewport.end - viewport.start;
  const clearance = Math.max(0, Math.min(margin, (height - Math.min(height, Math.max(1, caretSize))) / 2));
  return { start: viewport.start + clearance, end: viewport.end - clearance };
}

/** Fitting block: reveal the far edge. Oversized block: reveal the entering
 * edge. Never center. In an unusually tall row, keep the actual caret visible
 * with the smallest correction to the directional result. */
export function directionalRevealDelta(viewport: RevealBounds, block: RevealBounds,
  caret: RevealBounds, direction: RevealDirection): number {
  const fits = block.end - block.start <= viewport.end - viewport.start;
  let delta = 0;
  if (fits) {
    if (block.start < viewport.start || block.end > viewport.end) {
      delta = direction === 'forward' ? block.end - viewport.end : block.start - viewport.start;
    }
  } else {
    delta = direction === 'forward' ? block.start - viewport.start : block.end - viewport.end;
  }
  return delta + nearestRevealDelta(viewport, { start: caret.start - delta, end: caret.end - delta });
}

/** Fitting selections reveal the nearest edge. For a cell larger than
 * its viewport, any intersection is already a useful visible endpoint. */
export function selectedCellRevealDelta(viewport: RevealBounds, target: RevealBounds): number {
  if (target.end - target.start > viewport.end - viewport.start) {
    if (target.start >= viewport.end) return target.start - viewport.start;
    if (target.end <= viewport.start) return target.end - viewport.end;
    return 0;
  }
  return nearestRevealDelta(viewport, target);
}

/** Explicit keyboard selection reveal. The selected DOM cell, not a
 * hidden root caret or native focus scroll, supplies geometry. */
export function revealSelectedCell(root: EditorView, host: HTMLElement, isCurrent: () => boolean, key: object): void {
  const current = () => isCurrent() && host.isConnected && root.dom.contains(host) && root.root.activeElement === host;
  root.requestMeasure({
    key,
    read() {
      if (!current()) return null;
      const page = findVerticalScrollAncestor(root.dom);
      const port = host.closest<HTMLElement>('.cm-table-scroll');
      const rect = (host.closest('td, th') ?? host).getBoundingClientRect();
      const targetY = vertical(rect);
      const targetX = { start: rect.left, end: rect.right };
      const y = page ? vertical(scrollViewportBounds(page)) : null;
      const x = port ? clientBounds(port, 'x') : null;
      return {
        page, port,
        top: page && y && valid(y) && valid(targetY)
          ? Math.max(0, Math.min(page.scrollHeight - page.clientHeight, page.scrollTop + selectedCellRevealDelta(y, targetY))) : null,
        left: port && x && valid(x) && valid(targetX)
          ? Math.max(0, Math.min(port.scrollWidth - port.clientWidth, port.scrollLeft + selectedCellRevealDelta(x, targetX))) : null,
      };
    },
    write(plan) {
      if (!plan || !current()) return;
      if (plan.page && plan.top !== null && plan.page === findVerticalScrollAncestor(root.dom) &&
          Math.abs(plan.page.scrollTop - plan.top) > 0.5) plan.page.scrollTop = plan.top;
      if (plan.port && plan.left !== null && plan.port.contains(host) &&
          Math.abs(plan.port.scrollLeft - plan.left) > 0.5) plan.port.scrollLeft = plan.left;
    },
  });
}

function vertical(rect: { top: number; bottom: number }): RevealBounds {
  return { start: rect.top, end: rect.bottom };
}
function valid(bounds: RevealBounds): boolean {
  return Number.isFinite(bounds.start) && Number.isFinite(bounds.end) && bounds.end > bounds.start;
}
function clientBounds(el: HTMLElement, axis: 'x' | 'y'): RevealBounds {
  const rect = el.getBoundingClientRect();
  const start = axis === 'y' ? rect.top + el.clientTop : rect.left + el.clientLeft;
  return { start, end: start + (axis === 'y' ? el.clientHeight : el.clientWidth) };
}

/**
 * Use the root's existing clearance and vertical scroll owner for a transient
 * child's caret. CM6's public scroll handler consumes its scroll request and
 * measures through requestMeasure: no timer, scroll listener, correction pass,
 * or root-selection mutation. Pointer and isolated editors remain native.
 * The block target is the mounted projection, not replaced Markdown geometry.
 */
export function nestedCaretReveal(root: EditorView, blockElement: () => HTMLElement | null) {
  let intent: { direction?: RevealDirection } | null = null;
  let revision = 0;
  const measureKey = {};
  return [
    EditorView.updateListener.of(update => {
      for (const tr of update.transactions) {
        if (tr.docChanged || tr.selection || tr.scrollIntoView) {
          revision++;
          intent = null;
        }
        if (tr.scrollIntoView && !tr.isUserEvent('select.pointer')) {
          let direction: RevealDirection | undefined;
          for (const effect of tr.effects) if (effect.is(blockEntryReveal)) direction = effect.value;
          intent = { direction };
        }
      }
    }),
    EditorView.scrollHandler.of((view, range) => {
      if (!intent) return false;
      const request = intent;
      intent = null;
      const page = findVerticalScrollAncestor(root.dom);
      if (!page || page.clientHeight <= 0) return false;
      if (root.root.activeElement !== view.contentDOM || !root.dom.contains(view.dom)) return true;
      const generation = revision;
      const state = view.state;
      const current = () => generation === revision && view.state.doc === state.doc &&
        view.state.selection.eq(state.selection) && root.root.activeElement === view.contentDOM &&
        root.dom.contains(view.dom) && page.contains(root.dom);
      view.requestMeasure({
        key: measureKey,
        read() {
          if (!current() || findVerticalScrollAncestor(root.dom) !== page) return null;
          const viewport = clientBounds(page, 'y');
          if (!valid(viewport)) return null;
          // Read layout only in the measurement phase, not the scroll callback.
          const coords = view.coordsAtPos(range.head, range.assoc < 0 ? -1 : 1);
          let caret: RevealBounds;
          if (coords) {
            caret = vertical(coords);
          } else {
            const line = view.lineBlockAt(range.head);
            caret = { start: view.documentTop + line.top, end: view.documentTop + line.bottom };
          }
          if (!valid(caret)) return null;
          const margin = root.state.facet(EditorView.cursorScrollMargin);
          const safe = usableRevealBounds(viewport, margin.y, caret.end - caret.start);
          const element = request.direction ? blockElement() : null;
          const block = element?.isConnected && root.dom.contains(element)
            ? vertical(element.getBoundingClientRect()) : null;
          const delta = request.direction && block && valid(block)
            ? directionalRevealDelta(safe, block, caret, request.direction)
            : nearestRevealDelta(safe, caret);
          const top = Math.max(0, Math.min(page.scrollHeight - page.clientHeight, page.scrollTop + delta));
          // The existing table scrollport reveals only the actual caret,
          // never tries to fit the full grid horizontally.
          const port = view.dom.closest<HTMLElement>('.cm-table-scroll');
          let left: number | null = null;
          if (coords && port && port.scrollWidth > port.clientWidth) {
            const horizontal = clientBounds(port, 'x');
            if (valid(horizontal)) {
              const target = { start: coords.left, end: Math.max(coords.left + 1, coords.right) };
              const safeX = usableRevealBounds(horizontal, margin.x, target.end - target.start);
              left = port.scrollLeft + nearestRevealDelta(safeX, target);
            }
          }
          return { top, port, left };
        },
        write(plan) {
          if (!plan || !current()) return;
          if (Math.abs(page.scrollTop - plan.top) > 0.5) page.scrollTop = plan.top;
          if (plan.port && plan.left !== null && plan.port.contains(view.dom) &&
              Math.abs(plan.port.scrollLeft - plan.left) > 0.5) plan.port.scrollLeft = plan.left;
        },
      });
      return true;
    }),
  ];
}
