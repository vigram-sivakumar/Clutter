import { codeFolding, ensureSyntaxTree, foldEffect } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { semanticBlocks, semanticBlockSpan, selectedSemanticBlocks, atomicBlockForSource } from './semanticBlockRanges';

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

describe('semantic block source ranges (portable candidate)', () => {
  it('uses paragraph syntax rather than physical lines or blank gaps', () => {
    const state = parsed('First paragraph\ncontinued here\n\nSecond paragraph');
    expect(sourceUnits(state)).toEqual(['First paragraph\ncontinued here', 'Second paragraph']);
    const blank = state.doc.line(3).from;
    expect(semanticBlockSpan(state, blank, blank)).toBeNull();
  });

  it('includes nested list content once under its top-level item', () => {
    const state = parsed('- parent\n  - child\n- sibling\n\nAfter');
    expect(sourceUnits(state)).toEqual(['- parent\n  - child', '- sibling', 'After']);
  });

  it('keeps detached standalone media after the final task independent of lazy list ancestry', () => {
    const task = '- [ ] Finish the auto update [[Test]]';
    const state = parsed(task + '\n![[Features]]\n![[Test]]\n\nAfter');
    expect(sourceUnits(state)).toEqual([task, '![[Features]]', '![[Test]]', 'After']);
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
      '# Heading',
      '| A | B |\n| --- | --- |\n| 1 | 2 |',
      '```js\nconst x = 1;\n```',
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
    expect(selectedSemanticBlocks(tr.state)?.length).toBe(2);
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
