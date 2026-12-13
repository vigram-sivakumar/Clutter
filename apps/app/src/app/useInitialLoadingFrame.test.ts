// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInitialLoadingFrame } from './useInitialLoadingFrame';

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('initial loading presentation', () => {
  it('holds a fast startup, fades, and does not delay subsequent switches', () => {
    const { result, rerender } = renderHook(({ opening, ready, interrupted }) =>
      useInitialLoadingFrame(opening, ready, interrupted),
      { initialProps: { opening: true, ready: false, interrupted: false } });
    tick(100);
    rerender({ opening: false, ready: true, interrupted: false });
    tick(1399);
    expect(result.current).toBe('holding');
    tick(1);
    expect(result.current).toBe('fading');
    tick(150);
    expect(result.current).toBe('done');
    rerender({ opening: true, ready: false, interrupted: false });
    expect(result.current).toBe('done');
  });

  it('finishes a slow startup at the next centre boundary rather than interrupting the motion', () => {
    const { result, rerender } = renderHook(({ opening, ready }) =>
      useInitialLoadingFrame(opening, ready, false),
      { initialProps: { opening: true, ready: false } });
    tick(2100);
    expect(result.current).toBe('holding');
    rerender({ opening: false, ready: true });
    tick(899);
    expect(result.current).toBe('holding');
    tick(1);
    expect(result.current).toBe('fading');
    tick(150);
    expect(result.current).toBe('done');
  });

  it('does not wait for a motion cycle or fade with reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    const { result, rerender } = renderHook(({ opening, ready }) =>
      useInitialLoadingFrame(opening, ready, false),
      { initialProps: { opening: true, ready: false } });
    tick(2100);
    rerender({ opening: false, ready: true });
    tick(0);
    expect(result.current).toBe('done');
  });

  it('does not finish while loading and exits immediately on interruption', () => {
    const { result, rerender } = renderHook(({ interrupted }) =>
      useInitialLoadingFrame(true, false, interrupted),
      { initialProps: { interrupted: false } });
    tick(2000);
    expect(result.current).toBe('holding');
    rerender({ interrupted: true });
    expect(result.current).toBe('done');
  });
});
