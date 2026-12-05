import { describe, expect, it, vi } from 'vitest';
import { createSnapshotResolvers, type SnapshotRenderJob } from './SnapshotRenderJob';
import { freezeSnapshotMedia, SNAPSHOT_MEDIA_LIMIT, type ReadSnapshotMedia } from './snapshotMedia';

const signal = () => new AbortController().signal;
const url = 'asset://localhost/photo.png';
function job(): SnapshotRenderJob {
  return {
    pageId: 'root', markdown: '![Photo](photo.png) ![[photo.png]]', theme: 'light',
    appearance: { italicFont: false, tableHeaderRow: false, tableHeaderColumn: false,
      preserveBulletStyle: true, emojiLists: true, dateFormat: 'relative', locale: 'en-US', timeZone: 'UTC' },
    wikiLinks: [], tags: [], pageEmbeds: [], embedPdfs: [],
    images: [[['photo.png'], { status: 'resolved', url, copyUrl: 'photo.png' }]],
    embedImages: [[['photo.png', null], { status: 'image', url, copyUrl: 'photo.png', alt: 'Photo' }]],
  };
}

describe('snapshot media byte identity', () => {
  it('deduplicates local image bytes and passes frozen data through the same editor resolvers', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const read = vi.fn<ReadSnapshotMedia>().mockResolvedValue({ mime: 'image/png', bytes });
    const input = job();
    const frozen = await freezeSnapshotMedia(input, read, signal());
    expect(read).toHaveBeenCalledTimes(1);
    expect(frozen.entries).toHaveLength(1);
    expect(frozen.entries[0]?.base64).toBe('AQID');
    const resolver = createSnapshotResolvers({ ...input, frozenMedia: frozen.entries }, vi.fn());
    expect(resolver.resolveImageSrc()?.('photo.png')).toMatchObject({ url: 'data:image/png;base64,AQID' });
    expect(resolver.resolveEmbedImage()?.('photo.png', null)).toMatchObject({ url: 'data:image/png;base64,AQID' });
    await expect(frozen.verify(signal())).resolves.toBeUndefined();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('rejects a replacement with exactly the same URL and size', async () => {
    const read = vi.fn<ReadSnapshotMedia>().mockResolvedValue({ mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) });
    const frozen = await freezeSnapshotMedia(job(), read, signal());
    read.mockResolvedValue({ mime: 'image/png', bytes: new Uint8Array([3, 2, 1]) });
    await expect(frozen.verify(signal())).rejects.toThrow('changed');
    expect((await freezeSnapshotMedia(job(), read, signal())).identity).not.toEqual(frozen.identity);
  });

  it('carries exact PDF bytes to the shared PDF loader', async () => {
    const input: SnapshotRenderJob = {
      ...job(), images: [], embedImages: [],
      embedPdfs: [[['report.pdf', null], { status: 'pdf', url: 'asset://localhost/report.pdf',
        resourceId: 'pdf', path: 'report.pdf', title: 'Report' }]],
    };
    const frozen = await freezeSnapshotMedia(input, async () => ({
      mime: 'application/pdf', bytes: new Uint8Array([37, 80, 68, 70]),
    }), signal());
    const resolver = createSnapshotResolvers({ ...input, frozenMedia: frozen.entries }, vi.fn());
    expect(resolver.resolveEmbedPdf()?.('report.pdf', null)).toMatchObject({ url: 'data:application/pdf;base64,JVBERg==' });
  });

  it('uses a job-scoped range manifest for a 50 MiB PDF without allocating its bytes in the snapshot job', async () => {
    const pdfUrl = 'asset://localhost/report.pdf';
    const input: SnapshotRenderJob = {
      ...job(), images: [], embedImages: [],
      embedPdfs: [[['report.pdf', null], { status: 'pdf', url: pdfUrl,
        resourceId: 'pdf', path: 'report.pdf', title: 'Report' }]],
    };
    const read = vi.fn<ReadSnapshotMedia>();
    const verify = vi.fn(async () => {});
    const release = vi.fn(async () => {});
    const size = 50 * 1024 * 1024;
    const transportUrl = 'clutter-snapshot-media://localhost/5/0/' + size;
    const stage = vi.fn(async () => ({
      id: '5', entries: [{ url: pdfUrl, size, sha256: 'a'.repeat(64), transportUrl }], verify, release,
    }));
    const frozen = await freezeSnapshotMedia(input, read, signal(), stage);
    expect(read).not.toHaveBeenCalled();
    expect(stage).toHaveBeenCalledWith([pdfUrl], expect.any(AbortSignal));
    expect(JSON.stringify(frozen.entries).length).toBeLessThan(1024);
    expect(createSnapshotResolvers({ ...input, frozenMedia: frozen.entries }, vi.fn()).resolveEmbedPdf()?.('report.pdf', null)).toMatchObject({ url: transportUrl });
    await frozen.verify(signal());
    await frozen.release?.();
    expect(verify).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  });

  it('releases invalid stage metadata and never treats a raw URL as frozen PDF bytes', async () => {
    const input: SnapshotRenderJob = {
      ...job(), images: [], embedImages: [],
      embedPdfs: [[['report.pdf', null], { status: 'pdf', url: 'asset://localhost/report.pdf',
        resourceId: 'pdf', path: 'report.pdf', title: 'Report' }]],
    };
    const release = vi.fn(async () => {});
    await expect(freezeSnapshotMedia(input, vi.fn(), signal(), async () => ({
      id: '5', entries: [{ url: 'asset://localhost/report.pdf', size: 10, sha256: 'a'.repeat(64),
        transportUrl: 'https://example.com/report.pdf' }], verify: async () => {}, release,
    }))).rejects.toThrow('Invalid staged PDF entry');
    expect(release).toHaveBeenCalledOnce();
  });

  it('never fetches unverified external or unresolved sources', async () => {
    const read = vi.fn<ReadSnapshotMedia>();
    const input: SnapshotRenderJob = { ...job(), embedImages: [],
      images: [[['https://example.com/photo.png'], { status: 'unresolved' }]] };
    await expect(freezeSnapshotMedia(input, read, signal())).rejects.toThrow('Unverified image');
    expect(read).not.toHaveBeenCalled();
  });

  it('rejects over-budget media and missing frozen bytes rather than rendering from mutable URLs', async () => {
    await expect(freezeSnapshotMedia(job(), async () => ({
      mime: 'image/png', bytes: new Uint8Array(SNAPSHOT_MEDIA_LIMIT + 1),
    }), signal())).rejects.toThrow('budget');
    const missing = vi.fn();
    const resolver = createSnapshotResolvers(job(), missing);
    expect(() => resolver.resolveImageSrc()?.('photo.png')).toThrow('incomplete');
    expect(missing).toHaveBeenCalledOnce();
  });

  it('honours cancellation before reading', async () => {
    const controller = new AbortController();
    controller.abort();
    const read = vi.fn<ReadSnapshotMedia>();
    await expect(freezeSnapshotMedia(job(), read, controller.signal)).rejects.toThrow('cancelled');
    expect(read).not.toHaveBeenCalled();
  });
});
