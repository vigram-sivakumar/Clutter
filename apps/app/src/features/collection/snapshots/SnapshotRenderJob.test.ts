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
});
