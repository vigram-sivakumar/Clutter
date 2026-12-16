import { describe, expect, it, vi } from 'vitest';
import { EditorSelection, EditorState, Transaction, type Extension } from '@codemirror/state';
import { history, undo, redo, undoDepth } from '@codemirror/commands';
import { structuralExitLineAdmission } from './tableExitLineAdmission';
import { orderedListStructuralNormalization } from '../list/orderedListStructuralNormalization';
import { tableRootSelectionSnap } from '../table/integration/tableRootSelectionSnap';
import { ensureSyntaxTree, syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { markdownLanguageExtension } from '../markdownLanguage';
import * as languageProof from '../markdownLanguage';
import { markdownIndentLess, markdownIndentMore } from '../indent/markdownIndentKeymap';
import { planStructuralNormalization, structuralBlockNormalization } from './structuralNormalization';
import { planStructuralTypeTransition } from './blockInsertionBoundaries';
import { isStructuralSeparatorAt, sourceBlockScopes, sourceBoundaryRoles } from './sourceBlockPartition';
import { externalSync } from '../externalMarkdownSync';
import * as partition from './sourceBlockPartition';
import * as admission from '../indent/markdownIndentAdmission';
import * as structuralRepair from './structuralNormalization';
import * as boundaries from './blockInsertionBoundaries';
import * as lineBoundaries from './sourceLineBoundaries';
import * as numbering from '../list/orderedListStructuralNormalization';
import * as nativeCommit from '../indent/nativeReductionCommit';

const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
const parsed = (doc: string) => EditorState.create({ doc, extensions: [markdownLanguageExtension(), structuralBlockNormalization()] });
function normalized(doc: string) {
  const before = parsed(doc);
  const repair = planStructuralNormalization(before, null);
  const after = before.update({ changes: repair, filter: false }).state;
  expect(ensureSyntaxTree(after, after.doc.length, 1000)).not.toBeNull();
  expect(planStructuralNormalization(after, null).empty).toBe(true);
  return after;
}

describe('shared structural normalization', () => {
  it('preserves valid imported lazy quote text after an attachment', () => {
    const source = '![[Attachments/Pasted image 2.png]]\n> This is here\nThis is para line here';
    const after = normalized(source);
    expect(after.doc.toString()).toBe(source);
    expect(sourceBoundaryRoles(after)!.editable.map(unit => unit.kind)).toEqual(['Embed', 'Blockquote']);
    expect(sourceBoundaryRoles(after)!.structural.size).toBe(0);
  });

  it.each(['>'])('separates tables and mixed embeds without adding an optional quote gap (%s)', marker => {
    const source = marker + ' Quote\n# Heading\n' + table + '\nBefore ![[Note]] After';
    const after = normalized(source);
    expect(after.doc.toString()).toBe(marker + ' Quote\n# Heading\n\n' + table + '\n\nBefore\n![[Note]]\nAfter');
    expect(sourceBoundaryRoles(after)!.structural.size).toBe(2);
  });

  it('preserves extra blanks, explicit multiline quotes and literal code', () => {
    const source = '> First\n> Second\n\n\nAfter\n\n~~~md\n> Quote\nParagraph\n' + table + '\nBefore ![[Note]] After\n~~~';
    expect(normalized(source).doc.toString()).toBe(source);
  });

  it('preserves a protected multiline inline join and marked continuation', () => {
    for (const source of ['> **First\nsecond**', '> First\nunmarked\n> Last']) {
      expect(normalized(source).doc.toString()).toBe(source);
    }
  });

  it('does not infer an orphaned sibling suffix from ambiguous imported list prose', () => {
    const source = '- Parent\nOutside\n    - Child\n        > Quote\n- Following';
    const before = parsed(source);
    expect(ensureSyntaxTree(before, before.doc.length, 1000)).not.toBeNull();
    const scopes = sourceBlockScopes(before)!;
    expect(scopes.filter(scope => scope.range.kind === 'ListItem')).toHaveLength(3);
    const child = scopes.find(scope => scope.range.from === before.doc.line(3).from)!;
    expect(child.range.kind).toBe('ListItem');
    expect(child.parent?.range.from).toBe(before.doc.line(1).from);
    expect(planStructuralNormalization(before, null).empty).toBe(true);
    expect(normalized(source).doc.toString()).toBe(source);
  });

  it('preserves imported lazy quote continuation and literal trailing spaces', () => {
    const source = '> First  \nsecond';
    const after = normalized(source);
    expect(after.doc.toString()).toBe(source);
    const roles = sourceBoundaryRoles(after)!;
    expect(roles.editable.map(unit => unit.kind)).toEqual(['Blockquote']);
    expect(roles.structural.size).toBe(0);
  });

  it('leaves document edges intact and fills a compact table boundary on both sides', () => {
    expect(normalized(table).doc.toString()).toBe(table);
    expect(normalized('# Heading\n' + table + '\nParagraph').doc.toString()).toBe('# Heading\n\n' + table + '\n\nParagraph');
  });

  it('uses the same directional gap policy during an ordinary edit and paste', () => {
    const source = '> Quote\n# Heading';
    const old = parsed(source);
    expect(old.update({ changes: { from: source.length, insert: '!' }, userEvent: 'input.type' }).newDoc.toString()).toBe('> Quote\n# Heading!');
    const before = parsed('');
    expect(before.update({ changes: { from: 0, insert: '# Heading\n' + table + '\nParagraph' }, userEvent: 'input.paste' }).newDoc.toString()).toBe('# Heading\n\n' + table + '\n\nParagraph');
  });

  it.each(['', ' \t'])('releases only an obsolete nested quote separator after explicit marker removal (%j)', extra => {
    const before = parsed('- Parent\n    > Quote\n\n' + (extra ? extra + '\n' : '') + '    Text\n- Outside');
    const line = before.doc.line(2);
    const changes = before.changes({ from: line.from + 4, to: line.from + 6 });
    const provisional = before.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(before, changes, provisional);
    expect(repair).toBeDefined();
    expect(repair).not.toBeNull();
    const after = provisional.update({ changes: repair!, filter: false }).state;
    expect(after.doc.toString()).toBe('- Parent\n    Quote\n' + (extra ? extra + '\n' : '') + '    Text\n- Outside');
    expect(sourceBlockScopes(after)?.map(scope => scope.range.kind)).toEqual(
      extra ? ['ListItem', 'Paragraph', 'BlankLine', 'Paragraph', 'ListItem'] :
        ['ListItem', 'Paragraph', 'Paragraph', 'ListItem']);
  });

  it('retains the existing nested gap when the quote remains a quote', () => {
    const before = parsed('- Parent\n    > Quote\n\n    Text\n- Outside');
    const line = before.doc.line(2);
    const changes = before.changes({ from: line.to, insert: '!' });
    const provisional = before.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(before, changes, provisional);
    expect(repair === undefined || repair?.empty).toBe(true);
    expect(isStructuralSeparatorAt(provisional, provisional.doc.line(3).from)).toBe(true);
  });

  it('preserves a compact nested quote-to-heading boundary and actual hierarchy', () => {
    const source = '- Parent\n    > Quote\n    # Heading\n- Outside';
    const before = parsed(source);
    const oldScopes = sourceBlockScopes(before);
    expect(oldScopes?.map(scope => scope.range.kind)).toEqual(['ListItem', 'Blockquote', 'ATXHeading1', 'ListItem']);
    const after = normalized(source);
    expect(after.doc.toString()).toBe(source);
    expect(isStructuralSeparatorAt(after, after.doc.line(3).from)).toBe(false);
    expect(sourceBoundaryRoles(after)?.structural.size).toBe(0);
    const scopes = sourceBlockScopes(after)!;
    expect(scopes.map(scope => scope.range.kind)).toEqual(oldScopes!.map(scope => scope.range.kind));
    expect(scopes[1]!.parent).toBe(scopes[0]);
    expect(scopes[2]!.parent).toBe(scopes[0]);
    expect(scopes[3]!.parent).toBeNull();
  });

  it('preserves both compact root and nested interrupting headings without gap repair', () => {
    const source = '> Root quote\n# Root heading\n- Parent\n    > Nested quote\n    # Nested heading\n- Outside';
    const before = parsed(source);
    expect(ensureSyntaxTree(before, before.doc.length, 1000)).not.toBeNull();
    const original = sourceBlockScopes(before)!;
    expect(original.map(scope => scope.range.kind)).toEqual([
      'Blockquote', 'ATXHeading1', 'ListItem', 'Blockquote', 'ATXHeading1', 'ListItem',
    ]);
    const after = normalized(source);
    expect(after.doc.toString()).toBe(source);
    const actual = sourceBlockScopes(after)!;
    expect(actual.map(scope => scope.range.kind)).toEqual(original.map(scope => scope.range.kind));
    expect(actual.map(scope => scope.parent ? actual.indexOf(scope.parent) : -1)).toEqual(
      original.map(scope => scope.parent ? original.indexOf(scope.parent) : -1));
    expect(sourceBoundaryRoles(after)!.structural.size).toBe(0);
    expect(isStructuralSeparatorAt(after, after.doc.line(2).from)).toBe(false);
    expect(isStructuralSeparatorAt(after, after.doc.line(5).from)).toBe(false);
  });

  it.each([
    ['---Label---', 'LabeledHorizontalRule'],
    ['~---~', 'WavyHorizontalRule'],
    ['=---=', 'DoubleHorizontalRule'],
    ['.---.', 'DottedHorizontalRule'],
    ['***', 'HorizontalRule'],
    ['___', 'HorizontalRule'],
    ['- - -', 'HorizontalRule'],
  ] as const)('reserves one divider gap in the actual list container and preserves extra blanks: %s', (divider, kind) => {
    for (const gap of ['\n', '\n\n', '\n \t\n\n']) {
      const source = '- Parent\n    > Quote' + gap + '    ' + divider + '\n- Outside';
      const before = parsed(source);
      expect(ensureSyntaxTree(before, before.doc.length, 1000)).not.toBeNull();
      const after = normalized(source);
      const expected = gap === '\n' ? source.replace('> Quote\n', '> Quote\n\n') : source;
      expect(after.doc.toString()).toBe(expected);
      const scopes = sourceBlockScopes(after)!;
      const content = scopes.filter(scope => scope.range.kind !== 'BlankLine');
      expect(content.map(scope => scope.range.kind)).toEqual(['ListItem', 'Blockquote', kind, 'ListItem']);
      expect(content[1]!.parent).toBe(content[0]);
      expect(content[2]!.parent).toBe(content[0]);
      expect(content[3]!.parent).toBeNull();
      expect(after.sliceDoc(content[1]!.range.from, content[1]!.range.to)).toBe('    > Quote');
      expect(after.sliceDoc(content[2]!.range.from, content[2]!.range.to)).toBe('    ' + divider);
      expect(scopes.filter(scope => scope.range.kind === 'BlankLine')).toHaveLength(Math.max(0, gap.split('\n').length - 3));
      expect(partition.nestedStructuralSeparators(after)?.size).toBe(1);
      const line = after.doc.lineAt(content[1]!.range.to);
      const edit = after.update({ changes: { from: line.to, insert: '!' }, userEvent: 'input.type' });
      expect(edit.newDoc.toString()).toBe(expected.replace('> Quote', '> Quote!'));
    }
  });

  it.each(['- Item', '+ Item', '* Item', '1. Item', '2. Item', '99) Item', '- [ ] Task', '- [x] Task'])
    ('keeps compact and separated root quote/list ownership using the active grammar: %s', marker => {
      for (const gap of ['\n', '\n\n', '\n \t\n\n']) {
        const source = '> Quote' + gap + marker;
        const before = parsed(source);
        expect(ensureSyntaxTree(before, before.doc.length, 1000)).not.toBeNull();
        expect(sourceBoundaryRoles(before)?.raw.filter(unit => unit.kind !== 'BlankLine')
          .map(unit => [unit.kind, before.sliceDoc(unit.from, unit.to)])).toEqual([
          ['Blockquote', '> Quote'], ['ListItem', marker],
        ]);
        const after = normalized(source);
        expect(after.doc.toString()).toBe(source);
        expect(sourceBoundaryRoles(after)?.structural.size).toBe(0);
        expect(sourceBoundaryRoles(after)?.editable.filter(unit => unit.kind === 'BlankLine'))
          .toHaveLength(gap.split('\n').length - 2);
      }
    });

  it('preserves existing nested extra blanks and leaves unrelated compact gaps alone on typing', () => {
    const source = '- Parent\n    > Quote\n    # Heading\n- Outside';
    const before = parsed(source);
    const after = before.update({ changes: { from: source.length, insert: '!' }, userEvent: 'input.type' }).newDoc;
    expect(after.toString()).toBe(source + '!');
    const existing = '- Parent\n    > Quote\n\n \\t\n    Text\n- Outside'.replace('\\t', '\t');
    const repaired = normalized(existing);
    expect(repaired.doc.toString()).toBe(existing);
    expect(isStructuralSeparatorAt(repaired, repaired.doc.line(3).from)).toBe(true);
    expect(isStructuralSeparatorAt(repaired, repaired.doc.line(4).from)).toBe(false);
  });

  it('does not add an optional nested quote gap during heading typing', () => {
    const source = '- Parent\n    > Quote\n    # Heading\n- Outside';
    const before = parsed(source);
    const at = before.doc.line(3).to;
    const tr = before.update({ changes: { from: at, insert: '!' }, userEvent: 'input.type' });
    expect(tr.newDoc.toString()).toBe('- Parent\n    > Quote\n    # Heading!\n- Outside');
  });

  it('does not rewrite an unrelated compact boundary during typing', () => {
    const source = '> Quote\n# Heading\n\nOther';
    expect(parsed(source).update({ changes: { from: source.length, insert: '!' }, userEvent: 'input.type' }).newDoc.toString()).toBe(source + '!');
  });
});

describe('affected root prefix normalization (UX50)', () => {
  it.each([
    ['  # Heading', '# Heading', 'ATXHeading1'],
    ['  Heading\n  ===', 'Heading\n===', 'SetextHeading1'],
    ['  ---', '---', 'HorizontalRule'],
    ['  ![[Folder/My note]]', '![[Folder/My note]]', 'Embed'],
    ['  ![a b](image.png)', '![a b](image.png)', 'Image'],
    ['| A | B |\n| --- | --- |\n  |  x  | y |', '| A | B |\n| --- | --- |\n|  x  | y |', 'Table'],
  ])('normalizes only the redundant prefix of admitted pasted root source: %s', (source, expected, kind) => {
    const old = parsed('');
    const tr = old.update({ changes: { from: 0, insert: source }, userEvent: 'input.paste' });
    expect(tr.newDoc.toString()).toBe(expected);
    expect(sourceBoundaryRoles(tr.state)?.editable[0]?.kind).toBe(kind);
  });

  it('does not change legacy prefixes on opening, an unrelated edit, or raw sync', () => {
    const source = '  # First\n\n  # Second\n\nOther';
    const state = parsed(source);
    expect(state.doc.toString()).toBe(source);
    expect(planStructuralNormalization(state, null).empty).toBe(true);
    const tr = state.update({ changes: { from: source.length, insert: '!' }, userEvent: 'input.type' });
    expect(tr.newDoc.toString()).toBe(source + '!');
    const at = source.indexOf('Second') + 'Second'.length;
    const explicit = state.update({ changes: { from: at, insert: '!' }, userEvent: 'input.type' });
    expect(explicit.newDoc.toString()).toBe('  # First\n\n# Second!\n\nOther');
    const sync = state.update({ changes: { from: at, insert: '!' }, userEvent: 'input.type',
      annotations: externalSync.of(true) });
    expect(sync.newDoc.toString()).toBe('  # First\n\n  # Second!\n\nOther');
  });

  it('preserves actual nested, literal-code, inline and ambiguous first-cell source', () => {
    for (const source of [
      '- Parent\n\n    # Child',
      '    # Literal code',
      '~~~md\n  # Literal\n  ![[Literal]]\n~~~',
      '  `![[Inline]]`',
      'A | B\n--- | ---\n  padded | y',
    ]) {
      const old = parsed('');
      const tr = old.update({ changes: { from: 0, insert: source }, userEvent: 'input.paste' });
      expect(tr.newDoc.toString()).toBe(source);
    }
  });

  it('retains exact duplicate and explicit indentation proposals rather than triggering cleanup', () => {
    const source = '  # Heading';
    const state = parsed(source);
    const tr = state.update({ changes: { from: source.length, insert: '\n  # Heading' },
      userEvent: 'input.semanticBlock.duplicate' });
    expect(tr.newDoc.toString()).toBe(source + '\n  # Heading');
    const noCleanup = state.update({ changes: { from: 0, to: 1 }, userEvent: 'delete.dedent.markdown' });
    expect(noCleanup.newDoc.toString()).toBe(' # Heading');
  });

  it('normalizes an affected source edit in the same native history event', () => {
    const state = EditorState.create({ doc: '  # Heading',
      extensions: [markdownLanguageExtension(), structuralBlockNormalization(), history()] });
    let current = state.update({ changes: { from: state.doc.length, insert: '!' }, userEvent: 'input.type' }).state;
    expect(current.doc.toString()).toBe('# Heading!');
    expect(undoDepth(current)).toBe(1);
    const target = () => ({ state: current, dispatch: (tr: Transaction) => { current = tr.state; } });
    expect(undo(target())).toBe(true);
    expect(current.doc.toString()).toBe('  # Heading');
    expect(redo(target())).toBe(true);
    expect(current.doc.toString()).toBe('# Heading!');
  });
});

/** Isolated production filter order. Extra filter runs after both
 * normalizers but before the final root endpoint admission. */
function nativeReductionState(doc: string, pos: number, extra: Extension = []) {
  const state = EditorState.create({ doc, selection: EditorSelection.cursor(pos), extensions: [
    markdownLanguageExtension(), tableRootSelectionSnap(), extra,
    orderedListStructuralNormalization(), structuralBlockNormalization(), structuralExitLineAdmission, history(),
  ] });
  ensureSyntaxTree(state, doc.length, 1000);
  return state;
}

describe('protected native collapsed deletion', () => {
  it.each([
    ['~~~js\n|body\n~~~\n', 'delete.backward'],
    ['~~~js\nbody|\n~~~\n', 'delete.forward'],
    ['~~~\n|\n~~~\n', 'delete.backward'],
    ['~~~\n|\n~~~\n', 'delete.forward'],
    ['- Parent\n    ~~~\n|    body\n    ~~~\n', 'delete.backward'],
    ['- Parent\n    ~~~\n    body|\n    ~~~\n', 'delete.forward'],
    ['- [x] Done @completed:2026-08-31|', 'delete.backward'],
    ['- [x] Done |@completed:2026-08-31', 'delete.forward'],
    ['- [x] Done |@completed:2026-08-31', 'delete.backward'],
    ['- [x] Done @completed:2026-|08-31', 'delete.forward'],
  ] as const)('refuses source damage without a history entry: %s (%s)', (marked, event) => {
    const at = marked.indexOf('|'), doc = marked.replace('|', '');
    const old = nativeReductionState(doc, at);
    const from = event === 'delete.backward' ? at - 1 : at;
    const tr = old.update({ changes: { from, to: from + 1 },
      selection: EditorSelection.cursor(from), userEvent: event });
    expect(tr.newDoc.toString()).toBe(doc);
    expect(tr.newSelection.eq(old.selection)).toBe(true);
    expect(undoDepth(tr.state)).toBe(0);
  });

  it.each([
    ['~~~\nfirst\n|second\n~~~\n', 'delete.backward', '~~~\nfirstsecond\n~~~\n'],
    ['~~~\nfirst|\nsecond\n~~~\n', 'delete.forward', '~~~\nfirstsecond\n~~~\n'],
    ['- [x] Done| @completed:2026-08-31', 'delete.backward', '- [x] Don @completed:2026-08-31'],
    ['- [x] D|one @completed:2026-08-31', 'delete.forward', '- [x] Dne @completed:2026-08-31'],
  ] as const)('retains ordinary visible deletion: %s (%s)', (marked, event, expected) => {
    const at = marked.indexOf('|'), doc = marked.replace('|', '');
    const old = nativeReductionState(doc, at);
    const from = event === 'delete.backward' ? at - 1 : at;
    const tr = old.update({ changes: { from, to: from + 1 },
      selection: EditorSelection.cursor(from), userEvent: event });
    expect(tr.newDoc.toString()).toBe(expected);
    expect(tr.newSelection.main.head).toBe(from);
    expect(undoDepth(tr.state)).toBe(1);
  });

  it('removes completion dates when a source selection destroys the task marker, in the same history event', () => {
    const doc = '- [x] Done @completed:2026-08-31\n- [x] Other @completed:2026-08-30';
    const old = nativeReductionState(doc, 2).update({ selection: EditorSelection.range(2, 6) }).state;
    const tr = old.update({ changes: { from: 2, to: 6 }, selection: EditorSelection.cursor(2), userEvent: 'delete.backward' });
    expect(tr.newDoc.toString()).toBe('- Done\n- [x] Other @completed:2026-08-30');
    expect(tr.newSelection.main.head).toBe(2);
    expect(undoDepth(tr.state)).toBe(1);
  });

  it('does not remove a date if the actual marker survives a raw state-character edit', () => {
    const doc = '- [x] Done @completed:2026-08-31';
    const old = nativeReductionState(doc, 3);
    const tr = old.update({ changes: { from: 3, to: 4, insert: ' ' },
      selection: EditorSelection.cursor(4), userEvent: 'input.type' });
    expect(tr.newDoc.toString()).toBe('- [ ] Done @completed:2026-08-31');
  });

  it('leaves deliberate selected-source metadata removal to ordinary range admission', () => {
    const doc = '- [x] Done @completed:2026-08-31';
    const from = doc.indexOf('@completed:');
    const old = nativeReductionState(doc, from).update({
      selection: EditorSelection.range(from, doc.length),
    }).state;
    const tr = old.update({ changes: { from, to: doc.length },
      selection: EditorSelection.cursor(from), userEvent: 'delete.backward' });
    expect(tr.newDoc.toString()).toBe('- [x] Done ');
    expect(undoDepth(tr.state)).toBe(1);
  });
});

describe('native reduction final transaction admission', () => {
  it('refuses an incomplete native suffix exit but permits the complete explicit step in one history event', () => {
    const doc = '- Parent\n    Earlier\n    Exit\n    - Child\n        > Quote\n- Outside';
    const expected = '- Parent\n    Earlier\nExit\n- Child\n    > Quote\n- Outside';
    const at = doc.indexOf('    Exit');
    const old = nativeReductionState(doc, at + 4);
    const native = old.update({ changes: { from: at, to: at + 4 },
      selection: EditorSelection.cursor(at), userEvent: 'delete.backward' });
    expect(native.docChanged).toBe(false);
    expect(native.newDoc.toString()).toBe(doc);
    expect(native.newSelection.eq(old.selection)).toBe(true);
    expect(undoDepth(native.state)).toBe(0);

    let after = old;
    expect(markdownIndentLess({ state: old, dispatch: tr => { after = tr.state; } })).toBe(true);
    expect(after.doc.toString()).toBe(expected);
    expect(after.selection.main.head).toBe(expected.indexOf('Exit'));
    expect(undoDepth(after)).toBe(1);
    let reversed = after;
    expect(undo({ state: after, dispatch: tr => { reversed = tr.state; } })).toBe(true);
    expect(reversed.doc.toString()).toBe(doc);
    expect(reversed.selection.eq(old.selection)).toBe(true);
    let redone = reversed;
    expect(redo({ state: reversed, dispatch: tr => { redone = tr.state; } })).toBe(true);
    expect(redone.doc.toString()).toBe(expected);
    expect(redone.selection.eq(after.selection)).toBe(true);
  });

  it('preserves the editable gap on a nested paragraph departure', () => {
    const doc = '- a\n    - b\n\n        para';
    const at = doc.indexOf('        para');
    const old = nativeReductionState(doc, at + 8);
    expect(isStructuralSeparatorAt(old, old.doc.line(3).from)).toBe(false);
    const tr = old.update({ changes: { from: at, to: at + 4 },
      selection: EditorSelection.cursor(at + 4), userEvent: 'delete.backward' });
    expect(tr.newDoc.toString()).toBe('- a\n    - b\n\n    para');
    expect(tr.newSelection.main.head).toBe(tr.newDoc.line(4).from + 4);
    expect(isStructuralSeparatorAt(tr.state, tr.newDoc.line(3).from)).toBe(false);
    expect(undoDepth(tr.state)).toBe(1);
  });

  it('preserves the existing numbering plan on a genuine list departure', () => {
    const doc = '1. Parent\n    1. Child\n2. After';
    const at = doc.indexOf('    1. Child');
    const old = nativeReductionState(doc, at + 4);
    const tr = old.update({ changes: { from: at, to: at + 4 },
      selection: EditorSelection.cursor(at), userEvent: 'delete.backward' });
    expect(tr.newDoc.toString()).toBe('1. Parent\n2. Child\n3. After');
    expect(tr.newSelection.main.head).toBe(at);
    expect(undoDepth(tr.state)).toBe(1);
  });

  it.each(['source', 'selection', 'history'] as const)('refuses a late %s rewrite of admitted native whitespace', kind => {
    const doc = 'Parent\n    Child';
    const at = doc.indexOf('    Child');
    const old = nativeReductionState(doc, at + 4, EditorState.transactionFilter.of(tr => {
      if (!tr.isUserEvent('delete.backward')) return tr;
      return [tr, {
        ...(kind === 'source' ? { changes: { from: 0, to: 6, insert: 'Other' } } :
          kind === 'selection' ? { selection: EditorSelection.cursor(0) } :
          { annotations: Transaction.addToHistory.of(false) }),
        sequential: true,
      }];
    }));
    const tr = old.update({ changes: { from: at, to: at + 4 },
      selection: EditorSelection.cursor(at), userEvent: 'delete.backward' });
    expect(tr.docChanged).toBe(false);
    expect(tr.newDoc.toString()).toBe(doc);
    expect(tr.newSelection.eq(old.selection)).toBe(true);
    expect(undoDepth(tr.state)).toBe(0);
  });
});

describe('completed grammar-only proof revision', () => {
  it('publishes a complete scratch tree and admits local indentation in a long note', () => {
    const source = 'Parent\nChild\n\n' + Array.from({ length: 250 },
      (_, i) => 'Unchanged paragraph ' + i + ' with **formatted** text.').join('\n\n');
    const cursor = 'Parent\nChild'.length;
    const initial = nativeReductionState(source, cursor);
    expect(ensureSyntaxTree(initial, initial.doc.length, 5000)).not.toBeNull();
    const old = initial.update({ filter: false }).state;
    expect(syntaxTree(old).length).toBe(source.length);
    const changes = old.changes({ from: 'Parent\n'.length, insert: '    ' });
    const expected = changes.apply(old.doc).toString();
    const proof = languageProof.createMarkdownProofState(old, changes);
    expect(proof).not.toBeNull();
    expect(proof!.doc.toString()).toBe(expected);
    expect(syntaxTree(proof!).length).toBe(expected.length);
    expect(syntaxTreeAvailable(proof!, expected.length)).toBe(true);
    expect(sourceBoundaryRoles(proof!)).not.toBeNull();

    let after = old;
    expect(markdownIndentMore({ state: old, dispatch: tr => { after = tr.state; } })).toBe(true);
    expect(after.doc.toString()).toBe(expected);
    expect(after.selection.main.head).toBe(cursor + 4);
    expect(undoDepth(after)).toBe(1);
    let reversed = after;
    expect(undo({ state: after, dispatch: tr => { reversed = tr.state; } })).toBe(true);
    expect(reversed.doc.toString()).toBe(source);
    expect(reversed.selection.eq(old.selection)).toBe(true);
    let redone = reversed;
    expect(redo({ state: reversed, dispatch: tr => { redone = tr.state; } })).toBe(true);
    expect(redone.doc.toString()).toBe(expected);
    expect(redone.selection.eq(after.selection)).toBe(true);
  });
});

describe('isolated retry integration', () => {
  it.each([
    { prefix: '', retries: 1 },
    { prefix: 'Lead\n\n', retries: 2 },
  ])('retries admitted proposals after early destination refusal (prefix=$prefix, retries=$retries)', ({ prefix, retries }) => {
    // Without a prefix the first root has no destination and never enters
    // the provisional batch. With a prefix both blank-separated prose
    // targets enter the batch, but four columns would make them code.
    const doc = prefix + 'First\n\nSecond\n\nParent\nChild';
    const selection = EditorSelection.create([
      EditorSelection.range(prefix.length, prefix.length + 5),
      EditorSelection.range(prefix.length + 7, prefix.length + 13),
      EditorSelection.cursor(doc.length),
    ]);
    const old = nativeReductionState(doc, 0, EditorState.allowMultipleSelections.of(true))
      .update({ selection, filter: false }).state;
    const fresh = vi.spyOn(languageProof, 'createMarkdownProofState');
    const retry = vi.spyOn(languageProof, 'reviseMarkdownProofState');
    try {
      let after = old;
      expect(markdownIndentMore({ state: old, dispatch: tr => { after = tr.state; } })).toBe(true);
      expect(after.doc.toString()).toBe(prefix + 'First\n\nSecond\n\nParent\n    Child');
      expect(retry.mock.calls).toHaveLength(retries);
      expect(fresh.mock.calls.length).toBeGreaterThanOrEqual(1);
      expect(after.selection.ranges[0]!.eq(selection.ranges[0]!)).toBe(true);
      expect(after.selection.ranges[1]!.eq(selection.ranges[1]!)).toBe(true);
      expect(after.selection.ranges[2]!.head).toBe(doc.length + 4);
      expect(undoDepth(after)).toBe(1);
      let reversed = after;
      expect(undo({ state: after, dispatch: tr => { reversed = tr.state; } })).toBe(true);
      expect(reversed.doc.toString()).toBe(doc);
      expect(reversed.selection.eq(selection)).toBe(true);
      let redone = reversed;
      expect(redo({ state: reversed, dispatch: tr => { redone = tr.state; } })).toBe(true);
      expect(redone.doc.toString()).toBe(after.doc.toString());
      expect(redone.selection.eq(after.selection)).toBe(true);
    } finally { fresh.mockRestore(); retry.mockRestore(); }
  });
});

/** Test-only feasibility probe. Do not reconfigure a live state or
 * expose CM6's internal Language.state/ParseContext. The previous proof
 * already owns an isolated native language state. Reuse it only by
 * applying the exact inverse of one rejected leading-prefix edit. */
if (process.env.CLUTTER_INDENT_REPORT === '1') {
  it('compares isolated incremental retry proofs with fresh grammar proofs', { timeout: 120_000 }, () => {
    const treeFacts = (state: EditorState) => {
      const nodes: [string, number, number][] = [];
      syntaxTree(state).iterate({ enter(node) { nodes.push([node.name, node.from, node.to]); } });
      return nodes;
    };
    const roleFacts = (state: EditorState) => {
      const roles = sourceBoundaryRoles(state)!;
      expect(roles).not.toBeNull();
      return {
        raw: roles.raw.map(unit => [unit.kind, unit.from, unit.to]),
        structural: [...roles.structural].map(unit => [unit.kind, unit.from, unit.to]),
        terminal: roles.terminal,
        scopes: sourceBlockScopes(state)?.map(scope => ({
          range: scope.range, parent: scope.parent?.range ?? null,
        })),
      };
    };
    const complete = (state: EditorState) => {
      const tree = ensureSyntaxTree(state, state.doc.length, 5000);
      expect(tree?.length).toBe(state.doc.length);
      const published = syntaxTree(state) === tree ? state : state.update({ filter: false }).state;
      expect(syntaxTreeAvailable(published, published.doc.length)).toBe(true);
      expect(syntaxTree(published).length).toBe(published.doc.length);
      return published;
    };
    const stats = (samples: number[]) => {
      const sorted = [...samples].sort((a, b) => a - b);
      return { median: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1) };
    };
    for (const [count, tailCount] of [[64, 0], [16, 2500]] as const) {
      // Include unchanged structured source so equivalence covers more
      // than the rejected paragraph fixture's plain text nodes.
      const paragraphs = Array.from({ length: count }, (_, i) => 'Paragraph ' + i).join('\n\n');
      const tail = ['# Heading', '- Parent\n    - Child', '> Quote\n> Continuation',
        '~~~\ncode\n~~~', '| A | B |\n| --- | --- |\n| x | y |', '![[Note]]',
        ...Array.from({ length: tailCount }, (_, i) => 'Unchanged paragraph ' + i + ' with **formatted** text.')];
      const doc = paragraphs + '\n\n' + tail.join('\n\n');
      const old = complete(nativeReductionState(doc, 0));
      const originalTree = syntaxTree(old);
      const edits = Array.from({ length: count }, (_, i) => ({
        from: old.doc.line(i * 2 + 1).from, insert: '    ',
      }));
      const incrementalTimes: number[] = [], freshTimes: number[] = [];
      for (let sample = 0; sample < 4; sample++) {
        let changes = old.changes(edits);
        let previous = languageProof.createMarkdownProofState(old, changes);
        expect(previous).not.toBeNull();
        let incrementalMs = 0, freshMs = 0;
        for (let i = 0; i < count; i++) {
          const edit = edits[i]!;
          const nextChanges = old.changes(edits.slice(i + 1));
          const from = changes.mapPos(edit.from, -1), to = changes.mapPos(edit.from, 1);
          expect(previous!.sliceDoc(from, to)).toBe(edit.insert);
          // The only net change between proposals is this one rejected
          // insertion. Native CM6 maps its own parser fragments.
          const start = performance.now();
          const incremental = languageProof.reviseMarkdownProofState(previous!, previous!.changes({ from, to }));
          incrementalMs += performance.now() - start;
          expect(incremental).not.toBeNull();
          if (!incremental) throw new Error('Incomplete isolated incremental proof');
          const freshStart = performance.now();
          const fresh = languageProof.createMarkdownProofState(old, nextChanges);
          freshMs += performance.now() - freshStart;
          expect(fresh).not.toBeNull();
          expect(incremental.doc.toString()).toBe(nextChanges.apply(old.doc).toString());
          expect(incremental.doc.toString()).toBe(fresh!.doc.toString());
          expect(treeFacts(incremental)).toEqual(treeFacts(fresh!));
          expect(roleFacts(incremental)).toEqual(roleFacts(fresh!));
          expect(undoDepth(incremental)).toBe(0);
          expect(incremental.selection.main.head).toBe(0);
          previous = incremental;
          changes = nextChanges;
        }
        if (sample) { incrementalTimes.push(incrementalMs); freshTimes.push(freshMs); }
      }
      expect(old.doc.toString()).toBe(doc);
      expect(syntaxTree(old)).toBe(originalTree);
      expect(undoDepth(old)).toBe(0);
      console.log(JSON.stringify({
        diagnostic: 'markdown-indent-isolated-retry-v1', count, tailCount, chars: doc.length,
        incrementalMs: stats(incrementalTimes), freshMs: stats(freshTimes),
        note: 'Sum of retry proof construction intervals, initial proof and equality checks excluded. Not a command or native UI benchmark.',
      }));
    }
  });
}

/** Opt-in state/transaction diagnostic, following markerDecorationPerf's
 * report pattern. No wall-clock assertions: local hardware, JIT and CI
 * load differ. Use real command/filter owners, not mock parse results.
 * The spy counts explicit scratch-state calls only, NOT every parse. */
if (process.env.CLUTTER_INDENT_REPORT === '1') {
  it('reports Markdown indentation admission cost with integrity checks', { timeout: 120_000 }, () => {
    type Fixture = {
      name: string; doc: string; expected: string; selection: EditorSelection;
      native?: { from: number; to: number };
      noScratch?: boolean;
      expectedRetries?: number;
    };
    const fixtures: Fixture[] = [];
    const tail = (count: number) => Array.from({ length: count },
      (_, i) => 'Unchanged paragraph ' + i + ' with **formatted** text.').join('\n\n');
    for (const count of [0, 250, 2500]) {
      const suffix = count ? '\n\n' + tail(count) : '';
      const local = 'Parent\nChild';
      fixtures.push({ name: 'local-tab-' + count, doc: local + suffix,
        expected: 'Parent\n    Child' + suffix, selection: EditorSelection.single(local.length) });
      const native = '1. Parent\n    1. Child\n2. After';
      const from = native.indexOf('    1. Child');
      fixtures.push({ name: 'native-numbered-dedent-' + count, doc: native + suffix,
        expected: '1. Parent\n2. Child\n3. After' + suffix,
        selection: EditorSelection.single(from + 4), native: { from, to: from + 4 } });
    }
    for (const count of [16, 64]) {
      const list = Array.from({ length: count }, (_, i) => '- Item ' + i);
      const doc = list.join('\n');
      fixtures.push({ name: 'valid-batch-' + count, doc,
        expected: list.map((line, i) => i ? '    ' + line : line).join('\n'),
        selection: EditorSelection.single(0, doc.length) });
      // Headings are now ineligible before scratch admission. Preserve
      // this historical fixture to measure the cheap refusal path.
      const headings = Array.from({ length: count }, (_, i) => '# Heading ' + i);
      const ranges = [];
      let offset = 0;
      for (const heading of headings) {
        ranges.push(EditorSelection.range(offset, offset + heading.length));
        offset += heading.length + 2;
      }
      const headingDoc = headings.join('\n\n');
      fixtures.push({ name: 'refused-batch-' + count, doc: headingDoc, expected: headingDoc,
        selection: EditorSelection.create(ranges), noScratch: true });
      // A genuinely eligible proposal may still have no valid destination.
      // Independent paragraphs separated by blanks cannot become code or
      // manufacture a parent. Address only their nonblank physical lines.
      const paragraphs = Array.from({ length: count }, (_, i) => 'Paragraph ' + i);
      const paragraphDoc = paragraphs.join('\n\n');
      let paragraphOffset = 0;
      const paragraphRanges = paragraphs.map(text => {
        const range = EditorSelection.range(paragraphOffset, paragraphOffset + text.length);
        paragraphOffset += text.length + 2;
        return range;
      });
      fixtures.push({ name: 'refused-paragraph-batch-' + count, doc: paragraphDoc, expected: paragraphDoc,
        selection: EditorSelection.create(paragraphRanges), expectedRetries: count - 1 });
      if (count === 16) {
        const largeDoc = paragraphDoc + '\n\n' + tail(2500);
        fixtures.push({ name: 'refused-paragraph-batch-16-long', doc: largeDoc, expected: largeDoc,
          selection: EditorSelection.create(paragraphRanges), expectedRetries: count - 1 });
      }
    }
    fixtures.push({ name: 'wide-ordered-retry', doc: '99999. A\n2. B',
      expected: '99999. A\n        1. B', selection: EditorSelection.single(9) });
    const stats = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return { median: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1) };
    };
    // Separate uninstrumented (except the existing scratch counter) and
    // instrumented samples. Timers can materially perturb hot calls.
    // Exclusive times subtract only nested *observed* calls; internal
    // same-module calls and unobserved CM6 work stay with their caller.
    type Stage = { calls: number; inclusive: number; exclusive: number };
    let stages: Record<string, Stage> = {};
    const stack: { child: number }[] = [];
    function timed<Args extends unknown[], Result>(name: string, fn: (...args: Args) => Result) {
      return (...args: Args): Result => {
        const frame = { child: 0 };
        const start = performance.now();
        stack.push(frame);
        try { return fn(...args); }
        finally {
          const duration = performance.now() - start;
          stack.pop();
          const parent = stack.at(-1);
          if (parent) parent.child += duration;
          const record = stages[name] ??= { calls: 0, inclusive: 0, exclusive: 0 };
          record.calls++;
          record.inclusive += duration;
          record.exclusive += Math.max(0, duration - frame.child);
        }
      };
    }
    const originalProof = languageProof.createMarkdownProofState;
    const originalRetry = languageProof.reviseMarkdownProofState;
    const proof = vi.spyOn(languageProof, 'createMarkdownProofState');
    const retryProof = vi.spyOn(languageProof, 'reviseMarkdownProofState');
    // Capture implementations before replacing the exported bindings.
    const stageFns = {
      roles: timed('sourceBoundaryRoles', partition.sourceBoundaryRoles),
      scopes: timed('sourceBlockScopes', partition.sourceBlockScopes),
      scopeAt: timed('sourceScopeAt', partition.sourceScopeAt),
      target: timed('admitsTarget', admission.admitsTarget),
      source: timed('preservesAffectedSource', admission.preservesAffectedSource),
      revision: timed('admitsIndentationRevision', admission.admitsIndentationRevision),
      subtree: timed('preservesIndentedSubtrees', admission.preservesIndentedSubtrees),
      native: timed('admitsNativeWhitespaceReduction', admission.admitsNativeWhitespaceReduction),
      joins: timed('preservesProtectedTextJoins', lineBoundaries.preservesProtectedTextJoins),
      transition: timed('planStructuralTypeTransition', boundaries.planStructuralTypeTransition),
      normalization: timed('planStructuralNormalization', structuralRepair.planStructuralNormalization),
      repair: timed('planIndentationStructuralRepair', structuralRepair.planIndentationStructuralRepair),
      readback: timed('admittedIndentationStructuralRepair', structuralRepair.admittedIndentationStructuralRepair),
      numbering: timed('planStructuralOrderedListNormalization', numbering.planStructuralOrderedListNormalization),
      commit: timed('validatesNativeReductionCommit', nativeCommit.validatesNativeReductionCommit),
    };
    const profile = () => [
      vi.spyOn(partition, 'sourceBoundaryRoles').mockImplementation(stageFns.roles),
      vi.spyOn(partition, 'sourceBlockScopes').mockImplementation(stageFns.scopes),
      vi.spyOn(partition, 'sourceScopeAt').mockImplementation(stageFns.scopeAt),
      vi.spyOn(admission, 'admitsTarget').mockImplementation(stageFns.target),
      vi.spyOn(admission, 'preservesAffectedSource').mockImplementation(stageFns.source),
      vi.spyOn(admission, 'admitsIndentationRevision').mockImplementation(stageFns.revision),
      vi.spyOn(admission, 'preservesIndentedSubtrees').mockImplementation(stageFns.subtree),
      vi.spyOn(admission, 'admitsNativeWhitespaceReduction').mockImplementation(stageFns.native),
      vi.spyOn(lineBoundaries, 'preservesProtectedTextJoins').mockImplementation(stageFns.joins),
      vi.spyOn(boundaries, 'planStructuralTypeTransition').mockImplementation(stageFns.transition),
      vi.spyOn(structuralRepair, 'planStructuralNormalization').mockImplementation(stageFns.normalization),
      vi.spyOn(structuralRepair, 'planIndentationStructuralRepair').mockImplementation(stageFns.repair),
      vi.spyOn(structuralRepair, 'admittedIndentationStructuralRepair').mockImplementation(stageFns.readback),
      vi.spyOn(numbering, 'planStructuralOrderedListNormalization').mockImplementation(stageFns.numbering),
      vi.spyOn(nativeCommit, 'validatesNativeReductionCommit').mockImplementation(stageFns.commit),
    ];
    try {
      for (const fixture of fixtures) {
        const elapsed: number[] = [], scratchCalls: number[] = [], incrementalCalls: number[] = [];
        const profileSamples: { elapsedMs: number; stages: Record<string, Stage>; unobservedMs: number }[] = [];
        let activeSpies: ReturnType<typeof profile> = [];
        try {
        // One warmup plus three measured fresh states; parsing the
        // initial revision is outside the measured command interval.
        for (let sample = 0; sample < 8; sample++) {
          const profiled = sample >= 4;
          if (sample === 4) {
            activeSpies = profile();
            proof.mockImplementation(timed('createMarkdownProofState', originalProof));
            retryProof.mockImplementation(timed('reviseMarkdownProofState', originalRetry));
          }
          const old = nativeReductionState(fixture.doc, fixture.selection.main.head,
            EditorState.allowMultipleSelections.of(true))
            .update({ selection: fixture.selection, filter: false }).state;
          expect(ensureSyntaxTree(old, old.doc.length, 5000)).not.toBeNull();
          let after = old;
          proof.mockClear();
          retryProof.mockClear();
          for (const spy of activeSpies) spy.mockClear();
          stages = {};
          const start = performance.now();
          if (fixture.native) {
            after = old.update({ changes: fixture.native, selection: EditorSelection.cursor(fixture.native.from),
              userEvent: 'delete.backward' }).state;
          } else {
            expect(markdownIndentMore({ state: old, dispatch: tr => { after = tr.state; } })).toBe(true);
          }
          const ms = performance.now() - start;
          const calls = proof.mock.calls.length;
          if (profiled && sample !== 4) {
            profileSamples.push({ elapsedMs: ms, stages,
              unobservedMs: Math.max(0, ms - Object.values(stages).reduce((sum, stage) => sum + stage.exclusive, 0)) });
          } else if (!profiled && sample !== 0) {
            elapsed.push(ms); scratchCalls.push(calls); incrementalCalls.push(retryProof.mock.calls.length);
          }
          if (!profiled && after.doc.toString() !== fixture.expected) {
            // Replay only the failed operation for attribution. Do not
            // alter the measured result, relax the assertion or dispatch
            // a replacement transaction into the measured state.
            const treeFacts = (state: EditorState) => ({
              chars: state.doc.length, tree: syntaxTree(state).length,
              available: syntaxTreeAvailable(state, state.doc.length),
            });
            const scratch = proof.mock.results.map(result => result.type === 'return' && result.value
              ? treeFacts(result.value) : null);
            const roles = vi.spyOn(partition, 'sourceBoundaryRoles');
            const target = vi.spyOn(admission, 'admitsTarget');
            const source = vi.spyOn(admission, 'preservesAffectedSource');
            const revision = vi.spyOn(admission, 'admitsIndentationRevision');
            const repair = vi.spyOn(structuralRepair, 'admittedIndentationStructuralRepair');
            const transactions: Transaction[] = [];
            try {
              if (fixture.native) {
                transactions.push(old.update({ changes: fixture.native, selection: EditorSelection.cursor(fixture.native.from),
                  userEvent: 'delete.backward' }));
              } else {
                markdownIndentMore({ state: old, dispatch: tr => { transactions.push(tr); } });
              }
              console.log(JSON.stringify({
                diagnostic: 'markdown-indent-refusal-v1', fixture: fixture.name, sample,
                original: treeFacts(old),
                ensuredLength: ensureSyntaxTree(old, old.doc.length, 5000)?.length,
                republished: treeFacts(old.update({ filter: false }).state),
                initialScratch: scratch,
                roleChecks: roles.mock.results.map((result, i) => ({
                  ...treeFacts(roles.mock.calls[i]![0]),
                  admitted: result.type === 'return' && !!result.value,
                })).filter(result => !result.admitted).slice(0, 12),
                targetResults: target.mock.results.map(result => result.value).slice(0, 12),
                affectedSourceResults: source.mock.results.map(result => result.value),
                revisionResults: revision.mock.results.map(result => result.value),
                repairResults: repair.mock.results.map(result => !!result.value),
                dispatches: transactions.map(tr => ({ changed: tr.docChanged, ...treeFacts(tr.state) })),
              }));
            } finally { roles.mockRestore(); target.mockRestore(); source.mockRestore(); revision.mockRestore(); repair.mockRestore(); }
          }
          // Avoid the spy retaining each full scratch document.
          proof.mockClear();
          expect(after.doc.toString(), fixture.name + ' sample ' + sample).toBe(fixture.expected);
          if (fixture.doc === fixture.expected) {
            expect(after.selection.eq(old.selection)).toBe(true);
            expect(undoDepth(after)).toBe(0);
          } else {
            expect(undoDepth(after)).toBe(1);
            const selection = after.selection;
            let reversed = after;
            expect(undo({ state: after, dispatch: tr => { reversed = tr.state; } })).toBe(true);
            expect(reversed.doc.toString()).toBe(fixture.doc);
            expect(reversed.selection.eq(old.selection)).toBe(true);
            let redone = reversed;
            expect(redo({ state: reversed, dispatch: tr => { redone = tr.state; } })).toBe(true);
            expect(redone.doc.toString()).toBe(fixture.expected);
            expect(redone.selection.eq(selection)).toBe(true);
          }
        }
        } finally {
          for (const spy of activeSpies) spy.mockRestore();
          proof.mockImplementation(originalProof);
          retryProof.mockImplementation(originalRetry);
          proof.mockClear();
          retryProof.mockClear();
        }
        if (fixture.noScratch) {
          expect(Math.max(...scratchCalls)).toBe(0);
          expect(Math.max(...incrementalCalls)).toBe(0);
        } else if (!fixture.native) expect(Math.min(...scratchCalls)).toBeGreaterThan(0);
        if (fixture.expectedRetries !== undefined) {
          expect(scratchCalls).toEqual([1, 1, 1]);
          expect(incrementalCalls).toEqual(Array(3).fill(fixture.expectedRetries));
        }
        const stageNames = [...new Set(profileSamples.flatMap(sample => Object.keys(sample.stages)))];
        const stageSummary = Object.fromEntries(stageNames.map(name => [name, {
          calls: stats(profileSamples.map(sample => sample.stages[name]?.calls ?? 0)),
          inclusiveMs: stats(profileSamples.map(sample => sample.stages[name]?.inclusive ?? 0)),
          exclusiveMs: stats(profileSamples.map(sample => sample.stages[name]?.exclusive ?? 0)),
        }]));
        console.log(JSON.stringify({ diagnostic: 'markdown-indent-admission-v2',
          fixture: fixture.name, lines: fixture.doc.split('\n').length, chars: fixture.doc.length,
          elapsedMs: stats(elapsed), explicitScratchCalls: stats(scratchCalls),
          incrementalRetryCalls: stats(incrementalCalls),
          profiledElapsedMs: stats(profileSamples.map(sample => sample.elapsedMs)),
          observedStages: stageSummary,
          unobservedMs: stats(profileSamples.map(sample => sample.unobservedMs)),
          note: 'State/transaction only; warm initial parse; no DOM layout or paint. Profiled samples are separate. Only exported calls intercepted by spies are observed; same-module calls and CM6 internal work may be included in callers or unobserved. Scratch calls are not total parses; do not add inclusive times.' }));
      }
    } finally { proof.mockRestore(); retryProof.mockRestore(); }
  });
}
