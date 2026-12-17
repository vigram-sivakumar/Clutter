import { ensureSyntaxTree, syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { Annotation, ChangeSet, EditorState, type Extension, type Transaction } from '@codemirror/state';
import type { SyntaxNode, Tree } from '@lezer/common';
import { admitsIndentationRevision, indentationTarget, leadingWhitespaceReductions } from '../indent/markdownIndentAdmission';
import { externalSync } from '../externalMarkdownSync';
import { createMarkdownProofState } from '../markdownLanguage';
import { sourceBlockScopes } from '../block-ownership/sourceBlockPartition';
import { listItemLiteralNumber, type RenumberEdit } from './orderedListRenumbering';

/** Find actual ordered containers affected by a source edit, not by
 * the literal numbers or a visual indentation calculation. */
function touchedLists(tree: Tree, from: number, to: number, found: Map<number, SyntaxNode>) {
  tree.iterate({ from: Math.max(0, from - 1), to: Math.min(tree.length, to + 1), enter(ref) {
    if (ref.name === 'OrderedList' && ref.from <= to && from <= ref.to) {
      found.set(ref.from, ref.node);
    }
  } });
}

function affectedLists(old: EditorState, next: EditorState, changes: ChangeSet,
  beforeTree: Tree, afterTree: Tree): SyntaxNode[] {
  const before = new Map<number, SyntaxNode>(), after = new Map<number, SyntaxNode>();
  const ranges: { from: number; to: number }[] = [];
  changes.iterChangedRanges((from, to, insertedFrom, insertedTo) => {
    ranges.push({ from, to });
    touchedLists(beforeTree, from, to, before);
    touchedLists(afterTree, insertedFrom, insertedTo, after);
  });
  // The old list may have split into several real lists or lost its
  // first item. Every surviving original delimiter identifies its
  // final actual container, even outside the inserted source interval.
  for (const list of before.values()) {
    for (const item of list.getChildren('ListItem')) {
      const info = listItemLiteralNumber(old, item);
      if (!info) continue;
      const delimiter = info.marker.to - 1;
      if (ranges.some(range => range.from <= delimiter && delimiter < range.to)) continue;
      const at = changes.mapPos(delimiter, 1);
      let candidate: SyntaxNode | null = afterTree.resolveInner(at, 1);
      while (candidate && candidate.name !== 'ListItem') candidate = candidate.parent;
      const actual = candidate && listItemLiteralNumber(next, candidate);
      if (actual && actual.marker.to - 1 === at &&
          old.sliceDoc(delimiter, delimiter + 1) === next.sliceDoc(at, at + 1) &&
          candidate?.parent?.name === 'OrderedList') {
        after.set(candidate.parent.from, candidate.parent);
      }
    }
  }
  return [...after.values()];
}

/** A number may change lexical width, but not parsed identities,
 * physical source ownership, or descendant relationships. A failed
 * proof refuses the original edit rather than retaining a wrong number.
 * Container starts may shift within a physical whitespace prefix. */
function preservesNumberingStructure(before: EditorState, after: EditorState, digits: ChangeSet,
  edits: readonly RenumberEdit[]): boolean {
  const oldTree = syntaxTree(before), nextTree = syntaxTree(after);
  if (oldTree.toString() !== nextTree.toString()) return false;
  const nodes: { name: string; from: number; to: number }[] = [];
  oldTree.iterate({ enter(ref) {
    nodes.push({ name: ref.name, from: digits.mapPos(ref.from, -1), to: digits.mapPos(ref.to, 1) });
  } });
  let index = 0, valid = true;
  nextTree.iterate({ enter(ref) {
    const expected = nodes[index++];
    if (!expected || expected.name !== ref.name || expected.to !== ref.to) { valid = false; return false; }
    if (expected.from === ref.from) return;
    // A list item's grammar range can begin in its parent's padding too.
    // Marker and content nodes must still match exactly below, and the
    // canonical scope/parent proof after this traversal remains binding.
    if (!['OrderedList', 'BulletList', 'ListItem'].includes(ref.name) ||
        after.doc.lineAt(expected.from).number !== after.doc.lineAt(ref.from).number ||
        /[^ \t]/.test(after.sliceDoc(Math.min(expected.from, ref.from), Math.max(expected.from, ref.from)))) {
      valid = false;
      return false;
    }
  } });
  if (!valid || index !== nodes.length) return false;
  if (!edits.some(edit => edit.to - edit.from !== edit.insert.length)) return true;
  const a = sourceBlockScopes(before), b = sourceBlockScopes(after);
  if (!a || !b) return false;
  return a.length === b.length && a.every((scope, i) => {
    const actual = b[i]!;
    return scope.range.kind === actual.range.kind &&
      digits.mapPos(scope.range.from, -1) === actual.range.from &&
      digits.mapPos(scope.range.to, 1) === actual.range.to &&
      (scope.parent ? digits.mapPos(scope.parent.range.from, -1) : null) === (actual.parent?.range.from ?? null);
  });
}

/** The single source-numbering rule: each affected parsed OrderedList
 * is numbered 1..N in its own direct sibling order. A standalone
 * pasted list and nested lists use exactly the same rule. Existing
 * unedited source and authoritative history are not rewritten. */
export function planStructuralOrderedListNormalization(state: EditorState, changes: ChangeSet,
  proposal?: EditorState): RenumberEdit[] | null {
  if (changes.empty) return [];
  const next = proposal ?? createMarkdownProofState(state, changes);
  if (!next || !changes.apply(state.doc).eq(next.doc)) return null;
  // The live filter already has an incremental parse. Ordinary prose
  // edits without an ordered owner do not build a second full proof.
  let oldEnd = 0, newEnd = 0;
  changes.iterChangedRanges((_from, to, _insertedFrom, insertedTo) => {
    oldEnd = Math.max(oldEnd, state.doc.lineAt(to).to);
    newEnd = Math.max(newEnd, next.doc.lineAt(insertedTo).to);
  });
  const beforeTree = ensureSyntaxTree(state, oldEnd, 100);
  const afterTree = ensureSyntaxTree(next, newEnd, 100);
  if (!beforeTree || !afterTree) return null;
  const touchedBefore = new Map<number, SyntaxNode>(), touchedAfter = new Map<number, SyntaxNode>();
  changes.iterChangedRanges((from, to, insertedFrom, insertedTo) => {
    touchedLists(beforeTree, from, to, touchedBefore);
    touchedLists(afterTree, insertedFrom, insertedTo, touchedAfter);
  });
  if (!touchedBefore.size && !touchedAfter.size) return [];
  // A list may extend beyond the edited line. Complete the real grammar
  // before numbering its direct members, and reuse the exact proposal
  // when it already is a complete proof state.
  const fullBefore = ensureSyntaxTree(state, state.doc.length, 5000);
  const provisional = afterTree === syntaxTree(next) && syntaxTreeAvailable(next, next.doc.length) && afterTree.length === next.doc.length
    ? next : createMarkdownProofState(state, changes);
  if (!fullBefore || !provisional) return null;
  const edits: RenumberEdit[] = [];
  for (const list of affectedLists(state, provisional, changes, fullBefore, syntaxTree(provisional))) {
    let ordinal = 0;
    for (const item of list.getChildren('ListItem')) {
      const info = listItemLiteralNumber(provisional, item);
      if (!info) return null;
      const insert = String(++ordinal);
      if (info.digits !== insert) edits.push({ from: info.marker.from, to: info.marker.from + info.digits.length, insert });
    }
  }
  if (!edits.length) return [];
  edits.sort((a, b) => a.from - b.from);
  const digits = provisional.changes(edits);
  const final = createMarkdownProofState(state, changes.compose(digits));
  if (!final) return null;
  if (preservesNumberingStructure(provisional, final, digits, edits)) return edits;
  // A pure prefix reduction can temporarily turn untouched marker-like
  // prose into a list before canonical digit widths are known. Prove
  // the composed source against the original revision using the same
  // admission as indentation; never demand that intermediate grammar
  // damage survive. Genuine markers, protected owners and every
  // untouched physical byte must still survive the final proof.
  const reductions = leadingWhitespaceReductions(state, changes, provisional.doc);
  if (!reductions) return null;
  const targets = reductions.map(n => {
    const line = state.doc.line(n);
    return indentationTarget(state, { from: line.from,
      to: line.from + /^[ \t]*/.exec(line.text)![0].length,
      insert: /^[ \t]*/.exec(provisional.doc.line(n).text)![0] });
  });
  const composed = changes.compose(digits);
  return admitsIndentationRevision(state, final, composed, {
    planned: composed, targets, direction: -1, subtrees: [], exits: [], lineLocalLists: true,
  }) ? edits : null;
}

/** The explicit source planners and the final transaction filter use
 * the same canonical proposal. No independent sequence arithmetic. */
export function planNumberedChanges(state: EditorState, source: ChangeSet) {
  const edits = planStructuralOrderedListNormalization(state, source);
  if (!edits) return null;
  const digits = ChangeSet.of(edits, source.newLength);
  return { changes: source.compose(digits), digits };
}

/** Bounded structural commands already proved their exact numbered
 * source, placement and selection. Do not apply a second pass. */
type BoundedSequenceNumberingIntent = {
  readonly state: EditorState;
  readonly changes: ChangeSet;
};
const boundedSequenceNumberingIntent = Annotation.define<BoundedSequenceNumberingIntent>();

export function boundedSequenceNumberingAnnotations(state: EditorState, changes: ChangeSet):
  readonly Annotation<unknown>[] {
  return [boundedSequenceNumberingIntent.of({ state, changes })];
}

/** Paste owns the primary insertion, not an automatically renumbered
 * retained sibling. Certify the two stages of the same transaction. */
const structuralNumberingRepair = Annotation.define<{
  readonly source: ChangeSet;
  readonly digits: ChangeSet;
}>();

export function structuralNumberingSource(tr: Transaction) {
  const candidate = tr.annotation(structuralNumberingRepair);
  const proof = candidate && candidate.source.length === tr.startState.doc.length &&
    JSON.stringify(candidate.source.compose(candidate.digits).toJSON()) === JSON.stringify(tr.changes.toJSON())
    ? candidate : null;
  const source = proof?.source ?? tr.changes;
  const mapNew = (pos: number, assoc: -1 | 1) => proof?.digits.mapPos(pos, assoc) ?? pos;
  const mapOld = (pos: number, assoc: -1 | 1, digitAssoc = assoc) =>
    mapNew(source.mapPos(pos, assoc), digitAssoc);
  return { source, mapOld, mapNew };
}

export function orderedListStructuralNormalization(): Extension {
  return EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged || tr.startState.readOnly || tr.annotation(externalSync) === true ||
        tr.isUserEvent('undo') || tr.isUserEvent('redo')) return tr;
    const bounded = tr.annotation(boundedSequenceNumberingIntent);
    if (bounded) return tr.startState === bounded.state &&
      JSON.stringify(tr.changes.toJSON()) === JSON.stringify(bounded.changes.toJSON()) ? tr : [];
    const edits = planStructuralOrderedListNormalization(tr.startState, tr.changes, tr.state);
    if (!edits) return [];
    if (!edits.length) return tr;
    const digits = tr.state.changes(edits);
    return [tr, { changes: digits, sequential: true,
      ...(tr.isUserEvent('input.paste') ? { annotations: structuralNumberingRepair.of({ source: tr.changes, digits }) } : {}) }];
  });
}
