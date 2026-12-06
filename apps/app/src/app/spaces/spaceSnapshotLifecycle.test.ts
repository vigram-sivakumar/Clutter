import { describe, expect, it, vi } from 'vitest';
import { SpaceSnapshotLifecycle } from './spaceSnapshotLifecycle';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

describe('Space snapshot lifecycle', () => {
  it('publishes only the current Application service and detaches before awaiting teardown', async () => {
    const owner = new SpaceSnapshotLifecycle<object>();
    const a = {}, b = {};
    const old = deferred();
    const service = { request: vi.fn(() => true), getState: () => ({ status: 'empty' as const }),
      getSnapshot: () => 0, subscribe: () => () => {}, retainVisible: () => () => {}, reportImageFailure: () => {} };
    const seen: unknown[] = [];
    const unsubscribe = owner.subscribe(() => seen.push(owner.getService(a)));
    await owner.start(a, '/a', () => true, () => ({ service, close: () => old.promise }));
    expect(owner.getService(a)).toBe(service);
    expect(owner.getService(b)).toBeUndefined();
    const closing = owner.stop(a);
    await Promise.resolve();
    expect(owner.getService(a)).toBeUndefined();
    expect(seen).toEqual([service, undefined]);
    old.resolve();
    await closing;
    unsubscribe();
  });

  it('settles the old session before opening another', async () => {
    const owner = new SpaceSnapshotLifecycle<object>();
    const a = {}, b = {};
    const old = deferred();
    const close = vi.fn(() => old.promise);
    await owner.start(a, '/a', () => true, () => ({ close }));
    const create = vi.fn(() => ({ close: async () => {} }));
    const stop = owner.stop(a);
    const start = owner.start(b, '/b', () => true, create);
    await Promise.resolve();
    expect(close).toHaveBeenCalledOnce();
    expect(create).not.toHaveBeenCalled();
    old.resolve();
    await Promise.all([stop, start]);
    expect(create).toHaveBeenCalledOnce();
  });

  it('keeps the new Space detached until a failed native teardown is recovered', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const owner = new SpaceSnapshotLifecycle<object>();
      const a = {}, b = {};
      const recover = vi.fn(async () => {}).mockRejectedValueOnce(new Error('pending'));
      await owner.start(a, '/a', () => true, () => ({ close: async () => { throw new Error('pending'); }, recover }));
      const create = vi.fn(() => ({ close: async () => {} }));
      await owner.start(b, '/b', () => true, create);
      expect(create).not.toHaveBeenCalled();
      expect(recover).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(4999);
      expect(create).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(recover).toHaveBeenCalledTimes(2);
      expect(create).toHaveBeenCalledOnce();
      await owner.stop(b);
    } finally { warn.mockRestore(); vi.useRealTimers(); }
  });

  it('cancels the recovery retry when the intended Space closes', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const owner = new SpaceSnapshotLifecycle<object>();
      const a = {}, b = {};
      const recover = vi.fn(async () => { throw new Error('pending'); });
      await owner.start(a, '/a', () => true, () => ({ close: async () => { throw new Error('pending'); }, recover }));
      const create = vi.fn(() => ({ close: async () => {} }));
      await owner.start(b, '/b', () => true, create);
      await owner.stop(b);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(recover).toHaveBeenCalledOnce();
      expect(create).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); vi.useRealTimers(); }
  });

  it('settles the old session before deleting its cache and orders a re-add behind removal', async () => {
    const owner = new SpaceSnapshotLifecycle<object>();
    const old = deferred(), removal = deferred();
    await owner.start({}, '/a', () => true, () => ({ close: () => old.promise }));
    const remove = vi.fn(() => removal.promise);
    const forget = owner.forget('/a', remove);
    const create = vi.fn(() => ({ close: async () => {} }));
    const reopen = owner.start({}, '/a', () => true, create);
    await Promise.resolve();
    expect(remove).not.toHaveBeenCalled();
    old.resolve();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
    expect(create).not.toHaveBeenCalled();
    removal.resolve();
    await Promise.all([forget, reopen]);
    expect(create).toHaveBeenCalledOnce();
  });

  it('seals an unattached application synchronously without delaying its source close', async () => {
    const owner = new SpaceSnapshotLifecycle<object>();
    const a = {};
    const create = vi.fn(() => ({ close: async () => {} }));
    const starting = owner.start(a, '/a', () => true, create);
    expect(owner.stop(a)).toBeUndefined();
    await starting;
    expect(create).not.toHaveBeenCalled();
  });

  it('awaits a previously attached session even while its active pointer is detached', async () => {
    const owner = new SpaceSnapshotLifecycle<object>();
    const a = {}, b = {};
    const held = deferred();
    await owner.start(a, '/a', () => true, () => ({ close: () => held.promise }));
    const replacement = owner.start(b, '/b', () => true, () => ({ close: async () => {} }));
    await Promise.resolve();
    const stopping = owner.stop(a);
    expect(stopping).toBeInstanceOf(Promise);
    const done = vi.fn();
    void stopping?.then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    held.resolve();
    await Promise.all([replacement, stopping]);
    expect(done).toHaveBeenCalledOnce();
  });

  it('rejects stale after-paint activation of a closing application', async () => {
    const owner = new SpaceSnapshotLifecycle<object>();
    const a = {};
    const create = vi.fn(() => ({ close: async () => {} }));
    const start = owner.start(a, '/a', () => true, create);
    await owner.stop(a);
    await start;
    expect(create).not.toHaveBeenCalled();
    await owner.start({}, '/b', () => false, create);
    expect(create).not.toHaveBeenCalled();
  });

  it('does not stop an unrelated Space when an inactive one is forgotten', async () => {
    const owner = new SpaceSnapshotLifecycle<object>();
    const close = vi.fn(async () => {});
    await owner.start({}, '/a', () => true, () => ({ close }));
    const remove = vi.fn(async () => {});
    await owner.forget('/b', remove);
    expect(close).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledOnce();
  });
});
