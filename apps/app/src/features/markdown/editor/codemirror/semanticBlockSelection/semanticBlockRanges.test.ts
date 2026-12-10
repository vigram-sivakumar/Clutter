import { codeFolding, ensureSyntaxTree, foldEffect } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { isAtomicSourceBlockKind, isParsedRootBlockKind } from '../blockOwnership/sourceBlockPartition';
import { semanticBlocks, logicalSemanticBlocks, semanticBlockSpan, selectedSemanticBlocks, atomicBlockForSource, atomicBlockOwnsSource, selectionForBlocks, toggleSemanticBlock } from './semanticBlockRanges';

function parsed(doc: string): EditorState {
  const state = EditorState.create({
    doc,
    extensions: [markdownLanguageExtension({ emojiLists: true }), codeFolding()],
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
  'SetextHeading2', 'Blockquote', 'ClutterQuote', 'FencedCode',
  'CodeBlock', 'HorizontalRule', 'LabeledHorizontalRule',
  'WavyHorizontalRule', 'DoubleHorizontalRule', 'DottedHorizontalRule',
  'Table', 'EmojiList', 'HTMLBlock', 'LinkReference', 'ListItem',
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
    'Blockquote', 'ClutterQuote', 'CodeBlock', 'HorizontalRule', 'LabeledHorizontalRule',
    'WavyHorizontalRule', 'DoubleHorizontalRule', 'DottedHorizontalRule', 'EmojiList',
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

  it.each([String.fromCharCode(92), '  '])('joins parsed explicit hard breaks (%s) but not ordinary newlines', marker => {
    const joined = 'First' + marker + '\nSecond';
    expect(sourceUnits(parsed(joined + '\nThird'))).toEqual([joined, 'Third']);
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
    expect(semanticBlockSpan(folded, 1, folded.doc.line(5).from)).toBeNull();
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
    expect(toggleSemanticBlock(state, separator.from)).toBeNull();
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
