import { describe, expect, it } from 'vitest';

import { embedPageRow, embedResourceRow } from './embedCompletionRow';
import type { EmbedResourceSuggestion } from './embedSuggestion';

const resource = (overrides: Partial<EmbedResourceSuggestion> = {}): EmbedResourceSuggestion => ({
  kind: 'resource',
  path: 'Images/hero.png',
  title: 'hero.png',
  breadcrumb: 'Images',
  resourceKind: 'image',
  ...overrides,
});

describe('embedResourceRow', () => {
  it('shows an image as its own picture, over its folder, in the Assets section', () => {
    const { row, section } = embedResourceRow(resource({ previewUrl: 'app:///vault/Images/hero.png' }));

    expect(row).toMatchObject({ title: 'hero.png', path: 'Images', thumbnail: 'app:///vault/Images/hero.png' });
    expect(section?.name).toBe('Assets');
  });

  it('shows a PDF icon in the Assets section without generating a preview', () => {
    const { row, section } = embedResourceRow(resource({ resourceKind: 'pdf', title: 'plan.pdf', previewUrl: 'blob:none' }));

    expect(row.thumbnail).toBeUndefined();
    expect(row.iconSvg).toBeTruthy();
    expect(section?.name).toBe('Assets');
  });

  it('has no thumbnail, only the icon, without a preview URL', () => {
    const { row } = embedResourceRow(resource());

    expect(row.thumbnail).toBeUndefined();
    expect(row.iconSvg).toBeTruthy();
  });
});

describe('embedPageRow', () => {
  it('shows a note as it reads after [[ — its name over its folder, in the Notes section', () => {
    const { row, section } = embedPageRow({ kind: 'page', path: 'Projects/Roadmap', title: 'Roadmap', breadcrumb: 'Projects' });

    expect(row).toMatchObject({ title: 'Roadmap', path: 'Projects' });
    expect(section?.name).toBe('Notes');
  });

  it('shows a Daily Note by its title, with no path, in the Daily notes section', () => {
    const { row, section } = embedPageRow({ kind: 'page', path: '2020-08-24', title: '2020-08-24', breadcrumb: null, dailyNote: true });

    expect(row.title).toBe('Mon, 24 August 2020');
    expect(row.path).toBeUndefined();
    expect(section?.name).toBe('Daily notes');
  });

  it('orders the same sections as WikiLink, omitting Folders', () => {
    const rank = (s?: { rank?: number | string }) => Number(s?.rank);
    const sections = [
      embedPageRow({ kind: 'page', path: 'N', title: 'N', breadcrumb: null }).section,
      embedPageRow({ kind: 'page', path: '2020-08-24', title: '2020-08-24', breadcrumb: null, dailyNote: true }).section,
      embedResourceRow(resource()).section,
      embedResourceRow(resource({ resourceKind: 'pdf' })).section,
    ];
    expect(sections.map((s) => s?.name)).toEqual(['Notes', 'Daily notes', 'Assets', 'Assets']);
    expect(sections.map(rank)).toEqual([...sections.map(rank)].sort((a, b) => a - b));
    expect(new Set(sections.map(rank)).size).toBe(3);
    expect(sections[2]).toBe(sections[3]);
  });
});

describe('embed rows keep their grouped, path-showing layout', () => {
  it('a note keeps its section and its path; an asset keeps its section and path', () => {
    const note = embedPageRow({ kind: 'page', path: 'Projects/Roadmap', title: 'Roadmap', breadcrumb: 'Projects' });
    const image = embedResourceRow(resource());

    expect(note.section?.name).toBe('Notes');
    expect(note.row.path).toBe('Projects');
    expect(image.section?.name).toBe('Assets');
    expect(image.row.path).toBe('Images');
  });
});
