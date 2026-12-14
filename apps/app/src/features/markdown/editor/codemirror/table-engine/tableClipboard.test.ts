// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { parser } from '@lezer/markdown';
import { EditorState, type Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, redo, undoDepth } from '@codemirror/commands';
import { markdownGrammarFor } from '@core/vault/ingest/grammar/markdownGrammarExtensions';
import { clearSelectedCommand, pasteSelectedCommand, pastedGridInteraction, selectedGrid, toTsv, writeGrid } from './tableClipboard';
import { CLUTTER_TABLE_MIME } from '@shared/helpers/clipboardSnapshot';
import { externalCell, parseTsv } from '../paste/clipboardTextTables';
import { decodeClipboardRepresentations } from '../paste/clipboardRepresentations';
import { chooseCellRepresentation } from '../paste/clipboardRepresentationPolicy';
import { createTableTransaction } from './tableTransaction';
import { readTable, TableGridLimitError } from './tableModel';
import { externalPasteNormalization } from '../paste/externalPaste';
import { normalizeExternalPaste } from '../paste/clipboardMarkdown';
import { matchingClipboardTextKind } from '@shared/helpers/clipboardProvenance';
import type { TableInteraction } from './tableInteraction';

const grammar = parser.configure(markdownGrammarFor(false));
const parse = (text: string) => grammar.parse(text);
const doc = '| A | B | C |\n| --- | --- | --- |\n| **one** | two | three |\n| four |  | six |';
const model = readTable(doc, 0, parse).model;
const selected: TableInteraction = { kind: 'range', anchor: { row: 2, col: 1 }, head: { row: 1, col: 0 } };
function clipboard(values: Record<string, string> = {}) {
  return { getData: (type: string) => values[type] ?? '', setData: (type: string, value: string) => { values[type] = value; } };
}

// Test the same representation and admission APIs used by production.
function selectedPasteGrid(data: ReturnType<typeof clipboard>) {
  const decision = chooseCellRepresentation(decodeClipboardRepresentations(data), { editing: false, readOnly: false });
  return decision.kind === 'grid' ? decision.grid : null;
}
function decodedGrid(data: ReturnType<typeof clipboard>, selected = false) {
  return selected ? selectedPasteGrid(data) : decodeClipboardRepresentations(data).grid('cell')?.grid ?? null;
}

describe('table engine clipboard', () => {
  it('copies reverse ranges in row-major order including blank cells', () => {
    expect(selectedGrid(model, selected)).toEqual([['**one**', 'two'], ['four', '']]);
  });
  it('round-trips exact Markdown through the internal format', () => {
    const grid = selectedGrid(model, selected)!;
    const data = clipboard();
    writeGrid(data, grid, text => text);
    expect(decodeClipboardRepresentations(data).grid('cell')?.grid ?? null).toEqual(grid);
    expect(data.getData('text/plain')).toBe('**one**\ttwo\nfour\t');
    expect(data.getData('text/html')).toContain('<td></td>');
  });
  it('writes a versioned internal grid and keeps plain text when optional formats throw', () => {
    const values: Record<string, string> = {};
    expect(writeGrid({ setData(type, value) {
      if (type !== 'text/plain') throw new Error('unsupported flavor');
      values[type] = value;
    } }, [['A', 'B']], text => text)).toBe(true);
    expect(values).toEqual({ 'text/plain': 'A\tB' });
    expect(writeGrid({ setData() { throw new Error('denied'); } }, [['A']], text => text)).toBe(false);
    const data = clipboard();
    expect(writeGrid(data, [['A']], text => text)).toBe(true);
    expect(JSON.parse(data.getData(CLUTTER_TABLE_MIME))).toEqual({ kind: 'clutter-table-range', version: 1, rows: [['A']] });
  });
  it('records the exact TSV written by a grid copy for shared paste provenance', () => {
    const data = clipboard();
    writeGrid(data, [['A'], [''], ['B']], text => text);
    const pasted = data.getData('text/plain');
    expect(pasted).toBe('A\n\nB');
    expect(matchingClipboardTextKind(pasted)).toBe('grid');
    expect(normalizeExternalPaste(pasted)).toBe(pasted);
    const state = EditorState.create({ extensions: [externalPasteNormalization()] });
    const input = state.facet(EditorView.clipboardInputFilter).reduce((text, filter) => filter(text, state), pasted);
    expect(input).toBe(pasted);
  });
  it('handles quoted TSV, empty cells and embedded delimiters', () => {
    const grid = [['', 'a\tb', 'a"b'], ['x', 'y\nz', '']];
    expect(parseTsv(toTsv(grid) + '\n')).toEqual(grid);
    expect(parseTsv('A\tB\tC\r\nx\ty\r\n')).toEqual([['A', 'B', 'C'], ['x', 'y', '']]);
  });
  it('escapes pipes and normalises external newlines without double escaping', () => {
    expect(externalCell('a|b')).toBe('a\\|b');
    expect(externalCell('a\\|b')).toBe('a\\|b');
    expect(externalCell('a\\\\|b')).toBe('a\\\\\\|b');
    expect(externalCell('a\r\nb')).toBe('a<br>b');
  });
  it('prefers standalone HTML and refuses merged cells', () => {
    expect(decodedGrid(clipboard({ 'text/html': '<table><tr><td>A</td><td>B</td></tr></table>', 'text/plain': 'x\ty' }))).toEqual([['A', 'B']]);
    expect(() => decodedGrid(clipboard({ 'text/html': '<table><tr><td colspan="2">x</td></tr></table>' }))).toThrow();
  });
  it('preserves HTML cell BRs, paragraphs and trailing empty lines', () => {
    const data = clipboard({ 'text/html': '<table><tr><td>A<br><br>B<br></td><td><p>First</p><p><br></p><p>Last</p></td></tr></table>' });
    expect(decodeClipboardRepresentations(data).grid('cell')?.grid ?? null).toEqual([['A<br><br>B<br>', 'First<br><br>Last']]);
  });
  it('uses the same bounded multiline TSV recovery in a selected grid', () => {
    const data = clipboard({ 'text/plain': 'A\tB\t\nC\tD\t\nE\tfirst\n\nlast\t\n\tF\t' });
    expect(decodeClipboardRepresentations(data).grid('cell')?.grid ?? null).toEqual([
      ['A', 'B', ''], ['C', 'D', ''], ['E', 'first<br><br>last', ''], ['', 'F', ''],
    ]);
  });
  it('preserves quoted multiline TSV within a cell', () => {
    expect(decodedGrid(clipboard({ 'text/plain': 'A\t"B\n\nC"\nD\tE' }))).toEqual([['A', 'B<br><br>C'], ['D', 'E']]);
  });
  it('keeps ambiguous tabbed prose scalar instead of expanding the selected grid', () => {
    const data = clipboard({ 'text/plain': 'A\tB\nparagraph' });
    expect(decodeClipboardRepresentations(data).grid('cell')?.grid ?? null).toBeNull();
    expect(selectedPasteGrid(data)).toEqual([['A\tB<br>paragraph']]);
  });
  it('does not consume non-tabular prose during active text editing', () => {
    expect(decodedGrid(clipboard({ 'text/plain': 'hello\nworld' }))).toBeNull();
    expect(decodedGrid(clipboard({ 'text/plain': 'hello\nworld' }), true)).toEqual([['hello<br>world']]);
  });
  it('parses HTML once when a selected target falls through from grid to scalar', () => {
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString');
    try {
      expect(decodedGrid(clipboard({ 'text/html': '<b>Bold</b>', 'text/plain': 'Bold' }), true)).toEqual([['**Bold**']]);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally { spy.mockRestore(); }
  });
  it('shares inline HTML conversion for a scalar while encoding table transport exactly once', () => {
    const data = clipboard({ 'text/html': '<p><strong>Bold</strong> <em>italic</em> <a href="https://example.com">link</a> [[Page|Alias]]</p>', 'text/plain': 'Bold italic link [[Page|Alias]]' });
    const markdown = '**Bold** *italic* [link](https://example.com) [[Page\\|Alias]]';
    expect(decodeClipboardRepresentations(data).scalar(false)).toEqual({ source: 'html', markdown });
    expect(decodeClipboardRepresentations(data).grid('cell')?.grid ?? null).toBeNull();
    expect(selectedPasteGrid(data)).toEqual([[markdown]]);
  });
  it('keeps block and image HTML on the existing scalar plain-text fallback', () => {
    for (const html of ['<h1>Title</h1>', '<p><b>One</b></p><p>Two</p>', '<p><b>Title</b><img src="https://example.com/a.png"></p>']) {
      const data = clipboard({ 'text/html': html, 'text/plain': 'plain\ntext' });
      expect(decodeClipboardRepresentations(data).scalar(false)).toEqual({ source: 'text', markdown: 'plain<br>text' });
      expect(selectedPasteGrid(data)).toEqual([['plain<br>text']]);
    }
  });
  it('retains internal and HTML grid priority over scalar rich conversion', () => {
    const data = clipboard({ 'text/html': '<table><tr><td><b>One</b></td><td>Two</td></tr></table>', 'text/plain': 'One\tTwo' });
    expect(selectedPasteGrid(data)).toEqual([['**One**', 'Two']]);
    data.setData(CLUTTER_TABLE_MIME, JSON.stringify({ kind: 'clutter-table-range', rows: [['**Internal**', 'Two']] }));
    expect(selectedPasteGrid(data)).toEqual([['**Internal**', 'Two']]);
  });
  it('rejects malformed internal payload before any changes', () => {
    const input = decodeClipboardRepresentations(clipboard({ [CLUTTER_TABLE_MIME]: '{"kind":"clutter-table-range","rows":[[42]]}', 'text/plain': 'fallback' }));
    expect(chooseCellRepresentation(input, { editing: false, readOnly: false })).toEqual({ kind: 'empty', reason: 'invalid-grid' });
  });
  it('pastes at the top-left without touching the rest of the selection', () => {
    const command = pasteSelectedCommand(model, selected, [['new']])!;
    const tr = createTableTransaction(EditorState.create({ doc }), 0, command, parse)!;
    expect(readTable(tr.newDoc.toString(), 0, parse).model.rows).toEqual([['new', 'two', 'three'], ['four', '', 'six']]);
  });
  it('cut/clear and expanding paste each undo in one root history step', () => {
    let state = EditorState.create({ doc, extensions: [history()] });
    const target = { get state() { return state; }, dispatch(tr: Transaction) { state = tr.state; } };
    target.dispatch(createTableTransaction(state, 0, clearSelectedCommand(model, selected)!, parse)!);
    const cleared = state.doc.toString();
    expect(readTable(cleared, 0, parse).model.rows).toEqual([['', '', 'three'], ['', '', 'six']]);
    const command = pasteSelectedCommand(readTable(cleared, 0, parse).model, { kind: 'cell', cell: { row: 2, col: 2 } }, [['x', 'y'], ['z', 'w']])!;
    target.dispatch(createTableTransaction(state, 0, command, parse)!);
    const pasted = state.doc.toString();
    expect(readTable(pasted, 0, parse).model.rows).toEqual([['', '', 'three', ''], ['', '', 'x', 'y'], ['', '', 'z', 'w']]);
    expect(undoDepth(state)).toBe(2);
    expect(undo(target)).toBe(true);
    expect(state.doc.toString()).toBe(cleared);
    expect(undo(target)).toBe(true);
    expect(state.doc.toString()).toBe(doc);
    expect(redo(target)).toBe(true);
    expect(redo(target)).toBe(true);
    expect(state.doc.toString()).toBe(pasted);
  });
});


describe('pasted rectangle selection', () => {
  it('selects only the pasted rectangle when the existing selection is larger, without changing the prior bookmark', () => {
    const prior: TableInteraction = { kind: 'range', anchor: { row: 2, col: 2 }, head: { row: 1, col: 0 } };
    const command = pasteSelectedCommand(model, prior, [['x', 'y']])!;
    expect(pastedGridInteraction(prior, command)).toEqual({ kind: 'range', anchor: { row: 1, col: 0 }, head: { row: 1, col: 1 } });
    const tr = createTableTransaction(EditorState.create({ doc }), 0, command, parse)!;
    expect(readTable(tr.newDoc.toString(), 0, parse).model.rows).toEqual([['x', 'y', 'three'], ['four', '', 'six']]);
    expect(prior).toEqual({ kind: 'range', anchor: { row: 2, col: 2 }, head: { row: 1, col: 0 } });
  });
  it('preserves scalar selection behaviour but explicitly selects a pasted one-cell table', () => {
    const command = pasteSelectedCommand(model, selected, [['only']])!;
    expect(pastedGridInteraction(selected, command)).toEqual(selected);
    expect(pastedGridInteraction(selected, command, true)).toEqual({ kind: 'cell', cell: { row: 1, col: 0 } });
  });
  it('bounds the rectangular projection before padding overflow rows for clipboard admission', () => {
    const ragged = '| A |\n| --- |\n| a | b | c |';
    expect(() => readTable(ragged, 0, parse, 5)).toThrow(TableGridLimitError);
    expect(readTable(ragged, 0, parse, 6).model.rows).toEqual([['a', 'b', 'c']]);
  });
});
