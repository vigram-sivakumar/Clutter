import { describe, expect, it } from 'vitest';
import { createSnapshotResolvers, type SnapshotRenderJob } from './SnapshotRenderJob';

describe('snapshot render job', () => {
  it('uses exact captured resolution arguments and rejects an unobserved target', () => {
    let missed = 0;
    const job: SnapshotRenderJob = {
      pageId: 'a', markdown: '[[B|Label]]', theme: 'dark',
      appearance: { italicFont: false, tableHeaderRow: false, tableHeaderColumn: false,
        preserveBulletStyle: true, emojiLists: true, dateFormat: 'relative', locale: 'en-US', timeZone: 'UTC' },
      wikiLinks: [[['B', 'Label'], { status: 'resolved', pageId: 'b', displayLabel: 'Label', icon: 'note', emoji: null }]],
      embedImages: [], embedPdfs: [], pageEmbeds: [], images: [], tags: [],
    };
    const resolvers = createSnapshotResolvers(job, () => { missed++; });
    expect(resolvers.resolveWikiLink()?.('B', 'Label')).toMatchObject({ status: 'resolved', pageId: 'b', displayLabel: 'Label' });
    expect(() => resolvers.resolveWikiLink()?.('B', null)).toThrow('incomplete');
    expect(missed).toBe(1);
  });

  it('preserves note identity, folder identity, asset preview and non-resolved variants through frozen transport', () => {
    const iconUrl = 'asset://localhost/icon.png';
    const previewUrl = 'asset://localhost/photo.png';
    const job: SnapshotRenderJob = {
      pageId: 'root', markdown: '', theme: 'dark',
      appearance: { italicFont: false, tableHeaderRow: false, tableHeaderColumn: false,
        preserveBulletStyle: true, emojiLists: true, dateFormat: 'relative', locale: 'en-US', timeZone: 'UTC' },
      wikiLinks: [
        [['Note', null], { status: 'resolved', pageId: 'note', displayLabel: 'Note', icon: 'note', emoji: '📄', iconUrl }],
        [['Folder/', null], { status: 'resolved', targetKind: 'folder', targetId: 'folder', displayLabel: 'Folder', icon: 'folder', emoji: '📁', iconUrl }],
        [['photo.png', null], { status: 'resolved', targetKind: 'image', targetId: 'photo', displayLabel: 'photo.png', icon: 'image', emoji: null, previewUrl }],
        [['Missing', null], { status: 'unresolved', displayLabel: 'Missing' }],
        [['Duplicate', null], { status: 'ambiguous', displayLabel: 'Duplicate' }],
      ],
      embedImages: [], embedPdfs: [], pageEmbeds: [], images: [], tags: [],
      frozenMedia: [
        { url: iconUrl, mime: 'image/png', sha256: 'icon', base64: 'AQID' },
        { url: previewUrl, mime: 'image/png', sha256: 'preview', base64: 'BAUG' },
      ],
    };
    let missed = 0;
    const resolve = createSnapshotResolvers(job, () => { missed++; }).resolveWikiLink?.();
    expect(resolve).toBeDefined();
    const note = resolve!('Note', null);
    expect(note).toMatchObject({ status: 'resolved', pageId: 'note', emoji: '📄', iconUrl: 'data:image/png;base64,AQID' });
    expect(note).not.toHaveProperty('previewUrl');
    expect(note).not.toHaveProperty('targetId');
    expect(resolve!('Folder/', null)).toMatchObject({ targetKind: 'folder', targetId: 'folder', emoji: '📁', iconUrl: 'data:image/png;base64,AQID' });
    expect(resolve!('Folder/', null)).not.toHaveProperty('previewUrl');
    expect(resolve!('photo.png', null)).toMatchObject({ targetKind: 'image', targetId: 'photo', previewUrl: 'data:image/png;base64,BAUG' });
    expect(resolve!('photo.png', null)).not.toHaveProperty('iconUrl');
    expect(resolve!('Missing', null)).toEqual({ status: 'unresolved', displayLabel: 'Missing', activate: expect.any(Function) });
    expect(resolve!('Duplicate', null)).toEqual({ status: 'ambiguous', displayLabel: 'Duplicate', activate: expect.any(Function) });
    expect(note.activate()).toBeUndefined();
    expect(missed).toBe(0);
    const incomplete = createSnapshotResolvers({ ...job, frozenMedia: [] }, () => { missed++; }).resolveWikiLink?.();
    expect(() => incomplete!('Note', null)).toThrow('incomplete');
    expect(() => incomplete!('photo.png', null)).toThrow('incomplete');
    expect(missed).toBe(2);
  });
});
