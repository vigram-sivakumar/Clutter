import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { semanticBlockMode, setSemanticBlockMode } from './semanticBlockMode';
import { semanticBlockSpan, selectedSemanticBlocks } from './semanticBlockRanges';
import { pastedBlockSelection } from './semanticPasteSelection';
import { preservesUnselectedBlocks } from './semanticBlockOperations';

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

describe('hierarchical paste provenance (before live selection activation)', () => {
  function replaceChild(doc: string, insert: string, line = 2) {
    const initial = EditorState.create({ doc, extensions: [markdownLanguageExtension(), semanticBlockMode] });
    expect(ensureSyntaxTree(initial, initial.doc.length, 1000)).not.toBeNull();
    const at = initial.doc.line(line).from;
    const selected = semanticBlockSpan(initial, at, at, 'hierarchical');
    expect(selected).not.toBeNull();
    const old = initial.update({ selection: selected! }).state;
    const tr = old.update({ changes: { from: old.selection.main.from, to: old.selection.main.to, insert },
      userEvent: 'input.paste' });
    return { old, tr };
  }
  it('selects only newly inserted child subtrees, not the containing parent or siblings', () => {
    const { tr } = replaceChild('- Parent\n    - Old\n    - Sibling\n- Outside',
      '    - First\n        - Grandchild\n    - Second');
    expect(preservesUnselectedBlocks(tr, 'hierarchical')).toBe(true);
    expect(pastedBlockSelection(tr)).toBeNull();
    const selection = pastedBlockSelection(tr, 'hierarchical');
    expect(selection).not.toBeNull();
    expect(selection && selectedSemanticBlocks(tr.state, selection, 'hierarchical')?.map(unit =>
      tr.state.sliceDoc(unit.from, unit.to))).toEqual(['    - First\n        - Grandchild', '    - Second']);
  });
  it('preserves a retained ancestor ending at the replaced child', () => {
    const { tr } = replaceChild('- Parent\n    - Old\n- Outside', '    - First\n        - Grandchild');
    expect(preservesUnselectedBlocks(tr, 'hierarchical')).toBe(true);
    const selection = pastedBlockSelection(tr, 'hierarchical');
    expect(selection && tr.state.sliceDoc(selection.main.from, selection.main.to)).toBe('    - First\n        - Grandchild');
  });
  it('admits an earlier last-child deletion and later root replacement without widening the ancestor', () => {
    const doc = '- Parent\n    - Old\n# Keep\n# Last\n# Outside';
    let state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), semanticBlockMode,
      EditorState.allowMultipleSelections.of(true)] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    const child = semanticBlockSpan(state, state.doc.line(2).from, state.doc.line(2).from, 'hierarchical')!;
    const last = semanticBlockSpan(state, state.doc.line(4).from, state.doc.line(4).from, 'hierarchical')!;
    state = state.update({ selection: EditorSelection.create([child.main, last.main], 0) }).state;
    const changes = [{ from: child.main.from, to: child.main.to + 1, insert: '' },
      { from: last.main.from, to: last.main.to, insert: '# New' }];
    const tr = state.update({ changes, userEvent: 'input.paste' });
    expect(tr.newDoc.toString()).toBe('- Parent\n# Keep\n# New\n# Outside');
    expect(preservesUnselectedBlocks(tr, 'hierarchical')).toBe(true);
    const selection = pastedBlockSelection(tr, 'hierarchical');
    expect(selection && tr.state.sliceDoc(selection.main.from, selection.main.to)).toBe('# New');
    const hostile = state.update({ changes: [{ from: 2, to: 8, insert: 'Other' }, ...changes],
      userEvent: 'input.paste' });
    expect(preservesUnselectedBlocks(hostile, 'hierarchical')).toBe(false);
  });

  it('refuses a child replacement that reparents an unselected sibling', () => {
    const { tr } = replaceChild('- Parent\n    - Old\n    - Sibling\n- Outside', '- First');
    expect(preservesUnselectedBlocks(tr, 'hierarchical')).toBe(false);
  });
  it('refuses edits to the parent marker or unselected sibling whitespace', () => {
    const { old } = replaceChild('- Parent\n    - Old\n    - Sibling', '    - First');
    for (const change of [{ from: 0, to: 1, insert: '+' },
      { from: old.doc.line(3).from, to: old.doc.line(3).from + 1, insert: '' }]) {
      const tr = old.update({ changes: [change, { from: old.selection.main.from,
        to: old.selection.main.to, insert: '    - First' }], userEvent: 'input.paste' });
      expect(preservesUnselectedBlocks(tr, 'hierarchical')).toBe(false);
    }
  });
  it('never promotes partial child text or a changed ancestor own surface into a complete inserted selection', () => {
    const doc = '- Parent\n    - Old\n    - Sibling';
    const initial = EditorState.create({ doc, extensions: [markdownLanguageExtension(), semanticBlockMode] });
    const at = doc.indexOf('Old') + 1;
    const old = initial.update({ selection: { anchor: at } }).state;
    const tr = old.update({ changes: { from: at, insert: 'new\n    - Child\n' }, userEvent: 'input.paste' });
    expect(pastedBlockSelection(tr, 'hierarchical')).toBeNull();
  });
});
