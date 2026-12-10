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
