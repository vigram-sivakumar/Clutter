import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorSelection, Transaction } from '@codemirror/state';
import { inSemanticBlockMode } from './semanticBlockMode';
import { structuralNumberingSource } from '../list/orderedListStructuralNormalization';
import { logicalSemanticBlocks, selectedSemanticBlocks, selectionForBlocks, type SemanticBlockRange, type SelectionProjection } from './semanticBlockRanges';

/** Shared paste source provenance. The nested replacement proof
 * protects ancestor-owned spaces as well as non-whitespace bytes;
 * only physical newlines may be reconciled outside selected ranges.
 * This is a read of the composed transaction, not a paste writer. */
export function pasteInsertedRanges(tr: Transaction, protectOwnSource = false) {
  const old = tr.startState;
  const ranges: { from: number; to: number }[] = [];
  let outside = false;
  const protectedBytes = (from: number, to: number) => {
    const text = old.sliceDoc(from, to);
    return protectOwnSource ? /[^\n]/.test(text) : !!text.trim();
  };
  const { source, mapNew } = structuralNumberingSource(tr);
  source.iterChanges((fromA, toA, fromB, toB) => {
    // Do not select a retained sibling's automatic digit rewrite.
    const from = mapNew(fromB, -1), to = mapNew(toB, -1);
    // Composing separator repair with replacement can coalesce adjacent
    // changes into a single old-source range. Check the bytes outside
    // the original selections, not whether one range contains the entire
    // composed change. The root admission independently proves unchanged
    // unselected logical members (including intentional blank lines).
    let cursor = fromA;
    for (const selected of old.selection.ranges) {
      if (selected.to <= cursor) continue;
      if (selected.from >= toA) break;
      if (selected.from > cursor && protectedBytes(cursor, Math.min(toA, selected.from))) outside = true;
      cursor = Math.min(toA, selected.to);
      if (cursor >= toA) break;
    }
    if (cursor < toA && protectedBytes(cursor, toA)) outside = true;
    if (protectOwnSource && /[^\n]/.test(tr.state.sliceDoc(from, to)) &&
        !old.selection.ranges.some(range => fromA === toA
          ? range.from <= fromA && fromA <= range.to
          : range.from < toA && fromA < range.to)) outside = true;
    if (from < to) ranges.push({ from, to });
  });
  return outside ? null : ranges;
}

/** Resolve only complete canonical units introduced by the admitted
 * paste. A nested child can be complete while its enclosing parent is
 * not. Ignore that partial ancestor only when the inserted source is
 * covered by complete descendants, never by arbitrary parent text.
 * No clipboard decoding, DOM paint or additional selection state. */
export function pastedBlockSelection(tr: Transaction,
  projection: SelectionProjection = 'hierarchical'): EditorSelection | null {
  if (!tr.docChanged || !tr.isUserEvent('input.paste')) return null;
  const old = tr.startState, state = tr.state;
  const ranges = pasteInsertedRanges(tr);
  if (!ranges?.length || !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const blocks = logicalSemanticBlocks(state, projection);
  if (!blocks) return null;
  const replacing = inSemanticBlockMode(old);
  const previous = logicalSemanticBlocks(old, projection);
  const replaced = replacing ? selectedSemanticBlocks(old, old.selection, projection) : [];
  if (!replaced) return null;
  const retainedBlanks = new Set<number>();
  // A zero-width address has no bytes to intersect. Map surviving
  // original blank lines with right affinity, matching neighbour
  // validation. A paste must not claim an existing separator merely
  // because it is now at the insertion's right edge.
  for (const block of previous ?? []) {
    if (block.kind !== 'BlankLine' || replaced.some(unit => unit.from <= block.from && block.to <= unit.to)) continue;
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
    const complete = touched.filter(block => block.from >= range.from && block.to <= range.to);
    const partial = touched.filter(block => block.from < range.from || block.to > range.to);
    if (partial.length) {
      if (projection !== 'hierarchical' || partial.some(ancestor => !complete.some(child =>
        ancestor.from < child.from && child.to <= ancestor.to))) return null;
      // Complete descendants must cover every inserted content byte.
      // Otherwise a changed parent marker/continuation would be hidden
      // behind a child-only selection. Preorder permits one linear union.
      let covered = range.from;
      for (const block of complete) {
        if (block.from > covered && state.sliceDoc(covered, block.from).trim()) return null;
        covered = Math.max(covered, block.to);
      }
      if (state.sliceDoc(covered, range.to).trim()) return null;
    }
    if (!complete.length && inserted.trim()) return null;
    for (const block of complete) members.add(block);
  }
  const ordered = blocks.filter(block => members.has(block));
  if (!ordered.length) return null;
  // Ordinary single-line prose is ambiguous: keep native caret intent
  // unless the user explicitly replaced a semantic selection.
  if (!replacing && ordered.length === 1 && ordered[0]!.kind === 'Paragraph' &&
      !state.sliceDoc(ordered[0]!.from, ordered[0]!.to).includes('\n')) return null;
  // Use maximal complete owners, not their independently addressable
  // descendants, as the selection head and the ambiguity count.
  const roots: SemanticBlockRange[] = [];
  for (const block of ordered) {
    if (!roots.length || block.from > roots[roots.length - 1]!.to) roots.push(block);
  }
  // Clipboard introduces source, never collapse presentation. Even
  // for a whole-fold replacement the inserted selection may not expand
  // into a retained or newly folded occurrence.
  return selectionForBlocks(state, roots, roots[roots.length - 1]!, projection, false);
}
