// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInitialLoadingFrame } from './useInitialLoadingFrame';

const paint = vi.hoisted(() => ({ pending: null as (() => void) | null }));
vi.mock('./scheduleAfterFirstPaint', () => ({
  scheduleAfterFirstPaint: (task: () => void) => {
    paint.pending = task;
    return () => { if (paint.pending === task) paint.pending = null; };
  },
}));
const finishPaint = () => act(() => {
  const task = paint.pending;
  paint.pending = null;
  task?.();
});

beforeEach(() => { paint.pending = null; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('initial loading presentation', () => {
  it('holds a fast startup, fades, and does not delay subsequent switches', () => {
    const { result, rerender } = renderHook(({ opening, ready, interrupted }) =>
      useInitialLoadingFrame(opening, ready, interrupted),
      { initialProps: { opening: true, ready: false, interrupted: false } });
    tick(100);
    rerender({ opening: false, ready: true, interrupted: false });
    finishPaint();
    tick(1399);
    expect(result.current).toBe('holding');
    tick(1);
    expect(result.current).toBe('fading');
    tick(150);
    expect(result.current).toBe('done');
    rerender({ opening: true, ready: false, interrupted: false });
    expect(result.current).toBe('done');
  });

  it('holds a slow startup until the workspace has painted, then fades without another minimum', () => {
    const { result, rerender } = renderHook(({ opening, ready }) =>
      useInitialLoadingFrame(opening, ready, false),
      { initialProps: { opening: true, ready: false } });
    tick(2100);
    expect(result.current).toBe('holding');
    rerender({ opening: false, ready: true });
    tick(200);
    expect(result.current).toBe('holding');
    expect(paint.pending).not.toBeNull();
    finishPaint();
    tick(0);
    expect(result.current).toBe('fading');
    tick(150);
    expect(result.current).toBe('done');
  });

  it('cancels pending paint on interruption and never reopens the cover', () => {
    const { result, rerender } = renderHook(({ opening, ready, interrupted }) =>
      useInitialLoadingFrame(opening, ready, interrupted),
      { initialProps: { opening: true, ready: false, interrupted: false } });
    rerender({ opening: false, ready: true, interrupted: false });
    expect(paint.pending).not.toBeNull();
    rerender({ opening: false, ready: true, interrupted: true });
    expect(paint.pending).toBeNull();
    tick(2000);
    expect(result.current).toBe('done');
  });

  it('retains the paint and minimum hold with reduced motion, without fading', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    const { result, rerender } = renderHook(({ opening, ready }) =>
      useInitialLoadingFrame(opening, ready, false),
      { initialProps: { opening: true, ready: false } });
    tick(100);
    rerender({ opening: false, ready: true });
    finishPaint();
    tick(1399);
    expect(result.current).toBe('holding');
    tick(1);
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
