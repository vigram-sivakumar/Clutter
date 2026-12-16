// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { decodeClipboardRepresentations } from './clipboardRepresentations';
import { chooseCellRepresentation, chooseDocumentRepresentation } from './clipboardRepresentationPolicy';
import { CLUTTER_TABLE_MIME } from '@shared/clipboard/clipboardSnapshot';
import { clearClipboardTextEvidence, recordClipboardText } from '@shared/clipboard/clipboardProvenance';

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


describe('target admission', () => {
  it('uses the same grid for text insertion or cell replacement according to target', () => {
    const value = input({ [CLUTTER_TABLE_MIME]: JSON.stringify({ kind: 'clutter-table-range', rows: [['**A**']] }) });
    expect(chooseCellRepresentation(value, { editing: true, readOnly: false })).toEqual({ kind: 'text', markdown: '**A**' });
    expect(chooseCellRepresentation(value, { editing: false, readOnly: false })).toEqual({ kind: 'grid', grid: [['**A**']] });
    expect(chooseCellRepresentation(value, { editing: false, readOnly: true })).toEqual({ kind: 'empty', reason: 'read-only' });
  });
  it('does not expand a grid from ambiguous tabbed prose', () => {
    const value = input({ 'text/plain': 'A\tB\nordinary paragraph' });
    expect(chooseCellRepresentation(value, { editing: true, readOnly: false })).toEqual({ kind: 'text', markdown: 'A\tB<br>ordinary paragraph' });
    expect(chooseCellRepresentation(value, { editing: false, readOnly: false })).toEqual({ kind: 'grid', grid: [['A\tB<br>ordinary paragraph']] });
  });
  it('admits a real grid with an empty leading column at a cell target', () => {
    const value = input({ 'text/plain': '\tA\n\tB' });
    expect(chooseCellRepresentation(value, { editing: false, readOnly: false })).toEqual({ kind: 'grid', grid: [['', 'A'], ['', 'B']] });
    expect(chooseDocumentRepresentation(value, root).strategy).toBe('default');
  });
  it('blocks custom multi-range insertion and keeps native text admission', () => {
    const multi = { ...root, selectionRanges: 2 };
    expect(chooseDocumentRepresentation(input({ 'text/plain': 'A\tB' }), multi).reason).toBe('selection-blocked');
    expect(chooseDocumentRepresentation(input({ 'text/html': '<b>Bold</b>', 'text/plain': 'Bold' }), multi).reason).toBe('selection-blocked');
    expect(chooseDocumentRepresentation(input({ 'text/plain': 'ordinary' }), multi).strategy).toBe('default');
    expect(chooseDocumentRepresentation(input({ 'text/html': '<b>Bold</b>', 'text/plain': 'Bold' }), { ...root, semanticSelection: true }).strategy).toBe('richHtml');
    expect(chooseDocumentRepresentation(input({ 'text/html': '<p>Text<img src="data:image/png;base64,AAAA"></p>' }), { ...root, semanticSelection: true }).reason).toBe('selection-blocked');
  });
  it('admits pure rich Markdown independently of file storage', () => {
    expect(chooseDocumentRepresentation(input({ 'text/html': '<b>Bold</b>' }), { ...root, canEmbed: false })).toMatchObject({ strategy: 'richHtml', pieces: [{ kind: 'markdown', text: '**Bold**' }] });
  });
});

describe('copy representation round-trip', () => {
  it('accepts legacy and versioned grids, rejects unknown versions and ragged versioned grids', () => {
    for (const version of [undefined, 1]) {
      expect(input({ [CLUTTER_TABLE_MIME]: JSON.stringify({ kind: 'clutter-table-range', version, rows: [['A', '']] }) }).grid('cell')?.grid).toEqual([['A', '']]);
    }
    for (const payload of [{ version: 2, rows: [['A']] }, { version: 1, rows: [['A'], ['B', 'C']] }]) {
      expect(() => input({ [CLUTTER_TABLE_MIME]: JSON.stringify({ kind: 'clutter-table-range', ...payload }) }).grid('cell')).toThrow();
    }
  });
  it('treats source-only copied tabs and real line breaks as scalar cell text', () => {
    const text = 'A\tB\nC\tD';
    try {
      recordClipboardText(text, 'source');
      expect(chooseCellRepresentation(input({ 'text/plain': text }), { editing: true, readOnly: false }))
        .toEqual({ kind: 'text', markdown: 'A\tB<br>C\tD' });
      expect(chooseCellRepresentation(input({ 'text/plain': text, 'text/html': '<table><tr><td>A</td><td>B</td></tr></table>' }), { editing: true, readOnly: false }))
        .toEqual({ kind: 'grid', grid: [['A', 'B']] });
    } finally { clearClipboardTextEvidence(); }
  });
  it('keeps source-only copied tabs literal without suppressing grid or HTML alternatives', () => {
    const text = 'A\tB\nC\tD';
    try {
      recordClipboardText(text, 'source');
      expect(chooseDocumentRepresentation(input({ 'text/plain': text }), root).strategy).toBe('default');
      expect(chooseDocumentRepresentation(input({ 'text/plain': text, 'text/html': '<table><tr><td>A</td><td>B</td></tr></table>' }), root).strategy).toBe('tableCreate');
      recordClipboardText(text, 'grid');
      expect(chooseDocumentRepresentation(input({ 'text/plain': text }), root).strategy).toBe('tableCreate');
    } finally { clearClipboardTextEvidence(); }
  });
});


describe('URI-only and HTML-only fallback', () => {
  const cell = { editing: true, readOnly: false } as const;
  it('imports supported URI lists in order without comments or duplicate plain text', () => {
    const uri = '# comment\r\nhttps://example.com/a\r\nmailto:a@example.com\r\n';
    expect(chooseDocumentRepresentation(input({ 'text/uri-list': uri }), root))
      .toMatchObject({ strategy: 'uriText', reason: 'uri-list', text: 'https://example.com/a\nmailto:a@example.com' });
    expect(chooseCellRepresentation(input({ 'text/uri-list': uri }), cell))
      .toEqual({ kind: 'text', markdown: 'https://example.com/a<br>mailto:a@example.com' });
    expect(chooseDocumentRepresentation(input({ 'text/uri-list': uri, 'text/plain': 'caption' }), root).strategy).toBe('default');
  });
  it('refuses unsupported or malformed URI-only lists without partial insertion', () => {
    for (const uri of ['file:///tmp/a', 'javascript:alert(1)', 'https://', 'https://example.com\nfile:///tmp/a']) {
      expect(chooseDocumentRepresentation(input({ 'text/uri-list': uri }), root).reason).toBe('unsupported-format');
      expect(chooseCellRepresentation(input({ 'text/uri-list': uri }), cell)).toEqual({ kind: 'empty', reason: 'unsupported-format' });
    }
  });
  it('accepts a plain HTML-only scalar and reports malformed grids in the cell policy', () => {
    expect(chooseCellRepresentation(input({ 'text/html': '<div>hello</div>' }), cell)).toEqual({ kind: 'text', markdown: 'hello' });
    expect(chooseCellRepresentation(input({ [CLUTTER_TABLE_MIME]: '{broken' }), cell)).toEqual({ kind: 'empty', reason: 'invalid-grid' });
  });
});


describe('whole-table Markdown and grid destination parity', () => {
  const source = '| Name | Role |\n| :--- | ---: |\n| **John** | First<br><br>Last |\n| Sam | a\\|b |';
  const grid = [['Name', 'Role'], ['**John**', 'First<br><br>Last'], ['Sam', 'a\\|b']];
  const editing = { editing: true, readOnly: false } as const;
  it('decodes complete same-session Markdown source as a grid only at structural targets', () => {
    try {
      recordClipboardText(source, 'source');
      const value = input({ 'text/plain': source });
      expect(chooseCellRepresentation(value, editing)).toEqual({ kind: 'grid', grid });
      expect(chooseCellRepresentation(value, { ...editing, editing: false })).toEqual({ kind: 'grid', grid });
      expect(chooseDocumentRepresentation(value, root)).toMatchObject({ strategy: 'tableCreate', table: { source: 'markdown', grid, markdown: source } });
      expect(chooseDocumentRepresentation(value, { ...root, semanticSelection: true })).toMatchObject({ strategy: 'tableCreate' });
      expect(chooseDocumentRepresentation(value, { ...root, context: 'code' })).toMatchObject({ strategy: 'default' });
      expect(chooseDocumentRepresentation(value, { ...root, context: 'list' })).toMatchObject({ strategy: 'default' });
    } finally { clearClipboardTextEvidence(); }
  });
  it('gives an exact Markdown table the same grid as internal, HTML or TSV multi-cell data', () => {
    for (const value of [
      input({ 'text/plain': '| A | B |\n| --- | --- |\n| C | D |' }),
      input({ [CLUTTER_TABLE_MIME]: JSON.stringify({ kind: 'clutter-table-range', version: 1, rows: [['A', 'B'], ['C', 'D']] }) }),
      input({ 'text/plain': 'A\tB\nC\tD' }),
      input({ 'text/html': '<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>' }),
    ]) expect(chooseCellRepresentation(value, editing)).toEqual({ kind: 'grid', grid: [['A', 'B'], ['C', 'D']] });
  });
  it('recognises a whole one-cell table as a structural replacement, not inline text', () => {
    expect(chooseCellRepresentation(input({ 'text/plain': '| A |\n| --- |' }), editing)).toEqual({ kind: 'grid', grid: [['A']], wholeTable: true });
  });
  it('keeps a mixed document and incomplete pipe text scalar in a cell', () => {
    for (const text of [source + '\n\nAfter', 'Before\n\n' + source, '| A | B |\nnot a separator', '```md\n' + source + '\n```']) {
      expect(chooseCellRepresentation(input({ 'text/plain': text }), editing).kind).toBe('text');
    }
  });
  it('does not steal richer HTML table alternatives or reinterpret explicit blank blocks as root table-only source', () => {
    expect(chooseDocumentRepresentation(input({ 'text/plain': source, 'text/html': '<table><tr><td>HTML</td></tr></table>' }), root).table?.source).toBe('html');
    expect(chooseDocumentRepresentation(input({ 'text/plain': '\n' + source + '\n\n' }), root).strategy).toBe('default');
  });
});
