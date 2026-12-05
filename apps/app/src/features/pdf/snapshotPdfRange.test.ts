import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSnapshotPdfRange, snapshotPdfLength } from './snapshotPdfRange';

const url = 'clutter-snapshot-media://localhost/5/0/52428800';
afterEach(() => vi.unstubAllGlobals());

describe('snapshot PDF bounded range transfer', () => {
  it('reads a large document in sequential 256 KiB-or-smaller chunks', async () => {
    const fetcher = vi.fn(async (path: string) => {
      const count = Number(path.split('/').at(-1));
      return { status: 200, arrayBuffer: async () => new Uint8Array(count).fill(9).buffer };
    });
    vi.stubGlobal('fetch', fetcher);
    expect(snapshotPdfLength(url)).toBe(52428800);
    const result = await readSnapshotPdfRange(url, 100, 600000, new AbortController().signal);
    expect(result.length).toBe(599900);
    expect(result[0]).toBe(9);
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
      url + '/100/262144', url + '/262244/262144', url + '/524388/75612',
    ]);
  });

  it('rejects a short or denied response instead of using the original resource', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, arrayBuffer: async () => new ArrayBuffer(1) })));
    await expect(readSnapshotPdfRange(url, 0, 10, new AbortController().signal)).rejects.toThrow('Invalid snapshot PDF range');
    expect(snapshotPdfLength('asset://localhost/report.pdf')).toBeUndefined();
    expect(() => snapshotPdfLength('clutter-snapshot-media://localhost/../0/10')).toThrow('Invalid');
  });

  it('does not read an aborted or out-of-file range', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const controller = new AbortController();
    controller.abort();
    await expect(readSnapshotPdfRange(url, 0, 10, controller.signal)).rejects.toThrow('cancelled');
    await expect(readSnapshotPdfRange(url, 52428800, 52428801, new AbortController().signal)).rejects.toThrow('Invalid');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
