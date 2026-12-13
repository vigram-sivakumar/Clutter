// @vitest-environment jsdom
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it, vi } from 'vitest';

import { markdownLanguageExtension } from '../markdownLanguage';
import { classifyPaste, type PasteStrategy } from './pasteClassification';

const png = new File([new Uint8Array([1])], 'a.png', { type: 'image/png' });
const pdf = new File([new Uint8Array([2])], 'b.pdf', { type: 'application/pdf' });
const docx = new File([new Uint8Array([3])], 'c.docx', { type: 'application/msword' });

const TABLE_HTML = '<table><tr><td>a</td><td>b</td></tr></table>';
const TWO_TABLES = '<table><tr><td>a</td></tr></table><table><tr><td>b</td></tr></table>';
const RICH = '<p>x <b>y</b></p>';

function clipboard(payload: { text?: string; html?: string; files?: File[]; uriList?: string; internal?: string }): DataTransfer {
  return {
    files: payload.files ?? [],
    getData: (type: string) =>
      type === 'text/plain' ? (payload.text ?? '') : type === 'text/html' ? (payload.html ?? '') : type === 'text/uri-list' ? (payload.uriList ?? '') : type === 'application/x-clutter-table' ? (payload.internal ?? '') : '',
  } as unknown as DataTransfer;
}

function stateAt(doc: string, caret: number, options: { readOnly?: boolean } = {}): EditorState {
  const state = EditorState.create({
    doc,
    selection: { anchor: caret },
    extensions: [markdownLanguageExtension(), EditorState.readOnly.of(options.readOnly === true)],
  });
  ensureSyntaxTree(state, doc.length, 5000);
  return state;
}

const TSV = 'a\tb\nc\td';

function strategy(payload: Parameters<typeof clipboard>[0], doc = 'Start middle', caret = 5, options: { readOnly?: boolean; canEmbed?: boolean } = {}): PasteStrategy {
  return classifyPaste(clipboard(payload), { state: stateAt(doc, caret, options), canEmbed: options.canEmbed ?? true }).strategy;
}

describe('classifyPaste — one strategy per clipboard and context', () => {
  it.each<[string, Parameters<typeof clipboard>[0], PasteStrategy]>([
    ['tab-separated text', { text: TSV }, 'tableCreate'],
    ['an HTML table', { html: TABLE_HTML, text: TSV }, 'tableCreate'],
    ['Clutter\'s own table', { internal: JSON.stringify({ kind: 'clutter-table-range', rows: [['a', 'b']] }) }, 'tableCreate'],
    ['an image', { files: [png], text: '' }, 'files'],
    ['a PDF with text', { files: [pdf], text: 'caption' }, 'files'],
    ['rich HTML', { html: RICH, text: 'x y' }, 'richHtml'],
    ['two bare HTML tables', { html: TWO_TABLES, text: 'a\nb' }, 'richHtml'],
    ['a table with text around it', { html: `<p>intro</p>${TABLE_HTML}`, text: 'intro' }, 'richHtml'],
    ['plain text', { text: 'hello' }, 'default'],
    ['a URI list', { uriList: 'https://e.com' }, 'uriText'],
    ['non-rich HTML with text', { html: '<div>x</div>', text: 'x' }, 'default'],
    ['an empty clipboard', {}, 'empty'],
    ['HTML with no text', { html: '<div></div>' }, 'empty'],
    ['an unsupported file with no text', { files: [docx], text: '' }, 'empty'],
    ['an unsupported file with its name as text', { files: [docx], text: 'c.docx' }, 'default'],
  ])('ordinary text: %s', (_name, payload, expected) => {
    expect(strategy(payload)).toBe(expected);
  });

  it.each(['https://example.com/photo.png', 'https://example.com/PHOTO.JPEG?width=800#preview', 'example.com/photo.webp'])(
    'admits a bare image URL in ordinary prose: %s', url => {
      expect(strategy({ text: url }, '', 0)).toBe('imageUrl');
    });
  it('keeps other URLs, partial source edits and protected contexts on their existing route', () => {
    const url = 'https://example.com/photo.png';
    for (const doc of ['# ', '- ', '> ', '**text**', '![Text]()', '```\ncode\n```']) {
      const caret = doc === '**text**' ? 4 : doc === '![Text]()' ? 8 : doc.startsWith('```') ? 8 : doc.length;
      expect(strategy({ text: url }, doc, caret)).toBe('default');
    }
    expect(strategy({ text: 'https://example.com/download?name=photo.png' }, '', 0)).toBe('default');
    expect(strategy({ text: 'https://example.com/photo' }, '', 0)).toBe('default');
    expect(strategy({ uriList: url }, '', 0)).toBe('imageUrl');
    expect(strategy({ text: url, files: [png] }, '', 0)).toBe('files');
  });

  it('imports HTML-only plain content instead of discarding it', () => {
    const result = classifyPaste(clipboard({ html: '<div>First</div><div>Second</div>' }), { state: stateAt('', 0), canEmbed: true });
    expect(result).toMatchObject({ strategy: 'richHtml', reason: 'html-only-text',
      pieces: [{ kind: 'markdown', text: 'First\n\nSecond' }] });
    expect(strategy({ text: 'First', html: '<div>First</div>' })).toBe('default');
  });

  it('preserves an exact pipe table rather than interpreting its rich text wrapper as prose', () => {
    const text = '| A | B |\n| --- | --- |\n| X | first\n\nlast |';
    expect(strategy({ text, html: '<p><b>| A | B |</b></p><p>| --- | --- |</p><p>| X | first</p><p>last |</p>' })).toBe('default');
    expect(strategy({ text, html: TABLE_HTML })).toBe('tableCreate');
  });

  it('declines tab-indented blocks and mixed prose as root spreadsheet grids', () => {
    expect(strategy({ text: '\tindented\n\tblock' })).toBe('default');
    expect(strategy({ text: 'a\tb\nplain paragraph' })).toBe('default');
  });

  it('does not fall through to another writer for malformed internal data at a table insertion site', () => {
    expect(strategy({ internal: '{"kind":"clutter-table-range","rows":[[42]]}', text: TSV })).toBe('empty');
  });

  it('files lose to a grid, but win when the grid cannot be used where the caret is', () => {
    expect(strategy({ files: [png], html: TABLE_HTML, text: TSV })).toBe('tableCreate');
    expect(strategy({ files: [png], html: TABLE_HTML, text: TSV }, '- item', 4)).toBe('files');
  });

  it.each<[string, string, number]>([
    ['a bullet item', '- item one', 6],
    ['an ordered item', '1. item one', 7],
    ['a blockquote', '> quoted', 5],
  ])('in %s a grid creates no table and a table in HTML is not converted', (_name, doc, caret) => {
    expect(strategy({ text: TSV }, doc, caret)).toBe('default');
    expect(strategy({ html: TABLE_HTML, text: TSV }, doc, caret)).toBe('default');
    expect(strategy({ html: TWO_TABLES, text: 'a\nb' }, doc, caret)).toBe('default');
    expect(strategy({ html: RICH, text: 'x y' }, doc, caret)).toBe('richHtml');
  });

  it.each([0, 3, 8])('admits a grid in detached prose after a lazy list item at offset %i', offset => {
    const doc = '1. Parent\nDetached prose';
    const result = classifyPaste(clipboard({ html: TABLE_HTML, text: TSV }), {
      state: stateAt(doc, doc.indexOf('Detached') + offset), canEmbed: true,
    });
    expect(result).toMatchObject({ strategy: 'tableCreate', context: null });
  });

  it('keeps genuinely owned list and standard quote continuations contextual', () => {
    for (const doc of ['1. Parent\n    Child', '> Quote', '>> Quote']) {
      const result = classifyPaste(clipboard({ text: TSV }), {
        state: stateAt(doc, doc.length), canEmbed: true,
      });
      expect(result.strategy).toBe('default');
      expect(result.context).toBe(doc.startsWith('1.') ? 'list' : 'quote');
    }
  });

  it('classifies a leading literal quotation mark as ordinary root prose', () => {
    const doc = '" Quote';
    const result = classifyPaste(clipboard({ text: TSV }), {
      state: stateAt(doc, doc.length), canEmbed: true,
    });
    expect(result).toMatchObject({ strategy: 'tableCreate', context: null });
  });

  it('in a fenced code block nothing is converted, but files are still embedded', () => {
    const code = '```\ncode\n```';
    expect(strategy({ text: TSV }, code, 8)).toBe('default');
    expect(strategy({ html: RICH, text: 'x y' }, code, 8)).toBe('default');
    expect(strategy({ html: TABLE_HTML, text: TSV }, code, 8)).toBe('default');
    expect(strategy({ files: [png], text: '' }, code, 8)).toBe('files');
  });

  it('converts text-only rich HTML without an importer, but does not import files or image-bearing HTML', () => {
    expect(strategy({ files: [png], text: 'x' }, 'Start', 5, { canEmbed: false })).toBe('default');
    expect(strategy({ html: RICH, text: 'x y' }, 'Start', 5, { canEmbed: false })).toBe('richHtml');
    expect(strategy({ html: '<p>x<img src="data:image/png;base64,AAAA"></p>', text: 'x' }, 'Start', 5, { canEmbed: false })).toBe('default');
    expect(strategy({ text: TSV }, 'Start', 5, { canEmbed: false })).toBe('tableCreate');
  });

  it('a read-only editor is always the plain paste', () => {
    expect(strategy({ text: TSV }, 'Start', 5, { readOnly: true })).toBe('default');
    expect(strategy({ files: [png], text: '' }, 'Start', 5, { readOnly: true })).toBe('default');
  });

});

describe('classifyPaste — the files a strategy leaves out', () => {
  it('hands the selected payload to the asset strategy without unsupported files or reclassification', () => {
    const env = { state: stateAt('Start', 5), canEmbed: true };
    const files = classifyPaste(clipboard({ files: [png, docx, pdf], text: 'caption' }), env);
    expect(files).toMatchObject({ strategy: 'files', files: [png, pdf], text: 'caption' });
    expect(files.skipped).toEqual({ names: ['c.docx'], reason: 'unsupported' });
    const html = classifyPaste(clipboard({ html: RICH, text: 'x y' }), env);
    expect(html).toMatchObject({ strategy: 'richHtml', pieces: [{ kind: 'markdown', text: 'x **y**' }] });
  });

  const skipped = (payload: Parameters<typeof clipboard>[0], doc = 'Start', caret = 5, options: { canEmbed?: boolean } = {}) =>
    classifyPaste(clipboard(payload), { state: stateAt(doc, caret), canEmbed: options.canEmbed ?? true }).skipped;

  it('reports nothing when every file is embedded, or there are no files', () => {
    expect(skipped({ files: [png, pdf], text: '' })).toBeNull();
    expect(skipped({ text: 'x' })).toBeNull();
  });

  it('reports unsupported files by name, once, while the supported ones are embedded', () => {
    expect(skipped({ files: [png, docx, pdf], text: '' })).toEqual({ names: ['c.docx'], reason: 'unsupported' });
  });

  it('reports every file as a target problem when a table takes the paste', () => {
    expect(skipped({ files: [png, docx], html: TABLE_HTML, text: TSV })).toEqual({ names: ['a.png', 'c.docx'], reason: 'target' });
  });

  it('a table that cannot be created here does not claim the files: they are embedded and not reported', () => {
    expect(skipped({ files: [png], html: TABLE_HTML, text: TSV }, '- item', 4)).toBeNull();
  });

  it('reports nothing when nothing can store files', () => {
    expect(skipped({ files: [docx], text: '' }, 'Start', 5, { canEmbed: false })).toBeNull();
  });
});

describe('classifyPaste — HTML tables next to tab-separated text', () => {
  // What a browser puts on the clipboard for a selection across two adjacent tables, and for one.
  const chromeTable = (rows: string[][]) =>
    `<meta charset='utf-8'><table style="border-collapse: collapse;"><tbody>${rows.map((row, i) => `<tr>${row.map((c) => (i === 0 ? `<th>${c}</th>` : `<td>${c}</td>`)).join('')}</tr>`).join('')}</tbody></table>`;
  const TWO = chromeTable([['A', 'B'], ['1', '2']]) + chromeTable([['C', 'D'], ['3', '4']]);
  const TWO_TEXT = 'A\tB\n1\t2\nC\tD\n3\t4';
  const ONE = chromeTable([['A', 'B'], ['1', '2']]);
  const ONE_TEXT = 'A\tB\n1\t2';

  const at = (payload: Parameters<typeof clipboard>[0], options: { canEmbed?: boolean; doc?: string; caret?: number } = {}) =>
    classifyPaste(clipboard(payload), {
      state: stateAt(options.doc ?? 'Start', options.caret ?? 0),
      canEmbed: options.canEmbed ?? true,
    });

  it('uses a single HTML parse for rich-document arbitration and conversion', () => {
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString');
    try {
      const result = at({ html: TWO, text: TWO_TEXT });
      expect(result.strategy).toBe('richHtml');
      if (result.strategy === 'richHtml') expect(result.pieces).toHaveLength(1);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally { spy.mockRestore(); }
  });

  it('two tables with their tab-separated text: the HTML wins (richHtml), not one merged grid', () => {
    const c = at({ html: TWO, text: TWO_TEXT });

    expect(c.strategy).toBe('richHtml');
    expect(c.table?.source).toBe('text');
  });

  it('one table with its tab-separated text is still a grid from the HTML', () => {
    const c = at({ html: ONE, text: ONE_TEXT });

    expect(c.strategy).toBe('tableCreate');
    expect(c.table?.source).toBe('html');
  });

  it('tab-separated text alone, or beside non-table HTML, still creates a table', () => {
    expect(at({ text: TWO_TEXT }).strategy).toBe('tableCreate');
    expect(at({ html: '<div>A</div>', text: TWO_TEXT }).strategy).toBe('tableCreate');
    expect(at({ html: '<span>A</span>', text: ONE_TEXT }).strategy).toBe('tableCreate');
  });

  it('retains independent rich structure rather than its flattened tab-separated alternative', () => {
    const result = at({ html: '<h2>Title</h2><p><a href="https://example.com">link</a></p>', text: ONE_TEXT });
    expect(result).toMatchObject({ strategy: 'richHtml', reason: 'structured-html' });
    expect(at({ html: '<span>A</span>', text: ONE_TEXT })).toMatchObject({ strategy: 'tableCreate', reason: 'text-grid' });
  });

  it('text-only rich tables retain independent boundaries even without an asset importer', () => {
    expect(at({ html: TWO, text: TWO_TEXT }, { canEmbed: false }).strategy).toBe('richHtml');
  });

  it('in a list item, a quote or code the tables are not converted and no table is created', () => {
    expect(at({ html: TWO, text: TWO_TEXT }, { doc: '- item', caret: 4 }).strategy).toBe('default');
    expect(at({ html: TWO, text: TWO_TEXT }, { doc: '> quote', caret: 4 }).strategy).toBe('default');
    expect(at({ html: TWO, text: TWO_TEXT }, { doc: '```\ncode\n```', caret: 8 }).strategy).toBe('default');
  });

  it('retains both rich tables alongside an unmatched file instead of flattening them', () => {
    expect(at({ html: TWO, text: TWO_TEXT, files: [png] })).toMatchObject({ strategy: 'richHtml', reason: 'mixed-html-files', files: [png] });
  });
  it('chooses one mixed representation with supported files and reports unsupported ones', () => {
    expect(at({ html: RICH, text: 'plain fallback', files: [png, docx] })).toMatchObject({
      strategy: 'richHtml', reason: 'mixed-html-files', files: [png],
      pieces: [{ kind: 'markdown', text: 'x **y**' }],
      skipped: { names: ['c.docx'], reason: 'unsupported' },
    });
  });
});
