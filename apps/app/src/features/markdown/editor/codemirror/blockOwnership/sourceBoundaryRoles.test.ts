import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { adjacentNonStructuralLineEdge, isStructuralSeparatorAt, semanticBlocks, sourceBoundaryRoles } from './sourceBlockPartition';

const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';

function parsed(doc: string): EditorState {
  const state = EditorState.create({ doc, extensions: [markdownLanguageExtension({ emojiLists: true })] });
  expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
  return state;
}

function structuralLines(state: EditorState): number[] {
  const roles = sourceBoundaryRoles(state);
  expect(roles).not.toBeNull();
  return Array.from(roles!.structural, unit => state.doc.lineAt(unit.from).number);
}

describe('structural table boundary roles', () => {
  it.each(['Before', '![Photo|fit](https://example.com/a.jpg)', '![[Note]]', '![[file.pdf|6]]', '# Heading', '- Item', '~~~\nCode\n~~~'])(
    'classifies exactly one interior blank on either side of a table next to %s', neighbor => {
      const source = neighbor + '\n\n' + table + '\n\nAfter';
      const state = parsed(source);
      const roles = sourceBoundaryRoles(state)!;
      const n = neighbor.split('\n').length;
      expect(structuralLines(state)).toEqual([n + 1, n + 5]);
      expect(roles.raw).toBe(semanticBlocks(state));
      expect(roles.editable.map(unit => unit.kind)).not.toContain('BlankLine');
      for (const unit of roles.structural) {
        expect(roles.raw.includes(unit)).toBe(true);
        expect(isStructuralSeparatorAt(state, unit.from)).toBe(true);
      }
      expect(state.doc.toString()).toBe(source);
    }
  );

  it('keeps every leading and trailing blank editable, including a first-table title entry', () => {
    const state = parsed('\n\n' + table + '\n\n');
    expect(structuralLines(state)).toEqual([]);
    expect(sourceBoundaryRoles(state)!.editable.map(unit => unit.kind))
      .toEqual(['BlankLine', 'BlankLine', 'Table', 'BlankLine', 'BlankLine']);
    expect(isStructuralSeparatorAt(state, 0)).toBe(false);
  });

  it('reserves the blank nearest the table and preserves extra whitespace', () => {
    const source = 'Before\n\n \t\n' + table + '\n\n\nAfter';
    const state = parsed(source);
    const roles = sourceBoundaryRoles(state)!;
    expect(structuralLines(state)).toEqual([3, 7]);
    expect(roles.editable.map(unit => state.doc.lineAt(unit.from).number)).toEqual([1, 2, 4, 8, 9]);
    expect(state.doc.toString()).toBe(source);
    expect(isStructuralSeparatorAt(state, state.doc.line(3).to)).toBe(true);
  });

  it('reserves one blank, not two, between adjacent tables', () => {
    const state = parsed(table + '\n\n\n' + table);
    expect(structuralLines(state)).toEqual([4]);
    expect(sourceBoundaryRoles(state)!.editable.map(unit => unit.kind)).toEqual(['Table', 'BlankLine', 'Table']);
  });

  it('keeps prose-only blanks and protected code interiors untouched', () => {
    const state = parsed('Text\n\nMore\n\n~~~\n\n' + table + '\n~~~');
    expect(structuralLines(state)).toEqual([]);
    expect(sourceBoundaryRoles(state)!.editable).toBe(semanticBlocks(state));
  });

  it('derives roles from the current source after edits, not provenance or caret position', () => {
    const state = parsed('Before\n\n' + table);
    expect(structuralLines(state)).toEqual([2]);
    const moved = state.update({ selection: { anchor: 1 } }).state;
    expect(structuralLines(moved)).toEqual([2]);
    const next = state.update({ changes: { from: 0, to: 'Before\n'.length } }).state;
    expect(ensureSyntaxTree(next, next.doc.length, 1000)).not.toBeNull();
    expect(next.doc.toString()).toBe('\n' + table);
    expect(structuralLines(next)).toEqual([]);
  });
});

describe('adjacent nonstructural line edges', () => {
  it('skips only the reserved blank and never an intentional blank', () => {
    const state = parsed('Before\n\n\n' + table + '\n\nAfter');
    const firstTableLine = state.doc.line(4);
    expect(adjacentNonStructuralLineEdge(state, firstTableLine.from, -1)).toBe(state.doc.line(2).to);
    expect(adjacentNonStructuralLineEdge(state, state.doc.line(6).to, 1)).toBe(state.doc.line(8).from);
    expect(adjacentNonStructuralLineEdge(state, 0, 1)).toBe(state.doc.line(2).from);
  });
  it('keeps document-edge blank lines as valid destinations', () => {
    const state = parsed('\n' + table + '\n');
    expect(adjacentNonStructuralLineEdge(state, 1, -1)).toBe(0);
    expect(adjacentNonStructuralLineEdge(state, state.doc.line(4).to, 1)).toBe(state.doc.length);
  });
});
