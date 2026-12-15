import { completionStatus } from '@codemirror/autocomplete';
import { foldedRanges, forceParsing, syntaxTree } from '@codemirror/language';
import { resolveFencedCodeTextRange } from '../fencedCode/fencedCodeInfoRange';
import { EditorSelection, EditorState, Prec, type Extension } from '@codemirror/state';
import { EditorView, keymap, type Command, type KeyBinding } from '@codemirror/view';
import { hasOpenOverlay } from '../../../../../components/overlay/hooks/useEscape';
import { embedObjectSelectionField } from '../embed/embedObjectSelection';
import { embedInsertionSelection } from '../embed/embedSelectionIntent';
import { tableDeletionSelectionField } from '../table/tableDeletionSelection';
import {
  allSemanticSelection, applySemanticSelection, dismissMediaSourceEditing, enterSemanticBlockMode,
  inSemanticBlockMode, leaveSemanticBlockMode, nextSemanticSelection, semanticBlockMode, setSemanticBlockMode,
} from './semanticBlockMode';
import { planBoundaryBlankRemoval, planBoundaryMerge, planSemanticBlockOperation, preservesRetainedFolds, preservesUnselectedBlocks, runSemanticBlockOperation } from './semanticBlockOperations';
import { semanticBlockPaint } from './semanticBlockPaint';
import { semanticBlockHistory, semanticSelectionTransition } from './semanticBlockHistory';
import { selectionAfterOwnedBlockMutation } from './ownedBlockMutation';
import { unclaimedMutationPolicy } from './semanticSelectionLifecycle';
import { pastedBlockSelection } from './semanticPasteSelection';
import { pasteTableBoundaryAdmission } from '../paste/pasteTableBoundaries';
import { pasteTerminalLineAdmission } from '../paste/pasteTerminalLineAdmission';
import { nativeTerminalLineAdmission } from '../blockOwnership/nativeTerminalLineAdmission';
import { isolateHistory, selectCharLeft, selectCharRight, selectLineUp, selectLineDown } from '@codemirror/commands';
import { semanticBlockMouseSelection } from './semanticBlockMouseSelection';
import { semanticFocusOwnership } from './semanticFocusOwnership';
import { rootCaretAdmission } from './rootCaretAdmission';
import { reconcileSemanticSelection, semanticReconciliationFocus, selectionAfterIncomingNormalization } from './semanticSelectionReconciliation';
import { externalSync } from '../externalMarkdownSync';
import { semanticBlockSpan, semanticBlocks, logicalSemanticBlocks, selectedSemanticBlocks, selectionForAtomicSources, selectionForBlocks, atomicBlockOwnsSource, foldsTouching, selectionTouchesFold, intersectsSemanticFold, type SemanticBlockRange } from './semanticBlockRanges';
import { concealedMediaSources } from '../blockRangeSelection';
import { tableAtCaret } from '../table/tableRootSelectionSnap';
import { newMarkdownTableSource } from '../table-engine/tableSelectionHistory';
import { tableSelectionTransition } from '../table-engine/tableSelectionIntent';
import { tableCellEditor } from '../table-engine/tableCellEditor';
import { adjacentNonStructuralLineEdge, allowsTextBoundaryMerge, isAtomicSourceBlockKind, isReplacementBlockKind, isStructuralSeparatorAt, nestedStructuralSeparatorAt, sourceScopeAt, structuralSeparatorSide, blankRunStart, blankRunEnd } from '../blockOwnership/sourceBlockPartition';
import { planEditableLineAtStructuralBoundary } from '../blockOwnership/blockInsertionBoundaries';
import { pairedHeadingBoundaryAt } from '../blockOwnership/sourceLineBoundaries';
import { isRenderedDivider } from '../hr/horizontalRuleDecoration';
import { isDividerNode } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { isQuoteNodeName, quotePrefixOf } from '@core/vault/ingest/grammar/quoteNodes';

/** Only a selectable root's content may enter/operate this mode. A
 * completion, overlay, embed object, table-arm or nested cell retains
 * its own input and Escape semantics. */
function ownsRootInput(view: EditorView): boolean {
  return view.state.field(semanticBlockMode, false) !== undefined && !view.composing &&
    view.dom.ownerDocument.activeElement === view.contentDOM &&
    completionStatus(view.state) === null && !hasOpenOverlay() &&
    view.state.field(embedObjectSelectionField, false) == null &&
    view.state.field(tableDeletionSelectionField, false) == null;
}

const escape: Command = view => {
  if (!ownsRootInput(view)) return false;
  if (!inSemanticBlockMode(view.state)) return dismissMediaSourceEditing(view) || enterSemanticBlockMode(view);
  // Escape dismisses selection, not resumes editing. CM6 retains a
  // safe internal position, but no visible caret or active text focus.
  const dismissed = leaveSemanticBlockMode(view);
  if (dismissed && !inSemanticBlockMode(view.state) && view.hasFocus) view.contentDOM.blur();
  return dismissed;
};

function whenActive(command: Command): Command {
  return view => ownsRootInput(view) && inSemanticBlockMode(view.state) && command(view);
}

function move(direction: -1 | 1, extend: boolean): Command {
  return whenActive(view => {
    // Up/down always traverse canonical blocks, regardless of kind.
    applySemanticSelection(view, nextSemanticSelection(view.state, direction, extend), 'reveal');
    // At a boundary/fold, stay in mode instead of falling through to
    // ordinary arrow movement and silently losing the selected unit.
    return true;
  });
}

/** Enter at a real editable edge, never a caret on a replaced block.
 * A selected table hands off to its existing first-cell command.
 * With only atomic media and no editable position, retain a native
 * range rather than exposing hidden Markdown implicitly.
 */
function enterText(view: Parameters<Command>[0]): boolean {
  const main = view.state.selection.main;
  const selected = selectedSemanticBlocks(view.state);
  const selectedDivider = selected?.length === 1 && isDividerNode(selected[0]!.kind);
  if (!view.state.readOnly && selected?.length && (selectedDivider || selected.every(unit => unit.kind === 'Embed' || unit.kind === 'Image'))) {
    // Root insertion has a separate physical-boundary contract. Do not
    // create an unproved writing line inside an independently selected
    // nested atom; normal semantic exit is the safe existing owner.
    if (selected.some(unit => sourceScopeAt(view.state, unit.from)?.parent)) return leaveSemanticBlockMode(view, true);
    // A single divider or all-media selection creates a fresh editable
    // line below the final selected object, even at EOF.
    const end = selected[selected.length - 1]!.to;
    const plan = planEditableLineAtStructuralBoundary(view.state, end) ??
      { from: end, insert: '\n', anchor: end + 1 };
    const state = view.state;
    const changes = state.changes({ from: plan.from, insert: plan.insert });
    const selection = EditorSelection.single(plan.anchor);
    const tr = state.update({ changes, selection,
      effects: setSemanticBlockMode.of(false), userEvent: 'input.semanticBlock.enter', scrollIntoView: true });
    // The new divider lane must leave an actual writing destination,
    // not a reserved separator or a changed divider identity.
    if (selectedDivider) {
      const divider = selected[0]!;
      const retained = sourceScopeAt(tr.state, changes.mapPos(divider.from, 1))?.range;
      const writing = sourceScopeAt(tr.state, plan.anchor)?.range;
      if (!tr.newDoc.eq(changes.apply(state.doc)) || !tr.newSelection.eq(selection) ||
          inSemanticBlockMode(tr.state) || retained?.kind !== divider.kind ||
          retained.to !== changes.mapPos(divider.to, -1) ||
          tr.state.sliceDoc(retained.from, retained.to) !== state.sliceDoc(divider.from, divider.to) ||
          writing?.kind !== 'BlankLine' || isStructuralSeparatorAt(tr.state, plan.anchor)) return true;
    }
    view.dispatch(tr);
    return true;
  }
  const table = tableAtCaret(view.state, main.head);
  if (!view.state.readOnly && view.state.selection.ranges.length === 1 && table && main.from === table.from && main.to === table.to) {
    leaveSemanticBlockMode(view);
    view.plugin(tableCellEditor)?.enterCell(table.from, { row: 0, col: 0 }, 'start');
    return true;
  }
  return leaveSemanticBlockMode(view, true);
}


/** Expand from actual selection coverage, never a keypress counter.
 * Ordinary text starts at the active document line (including visual
 * wraps), then expands directly to all document blocks. Fenced code
 * has its own inner content scope. The existing source resolver
 * and fold/atomic guards remain the authority for every block stage. */
const progressiveSelectAll: Command = view => {
  if (!ownsRootInput(view)) return false;
  if (!semanticBlocks(view.state)) forceParsing(view, view.state.doc.length, 100);
  const state = view.state;
  const { main, ranges } = state.selection;
  if (inSemanticBlockMode(state)) {
    const all = allSemanticSelection(state);
    if (all && !state.selection.eq(all)) applySemanticSelection(view, all, 'preserve');
    return true;
  }
  if (!state.doc.length) return true;
  // A fully selected root takes priority over the caret's containing
  // scope. A reverse range is equally complete.
  if (ranges.length === 1 && main.from === 0 && main.to === state.doc.length) {
    applySemanticSelection(view, allSemanticSelection(state), 'preserve');
    return true;
  }
  const fence = ranges.length === 1 && logicalSemanticBlocks(state)?.find(block =>
    block.kind === 'FencedCode' && main.from >= block.from && main.to <= block.to);
  if (fence) {
    if (intersectsSemanticFold(state, fence.from, fence.to)) {
      applySemanticSelection(view, semanticBlockSpan(state, fence.from, fence.from), 'preserve');
      return true;
    }
    // Locate the real parser node (the canonical unit may also own
    // leading indentation). Reuse the existing Copy/Format resolver.
    let node = syntaxTree(state).resolveInner(Math.min(fence.from + 1, fence.to), 1);
    for (; node && node.name !== 'FencedCode'; node = node.parent!) { /* ascend */ }
    const content = node?.name === 'FencedCode' ? resolveFencedCodeTextRange(state, node.from) : null;
    if (content && content.from < content.to && state.sliceDoc(content.from, content.to).replace(/\n/g, '').length > 0 &&
        !(main.from === content.from && main.to === content.to)) {
      view.dispatch({ selection: EditorSelection.single(content.from, content.to), userEvent: 'select' });
      return true;
    }
    // Empty fence or complete code content: go straight to the block.
    applySemanticSelection(view, selectionForAtomicSources(state, [fence]), 'preserve');
    return true;
  }
  const line = state.doc.lineAt(main.head);
  const withinLine = ranges.length === 1 && main.from >= line.from && main.to <= line.to;
  // Do not shrink an existing multi-line/multi-range text selection.
  // An empty or already selected line has no larger local text scope.
  if (!withinLine || line.from === line.to ||
      (main.from === line.from && main.to === line.to)) {
    applySemanticSelection(view, allSemanticSelection(state), 'preserve');
    return true;
  }
  view.dispatch({ selection: EditorSelection.single(line.from, line.to), userEvent: 'select' });
  return true;
};

/** A boundary press may arm a whole structural unit; it is never an
 * ordinary character deletion within the unit. Existing legacy owners
 * remain available for isolated/ambiguous objects, not a second path
 * for canonical rendered blocks. */
function deleteAtBlockBoundary(requestedDirection: -1 | 1): Command {
  return view => {
    if (view.state.readOnly || !ownsRootInput(view)) return false;
    if (inSemanticBlockMode(view.state)) return runSemanticBlockOperation(view, 'delete');
    const state = view.state;
    const { main, ranges } = state.selection;
    if (ranges.length !== 1 || !main.empty) return false;
    const caretLine = state.doc.lineAt(main.head);
    // At document start, preserve the existing Backspace-forward fallback.
    // The canonical block owner gets first refusal for either key; ordinary
    // text still falls through to emptyLeadingLineDeletion.
    const direction = requestedDirection < 0 && caretLine.number === 1 && !caretLine.length ? 1 : requestedDirection;
    const paired = direction > 0 ? pairedHeadingBoundaryAt(state, main.head) : null;
    const boundary = paired ?? main.head;
    const line = state.doc.lineAt(boundary);
    const physicalEdge = boundary === (direction < 0 ? line.from : line.to);
    const prefix = quotePrefixOf(line.text);
    const marker = line.from + /^[ \t]*/.exec(line.text)![0].length;
    const quoteMarkerEdge = direction < 0 && prefix.count === 1 &&
      (main.head === marker + 1 || main.head === line.from + prefix.end) &&
      !!line.text.slice(prefix.end).trim();
    if (!physicalEdge && !quoteMarkerEdge) return false;
    if (!semanticBlocks(state)) forceParsing(view, state.doc.length, 100);
    const current = view.state;
    const blocks = semanticBlocks(current);
    const scope = sourceScopeAt(current, boundary);
    // Deliberate marker removal is an exit, not an internal text join.
    // The existing continuation command and structural filter own it.
    if (quoteMarkerEdge) return false;
    if (scope && isQuoteNodeName(scope.range.kind)) {
      const join = planBoundaryMerge(current, scope.range, scope.range, direction);
      if (join !== undefined) {
        if (join) view.dispatch(join);
        return true;
      }
    }
    if (!physicalEdge) return false;
    const reserved = isStructuralSeparatorAt(current, boundary);
    const adjacentEdge = adjacentNonStructuralLineEdge(current, boundary, direction);
    if (adjacentEdge === null) return reserved || paired !== null;
    const adjacent = current.doc.lineAt(adjacentEdge).number;
    const ownScope = sourceScopeAt(current, boundary);
    const nextScope = sourceScopeAt(current, adjacentEdge);
    // Root and nested independent rendered objects share the existing
    // first-press selection and optional editable-blank removal. Resolve
    // the deepest actual neighbour before any text-merge refusal.
    const armAdjacent = (block: SemanticBlockRange, blank: SemanticBlockRange | undefined,
      exactNested = false): boolean => {
      if (isReplacementBlockKind(block.kind) && !renderedAtomic(current, block)) return exactNested;
      const selection = exactNested
        ? selectionForBlocks(current, [block], block, 'hierarchical', false)
        : semanticBlockSpan(current, block.from, block.from);
      if (!selection) return true; // protected fold: no native merge fallback
      if (blank && !reserved) {
        const tr = planBoundaryBlankRemoval(current, blank, block, direction);
        if (tr) {
          view.dispatch(tr);
          return true; // host refusal must not trigger a second edit
        }
      }
      applySemanticSelection(view, selection, 'reveal');
      return true;
    };
    if (nextScope?.parent && nextScope !== ownScope &&
        adjacentEdge === (direction < 0 ? nextScope.range.to : nextScope.range.from) &&
        (isAtomicSourceBlockKind(nextScope.range.kind) ||
          isRenderedDivider(current, nextScope.range.kind, nextScope.range.from))) {
      if (reserved) return true;
      const blank = ownScope?.parent === nextScope.parent && ownScope.range.kind === 'BlankLine'
        ? ownScope.range : undefined;
      return armAdjacent(nextScope.range, blank, true);
    }
    // Resolve a nested gap from its actual physical blank run, not a
    // root ListItem's bounding extent. Only a proven editable sibling
    // blank may be removed; otherwise the reserved edge is protected.
    const isBlank = (n: number) => n >= 1 && n <= current.doc.lines &&
      !current.doc.line(n).text.trim();
    const gapLine = isBlank(line.number) ? line.number : line.number + direction;
    if (isBlank(gapLine)) {
      let first = gapLine, last = gapLine;
      while (isBlank(first - 1)) first--;
      while (isBlank(last + 1)) last++;
      let nested = false;
      for (let n = first; n <= last; n++) {
        if (nestedStructuralSeparatorAt(current, current.doc.line(n).from)) { nested = true; break; }
      }
      if (nested) {
        if (reserved) return true;
        const own = sourceScopeAt(current, boundary)?.range;
        const neighbour = sourceScopeAt(current, adjacentEdge)?.range;
        if (own && neighbour && own !== neighbour) {
          const currentBlank = own.kind === 'BlankLine';
          const extra = currentBlank ? own : neighbour.kind === 'BlankLine' ? neighbour : null;
          const target = currentBlank ? neighbour : own;
          if (extra) {
            const tr = planBoundaryBlankRemoval(current, extra, target, currentBlank ? direction : direction === 1 ? -1 : 1);
            if (tr) view.dispatch(tr);
          } else {
            const left = direction < 0 ? neighbour : own;
            const right = direction < 0 ? own : neighbour;
            const merge = planBoundaryMerge(current, left, right, direction);
            if (merge) view.dispatch(merge);
          }
        }
        return true;
      }
    }
    // Compact nested sibling boundaries use the same merge planner.
    // Keep native marker editing when this is not a compatible pair.
    if (ownScope?.parent && nextScope?.parent === ownScope.parent && ownScope !== nextScope) {
      const left = direction < 0 ? nextScope.range : ownScope.range;
      const right = direction < 0 ? ownScope.range : nextScope.range;
      if (left.to === current.doc.line(adjacent + (direction > 0 ? -1 : 0)).to &&
          right.from === current.doc.line(adjacent + (direction < 0 ? 1 : 0)).from) {
        const merge = planBoundaryMerge(current, left, right, direction);
        if (merge !== undefined) {
          if (merge) view.dispatch(merge);
          return true;
        }
      }
    }
    const block = blocks?.find(unit =>
      current.doc.lineAt(direction < 0 ? Math.max(unit.from, unit.to - 1) : unit.from).number === adjacent);
    // A nested protected occurrence is not its enclosing ListItem's
    // editable text. Do not bypass the actual source boundary via the
    // root extent. Root rendered/atomic selection continues below.
    if (ownScope && nextScope && ownScope !== nextScope &&
        (ownScope.parent || nextScope.parent) &&
        ownScope.range.kind !== 'BlankLine' && nextScope.range.kind !== 'BlankLine' &&
        boundary === (direction < 0 ? ownScope.range.from : ownScope.range.to) &&
        adjacentEdge === (direction < 0 ? nextScope.range.to : nextScope.range.from) &&
        (!allowsTextBoundaryMerge(ownScope.range.kind) || !allowsTextBoundaryMerge(nextScope.range.kind)) &&
        (nextScope.parent || (!isAtomicSourceBlockKind(nextScope.range.kind) &&
          !isRenderedDivider(current, nextScope.range.kind, nextScope.range.from)))) return true;
    const blank = blocks?.find(unit => unit.kind === 'BlankLine' &&
      unit.from === line.from && unit.to === line.to);
    // Source separation, intentional text merge and atomic selection
    // are independent policies. A protected gap is never blindly erased.
    if (!block || (!isAtomicSourceBlockKind(block.kind) && !isRenderedDivider(current, block.kind, block.from))) {
      const own = blocks?.find(unit => unit.kind !== 'BlankLine' &&
        boundary === (direction < 0 ? unit.from : unit.to));
      const units = blocks ?? [];
      // The actual editable blank may be the current line or the
      // next target after a hidden separator. Classify its entire gap
      // rather than treating the blank itself as the right owner.
      const precedingEditableBlank = direction < 0 && own && block?.kind === 'BlankLine'
        ? block : undefined;
      const gapBlank = blank ?? precedingEditableBlank ?? (direction > 0 && block?.kind === 'BlankLine' ? block : undefined);
      const blankIndex = gapBlank ? units.indexOf(gapBlank) : -1;
      const left = blankIndex >= 0 ? units[blankRunStart(units, blankIndex) - 1] : direction < 0 ? block : own;
      const right = blankIndex >= 0 ? units[blankRunEnd(units, blankIndex)] : direction < 0 ? own : block;
      const side = structuralSeparatorSide(left?.kind, right?.kind,
        blankIndex >= 0 && blankRunEnd(units, blankIndex) - blankRunStart(units, blankIndex) > 1,
        right && current.sliceDoc(right.from, right.to));
      // Even a physically editable blank may be necessary for an
      // independent protected construct (e.g. an HTML block or link
      // definition). Its removal must preserve both actual owners.
      const protectedGap = side !== null ||
        (blankIndex >= 0 && !!left && !!right &&
          (!allowsTextBoundaryMerge(left.kind) || !allowsTextBoundaryMerge(right.kind))) ||
        (direction < 0 && !!blank && !right && structuralSeparatorSide(left?.kind, undefined, true) === 'after');
      const mergeLeft = direction < 0 ? block : own;
      const mergeRight = direction < 0 ? own ?? (blank?.to === current.doc.length ? blank : undefined) : block;
      if (!reserved && mergeLeft && mergeRight && mergeLeft !== mergeRight) {
        const merge = planBoundaryMerge(current, mergeLeft, mergeRight, direction);
        if (merge !== undefined) {
          if (merge) view.dispatch(merge);
          return true; // refused merges never fall through to raw newline deletion
        }
      }
      if (precedingEditableBlank && protectedGap && own && !reserved && left) {
        const tr = planBoundaryBlankRemoval(current, precedingEditableBlank, own, 1);
        if (tr) view.dispatch(tr);
        return true;
      }
      // From the end of a structural owner, an extra editable blank
      // is the next target, not the reserved separator before it.
      if (direction > 0 && protectedGap && own && block?.kind === 'BlankLine' && !reserved) {
        const tr = planBoundaryBlankRemoval(current, block, own, -1);
        if (tr) view.dispatch(tr);
        return true; // never expose the reserved gap on planner refusal
      }
      if (protectedGap && blank && !reserved && block) {
        const tr = planBoundaryBlankRemoval(current, blank, block, direction);
        if (tr) view.dispatch(tr);
      }
      return reserved || protectedGap || paired !== null;
    }
    // A required separator (or refused blank removal) is retained.
    // Selecting the unchanged target is still a safe first press.
    return armAdjacent(block, blank) || paired !== null;
  };
}

/** A pointer endpoint at the near edge already touches an atom.
 * Use canonical root ownership, not raw node names or viewport DOM. */
function renderedAtomic(state: EditorState, block: SemanticBlockRange): boolean {
  if (block.kind === 'Table') return !!tableAtCaret(state, block.from);
  if (block.kind !== 'Image' && block.kind !== 'Embed') return false;
  return concealedMediaSources(state, block.from, block.to)
    .some(source => atomicBlockOwnsSource(state, block, source));
}

function explicitRangePromotion(state: EditorState, selection: EditorSelection): EditorSelection | null | undefined {
  const blocks = logicalSemanticBlocks(state);
  if (!blocks) return undefined;
  let promotes = false;
  const ranges = selection.ranges.map(range => {
    if (range.empty) return range;
    const touched = blocks.filter(block => block.from <= range.to && block.to >= range.from);
    // Fences remain native text while both endpoints stay inside the
    // same fence. Crossing its edge or a concealed object/divider promotes a range.
    const crossesFence = touched.some(block => block.kind === 'FencedCode' &&
      (range.from < block.from || range.to > block.to));
    // A text selection ending at the visible opening edge does not
    // touch hidden bytes. It retains ordinary native text ownership.
    const folds = foldsTouching(state, range.from, range.to).filter(fold =>
      range.from < fold.to && range.to > fold.from);
    // Ordinary text gestures may cross a complete collapsed native
    // range, not an arbitrary slice of its hidden source.
    if (folds.some(fold => range.from > fold.from || range.to < fold.to)) {
      promotes = true;
      return null;
    }
    if (!folds.length && !crossesFence && !touched.some(block => renderedAtomic(state, block) ||
      isRenderedDivider(state, block.kind, block.from))) return range;
    promotes = true;
    // Resolve endpoints against the actual independent physical owner.
    // A child-only range must not grow to a containing list merely
    // because the parent also intersects it. Never drop extra ranges.
    const first = sourceScopeAt(state, range.from)?.range ?? touched[0]!;
    const last = sourceScopeAt(state, range.to)?.range ?? touched[touched.length - 1]!;
    const span = range.anchor <= range.head
      ? semanticBlockSpan(state, first.from, last.from)
      : semanticBlockSpan(state, last.from, first.from);
    // Structural separators are not independent source targets. Keep
    // their established promotion semantics but refuse a lost range.
    return span?.ranges.length === 1 ? span.main : null;
  });
  if (!promotes) return undefined;
  if (ranges.some(range => range === null || range.empty)) return null;
  const promoted = EditorSelection.create(ranges.map(range => range!), selection.mainIndex);
  // Native EditorSelection has one global semantic intent. Don't turn an
  // unrelated partial text range into whole blocks, select a parked
  // caret, or merge disjoint ranges as an accidental side effect.
  if (promoted.ranges.length !== ranges.length || promoted.mainIndex !== selection.mainIndex ||
      promoted.ranges.some((range, index) => !range.eq(ranges[index]!)) ||
      !selectedSemanticBlocks(state, promoted)) return null;
  return promoted;
}

// CM6's stock Shift-arrow commands emit the generic "select" event.
// Scope proof of the actual synchronous key command to its start state;
// never infer keyboard intent from a generic programmatic select event.
// The command remains CM6-owned (bidi, wrapping, goal columns, scroll).
const nativeKeyboardRange = new WeakSet<EditorState>();
function nativeExtend(command: Command): Command {
  return view => {
    if (!ownsRootInput(view) || inSemanticBlockMode(view.state)) return false;
    const state = view.state;
    nativeKeyboardRange.add(state);
    try { return command(view); }
    finally { nativeKeyboardRange.delete(state); }
  };
}

const selectionBindings: readonly KeyBinding[] = [
  { key: 'Escape', run: escape },
  { key: 'ArrowLeft', run: move(-1, false) },
  { key: 'ArrowRight', run: move(1, false) },
  { key: 'ArrowUp', run: move(-1, false) },
  { key: 'ArrowDown', run: move(1, false) },
  { key: 'Shift-ArrowUp', run: move(-1, true) },
  { key: 'Shift-ArrowDown', run: move(1, true) },
  // Whole-block selection has no horizontal extension or hard-break
  // action. Consume these only while the root owns semantic input;
  // ordinary text and the independent cell/grid handlers stay native.
  { key: 'Shift-ArrowLeft', run: whenActive(() => true) },
  { key: 'Shift-ArrowRight', run: whenActive(() => true) },
  { key: 'Shift-Enter', run: whenActive(() => true) },
  { key: 'Shift-ArrowLeft', run: nativeExtend(selectCharLeft) },
  { key: 'Shift-ArrowRight', run: nativeExtend(selectCharRight) },
  { key: 'Shift-ArrowUp', run: nativeExtend(selectLineUp) },
  { key: 'Shift-ArrowDown', run: nativeExtend(selectLineDown) },
  { key: 'Mod-a', run: progressiveSelectAll },
];

const mutationBindings: readonly KeyBinding[] = [
  { key: 'Enter', run: whenActive(view => enterText(view)) },
  { key: 'Backspace', run: deleteAtBlockBoundary(-1) },
  { key: 'Delete', run: deleteAtBlockBoundary(1) },
  { key: 'Mod-d', run: whenActive(view => runSemanticBlockOperation(view, 'duplicate')) },
];

/**
 * Top-level selectable editors share the same mode, ranges, paint and pointer handling.
 * Permanently passive previews never mount this extension. Native copy/paste retain their
 * existing owners with block-specific source validation. Cut is declined when the same
 * structural deletion plan would be rejected; successful cut remains
 * the existing CM6 clipboard owner, not a new writer.
 */
export function semanticBlockSelection(editable = true): Extension {
  return [
    semanticBlockMode,
    semanticBlockPaint(),
    semanticBlockMouseSelection,
    semanticFocusOwnership,
    semanticReconciliationFocus,
    ...(editable ? [semanticBlockHistory] : []),
    ...(editable ? [rootCaretAdmission] : []),
    EditorState.transactionFilter.of(tr => {
      // CM6 retains the original text drag anchor and recomputes the raw
      // range on each move. Publish snapped ranges and intent atomically.
      // Reversing past the last atom returns to native selection naturally.
      const deliberateRange = tr.isUserEvent('select.pointer') ||
        (tr.isUserEvent('select') && nativeKeyboardRange.has(tr.startState));
      if (!tr.docChanged && tr.selection && deliberateRange &&
          !tr.effects.some(effect => effect.is(setSemanticBlockMode) || effect.is(tableSelectionTransition))) {
        const promoted = explicitRangePromotion(tr.startState, tr.selection);
        if (promoted === null) return []; // protected fold or mixed intent: refuse unsafe widening
        if (promoted) return [tr, { selection: promoted, effects: setSemanticBlockMode.of(true), sequential: true }];
      }
      // Trusted host sync and visibility-only fold reconciliation also
      // operate on selectable read-only roots. They never write source
      // or fall through to table creation/paste recognition.
      const reconciled = reconcileSemanticSelection(tr);
      if (reconciled) return [tr, reconciled];
      if (tr.annotation(externalSync) === true) return tr;
      // Read-only roots share selection promotion, never mutation normalization.
      if (!editable || tr.startState.readOnly) return tr;
      // The normal native editing path may address visible fold edges,
      // not hidden bytes. Whole-fold replacement requires explicit
      // semantic intent; trusted sync and native replay keep their
      // existing authorities. Never infer intent from source changes.
      if (tr.docChanged && !inSemanticBlockMode(tr.startState) &&
          !tr.isUserEvent('undo') && !tr.isUserEvent('redo') &&
          (tr.isUserEvent('input') || tr.isUserEvent('delete')) &&
          foldedRanges(tr.startState).size) {
        let hidden = false;
        tr.changes.iterChangedRanges((from, to) => {
          if (foldsTouching(tr.startState, from, to).some(fold =>
            from === to ? fold.from < from && from < fold.to :
              from < fold.to && to > fold.from)) hidden = true;
        });
        if (hidden) return [];
      }
      const protectsRetainedFolds = () =>
        !(foldedRanges(tr.startState).size || foldedRanges(tr.state).size) ||
        preservesRetainedFolds(tr);
      // Incoming source repair may preserve selected members but must
      // never use the external-sync exemption or bypass native history.
      if (tr.isUserEvent('input.normalize.structure')) {
        const selection = selectionAfterIncomingNormalization(tr);
        if (selection === null) return [];
        if (selection === undefined) return tr;
        if (!protectsRetainedFolds()) return [];
        return [tr, { selection, effects: [setSemanticBlockMode.of(true),
          semanticSelectionTransition.of({ before: tr.startState.selection, after: selection })],
          annotations: isolateHistory.of('full'), sequential: true }];
      }
      // Explicit block-owned commands must either pass their own
      // admission or be refused. Never fall through to paste/creation
      // recognition or legacy mutation policy on invalid provenance.
      const ownedSelection = selectionAfterOwnedBlockMutation(tr);
      if (ownedSelection !== undefined) {
        if (!inSemanticBlockMode(tr.startState) || !ownedSelection || !protectsRetainedFolds()) return [];
        return [tr, { selection: ownedSelection, effects: [setSemanticBlockMode.of(true),
          semanticSelectionTransition.of({ before: tr.startState.selection, after: ownedSelection })],
          annotations: isolateHistory.of('full'), sequential: true }];
      }
      // All document paste representations converge here, including native
      // CM6 text, rich HTML, generated tables and admitted async assets.
      // Table cell edits carry a non-creation table bookmark and retain
      // their own interaction owner. Never invoke old paste-only paint.
      if (tr.docChanged && tr.isUserEvent('input.paste')) {
        const grid = tr.effects.some(effect => effect.is(tableSelectionTransition) && effect.value.creation === undefined);
        if (grid) return tr;
        const replacing = inSemanticBlockMode(tr.startState);
        if (replacing && !preservesUnselectedBlocks(tr)) return [];
        // Prefer the canonical whole-paste selection. For an imported
        // asset amid existing prose, normalization may also have moved
        // neighbouring whitespace; exact insertion provenance can still
        // admit the newly inserted media without selecting old content.
        const media = tr.effects.find(effect => effect.is(embedInsertionSelection));
        const sources = media?.is(embedInsertionSelection) && media.value
          ? media.value.members ?? [media.value] : null;
        const inserted = pastedBlockSelection(tr) ??
          (sources ? selectionForAtomicSources(tr.state, sources) : null);
        const selection = inserted && !selectionTouchesFold(tr.state, inserted) ? inserted : null;
        if (selection) return [tr, { selection, effects: [setSemanticBlockMode.of(true),
          semanticSelectionTransition.of({ before: replacing ? tr.startState.selection : null, after: selection })],
          annotations: isolateHistory.of('full'), sequential: true }];
        // A whole-fold replacement must leave an exact newly inserted
        // semantic selection. Refuse an ambiguous partial result.
        if (replacing && selectionTouchesFold(tr.startState)) return [];
        if (replacing) return [tr, {
          selection: EditorSelection.create([tr.newSelection.main]),
          effects: [setSemanticBlockMode.of(false), semanticSelectionTransition.of({
            before: tr.startState.selection, after: null,
          })],
          annotations: isolateHistory.of('full'), sequential: true,
        }];
        return tr;
      }
      // The existing bottom-click command may append exactly one newline
      // outside the selected blocks, then enter the new editable line.
      // Admit only its exact non-replacing edit, not arbitrary typing.
      const bottomAppend = tr.isUserEvent('input.editor.bottom') &&
        tr.newDoc.length === tr.startState.doc.length + 1 &&
        tr.newDoc.sliceString(0, tr.startState.doc.length) === tr.startState.doc.toString() &&
        tr.newDoc.sliceString(tr.startState.doc.length) === '\n' &&
        tr.newSelection.ranges.length === 1 && tr.newSelection.main.empty &&
        tr.newSelection.main.head === tr.newDoc.length;
      // Semantic operations already run through the normalizers above.
      // Capture exact final intent in the same isolated native history
      // event; the operation planner still validates the resulting source.
      // Explicit indentation differs from in-place block formatting:
      // its producer proves the final reparented source and exact
      // selection, then verifies this same isolated history handoff.
      const blockIndent = (tr.isUserEvent('input.indent.markdown.block') ||
        tr.isUserEvent('delete.dedent.markdown.block')) && tr.selection !== undefined &&
        tr.effects.some(effect => effect.is(setSemanticBlockMode) && effect.value === true) &&
        inSemanticBlockMode(tr.state);
      if (tr.docChanged && inSemanticBlockMode(tr.startState) &&
          (tr.isUserEvent('input.semanticBlock') || tr.isUserEvent('delete.semanticBlock') || bottomAppend || blockIndent)) {
        if ((bottomAppend || blockIndent) && !protectsRetainedFolds()) return [];
        const after = inSemanticBlockMode(tr.state) ? tr.newSelection : null;
        return [tr, { effects: semanticSelectionTransition.of({
          before: tr.startState.selection, after,
        }), annotations: isolateHistory.of('full'), sequential: true }];
      }
      // Existing autocomplete and blank-line boundary
      // deletion producers carry post-change embed ranges. Translate
      // their exact provenance into the native selection in the same
      // transaction, after the existing normalization filters.
      const inserted = tr.effects.find(effect => effect.is(embedInsertionSelection));
      const sources = inserted?.is(embedInsertionSelection) && inserted.value
        ? inserted.value.members ?? [inserted.value] : null;
      if (sources) {
        const selection = selectionForAtomicSources(tr.state, sources);
        if (selection && (!inSemanticBlockMode(tr.startState) || !tr.docChanged ||
            tr.isUserEvent('undo') || tr.isUserEvent('redo') || preservesUnselectedBlocks(tr))) {
          return [tr, { selection, effects: setSemanticBlockMode.of(true), sequential: true }];
        }
        // Preserve the existing object owner for a nested or otherwise
        // ambiguous source until that contract is explicitly migrated.
      }
      // New table creation is an explicit document-level selection, not
      // the cell controller's Cmd+A grid selection. Keep the table's
      // creation/history effect intact; suppress the grid restoration
      // while the native block selection is active.
      if (tr.docChanged && !tr.isUserEvent('input.semanticBlock')) {
        const transition = tr.effects.find(effect => effect.is(tableSelectionTransition));
        const created = transition?.is(tableSelectionTransition) &&
          transition.value.creation !== undefined && transition.value.before === null && transition.value.after?.interaction.kind === 'table'
          ? tableAtCaret(tr.state, transition.value.after.tableFrom) : null;
        const source = created ?? newMarkdownTableSource(tr);
        if (source && (!inSemanticBlockMode(tr.startState) || preservesUnselectedBlocks(tr))) {
          const selection = selectionForAtomicSources(tr.state, [source]);
          if (selection) return [tr, { selection, effects: setSemanticBlockMode.of(true), sequential: true }];
        }
      }
      if (!tr.docChanged || !inSemanticBlockMode(tr.startState)) return tr;
      if (tr.isUserEvent('delete.cut')) return planSemanticBlockOperation(tr.startState, 'delete') ?? [];
      // Unclaimed mutations retain the conservative compatibility policy
      // until their producer has migrated to explicit lifecycle admission.
      if (selectionTouchesFold(tr.startState) || unclaimedMutationPolicy(tr) === 'refuse') return [];
      return tr.newSelection.ranges.length > 1 && !tr.isUserEvent('undo') && !tr.isUserEvent('redo')
        ? [tr, { selection: EditorSelection.create([tr.newSelection.main]), sequential: true }] : tr;
    }),
    ...(editable ? [nativeTerminalLineAdmission, pasteTerminalLineAdmission, pasteTableBoundaryAdmission] : []),
    Prec.highest(keymap.of(editable ? [...selectionBindings, ...mutationBindings] : selectionBindings)),
    EditorView.domEventHandlers({
      cut(event, view) {
        if (view.state.readOnly) { event.preventDefault(); return true; }
        if (!inSemanticBlockMode(view.state) || planSemanticBlockOperation(view.state, 'delete')) return false;
        event.preventDefault();
        return true;
      },
      dragstart(event, view) {
        if (!inSemanticBlockMode(view.state)) return false;
        event.preventDefault();
        return true;
      },
    }),
  ];
}
