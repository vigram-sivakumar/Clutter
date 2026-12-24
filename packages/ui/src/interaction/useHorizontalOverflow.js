import { useLayoutEffect, useState } from 'react';

/**
 * Whether an element's content is genuinely wider than the element (more than a rounded pixel, so a fractional track
 * is not an overflow). A table scrolls sideways only while this is true, and a window tab fades its title only while it is
 * clipped. A scroller with nothing to scroll still lets the platform flash its scrollbar when a trackpad touch begins over it.
 * `remeasureKey` is anything that changes the content without resizing the element (the title text, say).
 */
export function useHorizontalOverflow(ref, remeasureKey) {
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => setOverflows(element.scrollWidth - element.clientWidth > 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    Array.from(element.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [ref, remeasureKey]);
  return overflows;
}
