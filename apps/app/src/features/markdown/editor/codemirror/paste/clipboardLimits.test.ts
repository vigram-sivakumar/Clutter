// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { clipboardLimits, clipboardWithinLimits, ClipboardResourceError } from '@shared/clipboard/clipboardLimits';
import { captureClipboard } from '@shared/clipboard/clipboardSnapshot';
import { decodeClipboardRepresentations } from './clipboardRepresentations';
import { chooseDocumentRepresentation, chooseCellRepresentation } from './clipboardRepresentationPolicy';
import { decodeClipboardHtml } from './htmlToMarkdown';
import { parseTsv } from './clipboardTextTables';
import { normalizeExternalPaste } from './clipboardMarkdown';

const root = { context: null, canEmbed: true, readOnly: false } as const;
const cell = { editing: true, readOnly: false } as const;
function input(values: Record<string, string>, types = Object.keys(values), files: File[] = []) {
  return decodeClipboardRepresentations({ getData: type => values[type] ?? '', types, files: files as unknown as FileList });
}
describe('clipboard resource and unsupported admission', () => {
  it('rejects oversized text before classification and preserves native-drop helper text', () => {
    const text = 'x'.repeat(clipboardLimits.text + 1);
    const value = input({ 'text/plain': text });
    expect(chooseDocumentRepresentation(value, root).reason).toBe('resource-limit');
    expect(chooseCellRepresentation(value, cell)).toEqual({ kind: 'empty', reason: 'resource-limit' });
    expect(normalizeExternalPaste(text)).toBe(text);
  });
  it('rejects an oversized alternate before parsing HTML', () => {
    const parse = vi.spyOn(DOMParser.prototype, 'parseFromString');
    try {
      const value = input({ 'text/plain': 'safe alternative', 'text/html': 'x'.repeat(clipboardLimits.html + 1) });
      expect(chooseDocumentRepresentation(value, root).reason).toBe('resource-limit');
      expect(parse).not.toHaveBeenCalled();
    } finally { parse.mockRestore(); }
  });
  it('bounds nested HTML before recursive conversion', () => {
    const html = '<div>'.repeat(clipboardLimits.htmlDepth + 2) + 'x' + '</div>'.repeat(clipboardLimits.htmlDepth + 2);
    expect(() => decodeClipboardHtml(html)).toThrow(ClipboardResourceError);
    expect(chooseDocumentRepresentation(input({ 'text/html': html }), root).reason).toBe('resource-limit');
    expect(chooseCellRepresentation(input({ 'text/html': html }), cell)).toEqual({ kind: 'empty', reason: 'resource-limit' });
  });
  it('checks file metadata before reading bytes, including total batch size', () => {
    const file = new File(['x'], 'file.pdf', { type: 'application/pdf' });
    const read = vi.fn();
    Object.defineProperties(file, { size: { value: clipboardLimits.fileBytes }, arrayBuffer: { value: read } });
    const capture = (files: File[]) => captureClipboard({ getData: () => '', files: files as unknown as FileList });
    expect(clipboardWithinLimits(capture([file, file]))).toBe(true);
    expect(clipboardWithinLimits(capture([file, file, file]))).toBe(false);
    expect(chooseDocumentRepresentation(input({}, ['Files'], [file, file, file]), root).reason).toBe('resource-limit');
    expect(read).not.toHaveBeenCalled();
  });
  it('does not silently drop unsupported-only clipboard formats or override usable text', () => {
    expect(chooseDocumentRepresentation(input({}, ['text/rtf']), root).reason).toBe('unsupported-format');
    expect(chooseCellRepresentation(input({}, ['text/csv']), cell)).toEqual({ kind: 'empty', reason: 'unsupported-format' });
    expect(chooseDocumentRepresentation(input({ 'text/plain': 'hello' }, ['text/rtf', 'text/plain']), root).strategy).toBe('default');
    expect(chooseDocumentRepresentation(input({}, []), root).reason).toBe('empty');
  });
  it('bounds TSV cell allocation while records are decoded', () => {
    expect(() => parseTsv('a\t'.repeat(clipboardLimits.gridCells))).toThrow(ClipboardResourceError);
  });
});
