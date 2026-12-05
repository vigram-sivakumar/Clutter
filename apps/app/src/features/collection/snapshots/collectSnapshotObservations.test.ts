import { describe, expect, it, vi } from 'vitest';
import { collectSnapshotObservations } from './collectSnapshotObservations';
import type { SnapshotResolvers } from './SnapshotRenderSurface';

function fixture() {
  let label = 'Target';
  let nested = 'Nested #work';
  let resolved = false;
  const activate = vi.fn();
  const resolvers: SnapshotResolvers = {
    resolveWikiLink: () => (path, alias) => path === 'Missing' && !resolved
      ? { status: 'unresolved', displayLabel: path, activate }
      : { status: 'resolved', displayLabel: alias ?? label, pageId: path, icon: 'note', emoji: null, activate },
    resolveTag: () => name => ({ status: 'resolved', displayLabel: name, activate }),
    resolveEmbedImage: () => (path) => path.endsWith('.png')
      ? { status: 'image', url: 'asset://localhost/image.png', copyUrl: path, alt: 'image' }
      : { status: 'unresolved', alt: path },
    resolveEmbedPdf: () => () => ({ status: 'non-pdf' }),
    resolvePageEmbed: () => path => ({
      status: 'resolved', pageId: path, title: path, markdown: nested, icon: 'note', emoji: null,
    }),
    resolveImageSrc: () => () => ({ status: 'unresolved' }),
    resolveDate: () => () => ({ activate }),
  };
  return {
    resolvers, activate,
    rename() { label = 'New title'; },
    editNested(value: string) { nested = value; },
    resolveMissing() { resolved = true; },
  };
}

describe('snapshot semantic observation collection', () => {
  it('uses exact resolver arguments, deduplicates and does not transport or call activation', () => {
    const f = fixture();
    const result = collectSnapshotObservations('root', '[[Target|Alias]] [[Target|Alias]] #work', f.resolvers);
    expect(result.observations.wikiLinks).toEqual([[['Target', 'Alias'], {
      status: 'resolved', displayLabel: 'Alias', pageId: 'Target', icon: 'note', emoji: null,
    }]]);
    expect(result.observations.tags).toEqual([[['work'], { status: 'resolved', displayLabel: 'work' }]]);
    expect(result.matchesCurrent()).toBe(true);
    expect(f.activate).not.toHaveBeenCalled();
  });

  it('invalidates labels and unresolved targets without any root body change', () => {
    const f = fixture();
    const result = collectSnapshotObservations('root', '[[Target]] [[Missing]]', f.resolvers);
    expect(result.matchesCurrent()).toBe(true);
    f.resolveMissing();
    expect(result.matchesCurrent()).toBe(false);
    const next = collectSnapshotObservations('root', '[[Target]] [[Missing]]', f.resolvers);
    f.rename();
    expect(next.matchesCurrent()).toBe(false);
  });

  it('follows nested note sections and invalidates their changed content', () => {
    const f = fixture();
    const result = collectSnapshotObservations('root', '![[Embedded#Section]]', f.resolvers);
    expect(result.observations.pageEmbeds[0]?.[0]).toEqual(['Embedded#Section']);
    expect(result.observations.tags[0]?.[0]).toEqual(['work']);
    f.editNested('Changed content');
    expect(result.matchesCurrent()).toBe(false);
  });

  it('uses the shared ancestry guard for circular embeds', () => {
    const f = fixture();
    f.editNested('![[Nested]] ![[root]] #work');
    const result = collectSnapshotObservations('root', '![[Nested]]', f.resolvers);
    expect(result.observations.pageEmbeds).toHaveLength(2);
    expect(result.observations.tags).toHaveLength(1);
  });

  it('locates table WikiLinks and tags through existing cell source, not code spans', () => {
    const f = fixture();
    const result = collectSnapshotObservations('root', [
      '| Link | Tag |', '| --- | --- |', '| [[Target\\|Alias]] | #work |',
      '', '`[[Ignored]] #ignored`', '', '```md', '[[Ignored]]', '```',
    ].join('\n'), f.resolvers);
    expect(result.observations.wikiLinks.map(([args]) => args)).toEqual([['Target', 'Alias']]);
    expect(result.observations.tags.map(([args]) => args)).toEqual([['work']]);
  });

  it('records image source and embed resolution independently', () => {
    const f = fixture();
    const result = collectSnapshotObservations('root', '![Photo](https://example.com/a.png)\n\n![[photo.png]]', f.resolvers);
    expect(result.observations.images[0]?.[0]).toEqual(['https://example.com/a.png']);
    expect(result.observations.embedImages[0]?.[1]).toMatchObject({ status: 'image' });
    expect(result.observations.pageEmbeds).toHaveLength(0);
  });

  it('rejects traversal beyond its budget instead of silently truncating evidence', () => {
    const f = fixture();
    expect(() => collectSnapshotObservations('root', 'a'.repeat(512001), f.resolvers)).toThrow('budget');
  });
});
