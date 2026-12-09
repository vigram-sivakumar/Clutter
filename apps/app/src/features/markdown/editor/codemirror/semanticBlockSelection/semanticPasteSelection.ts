import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorSelection, Transaction } from '@codemirror/state';
import { inSemanticBlockMode } from './semanticBlockMode';
import { semanticBlocks, selectionForBlocks, type SemanticBlockRange } from './semanticBlockRanges';

/** Resolve only complete canonical units introduced by the admitted
 * root paste. No clipboard decoding, DOM paint, new selection state or
 * widening into an existing paragraph. Normalizers may add separators
 * but a changed unselected non-whitespace byte is not paste provenance. */
export function pastedBlockSelection(tr: Transaction): EditorSelection | null {
  if (!tr.docChanged || !tr.isUserEvent('input.paste')) return null;
  const old = tr.startState;
  const state = tr.state;
  const ranges: { from: number; to: number }[] = [];
  let outside = false;
  tr.changes.iterChanges((fromA, toA, from, to) => {
    if (fromA < toA && !old.selection.ranges.some(r => r.from <= fromA && r.to >= toA) &&
        old.sliceDoc(fromA, toA).trim()) outside = true;
    if (from < to && state.sliceDoc(from, to).trim()) ranges.push({ from, to });
  });
  if (outside || !ranges.length || !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const blocks = semanticBlocks(state);
  if (!blocks) return null;
  const members: SemanticBlockRange[] = [];
  for (const range of ranges) {
    const touched = blocks.filter(block => block.from === block.to
      ? block.from > range.from && block.from < range.to - 1
      : block.from < range.to && block.to > range.from);
    if (!touched.length || touched.some(block => block.from < range.from || block.to > range.to)) return null;
    members.push(...touched);
  }
  // Ordinary single-line prose is ambiguous: keep native caret intent
  // unless the user explicitly replaced a semantic selection.
  if (!inSemanticBlockMode(old) && members.length === 1 && members[0]!.kind === 'Paragraph' &&
      !state.sliceDoc(members[0]!.from, members[0]!.to).includes('\n')) return null;
  return selectionForBlocks(state, members, members[members.length - 1]!);
}
