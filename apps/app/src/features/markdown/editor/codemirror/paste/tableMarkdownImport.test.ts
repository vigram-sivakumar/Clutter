import { describe, expect, it } from 'vitest';
import { normalizeExternalPaste } from './clipboardMarkdown';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { readTable } from '../table-engine/tableModel';

const header = '| Pushed | corrected |  |\n| --- | --- | --- |\n| Pushed | corrected |  |';
const prefix = 'Restore the required test import 2c95a365 Pass EditorView through the measurement request';
describe('external multiline Markdown table recovery', () => {
  it('rejoins the reported Notion continuation and retains the following row', () => {
    const raw = header + '\n| corrected | ' + prefix + '\n\nthis is also here as a different line in the 3rd cell in 2nd column |  |\n|  | Another line |  |';
    const result = normalizeExternalPaste(raw);
    const table = readTable(result, 0, source => sharedMarkdownParser.parse(source));
    expect(table.to).toBe(result.length);
    expect(table.model.rows).toEqual([
      ['Pushed', 'corrected', ''],
      ['corrected', prefix + '<br><br>this is also here as a different line in the 3rd cell in 2nd column', ''],
      ['', 'Another line', ''],
    ]);
  });
  it('preserves valid Obsidian break tags and source formatting', () => {
    const raw = '| A | B |\n| --- | --- |\n| corrected | ' + prefix + '<br><br><br>this i also here |';
    expect(normalizeExternalPaste(raw)).toBe(raw);
  });
  it('does not repair inside fenced code or consume unrelated prose', () => {
    const raw = header + '\n| corrected | text\n\ncontinued |  |';
    const fenced = '```md\n' + raw + '\n```';
    expect(normalizeExternalPaste(fenced)).toBe(fenced);
    const ambiguous = header + '\n| corrected | text\n\nUnrelated prose\n\n| new | row |  |';
    expect(normalizeExternalPaste(ambiguous)).not.toContain('<br>');
  });
});
