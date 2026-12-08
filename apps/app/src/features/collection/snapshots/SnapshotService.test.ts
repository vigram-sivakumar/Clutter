import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SnapshotService } from './SnapshotService';
import type { SnapshotSource, SnapshotRoot, PreparedSnapshot } from './SnapshotSource';
import type { SnapshotImage } from './SnapshotScheduler';
import type { SnapshotRenderJob } from './SnapshotRenderJob';
import type { SnapshotDisplayResource } from './SnapshotDisplay';

const image: SnapshotImage = { png: new Uint8Array([1]), width: 720, height: 48 };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}

function fixture(localMedia = false, createDisplay?: (image: SnapshotImage) => SnapshotDisplayResource) {
  let root: SnapshotRoot | undefined = { pageId: 'a', source: {}, markdown: 'saved' };
  let dependency = 0;
  let mediaVersion = 0;
  let resourceEpoch = 0;
  const verifyMedia = vi.fn(async () => {});
  let durable = true;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(fn => fn());
  const source: SnapshotSource = {
    getRoot: id => root?.pageId === id ? root : undefined,
    isRootCurrent: previous => previous.source === root?.source && previous.markdown === root?.markdown,
    isRootDurable: previous => source.isRootCurrent(previous) && durable,
    subscribe: fn => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    async prepare(previous): Promise<PreparedSnapshot> {
      const observed = dependency;
      const observedResource = resourceEpoch;
      const observedMedia = mediaVersion;
      return {
        job: { pageId: previous.pageId, markdown: previous.markdown, theme: 'dark',
          ...(localMedia ? { frozenMedia: [{ url: 'asset://localhost/photo.png', mime: 'image/png', sha256: 'a'.repeat(64) }] } : {}),
        } as SnapshotRenderJob,
        fingerprint: localMedia ? (observedMedia + observed).toString(16).padStart(64, '0') : 'a'.repeat(64),
        ...(localMedia ? { verifyMedia: async () => {
          await verifyMedia();
          if (observedMedia !== mediaVersion) throw new Error('Media changed during proof');
        } } : {}),
        validate: () => ({
          current: source.isRootCurrent(previous) && dependency === observed && (!localMedia || observedResource === resourceEpoch),
          durable: durable && !localMedia,
        }),
      };
    },
  };
  const cache = { read: vi.fn(async () => undefined as SnapshotImage | undefined), write: vi.fn(async () => {}), remove: vi.fn(async () => {}) };
  const capture = vi.fn(async () => image);
  const resetRenderer = vi.fn(async () => {});
  const service = new SnapshotService({ source, cache, capture, resetRenderer, createDisplay });
  return {
    service, cache, capture, resetRenderer, verifyMedia,
    changeMedia() { mediaVersion++; },
    observeResource() { resourceEpoch++; emit(); },
    setBody(markdown: string, saved = false) { root = { pageId: 'a', source: {}, markdown }; durable = saved; emit(); },
    setDependency(saved: boolean) { dependency++; durable = saved; emit(); },
    delete() { root = undefined; emit(); },
  };
}

describe('SnapshotService — derived state and persistence admission', () => {
  let f: ReturnType<typeof fixture>;
  beforeEach(() => { vi.useFakeTimers(); f = fixture(); });
  afterEach(async () => { await f.service.close(); vi.useRealTimers(); });

  it('uses a current durable cache hit without capturing', async () => {
    f.cache.read.mockResolvedValue(image);
    f.service.request('a', 'visible');
    expect(f.service.getState('a').status).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.service.getState('a')).toEqual({ status: 'ready', image });
    expect(f.capture).not.toHaveBeenCalled();
  });

  it('captures a durable miss once, then stores and shares it', async () => {
    f.service.request('a', 'visible');
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.capture).toHaveBeenCalledTimes(1);
    expect(f.cache.write).toHaveBeenCalledTimes(1);
    expect(f.service.getState('a')).toEqual({ status: 'ready', image });
  });

  it('owns one display resource across collection/hover leases, disposes it on invalidation and closes the replacement', async () => {
    const resources: SnapshotDisplayResource[] = [];
    const createDisplay = vi.fn(() => {
      const display = {
        presentation: { url: 'blob:display-' + resources.length },
        preload: vi.fn(async () => {}), releaseDecoded: vi.fn(), dispose: vi.fn(),
      };
      resources.push(display);
      return display;
    });
    const shared = fixture(false, createDisplay);
    try {
      shared.service.request('a', 'background');
      await vi.advanceTimersByTimeAsync(1);
      const initial = shared.service.getState('a');
      expect(initial).toEqual({ status: 'ready', image, display: resources[0]!.presentation });
      expect(resources[0]!.preload).toHaveBeenCalledOnce();
      const a = shared.service.retainVisible('a');
      const b = shared.service.retainVisible('a');
      a(); b();
      const c = shared.service.retainVisible('a');
      expect(shared.service.getState('a')).toBe(initial);
      expect(createDisplay).toHaveBeenCalledOnce();
      expect(resources[0]!.dispose).not.toHaveBeenCalled();
      shared.setBody('new', true);
      expect(shared.service.getState('a').status).toBe('pending');
      expect(resources[0]!.dispose).toHaveBeenCalledOnce();
      expect(resources[0]!.releaseDecoded).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
      expect(shared.service.getState('a')).toMatchObject({ status: 'ready', display: { url: 'blob:display-1' } });
      c();
      await shared.service.close();
      expect(resources[1]!.dispose).toHaveBeenCalledOnce();
    } finally { await shared.service.close(); }
  });

  it('an unsaved edit invalidates immediately and never reads or writes disk', async () => {
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    f.cache.read.mockClear(); f.cache.write.mockClear(); f.capture.mockClear();
    f.setBody('unsaved');
    expect(f.service.getState('a').status).toBe('pending');
    await vi.advanceTimersByTimeAsync(1999);
    expect(f.capture).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(f.service.getState('a')).toEqual({ status: 'ready', image });
    expect(f.cache.read).not.toHaveBeenCalled();
    expect(f.cache.write).not.toHaveBeenCalled();
  });

  it('queues accepted external changes immediately, without a typing delay', async () => {
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    f.capture.mockClear();
    f.setBody('external save', true);
    expect(f.service.getState('a').status).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.capture).toHaveBeenCalledTimes(1);
    expect(f.service.getState('a').status).toBe('ready');
  });

  it('an unsaved embedded dependency makes a saved root memory-only', async () => {
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    f.cache.write.mockClear(); f.cache.read.mockClear();
    f.setDependency(false);
    expect(f.service.getState('a').status).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.service.getState('a').status).toBe('ready');
    expect(f.cache.read).not.toHaveBeenCalled();
    expect(f.cache.write).not.toHaveBeenCalled();
  });

  it('discards a result that arrives after its source changes', async () => {
    const late = deferred<SnapshotImage>();
    f.capture.mockReturnValueOnce(late.promise);
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    f.setBody('new');
    late.resolve(image);
    await vi.advanceTimersByTimeAsync(1);
    expect(f.service.getState('a').status).toBe('pending');
    expect(f.cache.write).not.toHaveBeenCalled();
  });

  it('empty and deleted notes have no loader; deletion removes only the derived entry', async () => {
    f.setBody(' ');
    expect(f.service.getState('a').status).toBe('empty');
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.capture).not.toHaveBeenCalled();
    f.delete();
    await f.service.remove('a');
    expect(f.cache.remove).toHaveBeenCalledWith('a');
  });

  it('failure is stable and explicit retry starts new work', async () => {
    f.capture.mockRejectedValueOnce(new Error('failed'));
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.service.getState('a').status).toBe('failed');
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(100);
    expect(f.capture).toHaveBeenCalledTimes(1);
    f.service.retry('a');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.service.getState('a').status).toBe('ready');
  });

  it('retries visible failures with shared backoff and stops when the last lease releases', async () => {
    f.capture.mockRejectedValue(new Error('transient'));
    const releaseA = f.service.retainVisible('a');
    const releaseB = f.service.retainVisible('a');
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.service.getState('a').status).toBe('failed');
    releaseA();
    await vi.advanceTimersByTimeAsync(998);
    expect(f.capture).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3);
    expect(f.capture).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1995);
    expect(f.capture).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(f.capture).toHaveBeenCalledTimes(3);
    releaseB();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.capture).toHaveBeenCalledTimes(3);
    f.capture.mockResolvedValue(image);
    const releaseAgain = f.service.retainVisible('a');
    await vi.advanceTimersByTimeAsync(5);
    expect(f.capture).toHaveBeenCalledTimes(4);
    expect(f.service.getState('a').status).toBe('ready');
    releaseAgain();
  });

  it('does not retry background failures, removed sources or a closed Space', async () => {
    f.capture.mockRejectedValue(new Error('transient'));
    f.service.request('a', 'background');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.capture).toHaveBeenCalledTimes(1);
    const release = f.service.retainVisible('a');
    f.delete();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.capture).toHaveBeenCalledTimes(1);
    f.setBody('new', true);
    await vi.advanceTimersByTimeAsync(1);
    expect(f.capture).toHaveBeenCalledTimes(2);
    await f.service.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.capture).toHaveBeenCalledTimes(2);
    release();
  });

  it('rejects only the current undecodable raster and bypasses its cache on retry', async () => {
    const bad = { ...image, png: new Uint8Array([2]) };
    f.cache.read.mockResolvedValue(bad);
    const release = f.service.retainVisible('a');
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    f.service.reportImageFailure('a', image);
    expect(f.service.getState('a')).toEqual({ status: 'ready', image: bad });
    f.service.reportImageFailure('a', bad);
    f.service.reportImageFailure('a', bad);
    expect(f.service.getState('a').status).toBe('failed');
    await vi.advanceTimersByTimeAsync(1005);
    expect(f.cache.read).toHaveBeenCalledTimes(1);
    expect(f.capture).toHaveBeenCalledTimes(1);
    expect(f.service.getState('a')).toEqual({ status: 'ready', image });
    f.service.reportImageFailure('a', bad);
    expect(f.service.getState('a')).toEqual({ status: 'ready', image });
    release();
  });

  it('refreshes visible local media on foreground re-entry and shares pending work', async () => {
    const media = fixture(true);
    try {
      const release = media.service.retainVisible('a');
      media.service.request('a', 'visible');
      await vi.advanceTimersByTimeAsync(1);
      expect(media.service.getState('a').status).toBe('ready');
      const replacement = { ...image, png: new Uint8Array([9]) };
      media.capture.mockResolvedValue(replacement);
      // No source notification: model a same-stat edit missed by the watcher.
      media.changeMedia();
      media.service.refreshVisibleMedia();
      media.service.refreshVisibleMedia();
      expect(media.service.getState('a')).toEqual({ status: 'ready', image });
      await vi.advanceTimersByTimeAsync(1);
      expect(media.capture).toHaveBeenCalledTimes(2);
      expect(media.service.getState('a')).toEqual({ status: 'ready', image: replacement });
      expect(media.cache.read).not.toHaveBeenCalled();
      expect(media.cache.write).not.toHaveBeenCalled();
      release();
      media.service.refreshVisibleMedia();
      await vi.advanceTimersByTimeAsync(1);
      expect(media.capture).toHaveBeenCalledTimes(2);
    } finally {
      await media.service.close();
    }
  });

  it('refreshes local media only on the first returning visible lease', async () => {
    const media = fixture(true);
    try {
      media.service.request('a', 'background');
      await vi.advanceTimersByTimeAsync(1);
      expect(media.service.getState('a').status).toBe('ready');
      const releaseA = media.service.retainVisible('a');
      const releaseB = media.service.retainVisible('a');
      expect(media.service.getState('a')).toEqual({ status: 'ready', image });
      await vi.advanceTimersByTimeAsync(1);
      expect(media.capture).toHaveBeenCalledTimes(1);
      releaseA();
      const releaseC = media.service.retainVisible('a');
      await vi.advanceTimersByTimeAsync(1);
      expect(media.capture).toHaveBeenCalledTimes(1);
      releaseB(); releaseC();
      const releaseAgain = media.service.retainVisible('a');
      await vi.advanceTimersByTimeAsync(1);
      expect(media.capture).toHaveBeenCalledTimes(1);
      expect(media.verifyMedia).toHaveBeenCalledTimes(3);
      releaseAgain();
    } finally {
      await media.service.close();
    }
  });

  it('retains the exact display during routine foreground checks, but hides it on known invalidation', async () => {
    const display = { presentation: { url: 'blob:media' }, preload: vi.fn(async () => {}), releaseDecoded: vi.fn(), dispose: vi.fn() };
    const createDisplay = vi.fn(() => display);
    const media = fixture(true, createDisplay);
    try {
      const release = media.service.retainVisible('a');
      media.service.request('a', 'visible');
      await vi.advanceTimersByTimeAsync(1);
      const original = media.service.getState('a');
      media.service.refreshVisibleMedia();
      media.service.refreshVisibleMedia();
      expect(media.service.getState('a')).toEqual(original);
      await vi.advanceTimersByTimeAsync(1);
      expect(media.service.getState('a')).toEqual(original);
      media.observeResource();
      expect(media.service.getState('a')).toEqual({ status: 'pending', revalidating: true });
      await vi.advanceTimersByTimeAsync(1);
      expect(media.service.getState('a')).toEqual(original);
      expect(media.capture).toHaveBeenCalledTimes(1);
      expect(createDisplay).toHaveBeenCalledTimes(1);
      expect(display.dispose).not.toHaveBeenCalled();
      media.verifyMedia.mockRejectedValueOnce(new Error('Unavailable'));
      media.service.refreshVisibleMedia();
      await vi.advanceTimersByTimeAsync(1);
      expect(media.service.getState('a')).toEqual({ status: 'failed' });
      expect(display.dispose).toHaveBeenCalledTimes(1);
      release();
    } finally { await media.service.close(); }
  });

  it('invalidates immediately when a known body change interrupts a routine recheck', async () => {
    const media = fixture(true);
    const proof = deferred<void>();
    try {
      const release = media.service.retainVisible('a');
      media.service.request('a', 'visible');
      await vi.advanceTimersByTimeAsync(1);
      const original = media.service.getState('a');
      media.verifyMedia.mockReturnValueOnce(proof.promise);
      media.service.refreshVisibleMedia();
      await vi.advanceTimersByTimeAsync(1);
      expect(media.service.getState('a')).toEqual(original);
      media.setBody('changed', true);
      expect(media.service.getState('a').status).toBe('pending');
      const replacement = { ...image, png: new Uint8Array([7]) };
      media.capture.mockResolvedValue(replacement);
      proof.resolve();
      await vi.advanceTimersByTimeAsync(5);
      expect(media.service.getState('a')).toEqual({ status: 'ready', image: replacement });
      expect(media.capture).toHaveBeenCalledTimes(2);
      release();
    } finally { proof.resolve(); await media.service.close(); }
  });

  it('hides immediately when a known dependency change interrupts a routine recheck', async () => {
    const media = fixture(true);
    const proof = deferred<void>();
    try {
      const release = media.service.retainVisible('a');
      media.service.request('a', 'visible');
      await vi.advanceTimersByTimeAsync(1);
      media.verifyMedia.mockReturnValueOnce(proof.promise);
      media.service.refreshVisibleMedia();
      await vi.advanceTimersByTimeAsync(1);
      expect(media.service.getState('a').status).toBe('ready');
      media.setDependency(true);
      expect(media.service.getState('a').status).toBe('pending');
      proof.resolve();
      await vi.advanceTimersByTimeAsync(5);
      expect(media.capture).toHaveBeenCalledTimes(2);
      release();
    } finally { proof.resolve(); await media.service.close(); }
  });

  it('does not republish a decoder-rejected image from an in-flight routine check', async () => {
    const media = fixture(true);
    const proof = deferred<void>();
    try {
      const release = media.service.retainVisible('a');
      media.service.request('a', 'visible');
      await vi.advanceTimersByTimeAsync(1);
      media.verifyMedia.mockReturnValueOnce(proof.promise);
      media.service.refreshVisibleMedia();
      await vi.advanceTimersByTimeAsync(1);
      media.service.reportImageFailure('a', image);
      expect(media.service.getState('a').status).toBe('failed');
      proof.resolve();
      await vi.advanceTimersByTimeAsync(5);
      expect(media.service.getState('a').status).toBe('failed');
      release();
    } finally { proof.resolve(); await media.service.close(); }
  });

  it('does not recapture non-media snapshots on foreground or preview re-entry', async () => {
    const release = f.service.retainVisible('a');
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    f.service.refreshVisibleMedia();
    release();
    const releaseAgain = f.service.retainVisible('a');
    await vi.advanceTimersByTimeAsync(1);
    expect(f.capture).toHaveBeenCalledTimes(1);
    expect(f.service.getState('a')).toEqual({ status: 'ready', image });
    releaseAgain();
  });

  it('Space close refuses new requests and waits for the old capture before reset', async () => {
    const late = deferred<SnapshotImage>();
    f.capture.mockReturnValueOnce(late.promise);
    f.service.request('a', 'visible');
    await vi.advanceTimersByTimeAsync(1);
    const close = f.service.close();
    expect(f.service.request('a', 'visible')).toBe(false);
    expect(f.resetRenderer).not.toHaveBeenCalled();
    late.resolve(image);
    await close;
    expect(f.resetRenderer).toHaveBeenCalledTimes(1);
    expect(f.cache.write).not.toHaveBeenCalled();
    expect(f.service.getState('a').status).toBe('empty');
  });
});
