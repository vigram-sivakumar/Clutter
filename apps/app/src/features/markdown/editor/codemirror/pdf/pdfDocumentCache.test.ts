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
