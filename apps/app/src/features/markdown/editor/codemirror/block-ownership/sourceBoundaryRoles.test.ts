import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { isDividerNode } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { adjacentNonStructuralLineEdge, blankRunStart, blankRunEnd, isStructuralSeparatorAt, requiresStructuralSeparator, semanticBlocks, sourceBoundaryRoles, structuralSeparatorSide, type CanonicalBlockKind } from './sourceBlockPartition';
import { planEditableLineAtStructuralBoundary, planSeparatedBlockInsertion, planStructuralExitLineEdit, planStructuralTypeTransition, planNewlyReservedCodeWritingLine, planStructuralBoundaryMerge } from './blockInsertionBoundaries';

import { planStructuralNormalization } from './structuralNormalization';

const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';

function parsed(doc: string): EditorState {
  const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
  expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
  return state;
}

function structuralLines(state: EditorState): number[] {
  const roles = sourceBoundaryRoles(state);
  expect(roles).not.toBeNull();
  return Array.from(roles!.structural, unit => state.doc.lineAt(unit.from).number);
}

describe('canonical blank-run traversal', () => {
  it('finds the same run from any member and leaves leading/trailing blanks distinct', () => {
    const raw = semanticBlocks(parsed('\nBefore\n\n\n' + table + '\n\n'))!;
    expect(raw.map(unit => unit.kind)).toEqual(['BlankLine', 'Paragraph', 'BlankLine', 'BlankLine', 'Table', 'BlankLine', 'BlankLine']);
    expect(blankRunStart(raw, 3)).toBe(2);
    expect(blankRunStart(raw, 4)).toBe(2);
    expect(blankRunEnd(raw, 2)).toBe(4);
    expect(blankRunEnd(raw, 3)).toBe(4);
    expect(blankRunStart(raw, 1)).toBe(0);
    expect(blankRunEnd(raw, 0)).toBe(1);
    expect(blankRunStart(raw, raw.length)).toBe(5);
    expect(blankRunEnd(raw, 5)).toBe(raw.length);
    expect(blankRunStart(raw, 2)).toBe(2);
    expect(blankRunEnd(raw, 4)).toBe(4);
    expect(blankRunStart([], 0)).toBe(0);
    expect(blankRunEnd([], 0)).toBe(0);
  });
});

describe('source-only text merge destination admission', () => {
  it.each([
    ['>', '\n\n', 'Blockquote'],
    ['> ', '\n\n', 'Blockquote'],
    ['> First\n>\n>\n>', '\n\n', 'Blockquote'],
    ['> First\n> \n> ', '\n\n', 'Blockquote'],
    ['# ', '\n', 'ATXHeading1'],
    ['## ', '\n', 'ATXHeading2'],
    ['- ', '\n', 'ListItem'],
    ['1. ', '\n', 'ListItem'],
  ] as const)('retains the actual marker owner when filling %j', (marker, gap, kind) => {
    const state = parsed(marker + gap + 'Hey');
    const roles = sourceBoundaryRoles(state)!;
    expect(roles.editable.map(unit => unit.kind)).toEqual([kind, 'Paragraph']);
    const [left, right] = roles.editable;
    for (const direction of [-1, 1] as const) {
      const plan = planStructuralBoundaryMerge(state, left!, right!, direction);
      expect(plan?.changes.apply(state.doc).toString()).toBe(marker + 'Hey');
      expect(plan?.caret).toBe(marker.length);
      const next = state.update({ changes: plan!.changes, filter: false }).state;
      expect(ensureSyntaxTree(next, next.doc.length, 1000)).not.toBeNull();
      expect(semanticBlocks(next)?.map(unit => unit.kind)).toEqual([kind]);
      expect(structuralLines(next)).toEqual([]);
    }
  });

  it.each([
    ['> First\n>\n\n\nHey', 'editable blank'],
    ['> - Child\n>\n\nHey', 'nested structural content'],
    ['>     \n\nHey', 'code-conversion risk'],
    ['#\nHey', 'missing mandatory heading separator'],
  ])('retains source protection for %s (%s)', (source, _reason) => {
    const state = parsed(source);
    const roles = sourceBoundaryRoles(state)!;
    const left = roles.editable[0]!, right = roles.editable[roles.editable.length - 1]!;
    expect(left.kind === 'Blockquote' || left.kind === 'ATXHeading1').toBe(true);
    expect(right.kind).toBe('Paragraph');
    for (const direction of [-1, 1] as const) {
      expect(planStructuralBoundaryMerge(state, left, right, direction)).toBeNull();
    }
  });
});

describe('source-only structural exit-line planning', () => {
  it('preserves the original boundary owner and all intentional EOF blanks on input', () => {
    const source = table + '\n\n\n';
    const state = parsed(source);
    const changes = state.changes({ from: source.length, insert: 'Text' });
    const next = changes.apply(state.doc);
    const plan = planStructuralExitLineEdit(state, changes, next)!;
    expect(plan.owner.kind).toBe('Table');
    expect(state.sliceDoc(plan.owner.from, plan.owner.to)).toBe(table);
    const repaired = state.update({ changes, filter: false }).state.changes(plan.change).apply(next);
    expect(repaired.toString()).toBe(source + '\nText');
  });

  it('removes only the obsolete structural blank when the last paragraph is cleared', () => {
    const source = table + '\n\nText';
    const state = parsed(source);
    const changes = state.changes({ from: source.length - 4, to: source.length });
    const next = changes.apply(state.doc);
    const plan = planStructuralExitLineEdit(state, changes, next)!;
    expect(plan.owner.kind).toBe('Table');
    expect(state.update({ changes, filter: false }).state.changes(plan.change).apply(next).toString()).toBe(table + '\n');
  });

  it('does not claim ordinary prose or a fenced code interior', () => {
    for (const source of ['Before\n', '~~~\n\n~~~']) {
      const state = parsed(source);
      const at = state.doc.line(2).from;
      const changes = state.changes({ from: at, insert: 'Text' });
      expect(planStructuralExitLineEdit(state, changes, changes.apply(state.doc))).toBeNull();
    }
  });

  it('does not claim unchanged blankness or multiple edits', () => {
    const source = 'Before\n\n' + table + '\n';
    const state = parsed(source);
    for (const changes of [
      state.changes({ from: source.length, insert: ' ' }),
      state.changes([{ from: 0, insert: 'A' }, { from: source.length, insert: 'Text' }]),
    ]) {
      expect(planStructuralExitLineEdit(state, changes, changes.apply(state.doc))).toBeNull();
    }
  });
});

describe('directional structural separator requirements', () => {
  const kinds = [
    'Paragraph', 'BlankLine', 'ATXHeading1', 'ATXHeading2', 'ATXHeading3',
    'ATXHeading4', 'ATXHeading5', 'ATXHeading6', 'SetextHeading1', 'SetextHeading2',
    'Blockquote', 'FencedCode', 'CodeBlock', 'HorizontalRule',
    'LabeledHorizontalRule', 'WavyHorizontalRule', 'DoubleHorizontalRule',
    'DottedHorizontalRule', 'Table', 'HTMLBlock', 'LinkReference',
    'ListItem', 'Embed', 'Image',
  ] as const satisfies readonly CanonicalBlockKind[];
  const neighbours = [...kinds, undefined];

  it.each(neighbours)('preserves existing separator requirements for %s', kind => {
    const after = kind === 'Table' || kind === 'Blockquote';
    const before = kind === 'Table' || kind === 'CodeBlock' || (kind !== undefined && isDividerNode(kind));
    expect(requiresStructuralSeparator(kind)).toBe(after || before);
    expect(requiresStructuralSeparator(kind, 'before')).toBe(before);
    expect(requiresStructuralSeparator(kind, 'after')).toBe(after);
    expect(structuralSeparatorSide(kind, undefined)).toBeNull();
  });

  it('uses one leading requirement for every actual divider, independent of spelling', () => {
    for (const kind of kinds.filter(isDividerNode)) {
      for (const before of kinds) {
        const side = before === 'Table' || before === 'Blockquote' ? 'after' : 'before';
        expect(structuralSeparatorSide(before, kind)).toBe(side);
        expect(structuralSeparatorSide(before, kind, '    ***')).toBe(side);
      }
      expect(structuralSeparatorSide(undefined, kind)).toBeNull();
      expect(structuralSeparatorSide(kind, undefined)).toBeNull();
    }
  });

  it('uses the actual physical list spelling rather than assuming every ListItem interrupts a quote', () => {
    for (const source of ['-', '- Item', '+ Item', '* Item', '1. Item', '2. Item',
      '99) Item', '- [ ] Task', '- [x] Task', '- Item\n    Child']) {
      expect(structuralSeparatorSide('Blockquote', 'ListItem', source)).toBeNull();
    }
    expect(structuralSeparatorSide('Blockquote', 'ListItem')).toBe('after');
    for (const source of ['  - Item', '    2. Item', '    - [ ] Task']) {
      expect(structuralSeparatorSide('Blockquote', 'ListItem', source)).toBe('after');
    }
    expect(structuralSeparatorSide('Table', 'ListItem', '- Item')).toBe('after');
  });

  it('preserves every pairwise gap decision, including edges and left precedence', () => {
    for (const before of neighbours) {
      for (const after of neighbours) {
        const expected = before === undefined || after === undefined ? null
          : before === 'Table' || (before === 'Blockquote' &&
            !after.startsWith('ATXHeading') && after !== 'FencedCode') ? 'after'
          : after === 'Table' || isDividerNode(after) ||
            (after === 'CodeBlock' && ['Paragraph', 'Embed', 'Image'].includes(before)) ? 'before' : null;
        expect(structuralSeparatorSide(before, after)).toBe(expected);
      }
    }
  });
});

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

describe('editable newline source planning', () => {
  it.each([
    ['Before\n' + table, 'Before'.length, 'Before\n\n\n' + table, 'Before\n'.length],
    ['Before\n\n' + table, 'Before\n'.length, 'Before\n\n\n' + table, 'Before\n'.length],
    [table + '\n\nAfter', table.length + 1, table + '\n\n\nAfter', table.length + 2],
    [table + '\n\n' + table, table.length + 1, table + '\n\n\n' + table, table.length + 2],
  ] as const)('creates one logical blank for %s', (doc, position, expected, anchor) => {
    const state = parsed(doc);
    const plan = planEditableLineAtStructuralBoundary(state, position)!;
    expect(plan).not.toBeNull();
    const next = parsed(doc.slice(0, plan.from) + plan.insert + doc.slice(plan.from));
    expect(next.doc.toString()).toBe(expected);
    expect(plan.anchor).toBe(anchor);
    expect(isStructuralSeparatorAt(next, anchor)).toBe(false);
    expect(next.doc.lineAt(anchor).text).toBe('');
  });
  it('leaves ordinary edge and already editable line creation with its existing owner', () => {
    expect(planEditableLineAtStructuralBoundary(parsed('\n' + table), 0)).toBeNull();
    expect(planEditableLineAtStructuralBoundary(parsed(table + '\n'), table.length + 1)).toBeNull();
    expect(planEditableLineAtStructuralBoundary(parsed('Before\n\n' + table), 'Before'.length)).toBeNull();
  });
});


describe('table creation preserves neighbouring editable blank runs', () => {
  it('reserves a separator without consuming existing interior blanks', () => {
    const source = 'Before\n\nReplace\n\nAfter';
    const state = parsed(source);
    const at = source.indexOf('Replace');
    const plan = planSeparatedBlockInsertion(source, at, at + 'Replace'.length, table, false, state);
    expect(plan.expected).toBe('Before\n\n\n' + table + '\n\n\nAfter');
    expect(sourceBoundaryRoles(parsed(plan.expected))?.editable.map(unit => unit.kind))
      .toEqual(['Paragraph', 'BlankLine', 'Table', 'BlankLine', 'Paragraph']);
  });
  it('does not manufacture separators at either edge', () => {
    const source = '\nReplace\n';
    const plan = planSeparatedBlockInsertion(source, 1, 8, table, false, parsed(source));
    expect(plan.expected).toBe('\n' + table + '\n');
  });
});


describe('terminal writing line role', () => {
  it.each(['![[Note]]', '![[file.pdf]]', '![Photo](https://example.com/a.jpg)', table, '~~~\nCode\n~~~',
    '---', '***', '___', '- - -', '~---~', '=---=', '.---.', '---Label---'])(
    'reserves only the final blank after %s without changing the source', atom => {
      const source = atom + '\n\n\n';
      const state = parsed(source);
      const roles = sourceBoundaryRoles(state)!;
      expect(roles.terminal).toBe(roles.raw[roles.raw.length - 1]);
      expect(roles.editable).toContain(roles.terminal);
      expect(roles.structural.has(roles.terminal!)).toBe(false);
      expect(roles.selectable).toEqual(roles.editable.slice(0, -1));
      expect(roles.selectable.filter(unit => unit.kind === 'BlankLine')).toHaveLength(2);
      expect(state.doc.toString()).toBe(source);
      const typed = parsed(source + 'Text');
      expect(sourceBoundaryRoles(typed)?.terminal).toBeNull();
      expect(sourceBoundaryRoles(typed)?.selectable).toBe(sourceBoundaryRoles(typed)?.editable);
    });
  it.each(['', 'Text\n\n', '~~~\nUnfinished\n', '![[Note]]', '---', 'Text\n---\n'])(
    'does not reserve an absent or ordinary trailing line in %s', source => {
      const roles = sourceBoundaryRoles(parsed(source))!;
      expect(roles.terminal).toBeNull();
      expect(roles.selectable).toBe(roles.editable);
    });
});


describe('editable quote structural boundaries', () => {
  it.each(['# Heading', '## Heading', '###### Heading', '~~~\ncode\n~~~'])(
    'leaves a blank before an independent interrupting block editable: %s', following => {
      const source = '> Quote\n\n' + following;
      const state = parsed(source);
      expect(structuralLines(state)).toEqual([]);
      expect(sourceBoundaryRoles(state)?.editable.map(unit => unit.kind)).toContain('BlankLine');
      expect(planStructuralNormalization(state, null).empty).toBe(true);
      const compact = parsed('> Quote\n' + following);
      expect(planStructuralNormalization(compact, null).empty).toBe(true);
    });
  it.each(['# Heading', '## Heading'])('does not insert a gap when typing an independent heading on a writing line: %s', heading => {
    const state = parsed('> Quote\n');
    const changes = state.changes({ from: state.doc.length, insert: heading });
    expect(planStructuralExitLineEdit(state, changes, changes.apply(state.doc))).toBeNull();
  });

  it.each([
    ['---Label---', 'LabeledHorizontalRule'],
    ['~---~', 'WavyHorizontalRule'],
    ['~---Label---~', 'WavyHorizontalRule'],
    ['=---=', 'DoubleHorizontalRule'],
    ['=---Label---=', 'DoubleHorizontalRule'],
    ['.---.', 'DottedHorizontalRule'],
    ['.---Label---.', 'DottedHorizontalRule'],
    ['***', 'HorizontalRule'],
    ['___', 'HorizontalRule'],
    ['- - -', 'HorizontalRule'],
    ['* * *', 'HorizontalRule'],
    ['_ _ _', 'HorizontalRule'],
  ] as const)('reserves one gap for every independent divider after a quote: %s', (source, kind) => {
    for (const count of [1, 2, 3]) {
      const text = '> Quote' + '\n'.repeat(count) + source;
      const state = parsed(text);
      expect(semanticBlocks(state)?.filter(unit => unit.kind !== 'BlankLine').map(unit =>
        [unit.kind, state.sliceDoc(unit.from, unit.to)])).toEqual([
        ['Blockquote', '> Quote'], [kind, source],
      ]);
      expect(sourceBoundaryRoles(state)?.editable.filter(unit => unit.kind === 'BlankLine')).toHaveLength(Math.max(0, count - 2));
      expect(structuralLines(state)).toEqual(count > 1 ? [2] : []);
      expect(planStructuralNormalization(state, null).apply(state.doc).toString())
        .toBe('> Quote' + '\n'.repeat(Math.max(2, count)) + source);
      expect(state.doc.toString()).toBe(text);
    }
    const writing = parsed('> Quote\n');
    const fill = writing.changes({ from: writing.doc.length, insert: source });
    const gap = planStructuralExitLineEdit(writing, fill, fill.apply(writing.doc));
    expect(gap).toBeTruthy();
    expect(writing.update({ changes: fill, filter: false }).state.changes(gap!.change)
      .apply(fill.apply(writing.doc)).toString()).toBe('> Quote\n\n' + source);
  });

  it.each(['>'])('reserves only an interior separator for %s, preserving source and all trailing blanks', marker => {
    const quote = marker + ' quoted';
    const source = 'Before\n\n' + quote + '\n \t\n\nAfter';
    const state = parsed(source);
    expect(structuralLines(state)).toEqual([4]);
    expect(sourceBoundaryRoles(state)!.editable.map(unit => state.doc.lineAt(unit.from).number)).toEqual([1, 2, 3, 5, 6]);
    expect(state.doc.toString()).toBe(source);
    expect(sourceBoundaryRoles(state)!.terminal).toBeNull();
    expect(structuralLines(parsed(quote + '\n'))).toEqual([]);
    expect(structuralLines(parsed(quote + '\n\n'))).toEqual([]);
    expect(structuralLines(parsed(quote + '\n\n\n'))).toEqual([]);
    for (const count of [1, 2, 3]) {
      const trailing = parsed(quote + '\n'.repeat(count));
      expect(sourceBoundaryRoles(trailing)?.editable.filter(unit => unit.kind === 'BlankLine')).toHaveLength(count);
      expect(planEditableLineAtStructuralBoundary(trailing, trailing.doc.length)).toBeNull();
    }
    expect(structuralLines(parsed(quote + '\n' + marker + ' continued'))).toEqual([]);
    expect(structuralLines(parsed(quote + '\n\n' + table))).toEqual([2]);
  });

  it.each(['>'])('inserts only the necessary interior separator while preserving existing editable blanks (%s)', marker => {
    const quote = marker + ' quoted';
    const existing = parsed(quote + '\n\n');
    const fill = existing.changes({ from: existing.doc.length, insert: 'Text' });
    const existingNext = fill.apply(existing.doc);
    const existingRepair = planStructuralExitLineEdit(existing, fill, existingNext)!;
    expect(existing.update({ changes: fill, filter: false }).state.changes(existingRepair.change)
      .apply(existingNext).toString()).toBe(quote + '\n\n\nText');
    const continuation = parsed(quote + '\n');
    const marked = continuation.changes({ from: continuation.doc.length, insert: marker + ' more' });
    const continued = continuation.update({ changes: marked, filter: false }).state;
    expect(ensureSyntaxTree(continued, continued.doc.length, 1000)).not.toBeNull();
    expect(sourceBoundaryRoles(continued)?.raw.map(unit => unit.kind)).toEqual(
      ['Blockquote']);
    expect(planStructuralExitLineEdit(continuation, marked, continued.doc)).toBeNull();
    // A bare marker also continues the same quote before its space arrives.
    const initial = continuation.changes({ from: continuation.doc.length, insert: '>' });
    expect(planStructuralExitLineEdit(continuation, initial, initial.apply(continuation.doc))).toBeNull();
    const legacy = parsed(quote + '\n');
    const typed = legacy.changes({ from: legacy.doc.length, insert: 'Text' });
    const next = typed.apply(legacy.doc);
    const repair = planStructuralExitLineEdit(legacy, typed, next)!;
    expect(legacy.update({ changes: typed, filter: false }).state.changes(repair.change).apply(next).toString()).toBe(quote + '\n\nText');
    const cleared = parsed(quote + '\n\nText');
    const deletion = cleared.changes({ from: cleared.doc.length - 4, to: cleared.doc.length });
    const clearedNext = deletion.apply(cleared.doc);
    const clearRepair = planStructuralExitLineEdit(cleared, deletion, clearedNext)!;
    expect(cleared.update({ changes: deletion, filter: false }).state.changes(clearRepair.change)
      .apply(clearedNext).toString()).toBe(quote + '\n');
  });
});


describe('quote writing-line separator lifecycle', () => {
  function edit(source: string, lineNumber: number, insert: string) {
    const old = parsed(source);
    const line = old.doc.line(lineNumber);
    const changes = old.changes({ from: line.from, to: line.to, insert });
    const proposed = old.update({ changes, filter: false }).state;
    const plan = planStructuralExitLineEdit(old, changes, proposed.doc);
    const final = plan ? proposed.update({ changes: plan.change, filter: false }).state : proposed;
    expect(ensureSyntaxTree(final, final.doc.length, 1000)).not.toBeNull();
    return { final, plan };
  }

  it.each(['# Heading', '- Item', '2. Item', '- [ ] Task', '~~~\ncode\n~~~'])
    ('does not accumulate a former separator on repeated fill/clear before %s', following => {
      const original = '> Quote\n\n' + following;
      for (let cycle = 0, source = original; cycle < 4; cycle++) {
        const filled = edit(source, 2, 'Text');
        expect(filled.final.doc.toString()).toBe('> Quote\n\nText\n' + following);
        expect(structuralLines(filled.final)).toEqual([2]);
        const cleared = edit(filled.final.doc.toString(), 3, '');
        expect(cleared.plan).toBeTruthy();
        expect(structuralLines(cleared.final)).toEqual([]);
        source = cleared.final.doc.toString();
        expect(source).toBe(original);
      }
    });

  it.each(['# Heading', '2. Item'])
    ('releases a former reserved member when an editable line becomes an interrupting block: %s', insert => {
      const result = edit('> Quote\n \t\n\nText', 3, insert);
      expect(result.plan).toBeTruthy();
      expect(result.final.doc.toString()).toBe('> Quote\n' + insert + '\nText');
      expect(structuralLines(result.final)).toEqual([]);
    });

  it.each(['---', '***', '~---~'])('reconciles both old reservations when clearing text between a quote and %s', following => {
    const source = '> Quote\n\nText\n\n' + following;
    const result = edit(source, 3, '');
    expect(result.plan).toBeTruthy();
    expect(result.final.doc.toString()).toBe('> Quote\n\n\n' + following);
    expect(structuralLines(result.final)).toEqual([2]);
    expect(result.final.doc.line(3).text).toBe('');
  });

  it('preserves additional editable whitespace and does not release a still-required separator', () => {
    const result = edit('> Quote\n\nText\n \t\n# Heading', 3, '');
    expect(result.final.doc.toString()).toBe('> Quote\n\n \t\n# Heading');
    expect(structuralLines(result.final)).toEqual([]);
    for (const following of ['Other text', '> Other quote']) {
      const source = '> Quote\n\nText\n\n' + following;
      const result = edit(source, 3, '');
      expect(result.plan).toBeNull();
      expect(result.final.doc.toString()).toBe('> Quote\n\n\n\n' + following);
      expect(structuralLines(result.final)).toEqual([2]);
    }
  });
});

describe('structural type transitions', () => {
  it.each([
    ['# Heading', 'Heading'],
    ['- Item', 'Item'],
    ['2. Item', 'Item'],
    ['---Label---', 'Label'],
    ['~---Label---~', 'Label'],
  ] as const)('restores independent prose when removing an interrupting block marker: %s', (before, after) => {
    const old = parsed('> Quote\n' + before);
    const changes = old.changes({ from: old.doc.line(2).from, to: old.doc.length, insert: after });
    const next = old.update({ changes, filter: false }).state;
    expect(ensureSyntaxTree(next, next.doc.length, 1000)).not.toBeNull();
    expect(sourceBoundaryRoles(next)?.raw.map(unit => unit.kind)).toEqual(['Blockquote']);
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).toBeTruthy();
    const final = next.update({ changes: repair!, filter: false }).state;
    expect(final.doc.toString()).toBe('> Quote\n\n' + after);
    expect(sourceBoundaryRoles(final)?.editable.map(unit => unit.kind)).toEqual(['Blockquote', 'Paragraph']);
    expect(structuralLines(final)).toEqual([2]);
  });

  it('does not infer an exit from already imported lazy quote prose', () => {
    const old = parsed('> Quote\nText');
    const changes = old.changes({ from: old.doc.length, insert: '!' });
    const next = old.update({ changes, filter: false }).state;
    expect(planStructuralTypeTransition(old, changes, next)).toBeUndefined();
    expect(sourceBoundaryRoles(next)?.raw.map(unit => unit.kind)).toEqual(['Blockquote']);
  });

  it('keeps an ordinary blank editable when independent list text becomes prose', () => {
    const old = parsed('> Quote\n\n- Item');
    const changes = old.changes({ from: old.doc.line(3).from, to: old.doc.line(3).from + 2 });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).toBeTruthy();
    const final = next.update({ changes: repair!, filter: false }).state;
    expect(final.doc.toString()).toBe('> Quote\n\n\nItem');
    expect(sourceBoundaryRoles(final)?.editable.map(unit => unit.kind)).toEqual(['Blockquote', 'BlankLine', 'Paragraph']);
    expect(structuralLines(final)).toEqual([2]);
  });

  it.each(['>'])('restores the required separator on dedent (%s)', marker => {
    const old = parsed('    ' + marker + ' Quote\nParagraph');
    const changes = old.changes({ from: 0, to: 4 });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next)!;
    expect(repair).toBeTruthy();
    const final = next.update({ changes: repair, filter: false }).state;
    expect(final.doc.toString()).toBe(marker + ' Quote\n\nParagraph');
    expect(ensureSyntaxTree(final, final.doc.length, 1000)).not.toBeNull();
    expect(sourceBoundaryRoles(final)!.editable.map(unit => unit.kind)).toEqual(['Blockquote', 'Paragraph']);
    expect(structuralLines(final)).toEqual([2]);
  });

  it('does not split an explicit quote that dedent already joins to the quote below', () => {
    const old = parsed('    > This is a quote block\n> This is also here');
    const changes = old.changes({ from: 0, to: 4 });
    const next = old.update({ changes, filter: false }).state;
    expect(planStructuralTypeTransition(old, changes, next)).toBeUndefined();
    expect(next.doc.toString()).toBe('> This is a quote block\n> This is also here');
    expect(ensureSyntaxTree(next, next.doc.length, 1000)).not.toBeNull();
    expect(sourceBoundaryRoles(next)!.editable.map(unit => unit.kind)).toEqual(['Blockquote']);
    expect(structuralLines(next)).toEqual([]);
  });

  it('releases a previously structural quote gap when dedent joins the quote above', () => {
    const old = parsed('> First\n\n    > Second');
    expect(structuralLines(old)).toEqual([2]);
    const from = old.doc.line(3).from;
    const changes = old.changes({ from, to: from + 4 });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next)!;
    expect(repair).toBeTruthy();
    const final = next.update({ changes: repair, filter: false }).state;
    expect(final.doc.toString()).toBe('> First\n> Second');
    expect(ensureSyntaxTree(final, final.doc.length, 1000)).not.toBeNull();
    expect(sourceBoundaryRoles(final)!.editable.map(unit => unit.kind)).toEqual(['Blockquote']);
    expect(structuralLines(final)).toEqual([]);
  });

  it.each([
    ['> A\n\n    > B\n> C', '> A\n> B\n> C', [2], []],
    ['> A\n\n    > B\n> C\n\nAfter', '> A\n> B\n> C\n\nAfter', [2, 5], [4]],
    ['> A\n\n\n    > B\n> C', '> A\n\n\n> B\n> C', [2], [2]],
  ] as const)('proves the complete joined owner while preserving external gaps: %s', (source, expected, before, after) => {
    const old = parsed(source);
    expect(structuralLines(old)).toEqual(before);
    const at = source.indexOf('    > B');
    const changes = old.changes({ from: at, to: at + 4 });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).not.toBeNull();
    const final = repair ? next.update({ changes: repair, filter: false }).state : next;
    expect(final.doc.toString()).toBe(expected);
    expect(ensureSyntaxTree(final, final.doc.length, 1000)).not.toBeNull();
    expect(structuralLines(final)).toEqual(after);
    expect(sourceBoundaryRoles(final)!.editable.map(unit => unit.kind)).toEqual(
      before.length === 2 ? ['Blockquote', 'Paragraph'] :
        source.includes('\n\n\n') ? ['Blockquote', 'BlankLine', 'Blockquote'] : ['Blockquote']);
  });

  it('does not consume an editable blank in a dedent to adjacent quote syntax', () => {
    const old = parsed('    > First\n\n> Second');
    expect(structuralLines(old)).toEqual([]);
    const changes = old.changes({ from: 0, to: 4 });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next)!;
    expect(repair).toBeTruthy();
    const final = next.update({ changes: repair, filter: false }).state;
    expect(final.doc.toString()).toBe('> First\n\n\n> Second');
    expect(structuralLines(final)).toEqual([2]);
    expect(sourceBoundaryRoles(final)!.editable.map(unit => unit.kind)).toEqual(['Blockquote', 'BlankLine', 'Blockquote']);
  });

  it('preserves an intentional blank when typing a quote marker', () => {
    const old = parsed('Quote\n\nParagraph');
    const changes = old.changes({ from: 0, insert: '> ' });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next)!;
    expect(repair.apply(next.doc).toString()).toBe('> Quote\n\n\nParagraph');
  });

  it('does not normalise an existing quote or a deliberate newline deletion', () => {
    for (const [source, edit] of [['> Quote\nParagraph', { from: 3, insert: 'x' }], ['a\nb', { from: 1, to: 2 }]] as const) {
      const old = parsed(source);
      const changes = old.changes(edit);
      const next = old.update({ changes, filter: false }).state;
      expect(planStructuralTypeTransition(old, changes, next)).toBeUndefined();
    }
  });
});


describe('contextual leading separation for indented code', () => {
  it('respects admitted indentation rather than inferring a code block from the same whitespace', () => {
    const old = parsed('Parent\nChild');
    const changes = old.changes({ from: old.doc.line(2).from, insert: '    ' });
    const next = old.update({ changes, filter: false }).state;
    expect(planStructuralTypeTransition(old, changes, next, { inferIndentedCode: false })).toBeUndefined();
    expect(next.doc.toString()).toBe('Parent\n    Child');
    expect(sourceBoundaryRoles(next)!.editable.map(unit => unit.kind)).toEqual(['Paragraph', 'Paragraph']);
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).toBeTruthy();
    expect(repair!.apply(next.doc).toString()).toBe('Parent\n\n    Child');
  });

  const transition = (source: string, from: number, to: number, insert: string) => {
    const old = parsed(source);
    const changes = old.changes({ from, to, insert });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).toBeTruthy();
    return next.update({ changes: repair!, filter: false }).state;
  };

  it.each(['![[Note]]', '![alt](photo.png)', 'Paragraph'])(
    'proves the code block rather than absorbing it into %s', prefix => {
      const source = prefix + '\n> Quote\n\nAfter';
      const after = transition(source, prefix.length + 1, prefix.length + 1, '    ');
      expect(after.doc.toString()).toBe(prefix + '\n\n    > Quote\nAfter');
      expect(structuralLines(after)).toEqual([2]);
      expect(sourceBoundaryRoles(after)!.editable.map(unit => unit.kind)).toContain('CodeBlock');
    });

  it.each(['>'])('removes the obsolete leading gap and restores the quote exit (%s)', marker => {
    const prefix = '![[Note]]\n\n';
    const source = prefix + '    ' + marker + ' Quote\nAfter';
    const after = transition(source, prefix.length, prefix.length + 4, '');
    expect(after.doc.toString()).toBe('![[Note]]\n' + marker + ' Quote\n\nAfter');
    expect(structuralLines(after)).toEqual([3]);
  });

  it('preserves extra editable blanks on each side of the transition', () => {
    const prefix = '![[Note]]\n\n\n';
    const after = transition(prefix + '    > Quote\n\nAfter', prefix.length, prefix.length + 4, '');
    expect(after.doc.toString()).toBe('![[Note]]\n\n> Quote\n\n\nAfter');
    expect(structuralLines(after)).toEqual([4]);
  });

  it('does not reserve an unnecessary leading line after an independent heading', () => {
    expect(structuralLines(parsed('# Heading\n\n    code'))).toEqual([]);
    expect(structuralLines(parsed('Text\n\n    code'))).toEqual([2]);
    expect(structuralLines(parsed('    code'))).toEqual([]);
  });

  it('preserves an existing intentional blank when creating indented code', () => {
    const prefix = 'Text\n\n';
    const after = transition(prefix + 'Quote', prefix.length, prefix.length, '    ');
    expect(after.doc.toString()).toBe('Text\n\n\n    Quote');
    expect(structuralLines(after)).toEqual([3]);
  });
});


describe('symmetric structural separator reconciliation', () => {
  function transition(source: string, edit: { from: number; to?: number; insert?: string }) {
    const old = parsed(source);
    const changes = old.changes(edit);
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).toBeTruthy();
    return next.update({ changes: repair!, filter: false }).state;
  }

  it.each(['>'])('removes an obsolete quote gap on marker deletion (%s)', marker => {
    const after = transition(marker + ' Quote\n\nParagraph', { from: 0, to: 2 });
    expect(after.doc.toString()).toBe('Quote\nParagraph');
    expect(structuralLines(after)).toEqual([]);
  });

  it('preserves all editable EOF blanks when removing a quote marker', () => {
    const old = parsed('> Quote\n\n');
    const changes = old.changes({ from: 0, to: 2 });
    const next = old.update({ changes, filter: false }).state;
    expect(planStructuralTypeTransition(old, changes, next)).toBeUndefined();
    expect(next.doc.toString()).toBe('Quote\n\n');
    expect(structuralLines(next)).toEqual([]);
  });

  it('keeps user-created blank source byte for byte', () => {
    const after = transition('> Quote\n\n \t\nParagraph', { from: 0, to: 2 });
    expect(after.doc.toString()).toBe('Quote\n \t\nParagraph');
    expect(structuralLines(after)).toEqual([]);
  });

  it('retains separation required by the unchanged neighbouring table', () => {
    const old = parsed('> Quote\n\n' + table + '\n\nAfter');
    const changes = old.changes({ from: 0, to: 2 });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).toBeUndefined();
    expect(ensureSyntaxTree(next, next.doc.length, 1000)).not.toBeNull();
    expect(structuralLines(next)).toEqual([2, 6]);
  });

  it('removes both obsolete separators on a contained multiline type replacement', () => {
    const prefix = 'Before\n\n';
    const after = transition(prefix + table + '\n\nAfter', {
      from: prefix.length, to: prefix.length + table.length, insert: '# Heading',
    });
    expect(after.doc.toString()).toBe('Before\n# Heading\nAfter');
    expect(structuralLines(after)).toEqual([]);
  });

  it('reconciles a shared gap using both resulting kinds when both units change', () => {
    const old = parsed('> First\n\n> Second\n\nAfter');
    const changes = old.changes([{ from: 0, to: 2 }, { from: old.doc.line(3).from, to: old.doc.line(3).from + 2 }]);
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).toBeTruthy();
    const after = next.update({ changes: repair!, filter: false }).state;
    expect(after.doc.toString()).toBe('First\nSecond\nAfter');
    expect(structuralLines(after)).toEqual([]);
  });
});


describe('newly reserved code writing line', () => {
  it.each(['', '    '])('keeps the native blank source editable and adds one distinct reserved separator (%j)', prefix => {
    const source = 'Parent\n' + prefix + 'Before\n    Code';
    const old = parsed(source);
    const at = old.doc.line(2).to;
    const selected = old.update({ selection: { anchor: at } }).state;
    const changes = selected.changes({ from: at, insert: '\n' + prefix });
    const next = selected.update({ changes, selection: { anchor: at + 1 + prefix.length }, filter: false }).state;
    const repair = planNewlyReservedCodeWritingLine(selected, changes, next, next.selection.main.head);
    expect(repair).toBeTruthy();
    const final = next.update({ changes: repair!, filter: false }).state;
    expect(ensureSyntaxTree(final, final.doc.length, 1000)).not.toBeNull();
    expect(final.doc.toString()).toBe('Parent\n' + prefix + 'Before\n' + prefix + '\n\n    Code');
    expect(structuralLines(final)).toEqual([4]);
    expect(isStructuralSeparatorAt(final, final.doc.line(3).to)).toBe(false);
    expect(final.selection.main.head).toBe(final.doc.line(3).to);
  });

  it.each(['Before\nAfter', 'Before\n\n    Code', '~~~\n    Before\n    After\n~~~'])(
    'does not claim ordinary newlines, already separated code or fenced code (%s)', source => {
      const old = parsed(source);
      const at = old.doc.line(source.startsWith('~~~') ? 2 : 1).to;
      const selected = old.update({ selection: { anchor: at } }).state;
      const changes = selected.changes({ from: at, insert: '\n' });
      const next = selected.update({ changes, selection: { anchor: at + 1 }, filter: false }).state;
      expect(planNewlyReservedCodeWritingLine(selected, changes, next, at + 1)).toBeUndefined();
    });
});

describe('contextual list exits', () => {
  it('keeps all list-prose and list-sibling blank lines editable', () => {
    expect(structuralSeparatorSide('ListItem', 'Paragraph', 'Outside')).toBeNull();
    expect(structuralSeparatorSide('ListItem', 'Paragraph', '    Inside')).toBeNull();
    expect(structuralSeparatorSide('ListItem', 'ListItem', '- Sibling')).toBeNull();
    expect(structuralSeparatorSide('ListItem', undefined)).toBeNull();
    expect(structuralLines(parsed('- Parent\n\n\nOutside\n    Child'))).toEqual([]);
  });

  it('preserves the screenshot-shaped ambiguous prefix without inferring a new list exit', () => {
    const source = '- Smaller\n- Larger\n    Keep A\nOutside\n    Keep B\n    Keep C';
    const old = parsed(source);
    expect(semanticBlocks(old)?.map(unit => unit.kind)).toEqual(['ListItem', 'ListItem', 'Paragraph', 'Paragraph', 'Paragraph']);
    expect(planStructuralNormalization(old, null).empty).toBe(true);
    const edits = old.changes({ from: source.length, insert: '!' });
    const next = old.update({ changes: edits, filter: false }).state;
    expect(ensureSyntaxTree(next, next.doc.length, 1000)).not.toBeNull();
    expect(planStructuralNormalization(next, edits).empty).toBe(true);
    expect(next.doc.toString()).toBe(source + '!');
    expect(structuralLines(next)).toEqual([]);
  });

  it.each([
    '- Parent\n    Child\n    - Nested',
    '- **Parent\nOutside\n    Child**',
    '- Parent\nOutside\n    - Nested',
  ])('leaves genuine nested or protected source untouched: %s', source => {
    const state = parsed(source);
    expect(planStructuralNormalization(state, null).empty).toBe(true);
  });

  it('does not repair an unrelated ambiguous list during a separate prose edit', () => {
    const source = '- Parent\nOutside\n    Child\n\n# Heading\n\nTail';
    const state = parsed(source);
    const change = state.changes({ from: source.length, insert: '!' });
    const next = state.update({ changes: change, filter: false }).state;
    expect(planStructuralNormalization(next, change).empty).toBe(true);
  });
});

describe('uniform divider separation', () => {
  it.each(['> Quote', 'Text', '# Heading'])('retains the same reservation across spelling changes after %s', before => {
    for (const [raw, replacement] of [['---', '***'], ['***', '---'], ['~---~', '---'], ['---Label---', '=---=']]) {
      for (const gap of ['\n\n', '\n \t\n\n']) {
        const source = before + gap + raw;
        const old = parsed(source);
        const changes = old.changes({ from: old.doc.line(old.doc.lines).from, to: old.doc.length, insert: replacement });
        const next = old.update({ changes, filter: false }).state;
        const repair = planStructuralTypeTransition(old, changes, next);
        expect(repair).toBeUndefined();
        expect(next.doc.toString()).toBe(before + gap + replacement);
        expect(ensureSyntaxTree(next, next.doc.length, 1000)).not.toBeNull();
        expect(structuralLines(next)).toHaveLength(1);
      }
    }
  });

  it.each(['Text\n', 'Text\n-', 'Text\n--'])('admits only the explicitly completed dash rule: %j', source => {
    const old = parsed(source).update({ selection: { anchor: source.length }, filter: false }).state;
    const changes = old.changes({ from: source.length, insert: '-'.repeat(3 - old.doc.line(2).text.length) });
    const next = old.update({ changes, filter: false }).state;
    expect(planStructuralTypeTransition(old, changes, next)).toBeUndefined();
    const repair = planStructuralTypeTransition(old, changes, next, { preferDividerCreation: true });
    expect(repair).toBeTruthy();
    expect(next.update({ changes: repair!, filter: false }).newDoc.toString()).toBe('Text\n\n---');
  });

  it.each(['---', '***', '~---~', '=---=', '.---.', '---Label---'])('clears a divider and releases only its obsolete leading separator: %s', divider => {
    const source = 'Text\n\n' + divider + '\nAfter';
    const old = parsed(source);
    const line = old.doc.line(3);
    const changes = old.changes({ from: line.from, to: line.to });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralExitLineEdit(old, changes, next.doc);
    expect(repair).toBeTruthy();
    const checked = next.update({ changes: repair!.change, filter: false }).state;
    expect(checked.doc.toString()).toBe('Text\n\nAfter');
    expect(structuralLines(checked)).toEqual([]);
  });

  it('repairs a compact existing divider edited into a contiguous dash rule', () => {
    const old = parsed('Text\n***');
    const changes = old.changes({ from: old.doc.line(2).from, to: old.doc.length, insert: '---' });
    const next = old.update({ changes, filter: false }).state;
    const repair = planStructuralTypeTransition(old, changes, next);
    expect(repair).toBeTruthy();
    expect(next.update({ changes: repair!, filter: false }).newDoc.toString()).toBe('Text\n\n---');
  });

  it('does not refuse a raw short-dash edit merely to release a physical gap', () => {
    const old = parsed('Text\n\n---');
    const changes = old.changes({ from: old.doc.length - 1, to: old.doc.length });
    const next = old.update({ changes, filter: false }).state;
    expect(planStructuralTypeTransition(old, changes, next)).toBeUndefined();
    expect(sourceBoundaryRoles(next)?.editable.map(unit => unit.kind)).toEqual(['Paragraph', 'BlankLine', 'Paragraph']);
    expect(structuralLines(next)).toEqual([]);
  });

  it('keeps a proven dash divider independent when the preceding quote becomes prose', () => {
    const old = parsed('> Quote\n\n---');
    const changes = old.changes({ from: 0, to: 2 });
    const next = old.update({ changes, filter: false }).state;
    expect(planStructuralTypeTransition(old, changes, next)).toBeUndefined();
    expect(ensureSyntaxTree(next, next.doc.length, 1000)).not.toBeNull();
    expect(sourceBoundaryRoles(next)!.editable.map(unit => unit.kind)).toEqual(['Paragraph', 'HorizontalRule']);
    expect(structuralLines(next)).toEqual([2]);
  });

  it('retains the divider gap when only its predecessor changes; code stays contextual', () => {
    for (const following of ['---', '***', '~---~', '    code']) {
      const source = '# Heading\n \t\n' + following;
      const old = parsed(source);
      const changes = old.changes({ from: 0, to: 2 });
      const next = old.update({ changes, filter: false }).state;
      const repair = planStructuralTypeTransition(old, changes, next);
      if (following !== '    code') {
        expect(repair).toBeUndefined();
        expect(structuralLines(next)).toEqual([2]);
      } else {
        expect(repair).toBeTruthy();
        const after = next.update({ changes: repair!, filter: false }).state;
        expect(after.doc.toString()).toBe('Heading\n \t\n\n' + following);
        expect(structuralLines(after)).toEqual([3]);
        const reverse = after.changes({ from: 0, insert: '# ' });
        const restored = after.update({ changes: reverse, filter: false }).state;
        const remove = planStructuralTypeTransition(after, reverse, restored);
        expect(remove).toBeTruthy();
        expect(restored.update({ changes: remove!, filter: false }).newDoc.toString()).toBe(source);
      }
    }
  });

  it('preserves actual Setext headings and one hidden leading gap for all recognised divider variants', () => {
    const heading = parsed('Text\n---');
    expect(sourceBoundaryRoles(heading)!.editable.map(unit => unit.kind)).toEqual(['SetextHeading2']);
    expect(planStructuralNormalization(heading, null).empty).toBe(true);
    for (const raw of ['---', '***', '___', '- - -', '~---~', '---Label---', '=---=', '.---.']) {
      expect(structuralLines(parsed('Text\n\n' + raw))).toEqual([2]);
      expect(structuralLines(parsed('# Heading\n\n' + raw))).toEqual([2]);
      expect(structuralLines(parsed(raw + '\n\nText'))).toEqual([]);
    }
  });
});
