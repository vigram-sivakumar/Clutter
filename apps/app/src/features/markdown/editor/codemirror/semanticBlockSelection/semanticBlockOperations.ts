import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorState, Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { inSemanticBlockMode, setSemanticBlockMode } from './semanticBlockMode';
import { semanticBlocks, selectedSemanticBlocks } from './semanticBlockRanges';

export type SemanticBlockOperation = 'delete' | 'duplicate';

/**
 * Build one ordinary, filtered root transaction. No replacement document,
 * separate undo stack, clipboard writer, or bypass of the host's admission
 * callback. Keep outside separators intact rather than joining neighbors.
 *
 * Duplicate uses an explicit blank boundary so two paragraphs or tables
 * don't become a single construct. The shared normalization filters still
 * own list numbering and embed boundary rules. Reject if the copied
 * structure cannot be resolved into the same sequence of block kinds.
 */
export function planSemanticBlockOperation(
  state: EditorState, operation: SemanticBlockOperation,
): Transaction | null {
  if (state.readOnly || !inSemanticBlockMode(state)) return null;
  const selected = selectedSemanticBlocks(state);
  if (!selected?.length) return null;
  const { ranges, main } = state.selection;
  const { from } = main;
  const original = semanticBlocks(state);
  if (!original) return null;
  const changes = state.changes(ranges.map(({ from, to }) => operation === 'delete'
    ? { from, to }
    : { from: to, insert: '\n\n' + state.sliceDoc(from, to) }));
  const tr = state.update({
    changes,
    // Preserve a native range on duplication. For deletion the selected
    // lines become empty space, so the collapsed position is outside
    // the removed construct, including standalone media and tables.
    selection: operation === 'delete' ? { anchor: changes.mapPos(from, -1) } :
      { anchor: changes.mapPos(from, -1), head: changes.mapPos(main.to, -1) },
    effects: setSemanticBlockMode.of(false),
    annotations: isolateHistory.of('full'),
    userEvent: operation === 'delete' ? 'delete.semanticBlock' : 'input.semanticBlock.duplicate',
    scrollIntoView: true,
  });
  if (!tr.docChanged || !ensureSyntaxTree(tr.state, tr.newDoc.length, 50)) return null;
  const next = semanticBlocks(tr.state);
  if (!next) return null;

  // Validate the whole sequence, including the two neighboring units.
  // In particular an unclosed fence or a lazy continuation must not
  // absorb a duplicated block or change a neighbor's ownership.
  const selectedStarts = new Set(selected.map(block => block.from));
  const expected: typeof original[number][] = [];
  for (const block of original) {
    const member = selectedStarts.has(block.from);
    if (operation !== 'delete' || !member) expected.push(block);
    if (operation === 'duplicate') {
      const range = ranges.find(range => range.to === block.to);
      if (range) expected.push(...selected.filter(unit => unit.from >= range.from && unit.to <= range.to));
    }
  }
  if (next.length !== expected.length ||
      next.some((block, index) => {
        const prior = expected[index];
        if (block.kind !== prior.kind) return true;
        // List numbering remains the existing structural normalizer's
        // responsibility. For other units, require exact source identity,
        // not merely a matching parse-node name or count.
        return block.kind !== 'ListItem' &&
          tr.state.sliceDoc(block.from, block.to) !== state.sliceDoc(prior.from, prior.to);
      })) return null;
  // Outside the explicit edit, only the existing shared structural
  // normalizers may change source. Their behavior is covered by their
  // own contracts; this planner doesn't implement renumbering.
  return tr;
}

export function runSemanticBlockOperation(view: EditorView, operation: SemanticBlockOperation): boolean {
  if (view.composing || !inSemanticBlockMode(view.state)) return false;
  const tr = planSemanticBlockOperation(view.state, operation);
  if (tr) view.dispatch(tr);
  // Even a rejected plan must consume this semantic-mode command;
  // default text deletion/duplication would bypass its validation.
  return true;
}
