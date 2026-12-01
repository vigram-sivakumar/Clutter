import { describe, expect, it } from 'vitest';
import { assetCompletionRow } from './assetCompletionRow';
import { COMPLETION_ICONS } from './completionIcons';
import { COMPLETION_SECTIONS } from './completionSections';

describe('assetCompletionRow', () => {
  it('shows an image in Assets using the common thumbnail slot', () => {
    const { row, section } = assetCompletionRow({ assetKind: 'image', title: 'hero', breadcrumb: 'Assets', previewUrl: 'app:///hero.png' });
    expect(row).toEqual({ iconSvg: COMPLETION_ICONS.image, thumbnail: 'app:///hero.png', title: 'hero', path: 'Assets' });
    expect(section).toBe(COMPLETION_SECTIONS.assets);
  });

  it('shows a PDF icon, not an async first-page preview, in the same section', () => {
    const { row, section } = assetCompletionRow({ assetKind: 'pdf', title: 'plan', breadcrumb: null, previewUrl: 'blob:none' });
    expect(row.thumbnail).toBeUndefined();
    expect(row.iconSvg).toBe(COMPLETION_ICONS.pdf);
    expect(section).toBe(COMPLETION_SECTIONS.assets);
  });

  it('uses the normal image icon without a preview URL', () => {
    const { row, section } = assetCompletionRow({ assetKind: 'image', title: 'a', breadcrumb: null });
    expect(row.thumbnail).toBeUndefined();
    expect(row.iconSvg).toBe(COMPLETION_ICONS.image);
    expect(section).toBe(COMPLETION_SECTIONS.assets);
  });
});
