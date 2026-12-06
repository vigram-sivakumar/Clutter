import { describe, expect, it, vi } from 'vitest';
import { installSnapshotFrameClock } from './snapshotFrameClock';

describe('isolated snapshot frame clock', () => {
  function setup() {
    const originalRequest = vi.fn((_callback: FrameRequestCallback) => 100);
    const originalCancel = vi.fn((_id: number) => {});
    const target: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> = {
      requestAnimationFrame: originalRequest, cancelAnimationFrame: originalCancel,
    };
    return { target, originalRequest, originalCancel, clock: installSnapshotFrameClock(target) };
  }

  it('advances hidden display work only on an explicit native poll, defers nested frames and respects same-frame cancellation', () => {
    const { target, clock, originalRequest } = setup();
    const calls: number[] = [];
    let second = 0;
    target.requestAnimationFrame(time => {
      calls.push(time);
      target.cancelAnimationFrame(second);
      target.requestAnimationFrame(next => calls.push(next));
    });
    second = target.requestAnimationFrame(() => calls.push(-1));
    expect(calls).toEqual([]);
    clock.advance(10);
    expect(calls).toEqual([10]);
    clock.advance(50);
    expect(calls).toEqual([10, 50]);
    expect(originalRequest).not.toHaveBeenCalled();
  });

  it('bounds each poll and clears old job callbacks before the next job', () => {
    const { target, clock } = setup();
    const callback = vi.fn();
    for (let i = 0; i < 300; i++) target.requestAnimationFrame(callback);
    clock.advance(10);
    expect(callback).toHaveBeenCalledTimes(256);
    clock.clear();
    const next = vi.fn();
    target.requestAnimationFrame(next);
    clock.advance(50);
    expect(callback).toHaveBeenCalledTimes(256);
    expect(next).toHaveBeenCalledExactlyOnceWith(50);
  });

  it('restores original APIs and never runs queued work after disposal', () => {
    const { target, clock, originalRequest, originalCancel } = setup();
    const callback = vi.fn();
    target.requestAnimationFrame(callback);
    clock.dispose();
    clock.dispose();
    clock.advance(100);
    expect(callback).not.toHaveBeenCalled();
    expect(target.requestAnimationFrame).toBe(originalRequest);
    expect(target.cancelAnimationFrame).toBe(originalCancel);
  });
});
