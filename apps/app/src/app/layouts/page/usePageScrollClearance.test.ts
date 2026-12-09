// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { pageContentNeedsScroll, updatePageScrollClearance } from './usePageScrollClearance';

describe('shared page scroll stop', () => {
  it('activates only when content crosses the bottom 112px', () => {
    expect(pageContentNeedsScroll(400, 600, 112)).toBe(false);
    expect(pageContentNeedsScroll(488, 600, 112)).toBe(false);
    expect(pageContentNeedsScroll(489, 600, 112)).toBe(true);
    expect(pageContentNeedsScroll(700, 600, 112)).toBe(true);
  });

  it('ignores subpixel rounding at the fitted boundary', () => {
    expect(pageContentNeedsScroll(488.2, 600, 112)).toBe(false);
  });

  it('measures content independently of scrolling and tail, and clears on shrink', () => {
    const scroller = document.createElement('div');
    const body = document.createElement('main');
    body.className = 'page__body';
    scroller.append(body);
    scroller.style.setProperty('--page-scroll-threshold', '112px');
    document.body.append(scroller);
    try {
      Object.defineProperty(scroller, 'clientHeight', { value: 600 });
      Object.defineProperty(scroller, 'scrollHeight', { value: 1200 });
      let end = 550;
      scroller.getBoundingClientRect = () => new DOMRect(0, 100, 400, 600);
      body.getBoundingClientRect = () => new DOMRect(0, 100 - scroller.scrollTop, 400, end);

      updatePageScrollClearance(scroller);
      expect(scroller.hasAttribute('data-page-scrollable')).toBe(true);
      scroller.scrollTop = 180;
      updatePageScrollClearance(scroller);
      expect(scroller.hasAttribute('data-page-scrollable')).toBe(true);

      end = 480;
      updatePageScrollClearance(scroller);
      expect(scroller.hasAttribute('data-page-scrollable')).toBe(false);
    } finally {
      scroller.remove();
    }
  });
});
