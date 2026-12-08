import { describe, expect, it } from 'vitest';
import { observeInvocation } from './editorScrollTraceProbe';

describe('local scroll diagnostic invocation observer', () => {
  it('observes a shared inherited setter once per subscriber, preserves writes, and restores inheritance', () => {
    class Scroller {
      private top = 0;
      get scrollTop() { return this.top; }
      set scrollTop(value: number) { this.top = value; }
    }
    const page = new Scroller(), sibling = new Scroller();
    const first: unknown[] = [], second: unknown[] = [];
    const a = observeInvocation(page, 'scrollTop', args => first.push(args[0]))!;
    const b = observeInvocation(page, 'scrollTop', args => second.push(args[0]))!;
    try {
      page.scrollTop = 84;
      sibling.scrollTop = 21;
      expect(page.scrollTop).toBe(84);
      expect(first).toEqual([84]);
      expect(second).toEqual([84]);
      a();
      page.scrollTop = 5;
      expect(first).toEqual([84]);
      expect(second).toEqual([84, 5]);
      b();
      expect(Object.hasOwn(page, 'scrollTop')).toBe(false);
      page.scrollTop = 9;
      expect(page.scrollTop).toBe(9);
      expect(second).toEqual([84, 5]);
    } finally { a(); b(); }
  });
  it('preserves receiver, return value and thrown errors, even when an observer throws', () => {
    const object = {
      value: 1,
      call(n: number) { this.value += n; return this.value; },
      fail() { throw new Error('original'); },
    };
    const original = object.call;
    const a = observeInvocation(object, 'call', () => { throw new Error('diagnostic'); })!;
    const b = observeInvocation(object, 'fail', () => undefined)!;
    try {
      expect(object.call(4)).toBe(5);
      expect(object.fail).toThrow('original');
    } finally { a(); b(); }
    expect(object.call).toBe(original);
  });
  it('declines a non-configurable own property rather than changing its behaviour', () => {
    const target = {};
    Object.defineProperty(target, 'scrollTop', { value: 2 });
    expect(observeInvocation(target, 'scrollTop', () => undefined)).toBeNull();
  });
});
