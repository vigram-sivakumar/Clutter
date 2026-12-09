import { describe, expect, it } from 'vitest';
import { singleLineClipboardText } from './clipboardTargetText';
describe('single-line clipboard target', () => {
  it('collapses line boundaries without interpreting Markdown or tabs', () => {
    expect(singleLineClipboardText(' A\r\n\n B ')).toBe(' A B ');
    expect(singleLineClipboardText('**A**\tB')).toBe('**A**\tB');
    expect(singleLineClipboardText('<br>')).toBe('<br>');
  });
  it('keeps an empty value empty', () => expect(singleLineClipboardText('')).toBe(''));
});
