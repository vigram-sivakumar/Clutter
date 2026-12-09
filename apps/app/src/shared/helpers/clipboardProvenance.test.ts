// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearClipboardTextEvidence, matchingClipboardTextKind, preservesClipboardText, recordClipboardText } from './clipboardProvenance';
import { copyTextToClipboard } from './copyTextToClipboard';
afterEach(() => { clearClipboardTextEvidence(); vi.restoreAllMocks(); });
describe('shared clipboard compatibility evidence', () => {
  it('distinguishes source, grid and ordinary text', () => {
    recordClipboardText('A\r\n\r\nB', 'source');
    expect(matchingClipboardTextKind('A\n\nB')).toBe('source');
    expect(preservesClipboardText('A\n\nB')).toBe(true);
    recordClipboardText('A\n\nB', 'grid');
    expect(matchingClipboardTextKind('A\n\nB')).toBe('grid');
    recordClipboardText('A\n\nB', 'plain');
    expect(preservesClipboardText('A\n\nB')).toBe(false);
    expect(matchingClipboardTextKind('different')).toBeNull();
  });
  it('does not retain empty or oversized payloads', () => {
    recordClipboardText('old', 'source');
    recordClipboardText('x'.repeat(1_000_001), 'source');
    expect(matchingClipboardTextKind('old')).toBeNull();
    recordClipboardText('', 'source');
    expect(matchingClipboardTextKind('')).toBeNull();
  });
  it('updates evidence only after a successful asynchronous write', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValue(undefined);
    const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      recordClipboardText('old', 'source');
      await expect(copyTextToClipboard('new', 'source')).rejects.toThrow('denied');
      expect(matchingClipboardTextKind('old')).toBe('source');
      await copyTextToClipboard('new', 'source');
      expect(matchingClipboardTextKind('new')).toBe('source');
      await copyTextToClipboard('new');
      expect(matchingClipboardTextKind('new')).toBe('plain');
    } finally {
      if (previous) Object.defineProperty(navigator, 'clipboard', previous);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});
