import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSnapshotWarmup } from './snapshotWarmup';
import type { SnapshotState } from './SnapshotService';

function fixture() {
  const states = new Map<string, SnapshotState>();
  const listeners = new Set<() => void>();
  const request = vi.fn((_id: string, _priority: 'visible' | 'edited' | 'background') => true);
  const service = {
    request,
    getState: (id: string): SnapshotState => states.get(id) ?? { status: 'pending' },
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
  return {
    service, request, listeners,
    settle(id: string) {
      states.set(id, { status: 'failed' });
      listeners.forEach(listener => listener());
    },
  };
}

describe('incremental snapshot warm-up', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('awaits one background page before feeding the next and cancels cleanly', async () => {
    const f = fixture();
    const stop = startSnapshotWarmup(f.service, ['a', 'b', 'c'].values());
    expect(f.request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(25);
    expect(f.request.mock.calls).toEqual([['a', 'background']]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.request).toHaveBeenCalledTimes(1);
    f.settle('a');
    await vi.advanceTimersByTimeAsync(25);
    expect(f.request.mock.calls[1]).toEqual(['b', 'background']);
    stop();
    f.settle('b');
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.request).toHaveBeenCalledTimes(2);
    expect(f.listeners.size).toBe(0);
  });
  it('retries backpressure only on notification', async () => {
    const f = fixture();
    f.request.mockReturnValueOnce(false);
    const stop = startSnapshotWarmup(f.service, ['a'].values());
    await vi.advanceTimersByTimeAsync(25);
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.request).toHaveBeenCalledTimes(1);
    f.settle('other');
    await vi.advanceTimersByTimeAsync(25);
    expect(f.request).toHaveBeenCalledTimes(2);
    stop();
  });
});
