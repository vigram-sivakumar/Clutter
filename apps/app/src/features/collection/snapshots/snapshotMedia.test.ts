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
      id: '5', entries: [{ url: pdfUrl, size, transportSize: size, mime: 'application/pdf', sha256: 'a'.repeat(64), transportUrl }], verify, release,
    }));
    const frozen = await freezeSnapshotMedia(input, read, signal(), stage);
    expect(read).not.toHaveBeenCalled();
    expect(stage).toHaveBeenCalledWith([{ url: pdfUrl, kind: 'pdf' }], expect.any(AbortSignal));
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
      id: '5', entries: [{ url: 'asset://localhost/report.pdf', size: 10, transportSize: 10, mime: 'application/pdf', sha256: 'a'.repeat(64),
        transportUrl: 'https://example.com/report.pdf' }], verify: async () => {}, release,
    }))).rejects.toThrow('Invalid staged media entry');
    expect(release).toHaveBeenCalledOnce();
  });

  it('shares one native stage for large raster images and PDFs without raw image bytes in the job', async () => {
    const pdfUrl = 'asset://localhost/report.pdf';
    const input: SnapshotRenderJob = { ...job(),
      embedPdfs: [[['report.pdf', null], { status: 'pdf', url: pdfUrl, resourceId: 'pdf', path: 'report.pdf', title: 'Report' }]],
    };
    const read = vi.fn<ReadSnapshotMedia>();
    const verify = vi.fn(async () => {});
    const release = vi.fn(async () => {});
    const imageUrl = 'clutter-snapshot-media://localhost/image/5/0/100000';
    const pdfSize = 50 * 1024 * 1024;
    const pdfTransport = 'clutter-snapshot-media://localhost/5/1/' + pdfSize;
    const stage = vi.fn(async () => ({
      id: '5', entries: [
        { url, size: 20 * 1024 * 1024, transportSize: 100000, mime: 'image/png', sha256: 'a'.repeat(64), transportUrl: imageUrl },
        { url: pdfUrl, size: pdfSize, transportSize: pdfSize, mime: 'application/pdf', sha256: 'b'.repeat(64), transportUrl: pdfTransport },
      ], verify, release,
    }));
    const frozen = await freezeSnapshotMedia(input, read, signal(), stage);
    expect(read).not.toHaveBeenCalled();
    expect(stage).toHaveBeenCalledWith([{ url, kind: 'image' }, { url: pdfUrl, kind: 'pdf' }], expect.any(AbortSignal));
    expect(JSON.stringify(frozen.entries).length).toBeLessThan(1024);
    const resolver = createSnapshotResolvers({ ...input, frozenMedia: frozen.entries }, vi.fn());
    expect(resolver.resolveImageSrc()?.('photo.png')).toMatchObject({ url: imageUrl });
    expect(resolver.resolveEmbedImage()?.('photo.png', null)).toMatchObject({ url: imageUrl });
    expect(resolver.resolveEmbedPdf()?.('report.pdf', null)).toMatchObject({ url: pdfTransport });
    await frozen.verify(signal());
    await frozen.release?.();
    expect(verify).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  });

  it('stages exact SVG bytes with a separate vector URL and no original-size admission cap', async () => {
    const svg = 'asset://localhost/vector.svg';
    const input: SnapshotRenderJob = { ...job(), embedImages: [],
      images: [[['vector.svg'], { status: 'resolved', url: svg, copyUrl: 'vector.svg' }]],
    };
    const read = vi.fn<ReadSnapshotMedia>();
    const size = 50 * 1024 * 1024;
    const transportUrl = 'clutter-snapshot-vector://localhost/5/0/' + size;
    const release = vi.fn(async () => {});
    const verify = vi.fn(async () => {});
    const stage = vi.fn(async () => ({
      id: '5', entries: [{ url: svg, size, transportSize: size, mime: 'image/svg+xml',
        sha256: 'a'.repeat(64), transportUrl }], release, verify,
    }));
    const frozen = await freezeSnapshotMedia(input, read, signal(), stage);
    expect(stage).toHaveBeenCalledWith([{ url: svg, kind: 'svg' }], expect.any(AbortSignal));
    expect(read).not.toHaveBeenCalled();
    expect(JSON.stringify(frozen.entries).length).toBeLessThan(1024);
    expect(createSnapshotResolvers({ ...input, frozenMedia: frozen.entries }, vi.fn()).resolveImageSrc()?.('vector.svg')).toMatchObject({ url: transportUrl });
    await frozen.verify(signal());
    await frozen.release?.();
    expect(verify).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  });

  it('does not fetch observed unresolved sources and supplies an inert reference instead', async () => {
    const read = vi.fn<ReadSnapshotMedia>();
    const stage = vi.fn();
    const remote = 'https://example.com/photo.png';
    const missingPath = 'missing.png';
    const input: SnapshotRenderJob = { ...job(), embedImages: [],
      images: [[[remote], { status: 'unresolved' }], [[missingPath], { status: 'unresolved' }]] };
    const frozen = await freezeSnapshotMedia(input, read, signal(), stage);
    expect(frozen.entries).toEqual([]);
    expect(read).not.toHaveBeenCalled();
    expect(stage).not.toHaveBeenCalled();
    const missing = vi.fn();
    const resolve = createSnapshotResolvers({ ...input, frozenMedia: frozen.entries }, missing).resolveImageSrc()!;
    expect(resolve(remote)).toEqual({ status: 'reference-only' });
    expect(resolve(missingPath)).toEqual({ status: 'reference-only' });
    expect(missing).not.toHaveBeenCalled();
    expect(() => resolve('not-observed.png')).toThrow('incomplete');
    expect(missing).toHaveBeenCalledOnce();
  });

  it('still rejects an unverified resolved URL without contacting it', async () => {
    const read = vi.fn<ReadSnapshotMedia>();
    const stage = vi.fn();
    const remote = 'https://example.com/photo.png';
    const input: SnapshotRenderJob = { ...job(), embedImages: [],
      images: [[[remote], { status: 'resolved', url: remote, copyUrl: remote }]] };
    await expect(freezeSnapshotMedia(input, read, signal(), stage)).rejects.toThrow('Unverified snapshot media URL');
    expect(read).not.toHaveBeenCalled();
    expect(stage).not.toHaveBeenCalled();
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

it('freezes custom identity images for WikiLinks and note embeds in the same deduplicated media proof', async () => {
  const input: SnapshotRenderJob = {
    ...job(), images: [], embedImages: [],
    wikiLinks: [[['Note', null], { status: 'resolved', pageId: 'note', displayLabel: 'Note', icon: 'note', emoji: null, iconUrl: url }]],
    pageEmbeds: [[['Note'], { status: 'resolved', pageId: 'note', title: 'Note', markdown: 'Body', icon: 'note', emoji: null, iconUrl: url }]],
  };
  const read = vi.fn<ReadSnapshotMedia>().mockResolvedValue({ mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) });
  const frozen = await freezeSnapshotMedia(input, read, signal());
  expect(read).toHaveBeenCalledTimes(1);
  const resolvers = createSnapshotResolvers({ ...input, frozenMedia: frozen.entries }, vi.fn());
  expect(resolvers.resolveWikiLink()?.('Note', null)).toMatchObject({ iconUrl: 'data:image/png;base64,AQID' });
  expect(resolvers.resolvePageEmbed?.()?.('Note')).toMatchObject({ iconUrl: 'data:image/png;base64,AQID' });
  read.mockResolvedValue({ mime: 'image/png', bytes: new Uint8Array([3, 2, 1]) });
  await expect(frozen.verify(signal())).rejects.toThrow('changed');
});
