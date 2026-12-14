import { externalSync } from '../externalMarkdownSync';
import { syntaxTree } from '@codemirror/language';
import { Annotation, EditorState, type ChangeSet, type Extension } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import {
  orderedListParent, planMovedOrderedListNormalization,
  type OrderedListCandidate,
} from './orderedListTabNormalization';
import { isRiskyRenumberRewrite, listItemLiteralNumber, type RenumberEdit } from './orderedListRenumbering';
import { classifyMarkerText, listItemAtMarker } from '../blockOwnership/listMarkerSource';
import { sourceBoundaryRoles, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';
import { createMarkdownProofState } from '../markdownLanguage';

/**
 * The transaction-level fallback for edits without Tab/Shift-Tab's own
 * `orderedListTabNormalization.ts` and Space's own
 * `orderedListMarkerCreation.ts` — the locked product rule
 * (2026-08-30/31 design rounds) is *"whenever an edit causes an
 * `OrderedList`'s structural membership to change, the affected items
 * renumber accordingly"*, stated generally, not *"whenever Tab/Space does
 * it."* Real Enter/Backspace/Delete/selection-delete presses routinely
 * create or remove list-membership boundaries (`docs/architecture/durability-contract.md`
 * is unrelated; see this module's own investigation reports —
 * `LOCKED_RULES_AUDIT.md`, `BLANK_LINE_BOUNDARY_REPORT.md`,
 * `FINAL_GATE_REPORT.md`, `CHAINING_CLOSED_REPORT.md` — for the full
 * evidence trail) via CM6's own *generic*, Markdown-unaware fallback
 * commands (`insertNewlineAndIndent`, `deleteCharBackward`) whenever this
 * codebase's own Markdown-aware Enter/Backspace commands decline for
 * reasons unrelated to list editing — so no single keymap command is ever
 * the right place to detect this. `EditorState.transactionFilter` is the
 * one CM6 mechanism that sees *every* document-changing transaction
 * regardless of which command (or none) produced it, confirmed (this
 * module's own investigation) to compose safely: a filter's own returned
 * transaction/spec is resolved once, with re-filtering disabled
 * (`resolveTransaction(state, asArray(filtered), false)` — confirmed
 * against the installed `@codemirror/state` source), so this filter can
 * never trigger itself in an infinite loop from its *own* output.
 *
 * **What is, and is not, reused**: the actual numbering business logic —
 * baseline computation, sequential-tail shifting, digit-width risk
 * gating — is 100% `orderedListRenumbering.ts` and
 * `orderedListTabNormalization.ts`'s own `planDestinationRenumbering`
 * (now parameterized by a coordinate mapper so both Tab and this module
 * share the identical implementation; see that function's own doc
 * comment for exactly what changed and why), `findMovedItems`,
 * `listHasOtherMembers`, and `groupBy` — all imported, not reimplemented.
 * The only genuinely new code in this module is **candidate-list
 * discovery**: unlike Tab (which always knows exactly which physical
 * lines it touched) or Space (which always knows it's creating a brand-
 * new marker), a transaction-level filter has no such privileged
 * knowledge of "which lines changed structurally" — it must derive
 * candidate `OrderedList`s purely from the edited ranges' *tree
 * positions*, which is what `nearestOrderedListStructural` and
 * `enclosingOrderedLists` below do.
 *
 * **No hidden state**: every fact this module uses is derived fresh, per
 * transaction, from `tr.startState`'s own tree, `tr.changes`, and one
 * throwaway provisional `EditorState` built for that single transaction
 * and discarded immediately after — nothing is cached, remembered, or
 * tracked across transactions. In particular, this module never asks "did
 * this list used to be numbered N" — only "does this item's own
 * `OrderedList` **parent node identity** differ between the original tree
 * and the post-transaction tree," the same structural-only test every
 * other numbering primitive in this codebase already uses.
 */

// --- candidate-list discovery (new; everything else below is reused) ---

/**
 * Walks outward from `pos` toward `direction`, through zero or more
 * `Paragraph` siblings (the loose-list / lazy-continuation absorption
 * boundary CommonMark itself defines — a blank line between two
 * same-delimiter list items, with no other block between them, never
 * splits the list), looking for the nearest `OrderedList` — the *merge*
 * shape, where structural membership crosses a gap that may include one
 * or more genuinely blank-line-separated paragraphs.
 *
 * Both resolver biases (`-1`/`+1`) are tried: a position sitting exactly
 * in a top-level inter-block gap resolves to the `Document` root itself
 * (`parent: null`) under one bias and to a real neighboring block under
 * the other — confirmed directly across three separate investigation
 * rounds (2026-08-30/31), and confirmed unmodified/correct at 0/4/8/12-
 * space nesting. **No fixed hop count anywhere**: both loops terminate on
 * tree-structural properties alone (the first non-`Paragraph` sibling
 * encountered; `node.parent === null`, the document root reached via the
 * ancestor walk), never an iteration counter — CommonMark itself never
 * produces two adjacent bare `Paragraph` siblings (consecutive plain-text
 * lines with no blank line between them always merge into one `Paragraph`
 * node), so a chain of multiple `Paragraph`s can only occur when they are
 * genuinely blank-line-separated, and the walk correctly keeps going
 * through as many as actually exist.
 */
export function nearestOrderedListStructural(
  state: EditorState,
  pos: number,
  direction: -1 | 1
): SyntaxNode | null {
  for (const bias of [-1, 1] as const) {
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, bias);
    for (; node; node = node.parent) {
      let sib: SyntaxNode | null = direction === 1 ? node.nextSibling : node.prevSibling;
      if (!sib) {
        // `resolveInner` at a position sitting in the gap *between two of
        // a container's own children* resolves directly to that
        // container itself (`node`), not to either neighboring child —
        // confirmed true not only at the true document root
        // (`node.parent === null`, the case this fallback originally,
        // narrowly handled) but at *any* nesting depth: a gap between a
        // nested `OrderedList` and a following `Paragraph`, both
        // children of the same enclosing `ListItem`, resolves to that
        // `ListItem` exactly the same way. Restricting this fallback to
        // `!node.parent` (2026-08-31 initial nested-regression) silently
        // returned `null` for every such nested gap — `node.nextSibling`
        // is empty (the container itself may have no siblings of its
        // own), and the walk simply climbed past the correct answer
        // without ever trying `childAfter`/`childBefore` on `node`
        // itself. Removing the `!node.parent` restriction — always
        // trying `childAfter`/`childBefore` on `node` whenever it has no
        // direct sibling of its own — fixes this at every depth
        // uniformly, confirmed against 4/8/12-space nesting.
        sib = direction === 1 ? node.childAfter(pos) : node.childBefore(pos);
      }
      while (sib) {
        if (sib.name === 'OrderedList') return sib;
        if (sib.name !== 'Paragraph') break;
        sib = direction === 1 ? sib.nextSibling : sib.prevSibling;
      }
    }
  }
  return null;
}

/**
 * Every `OrderedList` directly enclosing `pos` — the *split* shape, where
 * the edit sits inside an already-existing `ListItem`'s own
 * lazy-continuation content, and the relevant list is the one already
 * enclosing it, not something reachable by walking outward.
 *
 * Deliberately a **separate, unconditional** check from
 * `nearestOrderedListStructural` above, run independently rather than
 * folded into the same ancestor loop as an early return: an
 * early-return-on-enclosing-parent tried inside the directional walk was
 * confirmed (2026-08-30 investigation) to break every merge case, because
 * it would fire at the very first ancestor level — correctly finding the
 * item's own *current*, pre-edit list — and return before the directional
 * walk got a chance to look further outward for the genuinely more
 * distant, post-edit destination list. Keeping the two checks separate
 * and additive (both always run; neither short-circuits the other) is
 * what makes both the split and merge shapes detectable in the same pass.
 */
export function enclosingOrderedLists(state: EditorState, pos: number): SyntaxNode[] {
  const found: SyntaxNode[] = [];
  const seen = new Set<number>();
  for (const bias of [-1, 1] as const) {
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, bias);
    for (; node; node = node.parent) {
      if (node.parent && node.parent.name === 'OrderedList' && !seen.has(node.parent.from)) {
        seen.add(node.parent.from);
        found.push(node.parent);
      }
    }
  }
  return found;
}

/** Every direct `ListItem` child of `orderedList`, as an `OrderedListCandidate` — the shared shape `findMovedItems` (imported from Tab's own module) already knows how to consume. */
function candidatesFromList(orderedList: SyntaxNode): OrderedListCandidate[] {
  const candidates: OrderedListCandidate[] = [];
  for (let child: SyntaxNode | null = orderedList.firstChild; child; child = child.nextSibling) {
    if (child.name !== 'ListItem') continue;
    const marker = child.firstChild;
    if (!marker || marker.name !== 'ListMark') continue;
    candidates.push({ originalMarkerFrom: marker.from, originalListItem: child, originalOrderedList: orderedList });
  }
  return candidates;
}

/**
 * Every `OrderedListCandidate` reachable from any edited boundary in
 * `changes`, via both discovery functions above, deduplicated by marker
 * position and sorted by document order (matching Tab's own
 * `collectOrderedListCandidates` ordering guarantee, for the same reason:
 * later grouping must reflect true document order regardless of how
 * multiple edited ranges were iterated).
 */
function collectStructuralCandidates(state: EditorState, changes: ChangeSet): OrderedListCandidate[] {
  const lists = new Map<number, SyntaxNode>();

  changes.iterChanges((fromA, toA) => {
    for (const pos of fromA === toA ? [fromA] : [fromA, toA]) {
      for (const direction of [-1, 1] as const) {
        const found = nearestOrderedListStructural(state, pos, direction);
        if (found) lists.set(found.from, found);
      }
      for (const enclosing of enclosingOrderedLists(state, pos)) {
        lists.set(enclosing.from, enclosing);
      }
    }
  });

  const seenMarkers = new Set<number>();
  const candidates: OrderedListCandidate[] = [];
  for (const list of lists.values()) {
    for (const candidate of candidatesFromList(list)) {
      if (seenMarkers.has(candidate.originalMarkerFrom)) continue;
      seenMarkers.add(candidate.originalMarkerFrom);
      candidates.push(candidate);
    }
  }
  return candidates.sort((a, b) => a.originalMarkerFrom - b.originalMarkerFrom);
}

/**
 * The additional `RenumberEdit[]` (empty when nothing needs normalizing —
 * the overwhelming common case for every non-list edit and every list
 * edit whose membership didn't change) needed to keep every `OrderedList`
 * a transaction structurally affects internally consistent, expressed in
 * **provisional** (post-transaction) coordinates throughout — this
 * module's own `orderedListStructuralNormalization()` filter composes
 * them as a `sequential: true` follow-up spec, applied *after* the
 * triggering transaction's own changes, specifically so that transaction
 * keeps its own, already-correctly-computed `selection`/`effects`
 * completely untouched (see that function's own doc comment).
 *
 * Both the source-side gap-closing edits (`renumberSequentialTail`,
 * computed against `state`'s original tree, then mapped forward through
 * `changes` into provisional coordinates) and the destination-side
 * renumbering edits (`planDestinationRenumbering`, called with the
 * identity mapper since it already walks the provisional tree directly)
 * end up in the *same* coordinate space, so both can be combined into one
 * flat, non-overlapping edit list — the source-side edits only ever touch
 * items that *stayed behind* in an original list (never a moved item
 * itself), and the destination-side edits only ever touch moved items or
 * a destination's own remaining tail, so the two sets can never target
 * the same digit run.
 */
export function planStructuralOrderedListNormalization(state: EditorState, changes: ChangeSet): RenumberEdit[] {
  return planMovedOrderedListNormalization(state, changes, collectStructuralCandidates(state, changes), 'provisional');
}

/** Explicit source occurrence provenance supplied by a structural
 * sequence, rather than guessed by mapping a replaced marker through a
 * ChangeSet. A deletion has no destinations; a copy can have several.
 * All positions are marker starts, not physical line or visual offsets. */
interface OrderedListSequenceOccurrence {
  readonly original: number;
  readonly destinations: readonly number[];
}

function orderedMarkerForUnit(state: EditorState, unit: SemanticBlockRange): number | null {
  if (unit.kind !== 'ListItem') return null;
  const line = state.doc.lineAt(unit.from);
  const markerFrom = line.from + line.text.length - line.text.trimStart().length;
  const item = listItemAtMarker(state, markerFrom);
  return item && orderedListParent(item) && listItemLiteralNumber(state, item) ? markerFrom : null;
}

/** Translate exact sequence placements into marker positions. The
 * structural source owner proves the original unit/placement identities.
 * Descendants carried in a subtree are not independently renumbered. */
function orderedListSequenceOccurrences(state: EditorState,
  originals: readonly SemanticBlockRange[],
  placements: readonly { original: SemanticBlockRange; from: number }[]): OrderedListSequenceOccurrence[] {
  const byOriginal = new Map<SemanticBlockRange, number[]>();
  for (const place of placements) {
    const group = byOriginal.get(place.original);
    if (group) group.push(place.from);
    else byOriginal.set(place.original, [place.from]);
  }
  return originals.flatMap(unit => {
    const marker = orderedMarkerForUnit(state, unit);
    return marker === null ? [] : [{ original: marker,
      destinations: (byOriginal.get(unit) ?? []).map(from => from + marker - unit.from) }];
  });
}

// Transaction-local provenance, not another source or selection store.
// Root commands already own this expected occurrence sequence. The
// existing numbering filter resolves it after structural gap repair.
type RootSequenceNumberingIntent = {
  readonly expected: readonly SemanticBlockRange[];
  readonly projection: 'raw' | 'editable';
};
const rootSequenceNumberingIntent = Annotation.define<RootSequenceNumberingIntent>();

/** Bounded source proposals carry exact occurrence provenance.
 * The command's hierarchy proof supplies it; this existing filter
 * still owns the actual digit edits. Refuse altered provisional
 * source or a stale starting revision. The command must independently
 * validate the final filtered transaction. */
type BoundedSequenceNumberingIntent = {
  readonly state: EditorState;
  readonly changes: ChangeSet;
  readonly originals: readonly SemanticBlockRange[];
  readonly placements: readonly { original: SemanticBlockRange; from: number }[];
};
const boundedSequenceNumberingIntent = Annotation.define<BoundedSequenceNumberingIntent>();

export function boundedSequenceNumberingAnnotations(state: EditorState, changes: ChangeSet,
  originals: BoundedSequenceNumberingIntent['originals'], placements: BoundedSequenceNumberingIntent['placements']):
  readonly Annotation<unknown>[] {
  return [boundedSequenceNumberingIntent.of({ state, changes, originals, placements })];
}

function numberingForBoundedSequence(state: EditorState, changes: ChangeSet,
  intent: BoundedSequenceNumberingIntent): RenumberEdit[] | null {
  if (state !== intent.state || !changes.apply(state.doc).eq(intent.changes.apply(state.doc)) ||
      JSON.stringify(changes.toJSON()) !== JSON.stringify(intent.changes.toJSON())) return null;
  const provisional = createMarkdownProofState(state, changes);
  return provisional ? planSequenceOrderedListNormalization(state, changes, provisional,
    intent.originals, intent.placements) : null;
}

export function rootSequenceNumberingAnnotations(state: EditorState,
  original: readonly SemanticBlockRange[], expected: readonly SemanticBlockRange[],
  projection: RootSequenceNumberingIntent['projection']): readonly Annotation<unknown>[] {
  const before = original.filter(unit => orderedMarkerForUnit(state, unit) !== null);
  if (!before.length) return [];
  const ordered = new Set(before);
  const after = expected.filter(unit => ordered.has(unit));
  // Relative ordered occurrences are unchanged. Existing membership
  // normalization still sees genuine list joins and splits.
  if (after.length === before.length && after.every((unit, i) => unit === before[i])) return [];
  return [rootSequenceNumberingIntent.of({ expected, projection })];
}

function numberingForRootSequence(state: EditorState, changes: ChangeSet,
  intent: RootSequenceNumberingIntent): RenumberEdit[] | null {
  const original = sourceBoundaryRoles(state)?.[intent.projection];
  const provisional = createMarkdownProofState(state, changes);
  const actual = provisional && sourceBoundaryRoles(provisional)?.[intent.projection];
  if (!original || !provisional || !actual || actual.length !== intent.expected.length) return null;
  const existing = new Set(original);
  const placements: { original: SemanticBlockRange; from: number }[] = [];
  for (let i = 0; i < actual.length; i++) {
    const old = intent.expected[i]!, next = actual[i]!;
    if (old.kind !== next.kind || state.sliceDoc(old.from, old.to) !== provisional.sliceDoc(next.from, next.to)) return null;
    if (existing.has(old)) placements.push({ original: old, from: next.from });
    else if (old.kind !== 'BlankLine' || old.from !== old.to) return null;
  }
  return planSequenceOrderedListNormalization(state, changes, provisional, original, placements);
}

/** Keep an original ordered list's sequential numbering across a
 * proven reorder, copy or removal. A genuinely split/joined list still
 * uses the existing membership-change normalizer. Irregular numbering
 * is not converted into a sequential list merely by moving source.
 * This is disposable source analysis, not an alternative write path. */
export function planSequenceOrderedListNormalization(state: EditorState, changes: ChangeSet,
  provisional: EditorState, originals: readonly SemanticBlockRange[],
  placements: readonly { original: SemanticBlockRange; from: number }[]): RenumberEdit[] | null {
  if (!changes.apply(state.doc).eq(provisional.doc)) return null;
  const occurrences = orderedListSequenceOccurrences(state, originals, placements);
  const destinations = new Map<number, readonly number[]>();
  const affected = new Map<number, SyntaxNode>();
  for (const occurrence of occurrences) {
    const item = listItemAtMarker(state, occurrence.original);
    const list = item && orderedListParent(item);
    if (!item || !list || !listItemLiteralNumber(state, item) ||
        destinations.has(occurrence.original)) return null;
    destinations.set(occurrence.original, occurrence.destinations);
    affected.set(list.from, list);
  }
  const edits: RenumberEdit[] = [];
  const handled = new Set<number>();
  for (const originalList of affected.values()) {
    const originalNumbers: number[] = [];
    const members: { original: number; destination: number }[] = [];
    for (let item = originalList.firstChild; item; item = item.nextSibling) {
      const info = listItemLiteralNumber(state, item);
      if (!info) return null;
      originalNumbers.push(info.literal);
      const positions = destinations.get(info.marker.from) ?? [changes.mapPos(info.marker.from, 1)];
      for (const destination of positions) members.push({ original: info.literal, destination });
    }
    if (!members.length) continue; // the complete list was removed
    const byDestination = new Map(members.map(member => [member.destination, member.original]));
    if (byDestination.size !== members.length) return null;
    const first = listItemAtMarker(provisional, members[0]!.destination);
    const nextList = first && orderedListParent(first);
    if (!nextList) continue; // membership changed; existing fallback owns it
    const actual: NonNullable<ReturnType<typeof listItemLiteralNumber>>[] = [];
    let complete = true;
    for (let item = nextList.firstChild; item; item = item.nextSibling) {
      const info = listItemLiteralNumber(provisional, item);
      if (!info || byDestination.get(info.marker.from) !== info.literal) {
        complete = false;
        break;
      }
      actual.push(info);
    }
    // Prove every destination and every actual member of this same
    // original list; never claim a split, join or unrelated list.
    if (!complete || actual.length !== members.length) continue;
    const sequential = originalNumbers.every((number, i) => i === 0 || number === originalNumbers[i - 1]! + 1);
    for (let i = 0; i < actual.length; i++) {
      const { marker, digits, literal } = actual[i]!;
      if (handled.has(marker.from)) return null;
      handled.add(marker.from);
      if (!sequential) continue;
      const number = originalNumbers[0]! + i;
      if (number === literal) continue;
      const insert = String(number);
      edits.push({ from: marker.from, to: marker.from + digits.length, insert });
    }
  }
  // Generic membership discovery remains authoritative for other
  // lists (including a genuine split/merge in the same edit), but
  // cannot reinterpret occurrences whose complete membership is known.
  const fallback = planStructuralOrderedListNormalization(state, changes)
    .filter(edit => !handled.has(edit.from));
  const combined = [...edits, ...fallback].sort((a, b) => a.from - b.from);
  // The membership fallback also has to address actual digit runs in
  // this explicit sequence. A replacement can collapse old positions;
  // do not accept a mapped edit that now targets a different token.
  for (let i = 0; i < combined.length; i++) {
    const edit = combined[i]!;
    if ((i > 0 && combined[i - 1]!.to > edit.from) ||
        classifyMarkerText(edit.insert + '.') !== 'ordered') return null;
    const item = listItemAtMarker(provisional, edit.from);
    const info = item && listItemLiteralNumber(provisional, item);
    if (!info || info.marker.from + info.digits.length !== edit.to ||
        !orderedListParent(item!) ||
        isRiskyRenumberRewrite(provisional, edit.from, edit.to, edit.insert.length)) return null;
  }
  return combined;
}

/**
 * The single production entry point — one `EditorState.transactionFilter`
 * registration, wired alongside `markdownLanguageExtension()`,
 * `markdownEnterKeymap()`, and `markdownIndentKeymap()` in
 * `MarkdownEditor.tsx`'s own extension list.
 *
 * Returns `tr` itself, completely untouched, for every transaction with
 * nothing to normalize (`tr.docChanged` false, or
 * `planStructuralOrderedListNormalization` finds no candidates) — the
 * overwhelming majority of keystrokes, matching the same cheap-early-exit
 * shape every other Markdown-editing extension in this codebase already
 * follows.
 *
 * When there *is* something to normalize, returns `[tr, {changes: edits,
 * sequential: true}]` — `tr` unchanged as the first element (so the
 * triggering command's own already-computed `selection`/`effects`/
 * `userEvent`/`scrollIntoView` are preserved verbatim, not recomputed),
 * plus a second, `sequential: true` spec carrying *only* the additional
 * renumbering edits, applied against the document `tr`'s own changes
 * already produced. CM6 resolves a filter's own returned array by
 * composing every element into **one** transaction (confirmed via the
 * installed `@codemirror/state` source: `mergeTransaction` folds
 * multi-element filter output together before it ever reaches history),
 * so this is still exactly one logical undo/redo step, never two.
 */
export function orderedListStructuralNormalization(): Extension {
  return EditorState.transactionFilter.of((tr) => {
    // Authoritative revisions and history replay already contain their
    // accepted numbering. Do not reinterpret them as new moves.
    // Clutter's Markdown indentation command plans and proves its own
    // exact membership-based numbering (including semantic selections).
    // Generic CM6 input.indent remains distinct and uses this fallback.
    if (!tr.docChanged || tr.annotation(externalSync) === true ||
        tr.isUserEvent('undo') || tr.isUserEvent('redo') ||
        tr.isUserEvent('input.indent.markdown') || tr.isUserEvent('delete.dedent.markdown')) {
      return tr;
    }
    const intent = tr.annotation(rootSequenceNumberingIntent);
    const bounded = tr.annotation(boundedSequenceNumberingIntent);
    if (intent && bounded) return [];
    const edits = bounded ? numberingForBoundedSequence(tr.startState, tr.changes, bounded)
      : intent ? numberingForRootSequence(tr.startState, tr.changes, intent)
        : planStructuralOrderedListNormalization(tr.startState, tr.changes);
    if (!edits) return []; // explicit occurrence proof failed
    if (edits.length === 0) {
      return tr;
    }
    return [tr, { changes: edits, sequential: true }];
  });
}
