import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SNAPSHOT_EDIT_IDLE_MS,
  SNAPSHOT_QUEUE_LIMIT,
  SnapshotScheduler,
  type SnapshotImage,
  type SnapshotRequest,
} from './SnapshotScheduler';

const image: SnapshotImage = { png: new Uint8Array([1]), width: 720, height: 48 };
const request = (pageId: string, fingerprint = 'v1'): SnapshotRequest => ({ pageId, fingerprint });
const deferred = () => {
  let resolve!: (value: SnapshotImage) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<SnapshotImage>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('SnapshotScheduler — portable scheduling contract', () => {
  const schedulers: SnapshotScheduler[] = [];
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    schedulers.forEach((scheduler) => scheduler.dispose());
    schedulers.length = 0;
    vi.useRealTimers();
  });

  function setup() {
    const latest = new Map<string, string>();
    const captures: Array<{ request: SnapshotRequest; signal: AbortSignal; work: ReturnType<typeof deferred> }> = [];
    const onReady = vi.fn();
    const onError = vi.fn();
    const onCapacity = vi.fn();
    const scheduler = new SnapshotScheduler({
      isCurrent: (job) => latest.get(job.pageId) === job.fingerprint,
      capture: (job, signal) => {
        const work = deferred();
        captures.push({ request: job, signal, work });
        return work.promise;
      },
      onReady,
      onError,
      onCapacity,
    });
    schedulers.push(scheduler);
    return {
      scheduler, latest, captures, onReady, onError, onCapacity,
      enqueue: (job: SnapshotRequest, urgency: 'visible' | 'edited' | 'background') => {
        latest.set(job.pageId, job.fingerprint);
        return scheduler.enqueue(job, urgency);
      },
    };
  }

  it('coalesces edits to the newest source after two seconds of inactivity', async () => {
    const s = setup();
    s.enqueue(request('a'), 'edited');
    await vi.advanceTimersByTimeAsync(1500);
    const newest = request('a', 'v2');
    s.enqueue(newest, 'edited');
    await vi.advanceTimersByTimeAsync(SNAPSHOT_EDIT_IDLE_MS - 1);
    expect(s.captures).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.captures.map((x) => x.request)).toEqual([newest]);
    s.captures[0]!.work.resolve(image);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.onReady).toHaveBeenCalledExactlyOnceWith(newest, image);
  });

  it('duplicates do not reset idle time; leaving or visible demand promotes immediately', async () => {
    const s = setup();
    const a = request('a');
    s.enqueue(a, 'edited');
    await vi.advanceTimersByTimeAsync(1500);
    s.enqueue(a, 'edited');
    await vi.advanceTimersByTimeAsync(500);
    expect(s.captures).toHaveLength(1);
    s.captures[0]!.work.resolve(image);
    await vi.advanceTimersByTimeAsync(0);
    const b = request('b');
    s.enqueue(b, 'edited');
    s.enqueue(b, 'visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(s.captures.map((x) => x.request)).toEqual([a, b]);
  });

  it('serializes work, prioritizes ready visible demand and deduplicates active requests', async () => {
    const s = setup();
    const a = request('a'), b = request('b'), c = request('c');
    s.enqueue(a, 'background');
    await vi.advanceTimersByTimeAsync(0);
    s.enqueue(a, 'visible');
    s.enqueue(b, 'background');
    s.enqueue(c, 'visible');
    await vi.advanceTimersByTimeAsync(3000);
    expect(s.captures.map((x) => x.request)).toEqual([a]);
    s.captures[0]!.work.resolve(image);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.captures.map((x) => x.request)).toEqual([a, c]);
    s.captures[1]!.work.resolve(image);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.captures.map((x) => x.request)).toEqual([a, c, b]);
  });

  it('aborts superseded active capture but holds the slot until it settles', async () => {
    const s = setup();
    s.enqueue(request('a'), 'visible');
    await vi.advanceTimersByTimeAsync(0);
    const b = request('a', 'v2');
    s.enqueue(b, 'visible');
    expect(s.captures[0]!.signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(s.captures).toHaveLength(1);
    s.captures[0]!.work.resolve(image); // renderer may ignore abort
    await vi.advanceTimersByTimeAsync(1);
    expect(s.onReady).not.toHaveBeenCalled();
    expect(s.captures[1]!.request).toEqual(b);
    s.captures[1]!.work.resolve(image);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.onReady).toHaveBeenCalledExactlyOnceWith(b, image);
  });

  it('checks currentness at admission, before capture, and before publication', async () => {
    const s = setup();
    expect(s.scheduler.enqueue(request('missing'), 'visible')).toBe(false);
    s.enqueue(request('a'), 'visible');
    s.latest.delete('a');
    await vi.advanceTimersByTimeAsync(0);
    expect(s.captures).toHaveLength(0);
    s.enqueue(request('b'), 'visible');
    await vi.advanceTimersByTimeAsync(0);
    s.latest.set('b', 'dependency-changed');
    s.captures[0]!.work.resolve(image);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.onReady).not.toHaveBeenCalled();
  });

  it('deletion invalidates both queued and active work, even if a completion arrives', async () => {
    const s = setup();
    s.enqueue(request('a'), 'visible');
    await vi.advanceTimersByTimeAsync(0);
    s.enqueue(request('b'), 'visible');
    s.scheduler.invalidate('a');
    s.scheduler.invalidate('b');
    expect(s.captures[0]!.signal.aborted).toBe(true);
    s.captures[0]!.work.resolve(image);
    await vi.advanceTimersByTimeAsync(5);
    expect(s.captures).toHaveLength(1);
    expect(s.onReady).not.toHaveBeenCalled();
  });

  it('reports current errors once and proceeds to the next capture without an automatic retry', async () => {
    const s = setup();
    const a = request('a'), b = request('b');
    s.enqueue(a, 'visible');
    s.enqueue(b, 'background');
    await vi.advanceTimersByTimeAsync(0);
    const error = new Error('capture failed');
    s.captures[0]!.work.reject(error);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.onError).toHaveBeenCalledExactlyOnceWith(a, error);
    expect(s.captures.map((x) => x.request)).toEqual([a, b]);
  });

  it('bounds queued work and reports capacity instead of silently dropping a request', async () => {
    const s = setup();
    for (let i = 0; i < SNAPSHOT_QUEUE_LIMIT; i++) {
      expect(s.enqueue(request(String(i)), 'background')).toBe(true);
    }
    const overflow = request('overflow');
    expect(s.enqueue(overflow, 'visible')).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.onCapacity).toHaveBeenCalled();
    expect(s.enqueue(overflow, 'visible')).toBe(true);
    s.captures[0]!.work.resolve(image);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.captures[1]!.request).toEqual(overflow);
  });

  it('disposal aborts in-flight work, clears pending timers and refuses future requests', async () => {
    const s = setup();
    s.enqueue(request('a'), 'visible');
    await vi.advanceTimersByTimeAsync(0);
    s.enqueue(request('b'), 'edited');
    s.scheduler.dispose();
    expect(s.captures[0]!.signal.aborted).toBe(true);
    expect(s.enqueue(request('c'), 'visible')).toBe(false);
    s.captures[0]!.work.reject(new Error('aborted'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.captures).toHaveLength(1);
    expect(s.onError).not.toHaveBeenCalled();
    expect(s.onReady).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
