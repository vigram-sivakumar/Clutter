import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPdfDocumentCache } from './pdfDocumentCache';

const mock = vi.hoisted(() => ({ open: vi.fn(), destroy: vi.fn() }));
vi.mock('@features/pdf/pdfWorker', () => ({ openPdfDocument: mock.open }));

beforeEach(() => {
  vi.clearAllMocks();
  mock.destroy.mockResolvedValue(undefined);
});

describe('PDF document cache ownership', () => {
  it('shares a pending load per URL and cancels it exactly once at editor teardown', () => {
    const promise = new Promise(() => {});
    mock.open.mockReturnValue({ promise, destroy: mock.destroy });
    const cache = createPdfDocumentCache();
    expect(cache.acquire('a.pdf').promise).toBe(promise);
    expect(cache.acquire('a.pdf').promise).toBe(promise);
    expect(mock.open).toHaveBeenCalledTimes(1);
    cache.destroyAll();
    cache.destroyAll();
    expect(mock.destroy).toHaveBeenCalledTimes(1);
  });

  it('does not start new work after the editor cache is retired', async () => {
    const promise = new Promise(() => {});
    mock.open.mockReturnValue({ promise, destroy: mock.destroy });
    const cache = createPdfDocumentCache();
    cache.acquire('a.pdf');
    cache.destroyAll();
    await expect(cache.acquire('a.pdf').promise).rejects.toThrow('PDF document cache has been destroyed');
    await expect(cache.acquire('b.pdf').promise).rejects.toThrow('PDF document cache has been destroyed');
    cache.destroyAll();
    expect(mock.open).toHaveBeenCalledTimes(1);
    expect(mock.destroy).toHaveBeenCalledTimes(1);
  });

  it('does not destroy a retired entry again when its pending load rejects', async () => {
    let reject!: (error: Error) => void;
    const promise = new Promise((_resolve, fail) => { reject = fail; });
    mock.open.mockReturnValue({ promise, destroy: mock.destroy });
    const cache = createPdfDocumentCache();
    const pending = cache.acquire('a.pdf').promise;
    cache.destroyAll();
    reject(new Error('cancelled'));
    await expect(pending).rejects.toThrow('cancelled');
    expect(mock.destroy).toHaveBeenCalledTimes(1);
  });

  it('evicts and destroys a failed load, then retries without poisoning the cache', async () => {
    const failure = Promise.reject(new Error('bad pdf'));
    const recovered = Promise.resolve({ numPages: 1 });
    mock.open.mockReturnValueOnce({ promise: failure, destroy: mock.destroy })
      .mockReturnValueOnce({ promise: recovered, destroy: mock.destroy });
    const cache = createPdfDocumentCache();
    await expect(cache.acquire('a.pdf').promise).rejects.toThrow('bad pdf');
    await expect(cache.acquire('a.pdf').promise).resolves.toEqual({ numPages: 1 });
    expect(mock.open).toHaveBeenCalledTimes(2);
    expect(mock.destroy).toHaveBeenCalledTimes(1);
    cache.destroyAll();
    expect(mock.destroy).toHaveBeenCalledTimes(2);
  });
});


describe('PDF resource generations', () => {
  it('shares current identity and retires a superseded generation only after its final lease', () => {
    const oldDestroy = vi.fn().mockResolvedValue(undefined);
    const newDestroy = vi.fn().mockResolvedValue(undefined);
    const oldPromise = new Promise(() => {});
    const newPromise = new Promise(() => {});
    mock.open.mockReturnValueOnce({ promise: oldPromise, destroy: oldDestroy })
      .mockReturnValueOnce({ promise: newPromise, destroy: newDestroy });
    const cache = createPdfDocumentCache();
    const a = cache.acquire('a.pdf', 'a:0');
    const b = cache.acquire('a.pdf', 'a:0');
    expect(a.promise).toBe(b.promise);
    const next = cache.acquire('a.pdf', 'a:1');
    expect(next.promise).toBe(newPromise);
    expect(oldDestroy).not.toHaveBeenCalled();
    a.release();
    a.release();
    expect(oldDestroy).not.toHaveBeenCalled();
    b.release();
    expect(oldDestroy).toHaveBeenCalledTimes(1);
    next.release();
    const remounted = cache.acquire('a.pdf', 'a:1');
    expect(remounted.promise).toBe(newPromise);
    expect(mock.open).toHaveBeenCalledTimes(2);
    remounted.release();
    cache.destroyAll();
    expect(oldDestroy).toHaveBeenCalledTimes(1);
    expect(newDestroy).toHaveBeenCalledTimes(1);
  });

  it('destroys an idle previous generation immediately and all live generations at teardown', () => {
    const firstDestroy = vi.fn().mockResolvedValue(undefined);
    const secondDestroy = vi.fn().mockResolvedValue(undefined);
    const thirdDestroy = vi.fn().mockResolvedValue(undefined);
    const promise = new Promise(() => {});
    mock.open.mockReturnValueOnce({ promise, destroy: firstDestroy })
      .mockReturnValueOnce({ promise, destroy: secondDestroy })
      .mockReturnValueOnce({ promise, destroy: thirdDestroy });
    const cache = createPdfDocumentCache();
    cache.acquire('a.pdf', 'a:0').release();
    const second = cache.acquire('a.pdf', 'a:1');
    expect(firstDestroy).toHaveBeenCalledTimes(1);
    const third = cache.acquire('a.pdf', 'a:2');
    expect(secondDestroy).not.toHaveBeenCalled();
    cache.destroyAll();
    second.release();
    third.release();
    expect(firstDestroy).toHaveBeenCalledTimes(1);
    expect(secondDestroy).toHaveBeenCalledTimes(1);
    expect(thirdDestroy).toHaveBeenCalledTimes(1);
  });
});


describe('bounded idle PDF residency', () => {
  function installLoads() {
    const handles: Array<{ url: string; promise: Promise<never>; destroy: ReturnType<typeof vi.fn> }> = [];
    mock.open.mockImplementation((url: string) => {
      const handle = { url, promise: new Promise<never>(() => {}), destroy: vi.fn().mockResolvedValue(undefined) };
      handles.push(handle);
      return handle;
    });
    return handles;
  }

  it('evicts the least recently released idle document, never an active lease', () => {
    const handles = installLoads();
    const cache = createPdfDocumentCache(2);
    const a = cache.acquire('a.pdf');
    const b = cache.acquire('b.pdf');
    const c = cache.acquire('c.pdf');
    const active = cache.acquire('active.pdf');
    a.release();
    b.release();
    const again = cache.acquire('a.pdf');
    expect(again.promise).toBe(a.promise);
    again.release();
    c.release();
    expect(handles[1]!.destroy).toHaveBeenCalledTimes(1);
    expect(handles[0]!.destroy).not.toHaveBeenCalled();
    expect(handles[2]!.destroy).not.toHaveBeenCalled();
    expect(handles[3]!.destroy).not.toHaveBeenCalled();
    const freshB = cache.acquire('b.pdf');
    expect(freshB.promise).not.toBe(b.promise);
    expect(handles).toHaveLength(5);
    freshB.release();
    expect(handles[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(handles[3]!.destroy).not.toHaveBeenCalled();
    active.release();
    cache.destroyAll();
    for (const handle of handles) expect(handle.destroy).toHaveBeenCalledTimes(1);
  });

  it('does not evict until the final lease is released, even with no idle budget', () => {
    const handles = installLoads();
    const cache = createPdfDocumentCache(0);
    const first = cache.acquire('a.pdf');
    const second = cache.acquire('a.pdf');
    expect(first.promise).toBe(second.promise);
    first.release();
    first.release();
    expect(handles[0]!.destroy).not.toHaveBeenCalled();
    second.release();
    expect(handles[0]!.destroy).toHaveBeenCalledTimes(1);
    cache.destroyAll();
    expect(handles[0]!.destroy).toHaveBeenCalledTimes(1);
  });

  it('removes a failed idle load without consuming a warm cache slot', async () => {
    let reject!: (error: Error) => void;
    const failure = new Promise<never>((_resolve, fail) => { reject = fail; });
    const failedDestroy = vi.fn().mockResolvedValue(undefined);
    const handles = installLoads();
    mock.open.mockReturnValueOnce({ promise: failure, destroy: failedDestroy });
    const cache = createPdfDocumentCache(1);
    const failed = cache.acquire('failed.pdf');
    failed.release();
    reject(new Error('failed idle load'));
    await expect(failed.promise).rejects.toThrow('failed idle load');
    expect(failedDestroy).toHaveBeenCalledTimes(1);
    cache.acquire('a.pdf').release();
    expect(handles[0]!.destroy).not.toHaveBeenCalled();
    cache.destroyAll();
    expect(failedDestroy).toHaveBeenCalledTimes(1);
    expect(handles[0]!.destroy).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid residency policies', () => {
    for (const limit of [-1, 0.5, Infinity, NaN]) {
      expect(() => createPdfDocumentCache(limit)).toThrow(RangeError);
    }
  });
});


describe('PDF native asset transport', () => {
  it('changes only the request query across resource observations and shares equal generations', () => {
    const promise = new Promise(() => {});
    mock.open.mockReturnValue({ promise, destroy: mock.destroy });
    const cache = createPdfDocumentCache();
    const url = 'asset://localhost/%2Fvault%2Fa%23b%3F.pdf';
    const first = cache.acquire(url, 'r:0');
    const duplicate = cache.acquire(url, 'r:0');
    expect(first.promise).toBe(duplicate.promise);
    const second = cache.acquire(url, 'r:1');
    expect(mock.open.mock.calls.map(([request]) => request)).toEqual([
      url + '?clutter_media_revision=r%3A0',
      url + '?clutter_media_revision=r%3A1',
    ]);
    first.release();
    duplicate.release();
    second.release();
    cache.destroyAll();
    expect(mock.destroy).toHaveBeenCalledTimes(2);
  });
});


describe('PDF generation retirement isolation', () => {
  it('a late rejection of the retired generation cannot evict the current generation', async () => {
    let rejectOld!: (error: Error) => void;
    const oldPromise = new Promise<never>((_resolve, reject) => { rejectOld = reject; });
    const oldDestroy = vi.fn().mockResolvedValue(undefined);
    const currentDestroy = vi.fn().mockResolvedValue(undefined);
    const currentPromise = Promise.resolve({ numPages: 2 });
    mock.open.mockReturnValueOnce({ promise: oldPromise, destroy: oldDestroy })
      .mockReturnValueOnce({ promise: currentPromise, destroy: currentDestroy });
    const cache = createPdfDocumentCache();
    const old = cache.acquire('race.pdf', 'r:0');
    const current = cache.acquire('race.pdf', 'r:1');
    expect(oldDestroy).not.toHaveBeenCalled();
    old.release();
    expect(oldDestroy).toHaveBeenCalledTimes(1);
    rejectOld(new Error('retired generation failed'));
    await expect(old.promise).rejects.toThrow('retired generation failed');
    await expect(current.promise).resolves.toEqual({ numPages: 2 });
    current.release();
    const again = cache.acquire('race.pdf', 'r:1');
    expect(again.promise).toBe(current.promise);
    expect(mock.open).toHaveBeenCalledTimes(2);
    expect(currentDestroy).not.toHaveBeenCalled();
    expect(oldDestroy).toHaveBeenCalledTimes(1);
    again.release();
    cache.destroyAll();
    expect(currentDestroy).toHaveBeenCalledTimes(1);
    expect(oldDestroy).toHaveBeenCalledTimes(1);
  });
});
