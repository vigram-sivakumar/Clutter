import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState, type ChangeSet, type Extension } from '@codemirror/state';

import { scanEmbed } from '../../../../../core/vault/ingest/grammar/embedScanner';
import type { EmbedObjectRange } from './embedObjectSelection';

/** A block widget may replace an Embed only when it owns the physical source
 * line. Horizontal whitespace at either edge is not another inline object.
 * This is a presentation/admission rule, not a second Markdown grammar. */
export function isStandaloneEmbed(state: EditorState, node: EmbedObjectRange): boolean {
  const line = state.doc.lineAt(node.from);
  return node.to <= line.to &&
    /^[ \t]*$/.test(state.sliceDoc(line.from, node.from)) &&
    /^[ \t]*$/.test(state.sliceDoc(node.to, line.to));
}

/** Plan only in changed physical lines, on the actual post-edit syntax tree.
 * Do not restructure a list, quote, heading, formatting span, table, or code.
 * Legacy mixed source elsewhere and external sync are never rewritten. */
export function planEmbedBlockBoundaries(state: EditorState, changed: ChangeSet): ChangeSet {
  const lines = new Set<number>();
  changed.iterChangedRanges((_fromA, _toA, fromB, toB) => {
    const first = state.doc.lineAt(fromB).number;
    const last = state.doc.lineAt(toB).number;
    for (let n = first; n <= last; n++) {
      const line = state.doc.line(n);
      if (line.text.includes('![[')) lines.add(n);
    }
  });
  if (!lines.size) return state.changes([]);
  const end = Math.max(...Array.from(lines, n => state.doc.line(n).to));
  const tree = ensureSyntaxTree(state, end, 100);
  if (!tree) return state.changes([]);

  const edits = new Map<string, { from: number; to: number; insert: string }>();
  const split = (from: number, to: number) => {
    edits.set(from + ':' + to, { from, to, insert: '\n' });
  };
  for (const n of lines) {
    const line = state.doc.line(n);
    tree.iterate({
      from: line.from, to: line.to,
      enter(node) {
        if (node.name !== 'Embed' || node.from < line.from || node.to > line.to) return;
        const parent = node.node.parent;
        if (parent?.name !== 'Paragraph' || parent.parent?.name !== 'Document') return false;
        const match = scanEmbed(state.sliceDoc(node.from, node.to), 0);
        if (!match?.path.trim() || isStandaloneEmbed(state, node)) return false;
        const before = state.sliceDoc(line.from, node.from);
        const after = state.sliceDoc(node.to, line.to);
        // Replace only the separating horizontal whitespace, or insert a
        // newline at an adjacent token boundary. Two neighbouring embeds
        // propose the same gap, so it is emitted exactly once.
        if (/\S/.test(before)) split(node.from - (before.match(/[ \t]*$/)?.[0].length ?? 0), node.from);
        if (/\S/.test(after)) split(node.to, node.to + (after.match(/^[ \t]*/)?.[0].length ?? 0));
        return false;
      },
    });
  }
  return state.changes([...edits.values()].sort((a, b) => a.from - b.from || a.to - b.to));
}

/** Completion/import producers need the final positions before constructing
 * their existing occurrence-selection effects. Compose the same boundary
 * plan into their original change set; never dispatch a scratch state. */
export function normalizeEmbedInsertion(state: EditorState, changes: ChangeSet) {
  const provisional = state.update({ changes, filter: false }).state;
  const boundaries = planEmbedBlockBoundaries(provisional, changes);
  return { provisional, boundaries, changes: changes.compose(boundaries) };
}

/** Native typing, text paste and deletion use the same plan in one root CM6
 * transaction. No filter for initial state, external sync, undo/redo or
 * in-progress IME composition. Explicit insertion producers already plan
 * their boundaries before creating post-change effects. */
export function embedBlockBoundaryNormalization(): Extension {
  return EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged || tr.startState.readOnly ||
        tr.isUserEvent('input.type.compose') ||
        !(tr.isUserEvent('input') || tr.isUserEvent('delete'))) return tr;
    const changes = planEmbedBlockBoundaries(tr.state, tr.changes);
    return changes.empty ? tr : [tr, { changes, sequential: true }];
  });
}
