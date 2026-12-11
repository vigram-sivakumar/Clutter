import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { semanticBlockMode, setSemanticBlockMode } from './semanticBlockMode';
import { semanticBlockSpan, selectedSemanticBlocks } from './semanticBlockRanges';
import { pastedBlockSelection } from './semanticPasteSelection';

function pasted(doc: string, from: number, insert: string, semantic = false) {
  let state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), semanticBlockMode] });
  ensureSyntaxTree(state, state.doc.length, 1000);
  state = semantic
    ? state.update({ selection: semanticBlockSpan(state, from, from)!, effects: setSemanticBlockMode.of(true) }).state
    : state.update({ selection: { anchor: from } }).state;
  const tr = state.update({ changes: { from: state.selection.main.from, to: state.selection.main.to, insert },
    userEvent: 'input.paste' });
  const selection = pastedBlockSelection(tr);
  return selection ? selectedSemanticBlocks(tr.state, selection)?.map(block => ({
    kind: block.kind, text: tr.state.sliceDoc(block.from, block.to), from: block.from,
  })) : null;
}

describe('semantic blank-line paste provenance', () => {
  it('selects the inserted blank, not a pre-existing empty line at its right edge', () => {
    expect(pasted('One\n\nTwo', 4, '\n')).toEqual([{ kind: 'BlankLine', text: '', from: 4 }]);
  });

  it('selects internal empty blocks but not a trailing structural separator', () => {
    expect(pasted('After', 0, 'One\n\nTwo\n\n')).toEqual([
      { kind: 'Paragraph', text: 'One', from: 0 },
      { kind: 'BlankLine', text: '', from: 4 },
      { kind: 'Paragraph', text: 'Two', from: 5 },
    ]);
  });

  it('selects leading empty blocks when their newline is inserted', () => {
    expect(pasted('After', 0, '\nOne\nTwo\n')).toEqual([
      { kind: 'BlankLine', text: '', from: 0 },
      { kind: 'Paragraph', text: 'One', from: 1 },
      { kind: 'Paragraph', text: 'Two', from: 5 },
    ]);
  });

  it('does not widen partially touched native prose into a semantic selection', () => {
    expect(pasted('BeforeAfter', 6, 'new\n\nparagraph')).toBeNull();
  });

  it('recognises a complete replacement when adjoining separator edits coalesce', () => {
    const table = '| A | B |\n| --- | --- |\n| x | y |';
    const doc = 'Before\n\n' + table + '\n\nAfter';
    const from = doc.indexOf(table), to = from + table.length;
    let state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), semanticBlockMode] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    state = state.update({ selection: semanticBlockSpan(state, from, from)!,
      effects: setSemanticBlockMode.of(true) }).state;
    // The existing gap planner deletes one newline on each side.
    const tr = state.update({ changes: { from: from - 1, to: to + 1, insert: 'Replacement' },
      userEvent: 'input.paste' });
    expect(tr.newDoc.toString()).toBe('Before\nReplacement\nAfter');
    const selection = pastedBlockSelection(tr);
    expect(selection).not.toBeNull();
    expect(selection && selectedSemanticBlocks(tr.state, selection)?.map(unit =>
      tr.state.sliceDoc(unit.from, unit.to))).toEqual(['Replacement']);
    // The same provenance check must reject an actual neighbouring byte.
    const invalid = state.update({ changes: { from: from - 3, to: to + 1, insert: 'Replacement' },
      userEvent: 'input.paste' });
    expect(pastedBlockSelection(invalid)).toBeNull();
  });

  it('can replace a real selected blank with one complete paragraph', () => {
    expect(pasted('One\n\nTwo', 4, 'New', true)).toEqual([
      { kind: 'Paragraph', text: 'New', from: 4 },
    ]);
  });
});
