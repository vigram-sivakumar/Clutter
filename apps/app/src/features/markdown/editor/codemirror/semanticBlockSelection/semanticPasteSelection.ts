import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorSelection, Transaction } from '@codemirror/state';
import { inSemanticBlockMode } from './semanticBlockMode';
import { logicalSemanticBlocks, selectedSemanticBlocks, selectionForBlocks, type SemanticBlockRange } from './semanticBlockRanges';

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
    // Composing separator repair with replacement can coalesce adjacent
    // changes into a single old-source range. Check the bytes outside
    // the original selections, not whether one range contains the entire
    // composed change. The root admission independently proves unchanged
    // unselected logical members (including intentional blank lines).
    let cursor = fromA;
    for (const selected of old.selection.ranges) {
      if (selected.to <= cursor) continue;
      if (selected.from >= toA) break;
      if (selected.from > cursor && old.sliceDoc(cursor, selected.from).trim()) outside = true;
      cursor = Math.min(toA, selected.to);
      if (cursor >= toA) break;
    }
    if (cursor < toA && old.sliceDoc(cursor, toA).trim()) outside = true;
    if (from < to) ranges.push({ from, to });
  });
  if (outside || !ranges.length || !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const blocks = logicalSemanticBlocks(state);
  if (!blocks) return null;
  const replacing = inSemanticBlockMode(old);
  const previous = logicalSemanticBlocks(old);
  const replaced = new Set(replacing ? selectedSemanticBlocks(old)?.map(block => block.from) : []);
  const retainedBlanks = new Set<number>();
  // A zero-width address has no bytes to intersect. Map surviving
  // original blank lines with right affinity, matching neighbour
  // validation. A paste must not claim an existing separator merely
  // because it is now at the insertion's right edge.
  for (const block of previous ?? []) {
    if (block.kind !== 'BlankLine' || replaced.has(block.from)) continue;
    if (block.from === block.to) {
      if (!ranges.some(range => range.from < tr.changes.mapPos(block.from, -1) &&
          tr.changes.mapPos(block.from, 1) < range.to)) {
        retainedBlanks.add(tr.changes.mapPos(block.from, 1));
      }
    }
  }

  const members = new Set<SemanticBlockRange>();
  for (const range of ranges) {
    const inserted = state.sliceDoc(range.from, range.to);
    const whitespaceOnly = !inserted.trim();
    // For mixed native/rich pastes, trailing whitespace can be the
    // separator supplied by the writer rather than pasted content.
    // Keep internal blank lines; do not claim that trailing margin.
    const contentEnd = whitespaceOnly ? range.to : range.from + inserted.trimEnd().length;
    const touched = blocks.filter(block => {
      if (block.kind !== 'BlankLine') return block.from < range.to && block.to > range.from;
      // The validated standalone-grid writer synthesizes its surrounding
      // separators. They are not clipboard members (unlike explicit blank
      // lines in native Markdown paste).
      if (tr.isUserEvent('input.paste.table')) return false;
      if (block.from < range.from || block.to > range.to) return block.from < range.to && block.to > range.from;
      if (block.from === block.to && retainedBlanks.has(block.from)) return false;
      // A complete blank line before the last inserted content byte
      // has an inserted following newline. This includes leading,
      // internal and blank-only pastes, even at a zero-width address.
      if (block.to < contentEnd && state.sliceDoc(block.to, block.to + 1) === '\n') return true;
      // Whitespace content itself may own an entire physical line.
      if (whitespaceOnly && block.from < block.to) return true;
      // An explicit semantic replacement at EOF may end on a newly
      // inserted terminal blank, not the retained original address.
      return replacing && block.from === range.to && block.to === state.doc.length &&
        inserted.endsWith('\n');
    });
    if (touched.some(block => block.from < range.from || block.to > range.to)) return null;
    if (!touched.length && inserted.trim()) return null;
    for (const block of touched) members.add(block);
  }
  const ordered = blocks.filter(block => members.has(block));
  if (!ordered.length) return null;
  // Ordinary single-line prose is ambiguous: keep native caret intent
  // unless the user explicitly replaced a semantic selection.
  if (!replacing && ordered.length === 1 && ordered[0]!.kind === 'Paragraph' &&
      !state.sliceDoc(ordered[0]!.from, ordered[0]!.to).includes('\n')) return null;
  return selectionForBlocks(state, ordered, ordered[ordered.length - 1]!);
}
