import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { usePointerDrag } from './usePointerDrag';

/** How long the dragged row takes to settle into its slot (or back, when cancelled), in milliseconds. */
const SETTLE_MS = 120;

export interface SortableDragOptions {
  /** The element holding the rows. Its `[data-sortable-id]` descendants, in DOM order, are the rows that can move. */
  readonly containerRef: RefObject<HTMLElement | null>;
  /** A drag was released on a new slot: the row at index `from` among the movable rows now belongs at index `to`. */
  readonly onMove: (from: number, to: number, id: string) => void;
}

/** What a row spreads onto its element: its identity, its live shift and the press that starts a drag. */
export interface SortableRowProps {
  readonly 'data-sortable-id': string;
  readonly 'data-sortable-active'?: 'true';
  readonly style?: CSSProperties;
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
}

interface Layout {
  readonly id: string;
  readonly ids: readonly string[];
  /** Where each movable row sits before the drag, and how tall it is (`offsetTop` / `offsetHeight`, so scrolling the container does not matter). */
  readonly tops: readonly number[];
  readonly heights: readonly number[];
  readonly from: number;
  readonly startY: number;
  readonly element: HTMLElement;
  target: number;
}

/**
 * A reusable vertical drag-to-sort. As the pointer moves, the dragged row follows it and the other rows slide out of its
 * way, so the order is rearranged live; on release the row settles into its slot and `onMove` is told the move. It
 * only draws the rearrangement: the caller owns the order and re-renders with it.
 *
 * Built on `usePointerDrag` for everything about the gesture itself (threshold, capture, Escape and blur cancelling, the
 * selection guard, and swallowing the click that ends a drag). It adds no ghost and no drop line: the rows themselves
 * are the feedback.
 *
 * The rows are the container's `[data-sortable-id]` elements; a row that must stay where it is simply omits
 * `rowProps`. Each row spreads `rowProps(id)`, and the stylesheet supplies the look (`useSortableDrag.css`). Moves
 * assume rows of one height in one column.
 */
export function useSortableDrag({ containerRef, onMove }: SortableDragOptions) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [shifts, setShifts] = useState<Readonly<Record<string, number>>>({});
  const layout = useRef<Layout | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  // The dragged row follows the pointer; the others are moved aside by state, only when the slot it would take changes.
  const place = (current: Layout, pointerY: number) => {
    const { tops, heights, from } = current;
    const height = heights[from]!;
    const dy = Math.min(Math.max(pointerY - current.startY, tops[0]! - tops[from]!), tops[tops.length - 1]! - tops[from]!);
    current.element.style.transform = `translateY(${dy}px)`;
    const center = tops[from]! + dy + height / 2;
    let target = 0;
    tops.forEach((top, index) => {
      if (Math.abs(top + height / 2 - center) < Math.abs(tops[target]! + height / 2 - center)) target = index;
    });
    if (target === current.target) return;
    current.target = target;
    const next: Record<string, number> = {};
    current.ids.forEach((id, index) => {
      if (index === from) return;
      const moved = from < target && index > from && index <= target ? index - 1 : from > target && index >= target && index < from ? index + 1 : index;
      if (moved !== index) next[id] = tops[moved]! - tops[index]!;
    });
    setShifts(next);
  };

  const finish = (current: Layout, commit: boolean) => {
    clearTimer();
    const container = containerRef.current;
    // The order changes and every shift clears in one commit, so no row may animate between those two states.
    container?.setAttribute('data-sortable-commit', '');
    current.element.style.transition = '';
    current.element.style.transform = '';
    layout.current = null;
    if (commit && current.target !== current.from) onMoveRef.current(current.from, current.target, current.id);
    setActiveId(null);
    setShifts({});
    requestAnimationFrame(() => requestAnimationFrame(() => container?.removeAttribute('data-sortable-commit')));
  };

  const settle = (current: Layout, commit: boolean) => {
    const slot = commit ? current.target : current.from;
    current.element.style.transition = `transform ${SETTLE_MS}ms ease`;
    current.element.style.transform = `translateY(${current.tops[slot]! - current.tops[current.from]!}px)`;
    if (!commit) setShifts({});
    clearTimer();
    timer.current = setTimeout(() => finish(current, commit), SETTLE_MS + 10);
  };

  const { drag, press } = usePointerDrag<{ id: string }>({
    onRelease: () => {
      if (layout.current) settle(layout.current, true);
    },
    onCancel: () => {
      if (layout.current) settle(layout.current, false);
    },
  });

  // A drag has begun (the pointer passed the threshold): measure the rows, then follow the pointer.
  useEffect(() => {
    if (!drag) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;
    clearTimer();
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-sortable-id]'));
    const from = rows.findIndex((row) => row.dataset.sortableId === drag.payload.id);
    if (from === -1) return undefined;
    const current: Layout = {
      id: drag.payload.id, ids: rows.map((row) => row.dataset.sortableId!), tops: rows.map((row) => row.offsetTop),
      heights: rows.map((row) => row.offsetHeight), from, startY: drag.session.press.y, element: rows[from]!, target: from,
    };
    layout.current = current;
    setActiveId(current.id);
    place(current, drag.session.pointer.y);
    return drag.session.subscribe(() => place(current, drag.session.pointer.y));
    // `place` only reads refs and sets state; the drag is what restarts this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag]);

  // Unmounting mid-drag leaves no timer behind.
  useEffect(() => clearTimer, []);

  const rowProps = useCallback(
    (id: string): SortableRowProps => ({
      'data-sortable-id': id,
      ...(activeId === id ? { 'data-sortable-active': 'true' as const } : {}),
      ...(shifts[id] ? { style: { transform: `translateY(${shifts[id]}px)` } } : {}),
      onPointerDown: (event) => press(event, { id }),
    }),
    [activeId, shifts, press]
  );

  return { activeId, rowProps };
}
