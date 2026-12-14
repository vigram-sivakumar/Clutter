import { describe, expect, it } from 'vitest';
import { recognizeTsvAt, readStandaloneTsv, standaloneMarkdownTable, readStandaloneMarkdownTable } from './clipboardTextTables';
import { normalizeExternalPaste } from './clipboardMarkdown';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { readTable } from '../table-engine/tableModel';

const tsv = 'Pushed\tcorrected\t\nPushed\tcorrected\t\ncorrected\tmeasurement request\n\nthis is also here\t\n\tAnother line\t';
const markdown = '| Pushed | corrected |  |\n| --- | --- | --- |\n| Pushed | corrected |  |\n| corrected | measurement request\n\nthis is also here |  |\n|  | Another line |  |';
const expected = [
  ['Pushed', 'corrected', ''],
  ['Pushed', 'corrected', ''],
  ['corrected', 'measurement request<br><br>this is also here', ''],
  ['', 'Another line', ''],
];

describe('plain clipboard structured table segments', () => {
  it('recognizes a standalone unquoted multiline grid without flattening its blanks', () => {
    expect(readStandaloneTsv(tsv)).toEqual(expected);
  });
  it('recognizes quoted multiline fields using the same record parser', () => {
    expect(readStandaloneTsv('A\tB\nC\t"first\n\nlast"')).toEqual([['A', 'B'], ['C', 'first<br><br>last']]);
  });
  it('preserves both independent tables and surrounding text in mixed input', () => {
    const result = normalizeExternalPaste('Before\n\n' + tsv + '\n\n' + markdown + '\n\nAfter');
    const tree = sharedMarkdownParser.parse(result);
    const found: string[][][] = [];
    for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
      if (node.name === 'Table') {
        const table = readTable(result, node.from, source => sharedMarkdownParser.parse(source));
        found.push([Array.from(table.model.header), ...table.model.rows.map(row => Array.from(row))]);
      }
    }
    expect(found).toEqual([expected, expected]);
    expect(result.startsWith('Before\n\n')).toBe(true);
    expect(result.endsWith('\n\nAfter')).toBe(true);
  });
  it('does not guess mixed prose or incomplete records', () => {
    expect(readStandaloneTsv('a\tb\nplain paragraph')).toBeNull();
    expect(recognizeTsvAt(['a\tb', 'plain paragraph'], 0)).toBeNull();
    expect(readStandaloneTsv('a\tb\tc\n1\t2\t3\nX\tY\nnot closed')).toBeNull();
    expect(normalizeExternalPaste('a\tb\nplain paragraph')).toBe('a\tb\nplain paragraph');
  });
  it('does not classify a mixed-prefix indented code block as a document TSV grid', () => {
    const source = ' \talpha\n \tbeta';
    expect(readStandaloneTsv(source)).toBeNull();
    expect(recognizeTsvAt(source.split('\n'), 0)).toBeNull();
    expect(normalizeExternalPaste(source)).toBe(source);
    expect(readStandaloneTsv('A\tB\nC\tD')).toEqual([['A', 'B'], ['C', 'D']]);
  });

  it('leaves literal and restricted targets untouched', () => {
    const fenced = '```txt\n' + tsv + '\n```';
    expect(normalizeExternalPaste(fenced)).toBe(fenced);
    expect(normalizeExternalPaste('a\tb\nc\td', { recognizeTextGrids: false })).toBe('a\tb\nc\td');
  });
  it('admits exact standalone pipe Markdown with validated repair, not a mixed document', () => {
    expect(standaloneMarkdownTable(markdown)).toBe(true);
    expect(standaloneMarkdownTable(markdown + '\n\nAfter')).toBe(false);
  });
});


it('extracts a complete model with optional outer pipes and keeps raw alignment source', () => {
  const text = 'Name | Role\n:--- | ---:\n**Sam** | first<br><br>last';
  const result = readStandaloneMarkdownTable(text);
  expect(result?.exact).toBe(true);
  expect(result?.table.source).toBe(text);
  expect(result?.table.model).toEqual({ header: ['Name', 'Role'], rows: [['**Sam**', 'first<br><br>last']], alignments: ['left', 'right'] });
  expect(readStandaloneMarkdownTable(text + '\n\nAfter')).toBeNull();
  expect(readStandaloneMarkdownTable(markdown)?.table.model.rows).toEqual(expected.slice(1));
  expect(readStandaloneMarkdownTable(markdown)?.exact).toBe(false);
});
