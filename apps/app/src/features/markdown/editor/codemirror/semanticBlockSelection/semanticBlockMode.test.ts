import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import {
  allSemanticSelection, inSemanticBlockMode, nextSemanticSelection,
  semanticBlockMode, setSemanticBlockMode,
} from './semanticBlockMode';
import { semanticBlocks, semanticBlockSpan } from './semanticBlockRanges';
import { planSemanticBlockOperation } from './semanticBlockOperations';

function parsed(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdownLanguageExtension({ emojiLists: true }), semanticBlockMode],
  });
  expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
  return state;
}

function select(state: EditorState, anchor: number, head = anchor) {
  const selection = semanticBlockSpan(state, anchor, head);
  expect(selection).not.toBeNull();
  return state.update({ selection: selection!, effects: setSemanticBlockMode.of(true) }).state;
}

describe('semantic block mode and operation contracts (portable candidate)', () => {
  it('splits compact standalone media and emoji list items using the shared grammar', () => {
    const state = parsed('Before\n![[A]]\n![[B]]\nAfter\n\n🍎 Apple\n🍊 Orange');
    expect(semanticBlocks(state)?.map(b => state.sliceDoc(b.from, b.to))).toEqual([
      'Before', '![[A]]', '![[B]]', 'After', '🍎 Apple', '🍊 Orange',
    ]);
  });

  it('does not infer block intent from an ordinary whole-paragraph selection', () => {
    const state = parsed('First\n\nSecond');
    const ordinary = state.update({ selection: { anchor: 0, head: 5 } }).state;
    expect(inSemanticBlockMode(ordinary)).toBe(false);
    expect(planSemanticBlockOperation(ordinary, 'delete')).toBeNull();
  });

  it('extends, shrinks and reverses around a stable block anchor', () => {
    const state = parsed('A\n\nB\n\nC');
    let active = select(state, 3);
    const extend = (direction: -1 | 1) => {
      const selection = nextSemanticSelection(active, direction, true);
      expect(selection).not.toBeNull();
      active = active.update({ selection: selection!, effects: setSemanticBlockMode.of(true) }).state;
    };
    extend(1);
    expect(active.selection.main.from).toBe(3);
    expect(active.selection.main.to).toBe(7);
    extend(-1);
    expect(active.selection.main.from).toBe(3);
    expect(active.selection.main.to).toBe(4);
    extend(-1);
    expect(active.selection.main.anchor).toBe(4);
    expect(active.selection.main.head).toBe(0);
    expect(allSemanticSelection(active)?.main.to).toBe(7);
  });

  it('clears intent on an unrelated selection or document revision', () => {
    const active = select(parsed('One\n\nTwo'), 1);
    expect(inSemanticBlockMode(active)).toBe(true);
    expect(inSemanticBlockMode(active.update({ selection: { anchor: 0 } }).state)).toBe(false);
    expect(inSemanticBlockMode(active.update({ changes: { from: 0, insert: 'x' } }).state)).toBe(false);
  });

  it('duplicates and removes one complete source unit without joining neighbors', () => {
    const active = select(parsed('One\n\nTwo\n\nThree'), 6);
    const duplicate = planSemanticBlockOperation(active, 'duplicate');
    expect(duplicate?.newDoc.toString()).toBe('One\n\nTwo\n\nTwo\n\nThree');
    expect(duplicate && inSemanticBlockMode(duplicate.state)).toBe(false);
    const deletion = planSemanticBlockOperation(active, 'delete');
    expect(deletion?.newDoc.toString()).toBe('One\n\n\n\nThree');
  });

  it('declines duplication of an unclosed fence that absorbs the proposed copy', () => {
    const active = select(parsed('```js\nconst a = 1'), 6);
    expect(planSemanticBlockOperation(active, 'duplicate')).toBeNull();
  });
});
