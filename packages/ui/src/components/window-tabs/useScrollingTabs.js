import { useEffect, useLayoutEffect, useState } from 'react';
import { useHorizontalOverflow } from '../../interaction/useHorizontalOverflow.js';

/**
 * The scrolling strip: tabs keep their usual widths (they shrink to their minimum first, then the strip scrolls sideways, with no
 * scrollbar and no snapping). The strip fades out at an edge that has more tabs beyond it, so a tab cut off there reads as
 * "more this way" and not as a mistake.
 *
 * Returns `{ scrolling, start, end }`: whether the strip overflows, and whether there is more to the start / end side. A plain mouse
 * wheel over the strip scrolls it sideways (a trackpad swipe already does), and the active tab is brought into view when it
 * changes. `listRef` is the tablist, its children the tabs in order.
 */
export function useScrollingTabs(listRef, activeIndex, enabled, remeasureKey) {
  const overflowing = useHorizontalOverflow(listRef, remeasureKey);
  const scrolling = enabled && overflowing;
  const [edges, setEdges] = useState({ start: false, end: false });

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!scrolling || !list) {
      setEdges(current => (current.start || current.end ? { start: false, end: false } : current));
      return undefined;
    }
    const measure = () => {
      const start = list.scrollLeft > 1;
      const end = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setEdges(current => (current.start === start && current.end === end ? current : { start, end }));
    };
    measure();
    list.addEventListener('scroll', measure, { passive: true });
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(list);
    }
    return () => {
      list.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [listRef, scrolling, remeasureKey]);

  // A mouse wheel scrolls up and down; over the strip it scrolls sideways. Not passive, so the page does not also scroll.
  useEffect(() => {
    const list = listRef.current;
    if (!scrolling || !list) return undefined;
    const onWheel = event => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      list.scrollLeft += event.deltaY;
    };
    list.addEventListener('wheel', onWheel, { passive: false });
    return () => list.removeEventListener('wheel', onWheel);
  }, [listRef, scrolling]);

  // The active tab is always brought into view, scrolling only as far as it takes.
  useEffect(() => {
    const tab = listRef.current?.children[activeIndex];
    if (scrolling && tab) tab.scrollIntoView?.({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  }, [listRef, scrolling, activeIndex]);

  return { scrolling, ...edges };
}
