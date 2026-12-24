import { useLayoutEffect, useState } from 'react';

/** The room the overflow button takes before it has been drawn: its 28px and the strip's 4px gap. */
const OVERFLOW_ALLOWANCE = 32;

const sameSet = (a, b) => a.size === b.size && [...a].every(value => b.has(value));

/**
 * Which tabs do not fit in the strip. A tab is judged at its minimum width (the strip shrinks tabs to it before anything
 * is hidden), whole tabs only: a tab is shown completely or not at all. Tabs are kept in order from the first, except that the
 * active tab always stays, so what you are looking at is never the thing that is hidden. The decision uses the strip's own
 * width and the tabs' minimums, never what is currently shown, so hiding a tab cannot change the next answer.
 *
 * `listRef` is the tablist; its children are the tabs in `values` order. Returns the set of hidden values. `enabled` false (the
 * strip scrolls instead) hides nothing.
 */
export function useFittingTabs(listRef, values, activeValue, enabled = true) {
  const [hidden, setHidden] = useState(() => new Set());
  const key = values.join('\u0000');
  useLayoutEffect(() => {
    const list = listRef.current;
    const strip = list?.parentElement;
    if (!enabled || !list || !strip) {
      setHidden(current => (current.size ? new Set() : current));
      return undefined;
    }
    const measure = () => {
      const tabs = Array.from(list.children);
      if (tabs.length !== values.length) return;
      const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
      // A tab's minimum is what its panes need: the minimum widths of its Entries added up.
      const minimums = tabs.map(tab => Array.from(tab.children).reduce((sum, pane) => sum + (parseFloat(getComputedStyle(pane).minWidth) || 0), 0));
      const actions = strip.querySelector(':scope > .window-tabs__actions');
      const stripGap = parseFloat(getComputedStyle(strip).columnGap) || 0;
      // Room for the tabs: the strip, less the actions (and the gap before them). The list's own padding is cancelled by its
      // negative margin, so it takes no room.
      const room = strip.clientWidth - (actions ? actions.offsetWidth + stripGap : 0);
      const needed = minimums.reduce((sum, min, index) => sum + min + (index ? gap : 0), 0);
      const next = new Set();
      if (needed > room) {
        // The overflow button then takes its room too; the active tab is reserved first.
        const active = values.indexOf(activeValue);
        let budget = room - OVERFLOW_ALLOWANCE - (active >= 0 ? minimums[active] : 0);
        let open = true;
        values.forEach((value, index) => {
          if (index === active) return;
          const cost = minimums[index] + gap;
          if (open && cost <= budget) budget -= cost;
          else { open = false; next.add(value); }
        });
      }
      setHidden(current => (sameSet(current, next) ? current : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
    // `values` is read through `key`, so a new array with the same contents does not re-measure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listRef, key, activeValue, enabled]);
  return hidden;
}
