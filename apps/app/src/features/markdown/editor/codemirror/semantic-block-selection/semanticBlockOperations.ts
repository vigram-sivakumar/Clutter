import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree, foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language';
import type { FoldRange } from '../fold/foldSemantics';
import { EditorSelection, type ChangeDesc, type EditorState, type SelectionRange, type Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { inSemanticBlockMode, setSemanticBlockMode } from './semanticBlockMode';
import { semanticSelectionTransition } from './semanticHistoryIntent';
import { captureImageUiRelocations } from '../image/occurrenceRelocation';
import { relocateImageUiState, validImageUiRelocations, type ImageUiRelocation } from '../image/imageUiState';
import { contiguousMemberRuns, intersectsSemanticFold, semanticBlocks, selectedSemanticBlocks, semanticFoldMembers, selectionTouchesFold, type SemanticBlockRange, type SelectionProjection } from './semanticBlockRanges';
import { allowsTextBoundaryMerge, blockIndexAt, blankRunStart, blankRunEnd, isAtomicSourceBlockKind, requiresStructuralSeparator, sourceBlockScopes, sourceBoundaryRoles, sourceScopeAt, sourceUnitsAdjacent, structuralSeparatorSide, nestedStructuralSeparators } from '../block-ownership/sourceBlockPartition';
import { pasteInsertedRanges } from './semanticPasteSelection';
import { matchesBlockIdentity, matchesBlockSequence, planBoundedLogicalSequences, planLogicalBlockSequence } from '../block-ownership/logicalBlockSequence';
import { boundedSequenceNumberingAnnotations, planStructuralOrderedListNormalization, structuralNumberingSource } from '../list/orderedListStructuralNormalization';
import { listItemAtMarker } from '../block-ownership/listMarkerSource';
import { listItemLiteralNumber } from '../list/orderedListRenumbering';
import { preservesProtectedTextJoins } from '../block-ownership/sourceLineBoundaries';
import { planStructuralBoundaryMerge } from '../block-ownership/blockInsertionBoundaries';
import { taskCompletionBoundaryAt } from '../task/taskEngagement';
import { isQuoteNodeName } from '@core/vault/ingest/grammar/quoteNodes';
import { isDividerNode } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { isSafeDeletionCaret, planSemanticDeletionLanding } from './semanticDeletionLanding';
import { planTerminalEditableLine, requiredTerminalEditableLine } from '../block-ownership/terminalEditableLine';
import { isRenderedDivider } from '../hr/horizontalRuleDecoration';

export type SemanticBlockOperation = 'delete' | 'duplicate';

/** Native clipboard paste must preserve every unselected unit, including
 * its boundaries. Do not allow a newly pasted unclosed fence or lazy
 * continuation to consume a neighbor. */
export function preservesUnselectedBlocks(tr: Transaction, projection: SelectionProjection = 'hierarchical',
  wholeFolds = true): boolean {
  const previous = sourceBoundaryRoles(tr.startState)?.editable;
  const selected = selectedSemanticBlocks(tr.startState, tr.startState.selection, projection, wholeFolds);
  if (!previous || !selected || !ensureSyntaxTree(tr.state, tr.newDoc.length, 50)) return false;
  // A valid source partition alone cannot prove retained native folds.
  // Reuse the final replacement proof before either ownership route.
  if (wholeFolds && (foldedRanges(tr.startState).size || foldedRanges(tr.state).size) &&
      !preservesFoldsAfterReplacement(tr, tr.startState.selection, projection)) return false;
  if (projection === 'hierarchical' && selected.some(unit => !previous.includes(unit))) {
    return preservesUnselectedHierarchy(tr, selected);
  }
  // Preserve the physical source of every unselected editable unit.
  const next = sourceBoundaryRoles(tr.state)?.editable;
  if (!next) return false;
  const removed = new Set(selected.map(block => block.from));
  const byStart = new Map(next.map(unit => [unit.from, unit]));
  const { mapOld } = structuralNumberingSource(tr);
  return previous.every(block => {
    if (removed.has(block.from)) return true;
    const from = mapOld(block.from, 1, -1);
    const to = mapOld(block.to, block.from === block.to ? 1 : -1);
    const candidate = byStart.get(from);
    return !!candidate && candidate.to === to && matchesBlockIdentity(tr.startState, block, tr.state, candidate);
  });
}

/** A retained ancestor is not an unchanged subtree. Preserve its
 * own source and mapped identity, while allowing replacement of the
 * selected descendants. Untouched children retain their exact scope
 * and parent; no byte edits outside selected source except physical
 * separator newlines and exact proved numbering edits. Retain the
 * stronger unchanged own-line proof for unselected ancestors.
 */
function preservesUnselectedHierarchy(tr: Transaction, selected: readonly SemanticBlockRange[]): boolean {
  if (!pasteInsertedRanges(tr, true)) return false;
  const before = sourceBlockScopes(tr.startState), after = sourceBlockScopes(tr.state);
  if (!before || !after) return false;
  const roots = new Set(selected);
  const removed = new Set<number>(), ancestors = new Set<number>();
  for (const scope of before) {
    if (roots.has(scope.range)) {
      for (let parent = scope.parent; parent; parent = parent.parent) ancestors.add(parent.range.from);
      removed.add(scope.range.from);
    } else if (scope.parent && removed.has(scope.parent.range.from)) removed.add(scope.range.from);
  }
  if (selected.some(unit => !removed.has(unit.from))) return false;
  const byStart = new Map(after.map(scope => [scope.range.from, scope]));
  const { source, mapOld, mapNew } = structuralNumberingSource(tr);
  const primaryDoc = source.apply(tr.startState.doc);
  const start = (unit: SemanticBlockRange) => mapOld(unit.from, ancestors.has(unit.from) ? -1 : 1, -1);
  // The earlier-run planner removes its following newline. Prove the
  // actual deletion (not merely a mapped coincidentally shorter owner)
  // before accounting for the affected ancestor's preceding boundary.
  const earlier = tr.startState.selection.ranges.slice(0, -1);
  const shortened = new Map<number, number>();
  source.iterChanges((fromA, toA, fromB, toB) => {
    if (fromB !== toB || !earlier.some(range => range.from === fromA && range.to + 1 === toA) ||
        tr.startState.sliceDoc(toA - 1, toA) !== '\n') return;
    for (const scope of before) {
      if (ancestors.has(scope.range.from) && scope.range.to + 1 === toA &&
          scope.range.from < fromA) shortened.set(scope.range.from, mapNew(fromB - 1, 1));
    }
  });
  return before.every(scope => {
    const unit = scope.range;
    if (removed.has(unit.from)) return true;
    const ancestor = ancestors.has(unit.from);
    const candidate = byStart.get(start(unit));
    const end = shortened.get(unit.from) ??
      mapOld(unit.to, ancestor || unit.from === unit.to ? 1 : -1);
    if (!candidate || candidate.range.kind !== unit.kind || candidate.range.to !== end ||
        (candidate.parent?.range.from ?? null) !== (scope.parent ? start(scope.parent.range) : null)) return false;
    if (!ancestor) return matchesBlockIdentity(tr.startState, unit, tr.state, candidate.range);
    const oldLine = tr.startState.doc.lineAt(unit.from);
    const newLine = tr.state.doc.lineAt(candidate.range.from);
    // The retained ancestor's own source must be exact in the primary
    // edit. Only the numbering owner's certified marker digits may
    // subsequently differ in the final source.
    const primaryFrom = source.mapPos(oldLine.from, -1);
    const primaryTo = source.mapPos(oldLine.to, -1);
    return primaryDoc.sliceString(primaryFrom, primaryTo) === oldLine.text &&
      mapOld(oldLine.from, -1, -1) === newLine.from &&
      mapOld(oldLine.to, -1) === newLine.to;
  });
}

/** Remove exactly one adjacent editable blank unit in the same root
 * transaction. Rendered object/divider neighbours retain selection-on-delete; editable
 * boundary owners retain an ordinary caret. Validate the final filtered
 * source partition, just as delete/duplicate do.
 */
export function planBoundaryBlankRemoval(
  state: EditorState, blank: SemanticBlockRange, block: SemanticBlockRange, direction: -1 | 1,
): Transaction | null {
  const roles = sourceBoundaryRoles(state);
  const original = roles?.raw;
  const selectTarget = isAtomicSourceBlockKind(block.kind) || isRenderedDivider(state, block.kind, block.from);
  // Retain the source caret only when this existing blank-removal
  // command is editing an already engaged divider, not selecting it.
  const retainDividerSource = !selectTarget && isDividerNode(block.kind);
  // Removing the last editable blank between compatible quote siblings
  // also releases their now-obsolete reserved separator. Reuse the
  // boundary merge proof rather than rebuilding two independent blocks.
  if (!selectTarget && roles && blank.kind === 'BlankLine' && !roles.structural.has(blank)) {
    const scope = sourceScopeAt(state, blank.from);
    const siblings = scope?.range === blank
      ? sourceBlockScopes(state)?.filter(candidate => candidate.parent === scope.parent).map(candidate => candidate.range)
      : undefined;
    const index = siblings?.indexOf(blank) ?? -1;
    const left = index > 0 ? siblings?.[index - 1] : undefined;
    const right = index >= 0 ? siblings?.[index + 1] : undefined;
    if (left && right && isQuoteNodeName(left.kind) && left.kind === right.kind &&
        block === (direction < 0 ? left : right) &&
        state.selection.main.empty &&
        (state.selection.main.head === blank.from || state.selection.main.head === (direction < 0 ? left.to : right.from))) {
      const plan = planStructuralBoundaryMerge(state, left, right, direction, blank);
      if (plan) return commitBoundaryMerge(state, left, right, plan);
      // An incompatible pair still permits the ordinary editable-blank
      // deletion below, preserving the independent owners.
    }
  }
  // An independently owned nested blank uses the same bounded
  // deletion plan as explicit whole-block deletion. Keep native caret
  // intent and never temporarily publish semantic mode.
  if (roles && !roles.raw.includes(blank)) {
    const blankScope = sourceScopeAt(state, blank.from);
    const target = sourceScopeAt(state, block.from);
    if (state.readOnly || blank.kind !== 'BlankLine' || !blankScope?.parent ||
        blankScope.range !== blank || target?.range !== block || target.parent !== blankScope.parent ||
        !(direction < 0 ? sourceUnitsAdjacent(state, block, blank) : sourceUnitsAdjacent(state, blank, block))) return null;
    const plan = planSelectedHierarchyEdit(state, 'delete', EditorSelection.single(blank.from, blank.to));
    const placement = plan?.placements.find(place => place.original === block);
    if (!plan || !placement || (selectTarget && intersectsSemanticFold(state, block.from, block.to))) return null;
    const selection = selectTarget ? EditorSelection.single(placement.from, placement.to)
      : EditorSelection.single(direction < 0 ? placement.to : placement.from);
    const tr = state.update({
      changes: plan.changes, selection,
      effects: [
        ...(plan.relocations.length ? [relocateImageUiState.of(plan.relocations)] : []),
        ...(selectTarget ? [setSemanticBlockMode.of(true),
          semanticSelectionTransition.of({ before: null, after: selection })] : []),
      ],
      annotations: [isolateHistory.of('full'), ...plan.annotations],
      userEvent: selectTarget ? 'delete.semanticBlock.boundary' : 'delete.boundary.blank', scrollIntoView: true,
    });
    if (!tr.docChanged || !tr.newDoc.eq(plan.changes.apply(state.doc)) ||
        !tr.newSelection.eq(selection) || inSemanticBlockMode(tr.state) !== selectTarget ||
        validImageUiRelocations(tr).length !== plan.relocations.length ||
        !matchesNativeFolds(tr.state, plan.expectedFolds)) return null;
    if (!selectTarget) return isSafeDeletionCaret(tr.state, selection.main.head, retainDividerSource) ? tr : null;
    const actual = selectedSemanticBlocks(tr.state);
    const finalScope = sourceScopeAt(tr.state, placement.from);
    // The bounded sequence already proved the ancestor and sibling
    // bytes. Require the final native selection to identify exactly
    // that surviving independent child, never a widened ancestor.
    return actual?.length === 1 && actual[0] === finalScope?.range &&
      actual[0]?.kind === block.kind && actual[0].from === placement.from &&
      actual[0].to === placement.to && finalScope?.parent ? tr : null;
  }
  if (state.readOnly || !roles || !original || blank.kind !== 'BlankLine' ||
      roles.structural.has(blank) || requiredTerminalEditableLine(state) === blank) return null;

  const blankIndex = original.indexOf(blank);
  if (blankIndex < 0) return null;
  const first = blankRunStart(original, blankIndex);
  const end = blankRunEnd(original, blankIndex);
  const left = original[first - 1];
  const right = original[end];
  const side = structuralSeparatorSide(left?.kind, right?.kind,
    right && state.sliceDoc(right.from, right.to));
  const protectedPair = !!left && !!right &&
    (!allowsTextBoundaryMerge(left.kind) || !allowsTextBoundaryMerge(right.kind));
  if (!selectTarget && side === null && !protectedPair) return null;
  // Use the existing exact logical-sequence reconstruction/readback
  // for protected pairs even when no hidden separator is declared.
  // If removing the blank would absorb a protected source owner, the
  // resulting sequence cannot match and the transaction is refused.
  const structural = side !== null || protectedPair || requiresStructuralSeparator(block.kind);
  const units = structural ? roles.editable : original;
  const index = units.indexOf(blank);
  if (index < 0 || units[index + direction] !== block ||
      intersectsSemanticFold(state, block.from, block.to)) return null;

  // Additional editable blanks remain removable even at EOF. The sole
  // writing destination beside an editable owner is governed by its
  // boundary merge policy; this ordinary blank path must not bypass it.
  if (!selectTarget && blank === units[units.length - 1] && block.kind !== 'BlankLine') return null;
  const expected = units.filter(unit => unit !== blank);
  let changes: ReturnType<EditorState['changes']>;
  let selection: EditorSelection;
  if (structural) {
    const plan = planLogicalBlockSequence(state, expected);
    if (!plan?.change || intersectsSemanticFold(state, plan.change.from, plan.change.to)) return null;
    const target = plan.placements[expected.indexOf(block)];
    if (!target) return null;
    changes = state.changes(plan.change);
    selection = selectTarget ? EditorSelection.single(target.from, target.to)
      : EditorSelection.single(direction < 0 ? target.to : target.from);
  } else {
    const from = direction < 0 ? block.to : blank.from;
    const to = direction < 0 ? blank.to : block.from;
    if (from >= to || !/^[ \t\n]+$/.test(state.sliceDoc(from, to)) ||
        intersectsSemanticFold(state, from, to)) return null;
    changes = state.changes({ from, to });
    selection = EditorSelection.single(changes.mapPos(block.from, 1), changes.mapPos(block.to, -1));
  }

  const terminal = planTerminalEditableLine(state, changes);
  if (!terminal) return null;
  const tr = state.update({
    changes: terminal.changes, selection,
    effects: selectTarget ? [setSemanticBlockMode.of(true), semanticSelectionTransition.of({ before: null, after: selection })] : [],
    annotations: isolateHistory.of('full'), userEvent: selectTarget ? 'delete.semanticBlock.boundary' : 'delete.boundary.blank', scrollIntoView: true,
  });
  // No normalizer may introduce additional changes in this particular edit.
  // Retain the ordinary path's explicit changed-document requirement.
  if ((!structural && !tr.docChanged) || !tr.newDoc.eq(terminal.preview.doc) ||
      !ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
      inSemanticBlockMode(tr.state) !== selectTarget || !tr.newSelection.eq(selection)) return null;
  const next = structural ? sourceBoundaryRoles(tr.state)?.editable : semanticBlocks(tr.state);
  if (terminal.addedTrailingLine) expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
  if (!next || !matchesBlockSequence(state, expected, tr.state, next)) return null;
  if (!selectTarget) return isSafeDeletionCaret(tr.state, tr.newSelection.main.head, retainDividerSource) ? tr : null;
  const actual = selectedSemanticBlocks(tr.state);
  return actual?.length === 1 && actual[0] === next[expected.indexOf(block)] ? tr : null;
}

/** Admit a policy-driven text join through the existing root transaction. */
export function planBoundaryMerge(state: EditorState, left: SemanticBlockRange,
  right: SemanticBlockRange, direction: -1 | 1 = -1): Transaction | null | undefined {
  const plan = planStructuralBoundaryMerge(state, left, right, direction);
  if (!plan) return plan;
  // The preceding paired heading/task suffix is not appended text.
  // Task Delete can begin at either the visible edge or physical end;
  // the join still lands at the exact visible content boundary.
  const head = state.selection.main.head;
  const taskBoundary = direction > 0 && taskCompletionBoundaryAt(state, plan.caret) === left.to;
  if (left !== right && (direction < 0 ? head !== right.from :
      head !== plan.caret && !(taskBoundary &&
        (head === left.to || taskCompletionBoundaryAt(state, head) === left.to)))) return null;
  return commitBoundaryMerge(state, left, right, plan);
}

function commitBoundaryMerge(state: EditorState, left: SemanticBlockRange, right: SemanticBlockRange,
  plan: NonNullable<ReturnType<typeof planStructuralBoundaryMerge>>): Transaction | null {
  if (inSemanticBlockMode(state) || state.selection.ranges.length !== 1 ||
      !state.selection.main.empty || intersectsSemanticFold(state, left.from, right.to)) return null;
  let folded = false;
  plan.changes.iterChangedRanges((from, to) => {
    if (intersectsSemanticFold(state, from, to)) folded = true;
  });
  if (folded) return null;
  const terminal = planTerminalEditableLine(state, plan.changes);
  if (!terminal) return null;
  // A consumed list item is an explicit removed occurrence, not a
  // moved marker inferred from a collapsed ChangeSet position. Reuse
  // the sequence numbering owner after the text merge's source proof.
  const numbered = left !== right && right.kind === 'ListItem'
    ? planConsumedItemNumbering(state, terminal.preview, terminal.changes, right)
    : null;
  if (left !== right && right.kind === 'ListItem' && !numbered) return null;
  const changes = numbered?.changes ?? terminal.changes;
  const caret = numbered ? numbered.numbering.mapPos(plan.caret) : plan.caret;
  const selection = EditorSelection.single(caret);
  const tr = state.update({
    changes, selection, annotations: [isolateHistory.of('full'),
      ...(numbered ? boundedSequenceNumberingAnnotations(state, changes) : [])],
    userEvent: 'delete.boundary.merge', scrollIntoView: true,
  });
  if (!tr.docChanged || !tr.newDoc.eq(changes.apply(state.doc)) ||
      !tr.newSelection.eq(selection) || inSemanticBlockMode(tr.state) ||
      !isSafeDeletionCaret(tr.state, caret)) return null;
  return tr;
}

/** Number only the surviving occurrences through the existing sequence
 * owner. The merge already proved provisional bytes and scope. Admit
 * its digit-only follow-up only if those exact owners survive, including
 * width changes, nested gaps and protected multiline syntax. */
function planConsumedItemNumbering(state: EditorState, provisional: EditorState,
  changes: ReturnType<EditorState['changes']>, removed: SemanticBlockRange) {
  const edits = planStructuralOrderedListNormalization(state, changes, provisional);
  if (!edits) return null;
  const numbering = provisional.changes(edits);
  if (numbering.empty) return { changes, numbering };

  const inverse = changes.invertedDesc;
  for (const edit of edits) {
    const from = inverse.mapPos(edit.from, 1), to = inverse.mapPos(edit.to, -1);
    const original = listItemAtMarker(state, from);
    const info = original && listItemLiteralNumber(state, original);
    // The existing sequence owner has already verified the provisional
    // ordered marker. Prove it also belonged to a retained original item.
    if (!info || original?.parent?.name !== 'OrderedList' ||
        info.marker.from !== from || from + info.digits.length !== to ||
        (from >= removed.from && from < removed.to) ||
        changes.mapPos(from, 1) !== edit.from || changes.mapPos(to, -1) !== edit.to ||
        state.sliceDoc(from, to) !== provisional.sliceDoc(edit.from, edit.to) ||
        intersectsSemanticFold(state, from, to)) return null;
  }

  const combined = changes.compose(numbering);
  const checked = state.update({ changes: combined, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100) ||
      !preservesProtectedTextJoins(provisional, checked, numbering)) return null;
  const before = sourceBoundaryRoles(provisional), after = sourceBoundaryRoles(checked);
  const scopes = sourceBlockScopes(provisional), nextScopes = sourceBlockScopes(checked);
  const gaps = nestedStructuralSeparators(provisional), nextGaps = nestedStructuralSeparators(checked);
  if (!before || !after || !scopes || !nextScopes || !gaps || !nextGaps) return null;
  const same = (unit: SemanticBlockRange, actual: SemanticBlockRange | undefined) =>
    !!actual && actual.kind === unit.kind &&
    actual.from === numbering.mapPos(unit.from, -1) &&
    actual.to === numbering.mapPos(unit.to, 1);
  if (before.raw.length !== after.raw.length || before.raw.some((unit, i) =>
      !same(unit, after.raw[i]) ||
      before.structural.has(unit) !== after.structural.has(after.raw[i]!) ||
      (before.terminal === unit) !== (after.terminal === after.raw[i]))) return null;
  if (scopes.length !== nextScopes.length || scopes.some((scope, i) =>
      !same(scope.range, nextScopes[i]!.range) ||
      (nextScopes[i]!.parent?.range.from ?? null) !==
        (scope.parent ? numbering.mapPos(scope.parent.range.from, -1) : null))) return null;
  if (gaps.size !== nextGaps.size || [...gaps.values()].some(unit =>
      !same(unit, nextGaps.get(numbering.mapPos(unit.from, -1))))) return null;

  for (const edit of edits) {
    const item = listItemAtMarker(checked, numbering.mapPos(edit.from, -1));
    const info = item && listItemLiteralNumber(checked, item);
    if (!info || item?.parent?.name !== 'OrderedList' || info.digits !== edit.insert) return null;
  }
  return { changes: combined, numbering };
}

/** Shared delete/duplicate occurrence planning. Root commands retain their
 * existing whole-document logical route; an independent nested selection
 * is bounded by proven adjacent siblings under the same actual parent.
 * Include surviving neighbours in the region so gap reconstruction sees
 * both sides of a changed boundary. A cross-parent batch needs composed
 * admission, not a guessed widened region. No selection or history writes. */
export function planSelectedBlockSequence(state: EditorState, operation: SemanticBlockOperation,
  selected: readonly SemanticBlockRange[]) {
  const roles = sourceBoundaryRoles(state);
  if (!roles || !selected.length) return null;
  const members = new Set(selected);
  const rootMembers = new Set(roles.selectable);
  let region: readonly SemanticBlockRange[] | undefined;
  if (!selected.every(unit => rootMembers.has(unit))) {
    const scopes = sourceBlockScopes(state);
    const first = sourceScopeAt(state, selected[0]!.from);
    if (!scopes || !first?.parent || first.range !== selected[0]) return null;
    const siblings = scopes.filter(scope => scope.parent === first.parent).map(scope => scope.range);
    const indices = siblings.flatMap((unit, i) => members.has(unit) ? [i] : []);
    if (indices.length !== members.size) return null;
    let start = indices[0]!, end = indices[indices.length - 1]! + 1;
    for (let i = start + 1; i < end; i++) {
      if (!sourceUnitsAdjacent(state, siblings[i - 1]!, siblings[i]!)) return null;
    }
    while (start > 0 && sourceUnitsAdjacent(state, siblings[start - 1]!, siblings[start]!)) start--;
    while (end < siblings.length && sourceUnitsAdjacent(state, siblings[end - 1]!, siblings[end]!)) end++;
    region = siblings.slice(start, end);
  }
  return planSelectedRegion(state, operation, region ?? roles.editable, members, region);
}

/** The same desired-occurrence construction serves root and bounded
 * regions. Neither grouping nor numbering is a new mutation owner. */
function planSelectedRegion(state: EditorState, operation: SemanticBlockOperation,
  units: readonly SemanticBlockRange[], members: ReadonlySet<SemanticBlockRange>,
  region?: readonly SemanticBlockRange[]) {
  const records = units.map(unit => ({ unit, selected: members.has(unit), copy: false }));
  const runs = contiguousMemberRuns(records, record => record.selected);
  const desired = [...records];
  if (operation === 'delete') {
    desired.splice(0, desired.length, ...records.filter(record => !record.selected));
  } else {
    for (const { start, end } of [...runs].reverse()) {
      const copies = records.slice(start, end).map(record => ({ ...record, copy: true }));
      desired.splice(end, 0, ...copies);
    }
  }
  const plan = planLogicalBlockSequence(state, desired.map(record => record.unit), region);
  return plan?.change ? { plan, desired, region } : null;
}

/** Resolve an actual native hierarchical selection into bounded sibling
 * regions. An unselected ancestor containing another selected child
 * is not eligible as a surviving neighbour of a different region.
 * Root groups are bounded to selected runs; table/root structural-gap
 * cases still need their existing specialized boundary admission.
 * The existing live command and native boundary blank removal share
 * this source planner; neither creates a second dispatch route. */
export function planSelectedHierarchyEdit(state: EditorState, operation: SemanticBlockOperation,
  selection = state.selection) {
  if (state.readOnly) return null;
  const live = inSemanticBlockMode(state) && selection.eq(state.selection);
  const selected = selectedSemanticBlocks(state, selection, 'hierarchical', live);
  const scopes = sourceBlockScopes(state);
  const roles = sourceBoundaryRoles(state);
  if (!selected?.length || !scopes || !roles) return null;
  const members = new Set(selected);
  const groups = new Map<typeof scopes[number]['parent'], typeof scopes[number][]>();
  for (const scope of scopes) {
    const siblings = groups.get(scope.parent);
    if (siblings) siblings.push(scope);
    else groups.set(scope.parent, [scope]);
  }
  const regions: NonNullable<ReturnType<typeof planSelectedRegion>>[] = [];
  let covered = 0;
  for (const [parent, siblings] of groups) {
    if (!siblings.some(scope => members.has(scope.range))) continue;
    const eligible = (unit: SemanticBlockRange) => members.has(unit) ||
      (parent !== null && !selected.some(member => unit.from <= member.from && unit.to >= member.to));
    for (let i = 0; i < siblings.length;) {
      if (!eligible(siblings[i]!.range)) { i++; continue; }
      const start = i++;
      while (i < siblings.length && eligible(siblings[i]!.range) &&
          sourceUnitsAdjacent(state, siblings[i - 1]!.range, siblings[i]!.range)) i++;
      const units = siblings.slice(start, i).map(scope => scope.range);
      const count = units.filter(unit => members.has(unit)).length;
      if (!count) continue;
      if (!parent && units.some(unit => {
        const index = roles.raw.indexOf(unit);
        if (index < 0 || roles.structural.has(unit)) return true;
        const left = roles.raw[index - 1], right = roles.raw[index + 1];
        // A potential separator capability is not evidence of an
        // actual structural boundary.
        // Refuse only real neighbouring gap requirements here; the
        // composed hierarchy still proves the entire final source.
        return !!(left && roles.structural.has(left)) || !!(right && roles.structural.has(right)) ||
          structuralSeparatorSide(left?.kind, unit.kind, state.sliceDoc(unit.from, unit.to)) !== null ||
          structuralSeparatorSide(unit.kind, right?.kind, right && state.sliceDoc(right.from, right.to)) !== null;
      })) return null;
      const planned = planSelectedRegion(state, operation, units, members, units);
      if (!planned) return null;
      regions.push(planned);
      covered += count;
    }
  }
  if (covered !== members.size) return null;
  regions.sort((a, b) => a.region![0]!.from - b.region![0]!.from);
  const sequences = regions.map(region => ({ siblings: region.region!, plan: region.plan }));
  const batch = planBoundedLogicalSequences(state, sequences);
  if (!batch) return null;
  const desired = regions.flatMap(region => region.desired);
  if (desired.length !== batch.placements.length) return null;
  const copies = batch.placements.filter((_, i) => desired[i]!.copy);
  // The same planner also serves ordinary boundary blank removal.
  // Only admitted live semantic intent may relocate native folds.
  if (!live) {
    let folded = false;
    batch.changes.iterChangedRanges((from, to) => {
      if (intersectsSemanticFold(state, from, to)) folded = true;
    });
    if (folded) return null;
  }
  // Reuse the root landing/terminal owner against the already-numbered
  // source. Its only additional source change may be the reserved
  // writing line, never an independently selected occurrence.
  const landing = operation === 'delete' ?
    planSemanticDeletionLanding(state, batch.changes, batch.changes.mapPos(selection.main.from, -1)) : null;
  const terminal = operation === 'duplicate' ? planTerminalEditableLine(state, batch.changes) : null;
  if (operation === 'delete' ? !landing : !terminal) return null;
  const changes = landing?.changes ?? terminal!.changes;
  const preview = terminal?.preview ?? state.update({ changes, filter: false }).state;
  if (!ensureSyntaxTree(preview, preview.doc.length, 100)) return null;
  const nextRoles = sourceBoundaryRoles(preview);
  if (!nextRoles) return null;
  const expectedFolds = sequenceFoldRanges(state, preview, batch.originals,
    batch.placements.map((place, i) => ({ ...place, copy: desired[i]!.copy })),
    changes, operation, selection);
  if (!expectedFolds) return null;
  const ranges: SelectionRange[] = [];
  let mainIndex = 0;
  if (operation === 'duplicate') {
    // Recover copy groups by the original native range, then join only
    // exact proven physical adjacency in the final source. Preserve
    // the old direction and main range; never add a surviving original.
    const scopes = sourceBlockScopes(preview);
    if (!scopes || !copies.length) return null;
    const copyUnits = copies.map(place => scopes.find(scope =>
      scope.range.from === place.from && scope.range.to === place.to &&
      scope.range.kind === place.original.kind)?.range);
    if (copyUnits.some(unit => !unit)) return null;
    const ownerOf = (i: number) => selection.ranges.findIndex(range =>
      copies[i]!.original.from >= range.from && copies[i]!.original.to <= range.to);
    let mainFound = false;
    for (let i = 0; i < copies.length;) {
      const start = i++, owner = ownerOf(start);
      if (owner < 0) return null;
      while (i < copies.length && ownerOf(i) === owner &&
          sourceUnitsAdjacent(preview, copyUnits[i - 1]!, copyUnits[i]!)) i++;
      const from = copies[start]!.from, to = copies[i - 1]!.to;
      const old = selection.ranges[owner]!;
      // When copies of a single original range become disjoint, the
      // run nearest its moving head retains main ownership.
      if (owner === selection.mainIndex && (!mainFound || old.anchor <= old.head)) {
        mainIndex = ranges.length;
        mainFound = true;
      }
      ranges.push(old.anchor > old.head ? EditorSelection.range(to, from) : EditorSelection.range(from, to));
    }
    if (!mainFound) return null;
  }
  const nextSelection = operation === 'delete' ? EditorSelection.single(landing!.caret)
    : EditorSelection.create(ranges, mainIndex);
  // Native folding can react to the explicitly supplied selection.
  // Derive effects from the same one-transaction changes/selection
  // baseline as the final producer, not a mapped old-selection
  // preview followed by a separate selection-only transaction.
  const baseline = foldedRanges(state).size || expectedFolds.length
    ? state.update({ changes, selection: nextSelection, filter: false }).state : preview;
  if (!live && !matchesNativeFolds(baseline, expectedFolds)) return null;
  const foldEffects = nativeFoldEffects(baseline, expectedFolds);
  const checked = foldEffects.length
    ? state.update({ changes, selection: nextSelection, effects: foldEffects, filter: false }).state
    : baseline;
  if (!matchesNativeFolds(checked, expectedFolds)) return null;
  if (operation === 'duplicate') {
    const actual = selectedSemanticBlocks(checked, nextSelection);
    if (!actual || actual.length !== copies.length || actual.some((unit, i) =>
      unit.from !== copies[i]!.from || unit.to !== copies[i]!.to || unit.kind !== copies[i]!.original.kind)) return null;
  } else if (!isSafeDeletionCaret(checked, nextSelection.main.head)) return null;

  // Preserve occurrence-local media UI for surviving rewritten spans.
  // A copy deliberately gets default state. Map through the exact
  // admitted numbering before publishing effects, not after dispatch.
  const relocations: ImageUiRelocation[] = [];
  batch.rawPlacements.forEach((place, i) => {
    if (desired[i]!.copy) return;
    let replaced = false;
    batch.rawChanges.iterChangedRanges((from, to) => {
      if (from < place.original.to && to > place.original.from) replaced = true;
    });
    if (!replaced) return;
    for (const entry of captureImageUiRelocations(state, place.original, place.from)) {
      relocations.push({ ...entry, after: {
        from: batch.numbering.mapPos(entry.after.from, 1),
        to: batch.numbering.mapPos(entry.after.to, -1),
      } });
    }
  });
  return { ...batch, changes, copies, selection: nextSelection, relocations, expectedFolds, foldEffects,
    annotations: boundedSequenceNumberingAnnotations(state, changes) };
}

/** The existing command lane dispatches the exact bounded hierarchy
 * proposal as one native history event. */
export function planSelectedHierarchyTransaction(state: EditorState, operation: SemanticBlockOperation): Transaction | null {
  if (!inSemanticBlockMode(state) || state.readOnly) return null;
  const plan = planSelectedHierarchyEdit(state, operation);
  if (!plan) return null;
  const selecting = operation === 'duplicate';
  const tr = state.update({
    changes: plan.changes, selection: plan.selection,
    effects: [setSemanticBlockMode.of(selecting), ...plan.foldEffects,
      ...(plan.relocations.length ? [relocateImageUiState.of(plan.relocations)] : [])],
    annotations: [isolateHistory.of('full'), ...plan.annotations],
    userEvent: selecting ? 'input.semanticBlock.duplicate' : 'delete.semanticBlock',
    scrollIntoView: true,
  });
  if (!tr.docChanged || !tr.newDoc.eq(plan.changes.apply(state.doc)) ||
      !tr.newSelection.eq(plan.selection) || !ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
      inSemanticBlockMode(tr.state) !== selecting ||
      !matchesNativeFolds(tr.state, plan.expectedFolds) ||
      validImageUiRelocations(tr).length !== plan.relocations.length) return null;
  if (plan.expectedFolds.length) {
    const proven = sequenceFoldRanges(state, tr.state, plan.originals,
      plan.placements.map(place => ({ ...place, copy: plan.copies.includes(place) })),
      tr.changes, operation, state.selection);
    if (!proven || !matchesNativeFolds(tr.state, proven)) return null;
  }
  if (!selecting) return isSafeDeletionCaret(tr.state, tr.newSelection.main.head) ? tr : null;
  const actual = selectedSemanticBlocks(tr.state, tr.newSelection, 'hierarchical');
  return actual?.length === plan.copies.length && actual.every((unit, i) =>
    unit.from === plan.copies[i]!.from && unit.to === plan.copies[i]!.to &&
    unit.kind === plan.copies[i]!.original.kind) ? tr : null;
}

/** A selected replacement may remove only complete proven folds.
 * Every other native fold must retain its actual opening owner, exact
 * source bytes, mapped extent, eligibility and collapsed presentation.
 * No equal-text search, implicit unfold or restoration by a second
 * history owner. This is final admission, not source edit planning.
 */
export function preservesFoldsAfterReplacement(tr: Transaction, selection: EditorSelection,
  projection: SelectionProjection = 'root'): boolean {
  if (!selectedSemanticBlocks(tr.startState, selection, projection, true)) return false;
  return provesFinalFoldOccurrences(tr, selection);
}

/** Non-replacement producers retain every existing fold, including
 * a fold within the selected source. Selection is not deletion intent.
 * Share the exact occurrence proof with replacement; no second fold
 * state or edit planner. */
export function preservesRetainedFolds(tr: Transaction): boolean {
  return provesFinalFoldOccurrences(tr);
}

function provesFinalFoldOccurrences(tr: Transaction, replaced?: EditorSelection): boolean {
  const old = tr.startState, next = tr.state;
  if (!tr.docChanged || !ensureSyntaxTree(next, next.doc.length, 100)) return false;
  const expected: { from: number; to: number }[] = [];
  let valid = true;
  foldedRanges(old).between(0, old.doc.length, (from, to) => {
    if (!valid) return;
    const members = semanticFoldMembers(old, { from, to });
    if (!members) { valid = false; return; }
    const start = members[0]!.from, end = members[members.length - 1]!.to;
    if (replaced?.ranges.some(range => range.from <= start && range.to >= end)) {
      // Selection ownership alone is not evidence that replacement
      // actually consumed the original occurrence.
      let consumed = false;
      tr.changes.iterChangedRanges((a, b) => {
        if (a <= start && b >= end) consumed = true;
      });
      if (!consumed) valid = false;
      return;
    }
    // Mapping is sufficient only for an untouched occurrence. A
    // broad sequence rewrite spanning an unselected fold still needs
    // an occurrence relocation proof; do not accept coincidental bytes.
    let touched = false;
    tr.changes.iterChangedRanges((a, b) => {
      if (a === b ? a > start && a < end : a < end && b > start) touched = true;
    });
    if (touched) { valid = false; return; }
    const mapped = { from: tr.changes.mapPos(from, 1), to: tr.changes.mapPos(to, -1) };
    const actual = semanticFoldMembers(next, mapped);
    if (!actual || actual.length !== members.length || actual.some((unit, i) => {
      const before = members[i]!;
      return unit.from !== tr.changes.mapPos(before.from, 1) ||
        unit.to !== tr.changes.mapPos(before.to, before.from === before.to ? 1 : -1) ||
        unit.kind !== before.kind ||
        next.sliceDoc(unit.from, unit.to) !== old.sliceDoc(before.from, before.to);
    })) { valid = false; return; }
    expected.push(mapped);
  });
  if (!valid) return false;
  return matchesNativeFolds(next, expected.sort(compareFoldRanges));
}

function compareFoldRanges(a: FoldRange, b: FoldRange): number {
  return a.from - b.from || a.to - b.to;
}

function nativeFoldRanges(state: EditorState): FoldRange[] {
  const result: FoldRange[] = [];
  foldedRanges(state).between(0, state.doc.length, (from, to) => { result.push({ from, to }); });
  return result.sort(compareFoldRanges);
}

function matchesNativeFolds(state: EditorState, expected: readonly FoldRange[]): boolean {
  const actual = nativeFoldRanges(state);
  return expected.length === actual.length && expected.every((fold, i) =>
    compareFoldRanges(fold, actual[i]!) === 0);
}

/** Derive native fold destinations from already admitted occurrence
 * placements, including folds inside a copied containing subtree.
 * The same proof serves root and bounded sequences. No equal-text
 * search or new presentation state: exact offsets, bytes, sibling
 * membership and native eligibility must all agree. Numbering that
 * changes a fold's relative extent or literal source is refused.
 */
function sequenceFoldRanges(state: EditorState, next: EditorState,
  originals: readonly SemanticBlockRange[],
  placements: readonly { original: SemanticBlockRange; from: number; to: number; copy: boolean }[],
  changes: ChangeDesc, operation: SemanticBlockOperation, selection: EditorSelection): FoldRange[] | null {
  const expected: FoldRange[] = [];
  for (const fold of nativeFoldRanges(state)) {
    const members = semanticFoldMembers(state, fold);
    if (!members) return null;
    const first = members[0]!, last = members[members.length - 1]!;
    const selected = selection.ranges.some(range => range.from <= first.from && range.to >= last.to);
    const ownerOf = (unit: SemanticBlockRange) => originals.find(original =>
      original.from <= unit.from && unit.to <= original.to);
    const owners = members.map(ownerOf);
    const prove = (shift: number) => {
      const mapped = { from: fold.from + shift, to: fold.to + shift };
      const actual = semanticFoldMembers(next, mapped);
      if (!actual || actual.length !== members.length ||
          actual.some((unit, i) => unit.kind !== members[i]!.kind ||
            unit.from !== members[i]!.from + shift || unit.to !== members[i]!.to + shift) ||
          next.sliceDoc(first.from + shift, last.to + shift) !== state.sliceDoc(first.from, last.to)) return false;
      expected.push(mapped);
      return true;
    };
    if (owners.every(owner => !owner)) {
      // Unaffected occurrences may move only through the actual source
      // changes. Do not infer relocation for a partially rewritten fold.
      let touched = false;
      changes.iterChangedRanges((from, to) => {
        if (from === to ? first.from < from && from < last.to :
            from < last.to && to > first.from) touched = true;
      });
      const shift = changes.mapPos(first.from, 1) - first.from;
      if (selected || touched || changes.mapPos(last.to, -1) !== last.to + shift || !prove(shift)) return null;
      continue;
    }
    if (owners.some(owner => !owner)) return null;
    const starts = placements.filter(place => place.original === owners[0]);
    const wanted = selected ? (operation === 'duplicate' ? 2 : 0) : 1;
    if (starts.length !== wanted || starts.filter(place => place.copy).length !==
        Number(selected && operation === 'duplicate')) return null;
    if (!wanted) {
      // Every containing occurrence must have been removed, not just
      // the opening owner. The sequence proof already admits the source.
      if (owners.some(owner => placements.some(place => place.original === owner))) return null;
      continue;
    }
    for (const start of starts) {
      const shift = start.from - start.original.from;
      if (members.some((unit, i) => !placements.some(place => place.original === owners[i] &&
          place.copy === start.copy && place.from - place.original.from === shift &&
          place.from <= unit.from + shift && unit.to + shift <= place.to)) || !prove(shift)) return null;
    }
  }
  expected.sort(compareFoldRanges);
  return expected.some((fold, i) => i > 0 && compareFoldRanges(fold, expected[i - 1]!) === 0) ? null : expected;
}

/** Reuse native fold effects for the exact proven final occurrences. */
function nativeFoldEffects(state: EditorState, expected: readonly FoldRange[]): ReturnType<typeof foldEffect.of>[] {
  const native = nativeFoldRanges(state);
  return [
    ...native.filter(range => !expected.some(fold => compareFoldRanges(range, fold) === 0)).map(range => unfoldEffect.of(range)),
    ...expected.filter(fold => !native.some(range => compareFoldRanges(range, fold) === 0)).map(fold => foldEffect.of(fold)),
  ];
}

/** Shared root logical sequence transaction. Table boundaries retain
 * their established route. Whole-fold operations use the same occurrence
 * reconstruction, terminal caret and numbering admission. Only a live
 * semantic selection can request this source transaction.
 * Undefined retains ordinary non-table policy; null refuses the edit.
 */
export function planRootSequenceOperation(state: EditorState, operation: SemanticBlockOperation): Transaction | null | undefined {
  if (state.readOnly || !inSemanticBlockMode(state)) return null;
  const sourceSelection = state.selection;
  const wholeFolds = selectionTouchesFold(state);
  const roles = sourceBoundaryRoles(state);
  if (!roles) return wholeFolds ? null : undefined;
  if (!wholeFolds && !roles.raw.some(unit => requiresStructuralSeparator(unit.kind))) return undefined;
  const selected = selectedSemanticBlocks(state, sourceSelection, 'root', wholeFolds);
  if (!selected?.length) return null;
  const planned = planSelectedBlockSequence(state, operation, selected);
  if (!planned) return null;
  const { plan, desired } = planned;
  const change = plan.change!;
  const touchesBoundary = roles.raw.some(unit =>
    (requiresStructuralSeparator(unit.kind) || roles.structural.has(unit)) && unit.from <= change.to && unit.to >= change.from);
  if (!touchesBoundary && !wholeFolds) return undefined;
  // Ordinary callers still protect any intersected fold. The
  // whole-fold lane proves every final removed/surviving occurrence
  // below, using this same source plan and filtered transaction.
  if (!wholeFolds && intersectsSemanticFold(state, change.from, change.to)) return null;

  // Rewritten source spans may contain unchanged occurrences as well as
  // removed or duplicated ones. Relocate each surviving original exactly once; a copy
  // starts with default transient UI, as with existing duplication.
  const relocations: ImageUiRelocation[] = [];
  desired.forEach((record, index) => {
    const unit = record.unit;
    if (!record.copy && unit.from < change.to && unit.to > change.from) {
      relocations.push(...captureImageUiRelocations(state, unit, plan.placements[index]!.from));
    }
  });

  const selecting = operation === 'duplicate';
  const intendedIndices: number[] = [];
  const ranges: ReturnType<typeof EditorSelection.range>[] = [];
  let mainIndex = 0;
  const oldMain = sourceSelection.main;
  const isIntended = (record: typeof desired[number]) => selecting && record.selected && record.copy;
  for (const { start, end } of contiguousMemberRuns(desired, isIntended)) {
    for (let i = start; i < end; i++) intendedIndices.push(i);
    const from = plan.placements[start]!.from;
    const to = plan.placements[end - 1]!.to;
    const original = desired[start]!.unit;
    const oldRange = sourceSelection.ranges.find(range => original.from >= range.from && original.to <= range.to);
    if (desired.slice(start, end).some(record => record.unit.from >= oldMain.from && record.unit.to <= oldMain.to)) mainIndex = ranges.length;
    ranges.push(oldRange && oldRange.head < oldRange.anchor ? EditorSelection.range(to, from) : EditorSelection.range(from, to));
  }
  if (selecting && !ranges.length) return null;
  const deletionLanding = operation === 'delete'
    ? planSemanticDeletionLanding(state, state.changes(change), Math.min(change.from, plan.expected.length))
    : undefined;
  if (deletionLanding === null) return null;
  const terminal = selecting ? planTerminalEditableLine(state, state.changes(change)) : undefined;
  if (terminal === null) return null;
  const selection = selecting
    ? EditorSelection.create(ranges, mainIndex)
    : EditorSelection.single(deletionLanding?.caret ?? Math.min(change.from, plan.expected.length));
  const expected = desired.map(record => record.unit);
  if (deletionLanding?.addedTrailingLine || terminal?.addedTrailingLine) {
    expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
  }
  const finalChanges = deletionLanding?.changes ?? terminal?.changes ?? state.changes(change);
  if (!finalChanges.newLength && expected.length === 1 && expected[0]!.kind === 'BlankLine') expected.pop();
  // Prove source placement on the existing disposable terminal preview.
  // Derive native effects with the final selection, as in bounded
  // sequences. The filtered transaction must prove the same coverage
  // after any normalization or selection adjustment.
  let foldEffects: ReturnType<typeof foldEffect.of>[] = [];
  if (wholeFolds && selecting) {
    const preview = terminal!.preview;
    const units = sourceBoundaryRoles(preview)?.editable;
    if (!units || !matchesBlockSequence(state, expected, preview, units)) return null;
    const folds = sequenceFoldRanges(state, preview, roles.editable, desired.map((record, i) => ({
      original: record.unit, from: units[i]!.from, to: units[i]!.to, copy: record.copy,
    })), finalChanges, operation, sourceSelection);
    if (!folds) return null;
    const baseline = state.update({ changes: finalChanges, selection, filter: false }).state;
    foldEffects = nativeFoldEffects(baseline, folds);
    const checked = foldEffects.length ? state.update({
      changes: finalChanges, selection, effects: foldEffects, filter: false,
    }).state : baseline;
    if (!matchesNativeFolds(checked, folds)) return null;
  }
  const tr = state.update({
    changes: finalChanges, selection,
    effects: [setSemanticBlockMode.of(selecting), ...foldEffects,
      ...(relocations.length ? [relocateImageUiState.of(relocations)] : [])],
    annotations: isolateHistory.of('full'),
    userEvent: operation === 'delete' ? 'delete.semanticBlock' : 'input.semanticBlock.duplicate',
    scrollIntoView: true,
  });
  if (!tr.docChanged || !ensureSyntaxTree(tr.state, tr.newDoc.length, 100)) return null;
  if (relocations.length && validImageUiRelocations(tr).length !== relocations.length) return null;
  const next = sourceBoundaryRoles(tr.state);
  if (!next) return null;
  if (deletionLanding && (!tr.newSelection.main.empty || inSemanticBlockMode(tr.state) ||
      !isSafeDeletionCaret(tr.state, tr.newSelection.main.head))) return null;
  if (!matchesBlockSequence(state, expected, tr.state, next.editable)) return null;
  if (wholeFolds) {
    if (!tr.newSelection.eq(selection)) return null;
    if (selecting) {
      const folds = sequenceFoldRanges(state, tr.state, roles.editable, desired.map((record, i) => ({
        original: record.unit, from: next.editable[i]!.from, to: next.editable[i]!.to, copy: record.copy,
      })), tr.changes, operation, sourceSelection);
      if (!folds || !matchesNativeFolds(tr.state, folds)) return null;
    } else if (!preservesFoldsAfterReplacement(tr, sourceSelection)) return null;
  }
  if (selecting) {
    const actual = selectedSemanticBlocks(tr.state, tr.newSelection, 'root', wholeFolds);
    if (!inSemanticBlockMode(tr.state) || !actual || actual.length !== intendedIndices.length ||
        actual.some((unit, index) => unit !== next.editable[intendedIndices[index]!])) return null;
  }
  return tr;
}

/**
 * Build one ordinary, filtered root transaction. No replacement document,
 * separate undo stack, clipboard writer, or bypass of the host's admission
 * callback. Keep outside separators intact rather than joining neighbors.
 *
 * Duplicate prefers one physical-line boundary, with a validated
 * blank separator fallback for structures that need it. The shared normalization filters still
 * own list numbering and embed boundary rules. Reject if the copied
 * structure cannot be resolved into the same sequence of block kinds.
 */
export function planSemanticBlockOperation(
  state: EditorState, operation: SemanticBlockOperation,
): Transaction | null {
  if (state.readOnly || !inSemanticBlockMode(state)) return null;
  const selected = selectedSemanticBlocks(state);
  if (!selected?.length) return null;
  const roots = sourceBoundaryRoles(state)?.selectable;
  if (!roots) return null;
  // The admitted nested route must never fall through to a root-only
  // planner, even when a refused nested proposal includes root members.
  const foldedSelection = selectionTouchesFold(state);
  let candidate: Transaction | null;
  if (selected.some(unit => !roots.includes(unit))) {
    // Bounded transactions now independently prove all native fold
    // destinations. Never fall through to root-only reconstruction.
    return planSelectedHierarchyTransaction(state, operation);
  } else {
    const logical = planRootSequenceOperation(state, operation);
    candidate = logical !== undefined ? logical :
      planDeleteOrDuplicate(state, operation, false) ??
        (operation === 'duplicate' ? planDeleteOrDuplicate(state, operation, true) : null);
  }
  // A nonfolded selection must not silently change the eligibility or
  // presentation of a different folded occurrence. Whole-root fold
  // commands already prove their exact copy/removal in the planner.
  if (candidate && !foldedSelection &&
      (foldedRanges(state).size || foldedRanges(candidate.state).size) &&
      !preservesFoldsAfterReplacement(candidate, state.selection, 'hierarchical')) return null;
  return candidate;
}

function planDeleteOrDuplicate(state: EditorState, operation: 'delete' | 'duplicate', structuralGap: boolean): Transaction | null {
  const selected = selectedSemanticBlocks(state);
  if (!selected?.length) return null;
  const { ranges, main } = state.selection;
  const { from } = main;
  const original = semanticBlocks(state);
  if (!original) return null;
  const members = new Set(selected);
  const planned: {
    range: SelectionRange;
    units: readonly SemanticBlockRange[];
    change: { from: number; to: number; insert: string };
    copyOffset: number;
    extraGap: boolean;
  }[] = [];
  for (const range of ranges) {
    const first = blockIndexAt(original, range.from), last = blockIndexAt(original, range.to);
    if (first < 0 || last < first || original[first]!.from !== range.from ||
        original[last]!.to !== range.to) return null;
    const units = original.slice(first, last + 1);
    if (units.some(unit => !members.has(unit))) return null;
    const desired = operation === 'delete' ? [] : [...units, ...units];
    const plan = planLogicalBlockSequence(state, desired, units);
    if (!plan?.change) return null;
    if (operation === 'delete') {
      planned.push({ range, units, change: plan.change, copyOffset: 0, extraGap: false });
      continue;
    }
    const firstCopy = plan.placements[units.length];
    const lastCopy = plan.placements[plan.placements.length - 1];
    // This route is a local insertion only. Changes to a surrounding
    // structural boundary are owned by the existing structural route.
    if (!firstCopy || !lastCopy || plan.change.from !== range.to || plan.change.to !== range.to ||
        firstCopy.from !== range.to + 1 || lastCopy.to !== range.to + plan.change.insert.length ||
        lastCopy.to - firstCopy.from !== range.to - range.from) return null;
    // Retain the existing proof-gated alternate boundary for an
    // imported construct whose copy cannot parse independently with
    // one newline. It adjusts only the planner's new insertion.
    const extraGap = structuralGap && units[0]?.kind !== 'BlankLine' &&
      units[units.length - 1]?.kind !== 'BlankLine' &&
      units.some(unit => unit.kind !== 'Paragraph' && unit.kind !== 'BlankLine');
    planned.push({ range, units, change: { ...plan.change,
      insert: extraGap ? '\n' + plan.change.insert : plan.change.insert },
      copyOffset: firstCopy.from - range.to + Number(extraGap), extraGap });
  }
  const changes = state.changes(planned.map(plan => plan.change));
  const deletionLanding = operation === 'delete'
    ? planSemanticDeletionLanding(state, changes, changes.mapPos(from, -1))
    : undefined;
  if (deletionLanding === null) return null;
  const terminal = operation === 'duplicate' ? planTerminalEditableLine(state, changes) : undefined;
  if (terminal === null) return null;
  const selection = operation === 'delete'
    ? EditorSelection.single(deletionLanding!.caret)
    : EditorSelection.create(planned.map(({ range, copyOffset }) => {
        const start = changes.mapPos(range.to, -1) + copyOffset;
        const end = changes.mapPos(range.to, 1);
        return range.anchor <= range.head ? EditorSelection.range(start, end) : EditorSelection.range(end, start);
      }), state.selection.mainIndex);
  // Validate the whole sequence, including the two neighboring units.
  // In particular an unclosed fence or a lazy continuation must not
  // absorb a duplicated block or change a neighbor's ownership.
  const copiesAtEnd = new Map(planned.map(plan => [plan.units[plan.units.length - 1]!, plan]));
  const expected: typeof original[number][] = [];
  const copiedIndices: number[] = [];
  for (const block of original) {
    const member = members.has(block);
    if (operation !== 'delete' || !member) expected.push(block);
    if (operation === 'duplicate') {
      const plan = copiesAtEnd.get(block);
      if (plan) {
        // The proof-gated extra delimiter is not a copied member.
        if (plan.extraGap) expected.push({ from: block.to, to: block.to, kind: 'BlankLine' });
        for (const unit of plan.units) {
          copiedIndices.push(expected.length);
          expected.push(unit);
        }
      }
    }
  }
  if (deletionLanding?.addedTrailingLine || terminal?.addedTrailingLine) {
    expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
  }
  const finalChanges = deletionLanding?.changes ?? terminal?.changes ?? changes;
  // The entirely empty document's implicit line is not source.
  if (!finalChanges.newLength && operation === 'delete' && expected.length === 1 &&
      expected[0]!.kind === 'BlankLine' && expected[0]!.from === expected[0]!.to) expected.pop();
  const tr = state.update({
    changes: finalChanges, selection,
    // Keep the newly created copies selected, including disjoint runs.
    effects: setSemanticBlockMode.of(operation === 'duplicate'),
    annotations: isolateHistory.of('full'),
    userEvent: operation === 'delete' ? 'delete.semanticBlock' : 'input.semanticBlock.duplicate',
    scrollIntoView: true,
  });
  if (!tr.docChanged || !ensureSyntaxTree(tr.state, tr.newDoc.length, 50)) return null;
  const next = semanticBlocks(tr.state);
  if (!next) return null;

  if (deletionLanding && (!tr.newSelection.main.empty || inSemanticBlockMode(tr.state) ||
      !isSafeDeletionCaret(tr.state, tr.newSelection.main.head))) return null;
  if (!matchesBlockSequence(state, expected, tr.state, next)) return null;
  if (operation === 'duplicate') {
    const copies = selectedSemanticBlocks(tr.state);
    if (!inSemanticBlockMode(tr.state) || !copies ||
        copies.length !== copiedIndices.length ||
        copies.some((unit, index) => unit !== next[copiedIndices[index]!])) return null;
  }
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
