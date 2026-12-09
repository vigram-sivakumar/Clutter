// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { captureClipboard } from './clipboardSnapshot';
import { describeClipboard, describeClipboardText } from './clipboardDiagnostics';

describe('clipboard diagnostic metadata', () => {
  it('reports physical line shape, not clipboard text', () => {
    const result = describeClipboardText('private\tvalue\n\ncontinuation\t\n| cell |');
    expect(result.lines).toBe(4);
    expect(result.tabLines).toBe(2);
    expect(result.blankLines).toBe(1);
    expect(result.pipeLines).toBe(1);
    expect(result.shape[0]?.tabs).toBe(1);
    expect(JSON.stringify(result)).not.toContain('private');
    expect(JSON.stringify(result)).not.toContain('continuation');
  });
  it('never includes HTML content, file names, URI contents or custom MIME names', () => {
    const values: Record<string, string> = { 'text/plain': 'secret', 'text/html': '<table><tr><td>secret<br></td></tr></table>',
      'text/uri-list': 'https://secret.example', 'application/x-clutter-table': '{"private":"secret"}' };
    const result = describeClipboard(captureClipboard({
      getData: type => values[type] ?? '',
      types: ['text/html', 'private-custom-type'],
      files: [new File(['secret'], 'secret.pdf', { type: 'application/pdf' })] as unknown as FileList,
    }));
    expect(result.html.tables).toBe(1);
    expect(result.html.breaks).toBe(1);
    expect(result.files.pdfs).toBe(1);
    expect(result.otherTypeCount).toBe(1);
    expect(JSON.stringify(result)).not.toMatch(/secret|private/);
  });
  it('bounds the reported line shape', () => {
    const result = describeClipboardText('a\n'.repeat(100));
    expect(result.shape).toHaveLength(24);
    expect(result.truncated).toBe(true);
  });
});
