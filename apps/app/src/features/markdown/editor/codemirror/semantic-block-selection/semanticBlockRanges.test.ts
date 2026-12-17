import { codeFolding, ensureSyntaxTree, foldEffect, foldedRanges } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { getFoldRange } from '../fold/foldSemantics';
import { completeSourceMembers, isAtomicSourceBlockKind, isParsedRootBlockKind, sourceBlockScopes, sourceScopeAt } from '../block-ownership/sourceBlockPartition';
import { semanticBlocks, logicalSemanticBlocks, semanticBlockSpan, selectedSemanticBlocks, atomicBlockForSource, atomicBlockOwnsSource, selectionForAtomicSources, selectionForBlocks, semanticFoldMembers, planSemanticNavigation } from './semanticBlockRanges';

function parsed(doc: string): EditorState {
  const state = EditorState.create({
    doc,
    extensions: [markdownLanguageExtension(), codeFolding(), EditorState.allowMultipleSelections.of(true)],
  });
  expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
  return state;
}

function sourceUnits(state: EditorState): string[] {
  const blocks = semanticBlocks(state);
  expect(blocks).not.toBeNull();
  return blocks!.map(({ from, to }) => state.doc.sliceString(from, to));
}

describe('canonical parsed root kind admission', () => {
  it.each([
  'Paragraph', 'ATXHeading1', 'ATXHeading2', 'ATXHeading3',
  'ATXHeading4', 'ATXHeading5', 'ATXHeading6', 'SetextHeading1',
  'SetextHeading2', 'Blockquote', 'FencedCode',
  'CodeBlock', 'HorizontalRule', 'LabeledHorizontalRule',
  'WavyHorizontalRule', 'DoubleHorizontalRule', 'DottedHorizontalRule',
  'Table', 'HTMLBlock', 'LinkReference', 'ListItem',
  ])('admits existing parser root %s', (kind) => {
    expect(isParsedRootBlockKind(kind)).toBe(true);
  });

  it.each(['Embed', 'Image', 'BlankLine', 'BulletList', 'OrderedList', 'Task', 'Document', 'Unknown', ''])(
    'does not admit derived kinds, other nodes or unknown names as parser roots (%s)', (kind) => {
      expect(isParsedRootBlockKind(kind)).toBe(false);
    },
  );
});

describe('whole-source atom eligibility', () => {
  it.each(['Embed', 'Image', 'Table', 'FencedCode'])('admits %s', kind => {
    expect(isAtomicSourceBlockKind(kind)).toBe(true);
  });

  it.each([
    'Paragraph', 'BlankLine', 'ATXHeading1', 'ATXHeading2', 'ATXHeading3',
    'ATXHeading4', 'ATXHeading5', 'ATXHeading6', 'SetextHeading1', 'SetextHeading2',
    'Blockquote', 'CodeBlock', 'HorizontalRule', 'LabeledHorizontalRule',
    'WavyHorizontalRule', 'DoubleHorizontalRule', 'DottedHorizontalRule',
    'ListItem', 'HTMLBlock', 'LinkReference', 'Task', 'Unknown', '',
  ])('rejects %s', kind => {
    expect(isAtomicSourceBlockKind(kind)).toBe(false);
  });

  it.each([
    ['![[Note]]', 'Embed'],
    ['![alt](https://example.test/image.png)', 'Image'],
    ['| A | B |\n| --- | --- |\n| 1 | 2 |', 'Table'],
    ['~~~\nCode\n~~~', 'FencedCode'],
  ])('requires exact whole-source ownership for %s', (source, kind) => {
    const state = parsed(source);
    const unit = semanticBlocks(state)?.[0];
    expect(unit?.kind).toBe(kind);
    expect(unit && atomicBlockOwnsSource(state, unit, { from: 0, to: source.length })).toBe(true);
    expect(unit && atomicBlockOwnsSource(state, unit, { from: 1, to: source.length })).toBe(false);
  });

  it('does not admit an exact ordinary paragraph as a source atom', () => {
    const state = parsed('Text');
    const unit = semanticBlocks(state)![0]!;
    expect(atomicBlockOwnsSource(state, unit, { from: unit.from, to: unit.to })).toBe(false);
  });
});

describe('semantic block source ranges (portable candidate)', () => {
  it('derives physical prose, blanks and standalone media without admitting them all as parser roots', () => {
    const image = '![alt](https://example.test/image.png)';
    const embed = '![[Note]]';
    const state = parsed(['Text', image, embed].join('\n\n'));
    expect(sourceUnits(state)).toEqual(['Text', '', image, '', embed]);
    expect(semanticBlocks(state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'BlankLine', 'Image', 'BlankLine', 'Embed']);
  });

  it('uses physical prose lines, not parser paragraph grouping or blank gaps', () => {
    const state = parsed('First paragraph\ncontinued here\n\nSecond paragraph');
    expect(sourceUnits(state)).toEqual(['First paragraph', 'continued here', '', 'Second paragraph']);
    const blank = state.doc.line(3).from;
    expect(semanticBlockSpan(state, blank, blank)?.main.from).toBe(blank);
    expect(semanticBlockSpan(state, blank, blank)?.main.empty).toBe(true);
  });

  it('keeps a long physical line as one unit regardless of visual wrapping', () => {
    const text = 'Long line '.repeat(100);
    expect(sourceUnits(parsed(text + '\nAfter'))).toEqual([text, 'After']);
  });

  it.each([String.fromCharCode(92), '  '])('keeps physical prose units independent of trailing literal syntax (%s)', marker => {
    const joined = 'First' + marker + '\nSecond';
    expect(sourceUnits(parsed(joined + '\nThird'))).toEqual(['First' + marker, 'Second', 'Third']);
  });

  it.each(['**First\nSecond**', '*First\nSecond*', '`First\nSecond`'])(
    'does not cut spanning inline syntax (%s)', joined => {
      expect(sourceUnits(parsed(joined + '\nThird'))).toEqual([joined, 'Third']);
    },
  );

  it('splits detached lazy prose without requiring a media occurrence', () => {
    const state = parsed('1. this is here\nThis is different line\nThis is last line');
    expect(sourceUnits(state)).toEqual(['1. this is here', 'This is different line', 'This is last line']);
    expect(semanticBlocks(state)?.map(block => block.kind)).toEqual(['ListItem', 'Paragraph', 'Paragraph']);
    const line = state.doc.line(2);
    const range = semanticBlockSpan(state, line.from, line.to);
    expect(range?.main.from).toBe(line.from);
    expect(range?.main.to).toBe(line.to);
  });

  it.each(['- Parent', '4. Parent', '- [ ] Parent', '- [x] Parent'])
    ('does not reclaim detached ordinary text after %s', marker => {
      const state = parsed(marker + '\nFirst paragraph\n    Second paragraph');
      expect(sourceUnits(state)).toEqual([marker, 'First paragraph', '    Second paragraph']);
      const scopes = sourceBlockScopes(state)!;
      expect(scopes.map(scope => [scope.range.kind, scope.parent])).toEqual([
        ['ListItem', null], ['Paragraph', null], ['Paragraph', null],
      ]);
      const parent = state.doc.line(1), last = state.doc.line(3);
      const selection = semanticBlockSpan(state, parent.from, parent.to)!;
      expect(state.sliceDoc(selection.main.from, selection.main.to)).toBe(marker);
      const reverse = EditorSelection.single(last.to, state.doc.line(2).from);
      expect(selectedSemanticBlocks(state, reverse)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Paragraph']);
    });

  it('preserves real nested markers after a lazy line without flattening their syntax', () => {
    const doc = '- Parent\nDetached\n  - Actual nested marker';
    const state = parsed(doc);
    expect(sourceUnits(state)).toEqual([doc]);
    const child = sourceScopeAt(state, state.doc.line(3).from)!;
    expect(child.range.kind).toBe('ListItem');
    expect(child.parent?.range.kind).toBe('ListItem');
  });

  it('projects an inner detached prose suffix as ordinary children of the real outer list', () => {
    const doc = '- Outer\n    - Inner\n    First paragraph\n        Second paragraph';
    const state = parsed(doc);
    const scopes = sourceBlockScopes(state)!;
    const outer = scopes[0]!;
    const inner = sourceScopeAt(state, state.doc.line(2).from)!;
    expect(inner.range.to).toBe(state.doc.line(2).to);
    expect(inner.parent).toBe(outer);
    for (const n of [3, 4]) {
      const child = sourceScopeAt(state, state.doc.line(n).from)!;
      expect(child.range.kind).toBe('Paragraph');
      expect(child.parent).toBe(outer);
    }
  });

  it('preserves genuine descendants before splitting a detached suffix', () => {
    const parent = '1. Parent\n    Indented continuation\n    - Nested item';
    expect(sourceUnits(parsed(parent + '\nDetached\nAnother'))).toEqual([parent, 'Detached', 'Another']);
  });

  it('does not split the list item across protected inline syntax', () => {
    const parent = '- **First\nSecond**';
    expect(sourceUnits(parsed(parent + '\nDetached'))).toEqual([parent, 'Detached']);
  });

  it('keeps existing quote, heading and code ownership intact', () => {
    const quote = '> First\n> Second';
    const heading = 'Heading\n=======';
    const code = '~~~\nFirst\nSecond\n~~~';
    expect(sourceUnits(parsed([quote, heading, code].join('\n\n')))).toEqual([quote, '', heading, '', code]);
  });

  it('keeps source ownership stable across pending-break caret changes', () => {
    const doc = 'First' + String.fromCharCode(92) + '\n';
    const state = parsed(doc);
    const next = state.update({ selection: { anchor: doc.length } }).state;
    expect(sourceUnits(state)).toEqual(sourceUnits(next));
    expect(sourceUnits(next)).toEqual([doc.slice(0, -1), '']);
  });

  it('includes nested list content once under its top-level item', () => {
    const state = parsed('- parent\n  - child\n- sibling\n\nAfter');
    expect(sourceUnits(state)).toEqual(['- parent\n  - child', '- sibling', '', 'After']);
  });

  it('keeps detached standalone media after the final task independent of lazy list ancestry', () => {
    const task = '- [ ] Finish the auto update [[Test]]';
    const state = parsed(task + '\n![[Features]]\n![[Test]]\n\nAfter');
    expect(sourceUnits(state)).toEqual([task, '![[Features]]', '![[Test]]', '', 'After']);
    const selection = semanticBlockSpan(state, 0, task.length - 1);
    expect(selection?.main.to).toBe(task.length);
    expect(state.sliceDoc(selection!.main.from, selection!.main.to)).toBe(task);
  });

  it('retains genuinely indented descendants and media under their parent item', () => {
    const source = '- Parent\n  ![[Nested]]\n  - Child';
    expect(sourceUnits(parsed(source + '\n- Sibling'))).toEqual([source, '- Sibling']);
  });

  it('recognizes complete tables, fenced code and outer standalone embeds', () => {
    const doc = '# Heading\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```js\nconst x = 1;\n```\n\n![[Note]]';
    const state = parsed(doc);
    expect(sourceUnits(state)).toEqual([
      '# Heading', '',
      '| A | B |\n| --- | --- |\n| 1 | 2 |', '',
      '```js\nconst x = 1;\n```', '',
      '![[Note]]',
    ]);
  });

  it('distinguishes exact atomic ownership from a containing text block or invalid source', () => {
    const embed = '![[Note]]', source = 'Before\n\n' + embed + '  \n\nAfter';
    const state = parsed(source);
    const from = source.indexOf(embed), to = from + embed.length;
    expect(atomicBlockForSource(state, { from, to })).toMatchObject({ kind: 'Embed', from, to: to + 2 });
    expect(atomicBlockForSource(state, { from: from + 1, to })).toBeNull();
    expect(atomicBlockForSource(state, { from, to: from })).toBeNull();
    const image = '![alt](https://example.test/image.png)';
    const mixed = parsed('Before ' + image + ' after');
    expect(atomicBlockForSource(mixed, { from: 7, to: 7 + image.length })).toBeNull();
  });

  it('preserves reverse direction, exact Unicode and intervening separators', () => {
    const state = parsed('First 🐈\n\nSecond');
    const forward = semanticBlockSpan(state, 2, state.doc.length - 1)!;
    const reverse = semanticBlockSpan(state, state.doc.length - 1, 2)!;
    expect(forward.main.anchor).toBe(0);
    expect(forward.main.head).toBe(state.doc.length);
    expect(reverse.main.anchor).toBe(state.doc.length);
    expect(reverse.main.head).toBe(0);
    const tr = state.update({ selection: reverse });
    expect(tr.docChanged).toBe(false);
    expect(tr.state.doc.toString()).toBe(state.doc.toString());
    expect(selectedSemanticBlocks(tr.state)?.length).toBe(3);
  });

  it('declines partial ordinary ranges, unknown grammar and empty documents', () => {
    const state = parsed('Paragraph');
    expect(selectedSemanticBlocks(state.update({ selection: { anchor: 1, head: 4 } }).state)).toBeNull();
    expect(semanticBlocks(EditorState.create({ doc: 'No Markdown parser' }))).toBeNull();
    expect(semanticBlockSpan(parsed(''), 0, 0)).toBeNull();
  });

  it('does not select across a folded interval', () => {
    const state = parsed('# Heading\n\nHidden\n\n## Next');
    const folded = state.update({
      effects: foldEffect.of({ from: state.doc.line(1).to, to: state.doc.line(4).to }),
    }).state;
    expect(semanticBlockSpan(folded, 1, folded.doc.line(5).from, 'root', false)).toBeNull();
    // Use a provably malformed range rather than assuming this
    // heading's actual native fold extent.
    const invalid = state.update({ effects: foldEffect.of({ from: state.doc.line(1).to,
      to: state.doc.line(2).from + 1 }) }).state;
    expect(semanticBlockSpan(invalid, 1, invalid.doc.line(5).from)).toBeNull();
  });
});


describe('whole native fold source ownership', () => {
  function collapse(state: EditorState, line: number) {
    const fold = getFoldRange(state, state.doc.line(line));
    expect(fold).not.toBeNull();
    return { fold: fold!, state: state.update({ effects: foldEffect.of(fold!) }).state };
  }
  it('proves an actual heading section using original canonical members, including subordinate headings', () => {
    const doc = '# Before\n# Section\nBody\n\n## Child\nChild body\n# Next\nNext body';
    const { state, fold } = collapse(parsed(doc), 2);
    const from = doc.indexOf('# Section'), to = doc.indexOf('\n# Next');
    expect(fold.to).toBe(to);
    const members = semanticFoldMembers(state, fold);
    expect(members?.map(unit => state.sliceDoc(unit.from, unit.to))).toEqual([
      '# Section', 'Body', '', '## Child', 'Child body',
    ]);
    expect(members?.every(unit => logicalSemanticBlocks(state)!.includes(unit))).toBe(true);
    const selection = semanticBlockSpan(state, from, from, 'root', true);
    expect(selection?.main.from).toBe(from);
    expect(selection?.main.to).toBe(to);
    expect(selectedSemanticBlocks(state, selection!, 'root', true)).toEqual(members);
    expect(semanticBlockSpan(state, from, from, 'root', false)).toBeNull();
    expect(semanticBlockSpan(state, from, from)?.eq(selection!)).toBe(true);
    expect(selectedSemanticBlocks(state, EditorSelection.single(from, state.doc.line(2).to), 'root', true)).toBeNull();
    const hidden = doc.indexOf('Child body');
    expect(semanticBlockSpan(state, hidden, hidden, 'root', true)?.eq(selection!)).toBe(true);
    expect(selectedSemanticBlocks(state, EditorSelection.single(hidden, to), 'root', true)).toBeNull();
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(1);
  });

  it('keeps atomic provenance exact rather than expanding into an enclosing collapsed heading', () => {
    const doc = '# Section\n![[Hidden]]\n# Next\n![[Visible]]';
    const { state } = collapse(parsed(doc), 1);
    const hidden = state.doc.line(2), visible = state.doc.line(4);
    expect(selectionForAtomicSources(state, [hidden])).toBeNull();
    expect(selectionForAtomicSources(state, [hidden, visible])).toBeNull();
    expect(selectionForAtomicSources(state, [visible])?.main.from).toBe(visible.from);
    expect(selectionForAtomicSources(state, [visible])?.main.to).toBe(visible.to);
    expect(semanticBlockSpan(state, hidden.from, hidden.from)?.main.from).toBe(0);
    expect(foldedRanges(state).size).toBe(1);
    expect(state.doc.toString()).toBe(doc);
  });

  it('treats the proven collapsed section as one navigation stop without restoring a hidden anchor', () => {
    const doc = '# Before\n# Section\nBody\n# Next\nNext body';
    const collapsed = collapse(parsed(doc), 2).state;
    const from = doc.indexOf('# Section'), to = doc.indexOf('\n# Next');
    const selection = semanticBlockSpan(collapsed, from, from, 'root', true)!;
    const state = collapsed.update({ selection }).state;
    expect(foldedRanges(state).size).toBe(1);
    expect(planSemanticNavigation(state, 1, false, 'root', true)?.main.from).toBe(to + 1);
    expect(planSemanticNavigation(state, -1, false, 'root', true)?.main.from).toBe(0);
    const extended = planSemanticNavigation(state, 1, true, 'root', true)!;
    expect(extended.main.from).toBe(from);
    expect(extended.main.to).toBe(state.doc.line(4).to);
    const after = state.update({ selection: extended }).state;
    expect(planSemanticNavigation(after, -1, true, 'root', true)?.eq(selection)).toBe(true);
    const reversed = semanticBlockSpan(state, to + 1, from, 'root', true)!;
    expect(reversed.main.anchor).toBe(state.doc.line(4).to);
    expect(reversed.main.head).toBe(from);
    const extendedUp = planSemanticNavigation(state, -1, true, 'root', true)!;
    expect(extendedUp.main.from).toBe(0);
    expect(extendedUp.main.to).toBe(to);
    expect(extendedUp.main.head).toBe(0);
    const before = state.update({ selection: extendedUp }).state;
    expect(planSemanticNavigation(before, 1, true, 'root', true)?.eq(selection)).toBe(true);
    expect(foldedRanges(before).size).toBe(1);
  });

  it('selects the entire fenced source and rejects a shortened forged fold', () => {
    const doc = '```js\nconst a = 1;\n```\n# Next';
    const base = parsed(doc);
    const { state, fold } = collapse(base, 1);
    const fence = doc.indexOf('\n# Next');
    const selection = semanticBlockSpan(state, 0, 0, 'root', true);
    expect(selection?.main.to).toBe(fence);
    expect(semanticFoldMembers(state, fold)?.length).toBe(1);
    const wrong = { from: fold.from, to: fold.to - 1 };
    const malformed = base.update({ effects: foldEffect.of(wrong) }).state;
    expect(semanticFoldMembers(malformed, wrong)).toBeNull();
    expect(semanticBlockSpan(malformed, 0, 0, 'root', true)).toBeNull();
    expect(semanticBlockSpan(malformed, fence + 1, fence + 1, 'root', true)).not.toBeNull();
  });

  it('covers nested native folds once and retains all original source members on select all', () => {
    const doc = '# Section\nBody\n## Child\nHidden\n# Next\nVisible';
    const inner = collapse(parsed(doc), 3).state;
    const { state } = collapse(inner, 1);
    expect(foldedRanges(state).size).toBe(2);
    const all = semanticBlockSpan(state, 0, doc.length, 'root', true)!;
    expect(all.main.from).toBe(0);
    expect(all.main.to).toBe(doc.length);
    expect(selectedSemanticBlocks(state, all, 'root', true)).toEqual(logicalSemanticBlocks(state));
    const hidden = doc.indexOf('Hidden');
    expect(semanticBlockSpan(state, hidden, hidden, 'root', true)?.main.from).toBe(0);
    expect(state.doc.toString()).toBe(doc);
  });
});

describe('logical selection across structural separators', () => {
  const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  it('keeps structural source ranges for validation but excludes them from independent selection', () => {
    const doc = 'Before\n\n' + table + '\n\nAfter';
    const state = parsed(doc);
    const raw = semanticBlocks(state)!;
    const logical = logicalSemanticBlocks(state)!;
    expect(raw.map(unit => unit.kind)).toEqual(['Paragraph', 'BlankLine', 'Table', 'BlankLine', 'Paragraph']);
    expect(logical.map(unit => unit.kind)).toEqual(['Paragraph', 'Table', 'Paragraph']);
    const separator = raw[1]!;
    expect(semanticBlockSpan(state, separator.from, separator.to)).toBeNull();
    expect(selectedSemanticBlocks(state, EditorSelection.single(separator.from))).toBeNull();
    expect(selectionForBlocks(state, [separator], separator)).toBeNull();
    const all = semanticBlockSpan(state, 0, doc.length)!;
    expect(state.sliceDoc(all.main.from, all.main.to)).toBe(doc);
    expect(selectedSemanticBlocks(state, all)).toEqual(logical);
  });

  it('keeps interior source separators in contiguous selected ranges in either direction', () => {
    const state = parsed('Before\n\n' + table + '\n\nAfter');
    const logical = logicalSemanticBlocks(state)!;
    const [before, grid, after] = logical;
    const forward = selectionForBlocks(state, [before!, grid!], grid!)!;
    expect(forward.ranges).toHaveLength(1);
    expect(state.sliceDoc(forward.main.from, forward.main.to)).toBe('Before\n\n' + table);
    const reverse = semanticBlockSpan(state, after!.from, grid!.from)!;
    expect(reverse.main.anchor).toBe(after!.to);
    expect(reverse.main.head).toBe(grid!.from);
    const disjoint = selectionForBlocks(state, [before!, after!], after!)!;
    expect(disjoint.ranges).toHaveLength(2);
    expect(selectedSemanticBlocks(state, disjoint)).toEqual([before, after]);
  });

  it('retains intentional leading, trailing and additional blank blocks', () => {
    const state = parsed('\nBefore\n\n\n' + table + '\n\nAfter\n');
    const logical = logicalSemanticBlocks(state)!;
    expect(logical.map(unit => unit.kind)).toEqual(['BlankLine', 'Paragraph', 'BlankLine', 'Table', 'Paragraph', 'BlankLine']);
    for (const blank of logical.filter(unit => unit.kind === 'BlankLine')) {
      const selection = semanticBlockSpan(state, blank.from, blank.to)!;
      expect(selectedSemanticBlocks(state, selection)).toEqual([blank]);
    }
  });
});

describe('derived source scopes and native range admission', () => {
  const source = '- A\n    - B\n        - C\n    - D\n- E';
  it('addresses an independent nested item without changing physical root coverage', () => {
    const state = parsed(source);
    const scopes = sourceBlockScopes(state)!;
    expect(scopes.map(scope => state.doc.lineAt(scope.range.from).number)).toEqual([1, 2, 3, 4, 5]);
    const [a, b, c, d, e] = scopes;
    expect(a!.range).toBe(semanticBlocks(state)![0]);
    expect(e!.range).toBe(semanticBlocks(state)![1]);
    expect(b!.parent).toBe(a);
    expect(c!.parent).toBe(b);
    expect(d!.parent).toBe(a);
    expect(e!.parent).toBeNull();
    expect(sourceScopeAt(state, state.doc.line(2).to)).toBe(b);
    expect(sourceScopeAt(state, state.doc.line(3).from)).toBe(c);
    expect(state.sliceDoc(b!.range.from, b!.range.to)).toBe('    - B\n        - C');
    expect(sourceBlockScopes(state.update({ selection: { anchor: 4 } }).state)).toBe(scopes);
  });

  it('proves native coverage of complete child roots and rejects partial parents', () => {
    const state = parsed(source);
    const [a, b, c, d, e] = sourceBlockScopes(state)!.map(scope => scope.range);
    const units = sourceBlockScopes(state)!.map(scope => scope.range);
    const child = EditorSelection.single(b!.to, b!.from);
    expect(completeSourceMembers(state, units, child.main.from, child.main.to)).toEqual([b]);
    expect(completeSourceMembers(state, units, c!.from, d!.to)).toEqual([c, d]);
    expect(completeSourceMembers(state, units, a!.from, e!.to)).toEqual([a, e]);
    expect(completeSourceMembers(state, units, a!.from, b!.to)).toBeNull();
    expect(completeSourceMembers(state, units, b!.from + 1, b!.to)).toBeNull();
    expect(selectedSemanticBlocks(state, child, 'root')).toBeNull();
    expect(selectedSemanticBlocks(state, child)).toEqual([b]);
    expect(selectedSemanticBlocks(state, EditorSelection.single(a!.from, a!.to))).toEqual([a]);
  });

  it('keeps same-line marker chains as one hit and rejects unselected intervening source', () => {
    const chain = parsed('- - A\n    - B\n- C');
    const scopes = sourceBlockScopes(chain)!;
    expect(scopes.map(scope => chain.doc.lineAt(scope.range.from).number)).toEqual([1, 2, 3]);
    expect(scopes[1]!.parent).toBe(scopes[0]);
    const state = parsed('- A\n    - B\n\n    Parent text\n\n    - C\n- D');
    const units = sourceBlockScopes(state)!.map(scope => scope.range);
    const b = sourceScopeAt(state, state.doc.line(2).from)!;
    const c = sourceScopeAt(state, state.doc.line(6).from)!;
    const prose = sourceScopeAt(state, state.doc.line(4).from)!;
    expect(prose.range.kind).toBe('Paragraph');
    expect(prose.parent?.range).toBe(units[0]);
    // Both list/prose blanks are editable members under the retired list-exit policy.
    expect(completeSourceMembers(state, units, b.range.from, c.range.to)?.map(unit => unit.kind))
      .toEqual(['ListItem', 'BlankLine', 'Paragraph', 'BlankLine', 'ListItem']);
  });

  it('does not admit reserved root separators or promote a lazy suffix into a child', () => {
    const state = parsed('- A\n    - B\nDetached\n\n| A |\n| --- |\n| x |\n\nAfter');
    const detached = sourceScopeAt(state, state.doc.line(3).from);
    expect(detached?.range.kind).toBe('Paragraph');
    expect(detached?.parent).toBeNull();
    expect(sourceScopeAt(state, state.doc.line(4).from)).toBeNull();
    expect(sourceScopeAt(state, state.doc.line(8).from)).toBeNull();
    expect(sourceBlockScopes(EditorState.create({ doc: 'No grammar' }))).toBeNull();
  });
});

describe('shared source admission for nested non-list blocks', () => {
  it('recognises genuine prose lines without making lazy lines independent children', () => {
    const state = parsed('- Parent\n    First child\n    Second child\nDetached\n- Next');
    const scopes = sourceBlockScopes(state)!;
    const parent = scopes[0]!;
    const first = sourceScopeAt(state, state.doc.line(2).from)!;
    const second = sourceScopeAt(state, state.doc.line(3).from)!;
    const detached = sourceScopeAt(state, state.doc.line(4).from)!;
    expect(first.range.kind).toBe('Paragraph');
    expect(second.range.kind).toBe('Paragraph');
    expect(first.parent).toBe(parent);
    expect(second.parent).toBe(parent);
    expect(first.range.to).toBe(state.doc.line(2).to);
    expect(detached.parent).toBeNull();
    expect(parent.range.to).toBe(state.doc.line(3).to);
    expect(parent.range).toBe(semanticBlocks(state)![0]);
  });

  it('does not split a protected multiline inline token across the parent marker', () => {
    const state = parsed('- **Parent\n    child**\n    Next');
    const scopes = sourceBlockScopes(state)!;
    expect(sourceScopeAt(state, state.doc.line(2).from)).toBe(scopes[0]);
    const next = sourceScopeAt(state, state.doc.line(3).from)!;
    expect(next.parent).toBe(scopes[0]);
    expect(next.range.kind).toBe('Paragraph');
    expect(next.range.from).toBe(state.doc.line(3).from);
  });

  it.each([
    ['heading', '    ## Nested', 'ATXHeading2'],
    ['quote', '    > First\n    > Second', 'Blockquote'],
    ['fence', '    ~~~\n    literal\n    ~~~', 'FencedCode'],
    ['standalone embed', '    ![[Note]]', 'Embed'],
  ])('reuses the complete source identity of a nested %s', (_label, body, kind) => {
    const state = parsed('- Parent\n\n' + body + '\n\n- Next');
    const scopes = sourceBlockScopes(state)!;
    const child = sourceScopeAt(state, state.doc.line(3).from)!;
    expect(child.parent).toBe(scopes[0]);
    expect(child.range.kind).toBe(kind);
    expect(state.sliceDoc(child.range.from, child.range.to)).toBe(body);
    expect(completeSourceMembers(state, scopes.map(scope => scope.range),
      child.range.from, child.range.to)).toEqual([child.range]);
    // Live selection admits the exact child without granting its parent.
    const selection = EditorSelection.single(child.range.from, child.range.to);
    expect(selectedSemanticBlocks(state, selection, 'root')).toBeNull();
    expect(selectedSemanticBlocks(state, selection)).toEqual([child.range]);
  });
});

describe('one native range builder for root and hierarchical source membership', () => {
  const source = '- A\n    - B\n        - C\n    - D\n- E';
  const selectedText = (state: EditorState, selection: EditorSelection) =>
    selectedSemanticBlocks(state, selection, 'hierarchical')?.map(block => state.sliceDoc(block.from, block.to));

  it('unions parent and child hits without duplicate descendant ranges', () => {
    const state = parsed(source);
    const [a, b, c, d, e] = logicalSemanticBlocks(state, 'hierarchical')!;
    const selection = selectionForBlocks(state, [c!, a!, d!, e!], c!, 'hierarchical')!;
    expect(selection.ranges).toHaveLength(1);
    expect(selectedText(state, selection)).toEqual([state.sliceDoc(a!.from, a!.to), '- E']);
    expect(selection.mainIndex).toBe(0);
    expect(selectionForBlocks(state, [b!, c!], c!, 'hierarchical')?.main.to).toBe(b!.to);
    expect(selectedSemanticBlocks(state, EditorSelection.single(b!.from, b!.to), 'root')).toBeNull();
    expect(selectedSemanticBlocks(state, EditorSelection.single(b!.from, b!.to))).toEqual([b]);
  });

  it('selects only an independent child, or an interval of sibling scopes', () => {
    const state = parsed(source);
    const [a, b, c, d] = logicalSemanticBlocks(state, 'hierarchical')!;
    const child = semanticBlockSpan(state, b!.from, b!.from, 'hierarchical')!;
    expect(selectedText(state, child)).toEqual(['    - B\n        - C']);
    const span = semanticBlockSpan(state, d!.from, b!.from, 'hierarchical')!;
    expect(selectedText(state, span)).toEqual(['    - B\n        - C', '    - D']);
    expect(span.main.anchor).toBe(d!.to);
    expect(span.main.head).toBe(b!.from);
    expect(semanticBlockSpan(state, a!.from, c!.from, 'hierarchical')?.main.to).toBe(a!.to);
  });

  it('preserves native disjoint projection when a logical source union requires it', () => {
    const state = parsed(source);
    const [a, b, c, , e] = logicalSemanticBlocks(state, 'hierarchical')!;
    const independent = selectionForBlocks(state, [c!, e!], c!, 'hierarchical')!;
    expect(independent.ranges).toHaveLength(2);
    expect(independent.main.from).toBe(c!.from);
    const parent = selectionForBlocks(state, [a!, b!, c!, e!], c!, 'hierarchical')!;
    expect(selectedText(state, parent)).toEqual([state.sliceDoc(a!.from, a!.to), '- E']);
  });

  it('does not bridge unselected nested blanks or intervening prose', () => {
    const state = parsed('- A\n    - B\n\n    Parent text\n\n    - C\n- D');
    const b = sourceScopeAt(state, state.doc.line(2).from)!.range;
    const c = sourceScopeAt(state, state.doc.line(6).from)!.range;
    const selection = selectionForBlocks(state, [b, c], c, 'hierarchical')!;
    expect(selection.ranges).toHaveLength(2);
    expect(selectedText(state, selection)).toEqual(['    - B', '    - C']);
  });

  it('preserves existing root selection around zero-width blanks and reserved separators', () => {
    const state = parsed('Before\n\n| A |\n| --- |\n| x |\n\nAfter\n');
    const units = logicalSemanticBlocks(state)!;
    const first = units[0]!, last = units[units.length - 1]!;
    const selection = semanticBlockSpan(state, last.from, first.from)!;
    expect(selection.main.anchor).toBe(last.to);
    expect(selection.main.head).toBe(first.from);
    expect(selectedSemanticBlocks(state, selection)).toEqual(units);
    const blank = selectionForBlocks(state, [last], last)!;
    expect(blank.main.empty).toBe(true);
    expect(selectedSemanticBlocks(state, blank)).toEqual([last]);
  });
});

describe('nested whitespace roles reuse the directional source policy', () => {
  it('makes an intentional blank between list siblings independently selectable', () => {
    const state = parsed('- Parent\n    - First\n \t\n    - Last\n- Outside');
    const parent = sourceScopeAt(state, 0)!;
    const blank = sourceScopeAt(state, state.doc.line(3).from)!;
    expect(blank.parent).toBe(parent);
    expect(blank.range.kind).toBe('BlankLine');
    expect(state.sliceDoc(blank.range.from, blank.range.to)).toBe(' \t');
    const first = sourceScopeAt(state, state.doc.line(2).from)!.range;
    const last = sourceScopeAt(state, state.doc.line(4).from)!.range;
    const selection = selectionForBlocks(state, [first, last], last, 'hierarchical')!;
    expect(selection.ranges).toHaveLength(2);
    const all = semanticBlockSpan(state, first.from, last.from, 'hierarchical')!;
    expect(selectedSemanticBlocks(state, all, 'hierarchical')).toEqual([first, blank.range, last]);
  });

  it('reserves one proven nested quote exit and retains extra editable whitespace', () => {
    const state = parsed('- Parent\n    > Quote\n\n \t\n    Text\n- Outside');
    expect(sourceScopeAt(state, state.doc.line(3).from)).toBeNull();
    const blank = sourceScopeAt(state, state.doc.line(4).from)!;
    expect(blank.range.kind).toBe('BlankLine');
    const quote = sourceScopeAt(state, state.doc.line(2).from)!.range;
    const text = sourceScopeAt(state, state.doc.line(5).from)!.range;
    const selection = semanticBlockSpan(state, quote.from, text.from, 'hierarchical')!;
    expect(selectedSemanticBlocks(state, selection, 'hierarchical')).toEqual([quote, blank.range, text]);
  });

  it('does not classify literal fenced blanks or a leading parent gap as sibling separators', () => {
    const state = parsed('- Parent\n\n    ~~~\n\n    code\n    ~~~\n- Outside');
    expect(sourceScopeAt(state, state.doc.line(2).from)).toBe(sourceScopeAt(state, 0));
    const fence = sourceScopeAt(state, state.doc.line(3).from)!;
    expect(fence.range.kind).toBe('FencedCode');
    expect(sourceScopeAt(state, state.doc.line(4).from)).toBe(fence);
  });
});
