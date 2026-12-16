import { syntaxTree } from '@codemirror/language';
import type { EditorState, Transaction } from '@codemirror/state';
import { selectedSemanticBlocks } from '../semantic-block-selection/semanticBlockRanges';
import { createSelectedTextBlockTransaction } from '../semantic-block-selection/ownedBlockTransaction';
import { deletesProtectedCompletionMetadata } from '../block-ownership/sourceLineBoundaries';

/** Whole-block formatting is separate from wrapping native text ranges.
 * Only one-line paragraphs are eligible. Never wrap blank lines, block
 * syntax, nested media, or a run's separators. Other selected blocks
 * remain selected and untouched. All eligible edits succeed together. */
export function planSelectedParagraphFormatting(state: EditorState, marker: string): Transaction | null {
  const kind = marker === '**' ? 'StrongEmphasis' : marker === '*' ? 'Emphasis' :
    marker === '`' ? 'InlineCode' : null;
  const members = selectedSemanticBlocks(state);
  if (!kind || !members) return null;
  const edits: { from: number; to: number; insert: string }[] = [];
  const expectations: { from: number; to: number; wrapped: boolean }[] = [];
  const tree = syntaxTree(state);
  for (const block of members) {
    if (block.kind !== 'Paragraph') continue;
    const raw = state.sliceDoc(block.from, block.to);
    if (raw.includes('\n')) continue;
    const from = block.from + (raw.match(/^[ \t]*/)?.[0].length ?? 0);
    const to = block.to - (raw.match(/[ \t]*$/)?.[0].length ?? 0);
    if (from >= to) continue;
    let wrapped = false, unsafe = false;
    tree.iterate({ from, to, enter(node) {
      if (node.name === 'Image' || node.name === 'Embed') unsafe = true;
      if (node.name !== kind || node.from !== from || node.to !== to) return;
      const first = node.node.firstChild, last = node.node.lastChild;
      wrapped = !!first && !!last && first.from === from && last.to === to &&
        state.sliceDoc(first.from, first.to) === marker && state.sliceDoc(last.from, last.to) === marker;
    } });
    const content = state.sliceDoc(from, to);
    if (unsafe || (!wrapped && marker === '`' && content.includes('`'))) continue;
    if (wrapped) {
      edits.push({ from, to: from + marker.length, insert: '' }, { from: to - marker.length, to, insert: '' });
    } else {
      edits.push({ from, to: from, insert: marker }, { from: to, to, insert: marker });
    }
    expectations.push({ from, to, wrapped: !wrapped });
  }
  if (!edits.length) return null;
  const tr = createSelectedTextBlockTransaction(state, edits, 'input.format.block', ['Paragraph']);
  if (!tr || deletesProtectedCompletionMetadata(state, tr.changes, tr.state)) return null;
  // Prove actual formatter syntax; same-kind paragraph alone is not
  // enough (escaping, unmatched markers or delimiter flanking).
  for (const expected of expectations) {
    if (!expected.wrapped) continue;
    const from = tr.changes.mapPos(expected.from, -1), to = tr.changes.mapPos(expected.to, 1);
    let found = false;
    syntaxTree(tr.state).iterate({ from, to, enter(node) {
      if (node.name === kind && node.from === from && node.to === to) found = true;
    } });
    if (!found) return null;
  }
  return tr;
}
