// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { decodeClipboardRepresentations } from './clipboardRepresentations';
import { chooseDocumentRepresentation } from './clipboardRepresentationPolicy';
import { CLUTTER_TABLE_MIME } from '@shared/helpers/clipboardSnapshot';

function input(values: Record<string, string>) {
  return decodeClipboardRepresentations({ getData: type => values[type] ?? '' });
}
const root = { context: null, canEmbed: true, readOnly: false } as const;

describe('shared clipboard candidates and document policy', () => {
  it('reuses one HTML decode across grid, scalar and document projections', () => {
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString');
    try {
      const value = input({ 'text/html': '<b>Bold</b>', 'text/plain': 'Bold' });
      expect(value.grid('cell')).toBeNull();
      expect(value.scalar()).toEqual({ source: 'html', markdown: '**Bold**' });
      expect(chooseDocumentRepresentation(value, root)).toMatchObject({ strategy: 'richHtml', reason: 'structured-html' });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally { spy.mockRestore(); }
  });
  it('does not parse HTML for a validated internal grid or read-only target', () => {
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString');
    try {
      const value = input({ [CLUTTER_TABLE_MIME]: JSON.stringify({ kind: 'clutter-table-range', rows: [['exact']] }), 'text/html': '<b>other</b>' });
      expect(value.grid('cell')).toEqual({ source: 'internal', grid: [['exact']] });
      expect(chooseDocumentRepresentation(value, root).reason).toBe('internal-grid');
      expect(chooseDocumentRepresentation(value, { ...root, readOnly: true }).reason).toBe('read-only');
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });
  it('preserves fail-closed admission for malformed internal MIME', () => {
    const value = input({ [CLUTTER_TABLE_MIME]: '{broken', 'text/plain': 'A\tB' });
    expect(chooseDocumentRepresentation(value, root)).toMatchObject({ strategy: 'empty', reason: 'invalid-grid' });
    expect(() => value.grid('cell')).toThrow();
  });
  it('does not create a grid in literal code or duplicate alternate representations', () => {
    const value = input({ 'text/plain': 'a\tb\nc\td', 'text/html': '<table><tr><td>A</td><td>B</td></tr></table>' });
    expect(chooseDocumentRepresentation(value, { ...root, context: 'code' })).toMatchObject({ strategy: 'default', reason: 'native-text' });
    expect(chooseDocumentRepresentation(value, root)).toMatchObject({ strategy: 'tableCreate', reason: 'html-grid', table: { grid: [['A', 'B']] } });
  });
});
