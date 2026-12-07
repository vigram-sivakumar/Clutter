import { describe, expect, it } from 'vitest';
import { normalizeIconPatch, isIconImageReference } from './iconPatch';

describe('image identity patch', () => {
  it('clears the opposite identity and leaves unrelated edits alone', () => {
    expect(normalizeIconPatch({ icon: '🚀' })).toEqual({ icon: '🚀', iconImage: null });
    expect(normalizeIconPatch({ iconImage: 'Assets/hero.png' })).toEqual({ icon: null, iconImage: 'Assets/hero.png' });
    expect(normalizeIconPatch({ icon: null })).toEqual({ icon: null, iconImage: null });
    const unrelated = { icon: undefined, description: 'preserved' };
    expect(normalizeIconPatch(unrelated)).toBe(unrelated);
    expect(() => normalizeIconPatch({ icon: '🚀', iconImage: 'Assets/hero.png' })).toThrow();
  });
  it.each(['/tmp/a.png', '../a.png', 'Assets/../a.png', 'https://example.com/a.png', 'Assets/a.pdf', 'C:/a.png'])('rejects %s', (path) => {
    expect(isIconImageReference(path)).toBe(false);
    expect(() => normalizeIconPatch({ iconImage: path })).toThrow();
  });
  it('a guarded reference rewrite changes the image path without clearing a surviving emoji', () => {
    const patch = { iconImage: 'Docs/logo.png' };
    expect(normalizeIconPatch(patch, 'reference-rewrite')).toBe(patch);
    expect(() => normalizeIconPatch({ icon: '🚀', ...patch }, 'reference-rewrite')).toThrow('reference rewrite');
    expect(() => normalizeIconPatch({ iconImage: null }, 'reference-rewrite')).toThrow('reference rewrite');
    expect(() => normalizeIconPatch({ iconImage: '../logo.png' }, 'reference-rewrite')).toThrow('reference rewrite');
    expect(normalizeIconPatch(patch)).toEqual({ icon: null, iconImage: 'Docs/logo.png' });
  });
  it('allows supported vault-relative image names', () => {
    expect(isIconImageReference('Assets/Logo #1.png')).toBe(true);
  });
});
