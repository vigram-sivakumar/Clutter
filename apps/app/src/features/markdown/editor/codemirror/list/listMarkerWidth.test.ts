// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { TaskCheckboxWidget } from '../task/TaskCheckboxWidget';

import {
  getFixedListMarkerWidthPx,
  getFixedMarkerWidthPx,
  getOrderedMarkerFootprintPx,
  getTaskMarkerFootprintPx,
  getTaskSeparatorWidthPx,
  refreshListMarkerWidthCache,
} from './listMarkerWidth';

function mountView(): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  return new EditorView({ state: EditorState.create({ doc: '' }), parent });
}

describe('listMarkerWidth', () => {
  afterEach(() => {
    refreshListMarkerWidthCache();
    vi.restoreAllMocks();
  });

  describe('getFixedMarkerWidthPx (task checkboxes, blockquote marker)', () => {
    it('falls back to 20px when --md-marker-width is unset (jsdom has no stylesheet)', () => {
      expect(getFixedMarkerWidthPx()).toBe(20);
    });

    it('caches the value across calls until an explicit refresh', () => {
      const spy = vi.spyOn(window, 'getComputedStyle');
      getFixedMarkerWidthPx();
      getFixedMarkerWidthPx();
      const callsBeforeRefresh = spy.mock.calls.length;

      refreshListMarkerWidthCache();
      getFixedMarkerWidthPx();

      expect(spy.mock.calls.length).toBeGreaterThan(callsBeforeRefresh);
    });
  });

  describe('getFixedListMarkerWidthPx (bullet/ordered markers only)', () => {
    it('derives the 28px footprint from the visual slot and block gap (jsdom has no stylesheet)', () => {
      expect(getFixedListMarkerWidthPx()).toBe(28);
    });

    it('tracks the same marker-width and gap tokens instead of an independent list width', () => {
      const root = document.documentElement;
      root.style.setProperty('--md-marker-width', '22px');
      root.style.setProperty('--md-marker-text-gap', '7px');
      try {
        refreshListMarkerWidthCache();
        expect(getFixedMarkerWidthPx()).toBe(22);
        expect(getFixedListMarkerWidthPx()).toBe(29);
      } finally {
        root.style.removeProperty('--md-marker-width');
        root.style.removeProperty('--md-marker-text-gap');
      }
    });
  });

  describe('deterministic marker footprints', () => {
    it('uses the fixed token floor without a DOM margin probe or forced layout', () => {
      const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
      const style = vi.spyOn(window, 'getComputedStyle');
      expect(getFixedListMarkerWidthPx()).toBe(28);
      expect(rect).not.toHaveBeenCalled();
      expect(style.mock.calls.every(([element]) => element === document.documentElement)).toBe(true);
    });

    it('uses the full task footprint before layout, without measuring the ordinary space', () => {
      const view = mountView();
      const measureText = vi.fn((text: string) => ({ width: text.length * 3.787109375 }));
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '', measureText,
      } as unknown as CanvasRenderingContext2D);
      const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
      const style = vi.spyOn(window, 'getComputedStyle');
      expect(getTaskMarkerFootprintPx(view, ' ')).toBe(28);
      expect(getTaskMarkerFootprintPx(view, ' ')).toBe(28);
      expect(measureText).not.toHaveBeenCalled();
      expect(rect).not.toHaveBeenCalled();
      expect(style.mock.calls.every(([element]) => element === document.documentElement)).toBe(true);
      view.destroy();
    });

    it('keeps widget compensation and additional source spaces consistent', () => {
      const view = mountView();
      const measureText = vi.fn((text: string) => ({ width: text.length * 5 }));
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '', measureText,
      } as unknown as CanvasRenderingContext2D);
      const unchecked = new TaskCheckboxWidget(false).toDOM(view);
      const checked = new TaskCheckboxWidget(true).toDOM(view);
      expect(unchecked.style.getPropertyValue('--task-marker-space-width')).toBe('5px');
      expect(checked.style.getPropertyValue('--task-marker-space-width')).toBe('5px');
      expect(unchecked.getAttribute('aria-checked')).toBe('false');
      expect(checked.getAttribute('aria-checked')).toBe('true');
      expect(getTaskMarkerFootprintPx(view, ' ')).toBe(28);
      expect(getTaskMarkerFootprintPx(view, '   ')).toBe(38);
      expect(getTaskMarkerFootprintPx(view, '')).toBe(23);
      expect(view.state.doc.toString()).toBe('');
      view.destroy();
    });

    it('handles a gap smaller than the actual space without a negative-margin probe', () => {
      const root = document.documentElement;
      root.style.setProperty('--md-marker-text-gap', '4px');
      const view = mountView();
      try {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
          font: '', measureText: (text: string) => ({ width: text.length * 5 }),
        } as unknown as CanvasRenderingContext2D);
        expect(getTaskMarkerFootprintPx(view, ' ')).toBe(24);
        expect(getTaskMarkerFootprintPx(view, '  ')).toBe(29);
      } finally {
        root.style.removeProperty('--md-marker-text-gap');
        view.destroy();
      }
    });
  });

  describe('getOrderedMarkerFootprintPx', () => {
    it('falls back to the fixed floor width when no canvas 2D context is available (e.g. an environment without the "canvas" package this repo\'s jsdom happens to have)', () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      refreshListMarkerWidthCache();

      const view = mountView();
      expect(getOrderedMarkerFootprintPx(view, '1. ')).toBe(getFixedListMarkerWidthPx());
      expect(getOrderedMarkerFootprintPx(view, '100. ')).toBe(getFixedListMarkerWidthPx());
    });

    /**
     * This repo's jsdom (29.1.1) resolves a *real* canvas 2D context —
     * the `canvas` npm package is present (a transitive dependency of the
     * PDF-rendering feature), so `measureText()` here is genuine glyph
     * metrics, not a stub. This is a real, if not byte-identical-to-Chromium,
     * confirmation that wider markers measure wider — the exact-pixel
     * match against the app's real rendered font was verified live in the
     * running app (see this module's own doc comment for those numbers).
     */
    it('with the real canvas context, a wider marker never measures narrower than a narrower one', () => {
      const view = mountView();

      // Digit counts chosen so all three real-measured widths clear the
      // 28px floor (this repo's jsdom canvas font measures '1. '/'10. '/
      // '100. ' at well under 28px, which would otherwise all floor to
      // the same value and make this invariant untestable here).
      const one = getOrderedMarkerFootprintPx(view, '1. ');
      const ten = getOrderedMarkerFootprintPx(view, '10000. ');
      const hundred = getOrderedMarkerFootprintPx(view, '1000000. ');

      expect(ten).toBeGreaterThanOrEqual(one);
      expect(hundred).toBeGreaterThan(ten);
    });

    /**
     * Reproduces `.cm-ordered-list-marker`'s own box model
     * (`min-width` floor, else measured content width without optical padding,
     * `box-sizing: border-box`) against a controllable fake canvas
     * context — this is the actual formula under test, independent of
     * jsdom's lack of real text-layout support. The real-font,
     * real-digit-width verification (confirming this formula matches
     * what the browser actually renders, including the "10." vs "99."
     * distinctness that ruled out a ch-based formula) was done live in
     * the running app — see this module's own doc comment.
     */
    it('uses max(floor, measured text width) without optical padding', () => {
      const measureText = vi.fn((text: string) => ({ width: text.length * 10 }));
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '',
        measureText,
      } as unknown as CanvasRenderingContext2D);
      refreshListMarkerWidthCache();

      const view = mountView();

      // The 28px floor is retained, but longer source marks grow without extra padding.
      expect(getOrderedMarkerFootprintPx(view, '1. ')).toBe(30);
      expect(getOrderedMarkerFootprintPx(view, '100. ')).toBe(50);
    });

    it('falls back to the floor when the measured text is narrower than the floor', () => {
      const measureText = vi.fn(() => ({ width: 1 }));
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '',
        measureText,
      } as unknown as CanvasRenderingContext2D);
      refreshListMarkerWidthCache();

      const view = mountView();

      expect(getOrderedMarkerFootprintPx(view, '1. ')).toBe(getFixedListMarkerWidthPx());
    });

    it('a wider marker (more digits) never computes a smaller footprint than a narrower one', () => {
      const measureText = vi.fn((text: string) => ({ width: text.length * 8.117 }));
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '',
        measureText,
      } as unknown as CanvasRenderingContext2D);
      refreshListMarkerWidthCache();

      const view = mountView();

      const one = getOrderedMarkerFootprintPx(view, '1. ');
      const ten = getOrderedMarkerFootprintPx(view, '10. ');
      const hundred = getOrderedMarkerFootprintPx(view, '100. ');

      expect(ten).toBeGreaterThanOrEqual(one);
      expect(hundred).toBeGreaterThan(ten);
    });

    it('does not probe a trailing margin or force layout for ordered markers', () => {
      const view = mountView();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
      const style = vi.spyOn(window, 'getComputedStyle');
      expect(getOrderedMarkerFootprintPx(view, '1. ')).toBe(getFixedListMarkerWidthPx());
      expect(rect).not.toHaveBeenCalled();
      expect(style.mock.calls.every(([element]) => element === document.documentElement)).toBe(true);
      view.destroy();
    });
  });

  describe('getTaskSeparatorWidthPx', () => {
    it('returns 0 for empty separator text without touching canvas at all', () => {
      const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
      expect(getTaskSeparatorWidthPx(mountView(), '')).toBe(0);
      expect(getContext).not.toHaveBeenCalled();
    });

    it('falls back to 0 when no canvas 2D context is available', () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      refreshListMarkerWidthCache();
      expect(getTaskSeparatorWidthPx(mountView(), ' ')).toBe(0);
    });

    /**
     * Regression test for the exact bug found live: the real,
     * unconcealed separator space after a task checkbox's own `]` is
     * measured the same way the ordered marker's own digits are —
     * `CanvasRenderingContext2D.measureText()` against the real font,
     * never a hardcoded constant.
     */
    it('measures the real separator text via canvas.measureText, not a hardcoded constant', () => {
      const measureText = vi.fn((text: string) => ({ width: text.length * 7 }));
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '',
        measureText,
      } as unknown as CanvasRenderingContext2D);
      refreshListMarkerWidthCache();

      const view = mountView();
      expect(getTaskSeparatorWidthPx(view, ' ')).toBe(7);
      expect(getTaskSeparatorWidthPx(view, '   ')).toBe(21);
      expect(measureText).toHaveBeenCalledWith(' ');
    });

    it('uses the same editor font for ordered marker and source separator measurements', () => {
      const view = mountView();
      const measureText = vi.fn(() => ({ width: 1 }));
      const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '',
        measureText,
      } as unknown as CanvasRenderingContext2D);
      refreshListMarkerWidthCache();

      getOrderedMarkerFootprintPx(view, '1. ');
      const contextObj = getContext.mock.results[0]!.value;
      const fontAfterOrdered = contextObj.font;

      getTaskSeparatorWidthPx(view, ' ');
      expect(contextObj.font).toBe(fontAfterOrdered);
    });

    it('does not reuse another editor instance\'s font', () => {
      const a = mountView();
      const b = mountView();
      a.contentDOM.style.font = '400 15px Arial';
      b.contentDOM.style.font = '400 19px Arial';
      const fonts: string[] = [];
      const ctx = {
        font: '',
        measureText() { fonts.push(this.font); return { width: 5 }; },
      };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
      getTaskSeparatorWidthPx(a, ' ');
      getTaskSeparatorWidthPx(b, ' ');
      expect(fonts[0]).toContain('15px');
      expect(fonts[1]).toContain('19px');
      a.destroy();
      b.destroy();
    });
  });
});
