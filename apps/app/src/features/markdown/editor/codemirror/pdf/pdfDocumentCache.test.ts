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
    expect(cache.get('a.pdf')).toBe(promise);
    expect(cache.get('a.pdf')).toBe(promise);
    expect(mock.open).toHaveBeenCalledTimes(1);
    cache.destroyAll();
    cache.destroyAll();
    expect(mock.destroy).toHaveBeenCalledTimes(1);
  });

  it('does not start new work after the editor cache is retired', async () => {
    const promise = new Promise(() => {});
    mock.open.mockReturnValue({ promise, destroy: mock.destroy });
    const cache = createPdfDocumentCache();
    cache.get('a.pdf');
    cache.destroyAll();
    await expect(cache.get('a.pdf')).rejects.toThrow('PDF document cache has been destroyed');
    await expect(cache.get('b.pdf')).rejects.toThrow('PDF document cache has been destroyed');
    cache.destroyAll();
    expect(mock.open).toHaveBeenCalledTimes(1);
    expect(mock.destroy).toHaveBeenCalledTimes(1);
  });

  it('does not destroy a retired entry again when its pending load rejects', async () => {
    let reject!: (error: Error) => void;
    const promise = new Promise((_resolve, fail) => { reject = fail; });
    mock.open.mockReturnValue({ promise, destroy: mock.destroy });
    const cache = createPdfDocumentCache();
    const pending = cache.get('a.pdf');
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
    await expect(cache.get('a.pdf')).rejects.toThrow('bad pdf');
    await expect(cache.get('a.pdf')).resolves.toEqual({ numPages: 1 });
    expect(mock.open).toHaveBeenCalledTimes(2);
    expect(mock.destroy).toHaveBeenCalledTimes(1);
    cache.destroyAll();
    expect(mock.destroy).toHaveBeenCalledTimes(2);
  });
});
