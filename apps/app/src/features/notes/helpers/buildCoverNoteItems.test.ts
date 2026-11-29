import { describe, expect, it } from 'vitest';

import type { Page } from '@core/vault/models/Page';
import { formatDailyNoteTitle } from '@core/presentation/formatDailyNoteTitle';
import { getPageIcon } from '@core/presentation/getPageIcon';
import { buildCoverNoteItems } from './buildCoverNoteItems';

const page = (id: string, name: string, icon: string | null = null, type = 'note') =>
  ({ id, name, type, metadata: { icon } }) as unknown as Page;

import type { Folder } from '@core/vault/models/Folder';

const noFolders = () => undefined;
const folder = (id: string, name: string, parentId: string | null) =>
  ({ id, name, parentId, metadata: { icon: null } }) as unknown as Folder;

describe('buildCoverNoteItems', () => {
  it('lists every page as a flat, alphabetical row with its own emoji and the note icon', () => {
    const items = buildCoverNoteItems([page('b', 'beta', '🚀'), page('a', 'Alpha')], noFolders);

    expect(items).toEqual([
      { id: 'a', title: 'Alpha', emoji: null, icon: 'note', level: 0, parentId: null, section: 'Notes' },
      { id: 'b', title: 'beta', emoji: '🚀', icon: 'note', level: 0, parentId: null, section: 'Notes' },
    ]);
  });

  it('uses the committed display name for the picker without changing identity or daily dates', () => {
    const a = page('a', 'Alpha');
    const b = page('b', 'Beta');
    const d = page('d', '2026-08-02', null, 'daily-note');
    const effective = { getPage: (id: string) => ({ name: id === 'a' ? 'Zulu' : id === 'd' ? 'Wrong date' : 'Beta' }) } as never;
    const items = buildCoverNoteItems([a, b, d], noFolders, effective);
    expect(items.map(item => [item.id, item.title])).toEqual([
      ['b', 'Beta'], ['a', 'Zulu'], ['d', formatDailyNoteTitle('2026-08-02')],
    ]);
    expect(a.name).toBe('Alpha');
  });

  it('shows a daily note as its date title with the daily note icon', () => {
    const [item] = buildCoverNoteItems([page('d', '2026-08-02', null, 'daily-note')], noFolders);

    expect(item!.title).toBe(formatDailyNoteTitle('2026-08-02'));
    expect(item!.icon).toBe(getPageIcon('daily-note', false));
    expect(item!.emoji).toBeNull();
  });

  it('makes a daily note findable by its other date spellings, and a note only by its title', () => {
    const items = buildCoverNoteItems([page('d', '2020-08-24', null, 'daily-note'), page('n', 'Alpha')], noFolders);
    const [note, daily] = items;

    expect(note!).not.toHaveProperty('searchText');
    expect(daily!.searchText).toContain('2020-08-24');
    expect(daily!.searchText).toContain('Mon, 24 August 2020');
  });

  it("carries the note's folder chain, root-first, as ancestors", () => {
    const folders = new Map([
      ['projects', folder('projects', 'Projects', null)],
      ['a', folder('a', 'Project A', 'projects')],
    ]);
    const nested = { ...page('n', 'Sprint planning'), parentId: 'a' } as unknown as Page;
    const [item] = buildCoverNoteItems([nested], (id) => folders.get(id));

    expect(item!.ancestors).toEqual([
      { id: 'projects', title: 'Projects', emoji: null },
      { id: 'a', title: 'Project A', emoji: null },
    ]);
  });

  it('gives a daily note no path, even inside a folder', () => {
    const folders = new Map([['daily', folder('daily', 'Daily Notes', null)]]);
    const daily = { ...page('d', '2026-08-02', null, 'daily-note'), parentId: 'daily' } as unknown as Page;
    const [item] = buildCoverNoteItems([daily], (id) => folders.get(id));

    expect(item!.ancestors).toBeUndefined();
  });

  it('lists notes first, then daily notes, each alphabetical, tagged with their section', () => {
    const items = buildCoverNoteItems(
      [page('d2', '2026-08-03', null, 'daily-note'), page('z', 'Zed'), page('d1', '2026-08-02', null, 'daily-note'), page('a', 'Alpha')],
      noFolders
    );

    expect(items.map((item) => item.id)).toEqual(['a', 'z', 'd1', 'd2']);
    expect(items.map((item) => item.section)).toEqual(['Notes', 'Notes', 'Daily notes', 'Daily notes']);
  });
});
