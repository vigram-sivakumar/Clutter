import { describe, expect, it } from 'vitest';
import { prepareSnapshot } from './prepareSnapshot';
import type { SnapshotEnvironment } from './snapshotEnvironment';
import type { SnapshotResolvers } from './SnapshotRenderSurface';

function fixture() {
  const root = { pageId: 'root', source: {}, markdown: '[[Target]] #work' };
  let theme: 'light' | 'dark' = 'light';
  let liveLabel = 'Target';
  let liveTag = 'work';
  let resourceVersion = 0;
  let mediaByte = 1;
  let resourceKey = 'session-a:0';
  let durablePage = true;
  let buildId = 'build-a';
  let persistent = true;
  function resolvers(live: boolean): SnapshotResolvers {
    return {
      resolveWikiLink: () => path => ({
        status: 'resolved', pageId: path, displayLabel: live ? liveLabel : 'Target',
        icon: 'note', emoji: null, activate: () => {},
      }),
      resolveTag: () => () => ({ status: 'resolved', displayLabel: live ? liveTag : 'work', activate: () => {} }),
      resolveEmbedImage: () => path => ({ status: 'unresolved', alt: path }),
      resolveEmbedPdf: () => () => ({ status: 'non-pdf' }),
      resolvePageEmbed: () => path => ({ status: 'resolved', pageId: path, title: path, markdown: 'Nested body', icon: 'note', emoji: null }),
      resolveImageSrc: () => path => path === 'photo.png'
        ? { status: 'resolved', url: 'asset://localhost/photo.png', copyUrl: path, resourceKey }
        : { status: 'unresolved' },
      resolveDate: () => () => ({ activate: () => {} }),
    };
  }
  function readEnvironment(): SnapshotEnvironment {
    return { theme, appearance: {
      italicFont: false, tableHeaderRow: false, tableHeaderColumn: false,
      preserveBulletStyle: true, emojiLists: true, dateFormat: 'relative', locale: 'en-US', timeZone: 'UTC',
    }, showTagEmojis: true, day: '2026-12-05', userAgent: 'test' };
  }
  const options = {
    effective: resolvers(true), durable: resolvers(false), readEnvironment,
    readBuild: async () => ({ identity: buildId, persistent }),
    isPageDurable: (id: string) => id !== 'Target' || durablePage,
    resourceVersion: () => resourceVersion,
    readMedia: async () => ({ mime: 'image/png', bytes: new Uint8Array([mediaByte, 2, 3]) }),
  };
  return {
    prepare: (markdown = root.markdown) => prepareSnapshot({ ...root, markdown }, new AbortController().signal, options),
    setTheme: () => { theme = 'dark'; },
    setBuild: () => { buildId = 'build-b'; },
    setDev: () => { persistent = false; },
    rename: () => { liveLabel = 'Live title'; },
    recase: () => { liveTag = 'Work'; },
    editDependency: () => { durablePage = false; },
    changeResource: () => { resourceVersion++; },
    changeObservation: () => { resourceKey = 'session-b:1'; },
    changeMedia: () => { mediaByte++; resourceVersion++; },
  };
}

describe('prepareSnapshot — actual semantic identity and disk admission', () => {
  it('uses stable fingerprints, changes them for theme and build changes', async () => {
    const f = fixture();
    const a = await f.prepare();
    expect(a.validate()).toEqual({ current: true, durable: true });
    expect((await f.prepare()).fingerprint).toBe(a.fingerprint);
    f.setTheme();
    expect(a.validate().current).toBe(false);
    const b = await f.prepare();
    expect(b.fingerprint).not.toBe(a.fingerprint);
    f.setBuild();
    expect((await f.prepare()).fingerprint).not.toBe(b.fingerprint);
  });

  it('keeps an unsaved label or tag casing out of persistent storage', async () => {
    const f = fixture();
    const a = await f.prepare();
    f.rename();
    expect(a.validate().current).toBe(false);
    expect((await f.prepare()).validate()).toEqual({ current: true, durable: false });
    const g = fixture();
    g.recase();
    expect((await g.prepare()).validate().durable).toBe(false);
  });

  it('checks a resolved dependency body even when its displayed label matches', async () => {
    const f = fixture();
    f.editDependency();
    expect((await f.prepare()).validate().durable).toBe(false);
    expect((await f.prepare('![[Target]]')).validate().durable).toBe(false);
  });

  it('keeps frozen local media memory-only and invalidates on accepted resource changes', async () => {
    const f = fixture();
    const a = await f.prepare('![Photo](photo.png)');
    expect(a.job.frozenMedia?.[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(a.validate()).toEqual({ current: true, durable: false });
    f.changeResource();
    expect(a.validate().current).toBe(false);
    const b = await f.prepare('![Photo](photo.png)');
    expect(b.fingerprint).toBe(a.fingerprint);
    f.changeMedia();
    expect(b.validate().current).toBe(false);
    expect((await f.prepare('![Photo](photo.png)')).fingerprint).not.toBe(b.fingerprint);
  });

  it('retains observed remote or missing image references as memory-only and revalidates accepted resource changes', async () => {
    const f = fixture();
    const a = await f.prepare('Before\n\n![Photo](https://example.com/photo.png)\n\nAfter');
    expect(a.job.images).toEqual([[['https://example.com/photo.png'], { status: 'unresolved' }]]);
    expect(a.job.frozenMedia).toEqual([]);
    expect(a.validate()).toEqual({ current: true, durable: false });
    f.changeResource();
    expect(a.validate().current).toBe(false);
  });

  it('does not permit persistent caching in dev or without a valid build identity', async () => {
    const f = fixture();
    f.setDev();
    expect((await f.prepare()).validate()).toEqual({ current: true, durable: false });
  });
});


it('keeps visual fingerprint stable across observation identity while rejecting stale admission', async () => {
  const f = fixture();
  const a = await f.prepare('![Photo](photo.png)');
  f.changeObservation();
  expect(a.validate().current).toBe(false);
  const b = await f.prepare('![Photo](photo.png)');
  expect(b.validate().current).toBe(true);
  expect(b.fingerprint).toBe(a.fingerprint);
  f.changeMedia();
  expect((await f.prepare('![Photo](photo.png)')).fingerprint).not.toBe(b.fingerprint);
});
