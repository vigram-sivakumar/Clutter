import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { orderedListStructuralNormalization } from './orderedListStructuralNormalization';

function stateFor(doc: string) {
  const state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), orderedListStructuralNormalization()] });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}
const prefix = Array.from({ length: 8 }, (_, i) => `${i + 1}. Previous\n`).join('');

/** Test the real width proof rather than the retired heuristic. A
 * compact lazy sibling remains source text, whereas genuine descendant
 * ownership must survive a width change. */
describe('ordered-list numbering source integrity', () => {
  it.each(['', '\nUnrelated top-level line', '\n10. Following'])(
    'safely grows a single-line ninth item with unchanged surrounding source %s', tail => {
      const doc = prefix + '9. Item' + tail;
      const state = stateFor(doc);
      const tr = state.update({ changes: { from: prefix.length, insert: '9. New\n' }, userEvent: 'input.paste' });
      const expectedTail = tail === '\n10. Following' ? '\n11. Following' : tail;
      expect(tr.newDoc.toString()).toBe(prefix + '9. New\n10. Item' + expectedTail);
    });

  it.each(['   1. Nested', '   - Nested', '   Nested continuation at the old column'])(
    'refuses the whole edit when growth could detach genuine descendant %s', child => {
      const doc = prefix + '9. Item\n' + child;
      const state = stateFor(doc);
      const tr = state.update({ changes: { from: prefix.length, insert: '9. New\n' }, userEvent: 'input.paste' });
      expect(tr.newDoc.toString()).toBe(doc);
      expect(tr.newSelection.eq(state.selection)).toBe(true);
    });

  it('protects a descendant of an over-padded marker from a large shrink', () => {
    const doc = '00010. Item\n       1. Nested';
    const state = stateFor(doc);
    const at = doc.indexOf('Item') + 'Item'.length;
    const tr = state.update({ changes: { from: at, insert: '!' } });
    expect(tr.newDoc.toString()).toBe(doc);
  });

  it('normalizes an over-padded marker without descendants', () => {
    const doc = '00010. Item';
    const state = stateFor(doc);
    expect(state.update({ changes: { from: doc.length, insert: '!' } }).newDoc.toString()).toBe('1. Item!');
  });
});
