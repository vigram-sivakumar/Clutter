import {
  type EditorState,
  type ChangeSet,
  Prec,
  countColumn,
  Transaction,
  type Extension,
  type StateCommand,
} from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import { isolateHistory } from '@codemirror/commands';
import { keymap } from '@codemirror/view';

import { lineOwnsListIndent } from '../list/listLineOwnership';
import { planNumberedChanges } from '../list/orderedListStructuralNormalization';
import { createMarkdownProofState, reviseMarkdownProofState } from '../markdownLanguage';
import { INDENT_STEP_SPACES, MAX_INDENT_COLUMNS, computeIndentChange, resolveLineIndentContext } from './markdownIndentContext';
import { inSemanticBlockMode, setSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { intersectsSemanticFold, selectedSemanticBlocks } from '../semantic-block-selection/semanticBlockRanges';
import { blockDefinition, isStructuralSeparatorAt, sourceBoundaryRoles, sourceScopeAt, type SourceBlockScope } from '../block-ownership/sourceBlockPartition';
import { admittedIndentationStructuralRepair, planIndentationStructuralRepair } from '../block-ownership/structuralNormalization';
import { snapRootSelection } from '../table/integration/tableRootSelectionQueries';
import { planRootCaretRepair } from '../semantic-block-selection/rootCaretAdmission';
import { classifyMarkerNode, hasTaskChild, listItemAtMarker, listItemMarker, separatorRangeAfter } from '../block-ownership/listMarkerSource';
import { admitsTarget, admitsIndentationRevision, allowsDirectIndentation, allowsIndentationDestination, indentationTarget, mappedIndentLine, preservesIndentedSubtrees, selectionAfterIndentation,
  planDedentExitSuffix, type IndentationTarget } from './markdownIndentAdmission';

/** Markdown-aware Tab/Shift-Tab. Arithmetic stays source-local and uses
 * the canonical four-space unit and five-level ceiling. Both directions
 * use the same structural admission and final transaction proof. Tab
 * requires a valid destination; dedent can expose literal code syntax.
 * Existing editable blanks and code bodies remain available. A wide
 * ordered parent may require skipping a non-list intermediate level.
 * Reserved separators are never indentation targets.
 */

/** Actual enclosing ordered item, not an inferred marker-like line.
 * A skipped level must lie strictly between its marker and its content
 * column. This uses the same parsed separator and four-column Markdown
 * tab stops as listLineOwnership. */
function wideOrderedParentGap(state: EditorState, markerFrom: number, skipped: number): boolean {
  const item = listItemAtMarker(state, markerFrom);
  const parent = item?.parent?.parent;
  if (parent?.name !== 'ListItem') return false;
  const marker = listItemMarker(parent);
  const separator = marker && separatorRangeAfter(state, marker);
  if (!marker || !separator || classifyMarkerNode(marker, state) !== 'ordered') return false;
  const line = state.doc.lineAt(marker.from);
  const markerColumn = countColumn(state.sliceDoc(line.from, marker.from), INDENT_STEP_SPACES);
  const contentColumn = countColumn(state.sliceDoc(line.from, separator.to), INDENT_STEP_SPACES);
  return contentColumn - markerColumn > INDENT_STEP_SPACES &&
    skipped > markerColumn && skipped < contentColumn;
}

/** Keep normal steps unchanged. Only a real list marker facing a wide
 * ordered-parent gap may skip invalid levels. Try the same mounted
 * grammar and admission on the entire current batch; the command's
 * existing final source/numbering proof still gates dispatch. No
 * provenance, inferred list markers or committed intermediate source. */
function nextValidWideListStep(state: EditorState, targets: readonly IndentationTarget[],
  target: IndentationTarget, direction: 1 | -1, subtree?: SourceBlockScope): IndentationTarget[] | null {
  if (target.context.kind !== 'list' || !target.list ||
      !/^ *$/.test(state.sliceDoc(target.edit.from, target.edit.to)) ||
      (target.edit.to - target.edit.from) % INDENT_STEP_SPACES !== 0 ||
      (direction === 1 && !target.nestable)) return null;
  const skipped = target.edit.insert.length;
  if (direction === -1 && !wideOrderedParentGap(state, target.context.markerFrom, skipped)) return null;
  // A partial text range cannot retry a wider step around genuine
  // descendants it did not address. Whole caret/semantic subtrees use
  // the common-delta proof below; detached prose is not a descendant.
  if (!subtree && state.selection.ranges.every(range => !range.empty)) {
    const scope = sourceScopeAt(state, target.line.from);
    const item = listItemAtMarker(state, target.context.markerFrom);
    if (scope && item) {
      for (let pos = target.line.to + 1; pos <= scope.range.to;) {
        const line = state.doc.lineAt(pos);
        if (line.text.trim() && lineOwnsListIndent(state, item, line) &&
            !targets.some(other => other.line.from === line.from)) return null;
        pos = line.to + 1;
      }
    }
  }
  // A wide-parent retry is a change of the common step, not a second
  // independent edit of a descendant. Require every nonblank line of
  // the already resolved subtree to participate at the original delta.
  const group = subtree ? targets.filter(other => other.line.from >= subtree.range.from &&
    other.line.from <= subtree.range.to) : [target];
  const delta = (other: IndentationTarget) => other.edit.insert.length -
    countColumn(state.sliceDoc(other.edit.from, other.edit.to), INDENT_STEP_SPACES);
  if (subtree) {
    const membersByLine = new Map(group.map(member => [member.line.from, member]));
    for (let pos = subtree.range.from; pos <= subtree.range.to;) {
      const line = state.doc.lineAt(pos);
      const member = membersByLine.get(line.from);
      if (line.text.trim() && (!member || delta(member) !== delta(target))) return null;
      pos = line.to + 1;
    }
  }
  for (let size = skipped + direction * INDENT_STEP_SPACES;
       size >= 0 && (direction === -1 || size <= MAX_INDENT_COLUMNS);
       size += direction * INDENT_STEP_SPACES) {
    const extra = size - skipped;
    if (group.some(member => member.edit.insert.length + extra < 0 ||
        (direction === 1 && member.edit.insert.length + extra > MAX_INDENT_COLUMNS))) return null;
    const replacements = new Map(group.map(member => [member, { ...member,
      edit: { ...member.edit, insert: ' '.repeat(member.edit.insert.length + extra) } }]));
    const candidates = targets.map(other => replacements.get(other) ?? other);
    const changes = state.changes(candidates.map(other => other.edit));
    const proof = createMarkdownProofState(state, changes);
    if (!proof || !sourceBoundaryRoles(proof)) return null;
    if ([...replacements.values()].some(member => !admitsTarget(member, proof, changes, direction)) ||
        (subtree && !preservesIndentedSubtrees(state, proof, changes, [subtree]))) continue;
    const context = resolveLineIndentContext(proof, mappedIndentLine(proof, changes, target.line));
    if (context.kind !== 'list') continue;
    if (direction === 1 && !wideOrderedParentGap(proof, context.markerFrom, skipped)) continue;
    return candidates;
  }
  return null;
}

/** Reuse the mounted grammar and the same predicate for indent/dedent.
 * Refusing the earliest invalid edit can allow later selected lines to
 * nest under it. Reuse only an isolated proof after the exact removal
 * of one rejected edit; never reuse a live state or skip readmission. */
function admitStructuralIndentation(state: EditorState, targets: IndentationTarget[], direction: 1 | -1,
  subtrees: readonly SourceBlockScope[]): IndentationTarget[] {
  let kept = targets;
  let retry: { proof: EditorState; delta: ChangeSet } | undefined;
  while (kept.length) {
    const changes = state.changes(kept.map(target => target.edit));
    // Verify the exact next source before using the previous proof's
    // fragments. If incremental completion is unavailable, preserve
    // the original fresh-proof path and its refusal semantics.
    const incremental = retry && retry.delta.apply(retry.proof.doc).eq(changes.apply(state.doc))
      ? reviseMarkdownProofState(retry.proof, retry.delta) : null;
    retry = undefined;
    const provisional = incremental ?? createMarkdownProofState(state, changes);
    if (!provisional || !sourceBoundaryRoles(provisional)) return [];
    const refusedTargets = kept.filter(target => !admitsTarget(target, provisional, changes, direction));
    if (!refusedTargets.length) return kept;
    const contextOf = (target: IndentationTarget) =>
      resolveLineIndentContext(provisional, mappedIndentLine(provisional, changes, target.line)).kind;
    const stuck = direction === 1 ? refusedTargets.filter(target =>
      target.context.kind === 'list' && !target.nestable && contextOf(target) !== 'list') : [];
    // Preserve the established refusal ordering for non-nestable
    // first items and mixed batches. Try a wide-parent alternative
    // only after any blocking first-item target has been removed.
    let advanced = false;
    for (const target of refusedTargets) {
      // A candidate advanced once is never advanced again after a
      // different line's change invalidates it. Descendants of an
      // addressed subtree cannot independently choose a wider step.
      if (!targets.includes(target)) continue;
      const subtree = subtrees.find(scope => scope.range.from <= target.line.from &&
        target.line.from <= scope.range.to);
      if (subtree && target.line.from !== subtree.range.from) continue;
      // Preserve refusal ordering for unrelated first items. A first
      // child inside this subtree may be invalid only because the
      // parent's ordinary step is invalid; retry them together.
      if (stuck.some(other => !subtree || other.line.from < subtree.range.from ||
          other.line.from > subtree.range.to)) continue;
      const replacement = nextValidWideListStep(state, kept, target, direction, subtree);
      if (!replacement) continue;
      kept = replacement;
      advanced = true;
      break;
    }
    if (advanced) continue;
    const invalid = stuck.length ? stuck : refusedTargets.filter(target =>
      !(direction === 1 && target.context.kind === 'list' && target.nestable && contextOf(target) === 'code'));
    if (invalid.length) {
      const refused = invalid.reduce((first, target) => target.edit.from < first.edit.from ? target : first);
      kept = kept.filter(target => target.edit.from !== refused.edit.from);
      if (kept.length) {
        const edit = refused.edit;
        const from = changes.mapPos(edit.from, -1), to = changes.mapPos(edit.to, 1);
        // All proposed edits are distinct physical leading prefixes.
        // Restore exactly the original bytes of the one refused edit.
        if (provisional.sliceDoc(from, to) === edit.insert) {
          retry = { proof: provisional, delta: provisional.changes({
            from, to, insert: state.sliceDoc(edit.from, edit.to),
          }) };
        }
      }
      continue;
    }
    const refused = new Set(refusedTargets);
    kept = kept.filter(target => !refused.has(target));
  }
  return kept;
}

/**
 * Shared implementation for both directions. Walks every physical line
 * touched by every selection range (deduplicated, so an empty/collapsed
 * range and a range spanning several lines are both handled by the same
 * loop), collecting one `ChangeSpec` per line that actually changes.
 *
 * Always returns `true` — refused and ineligible targets are consumed
 * rather than falling through to CM6's generic indentation command.
 * A line already at its direction's limit (Shift-Tab's 0-space floor;
 * Tab's `MAX_INDENT_COLUMNS` ceiling) simply contributes no change, exactly
 * like a no-op keypress elsewhere in the editor — not a decline.
 */
function markdownIndentDirection(direction: 1 | -1): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly || !ensureSyntaxTree(state, state.doc.length, 5000) || !sourceBoundaryRoles(state)) return true;
    const seenLines = new Set<number>();
    const proposed: IndentationTarget[] = [];
    const semantic = inSemanticBlockMode(state);
    const selected = semantic ? selectedSemanticBlocks(state, state.selection, 'hierarchical', false) : null;
    if (semantic) {
      // Whole selected roots use the same direct-line capability as
      // caret editing. Fence bodies are independently editable, but a
      // whole selected fence (or folded section) is not a line target.
      if (!selected?.length || selected.some(unit =>
          blockDefinition(unit.kind)?.directIndent !== 'line' ||
          intersectsSemanticFold(state, unit.from, unit.to))) return true;
      // Compare the independently selected root types, not descendants.
      // List families and task identity use the existing marker classifier.
      const types = new Set(selected.map(unit => {
        if (unit.kind !== 'ListItem') return unit.kind;
        const line = state.doc.lineAt(unit.from);
        const context = resolveLineIndentContext(state, line);
        const item = context.kind === 'list' ? listItemAtMarker(state, context.markerFrom) : null;
        const marker = item && listItemMarker(item);
        const kind = marker && classifyMarkerNode(marker, state);
        return kind ? kind + (hasTaskChild(item!) ? ':task' : ':list') : null;
      }));
      if (types.size !== 1 || types.has(null)) return true;
    }
    const ranges = selected ?? state.selection.ranges;

    for (const range of ranges) {
      let pos = range.from;
      while (pos <= range.to) {
        const line = state.doc.lineAt(pos);
        // Resolve scope before arithmetic so a parent at its limit
        // cannot leave an independently edited descendant behind.
        seenLines.add(line.from);
        pos = line.to + 1;
      }
    }

    // A caret on a list marker addresses its genuinely owned subtree,
    // as does an explicit semantic parent. A native nonempty text range
    // keeps its addressed lines unless it includes the complete scope.
    // Quotes retain their whole-owner rule. Never carry detached prose
    // merely because a protected contiguous list extent includes it.
    const subtrees: SourceBlockScope[] = [];
    const carriedLines = new Map<number, boolean>();
    for (const from of [...seenLines].sort((a, b) => a - b)) {
      const line = state.doc.lineAt(from);
      const preceding = subtrees[subtrees.length - 1];
      if (preceding && from <= preceding.range.to) continue;
      const scope = sourceScopeAt(state, from);
      const context = resolveLineIndentContext(state, line);
      const quote = scope?.range.kind === 'Blockquote';
      if (!quote && context.kind !== 'list') continue;
      if (!scope || (!quote && (scope.range.kind !== 'ListItem' || scope.range.from !== from))) return true;
      const opening = state.doc.lineAt(scope.range.from);
      // Quotes use the same complete-owner readback even when the
      // addressed quote currently occupies just one physical line.
      if (!quote && scope.range.to <= opening.to) continue;
      const item = !quote && context.kind === 'list' ? listItemAtMarker(state, context.markerFrom) : null;
      if ((!quote && !item) || intersectsSemanticFold(state, scope.range.from, scope.range.to)) return true;
      const caretAddressesParent = !semantic && state.selection.ranges.some(range =>
        range.empty && state.doc.lineAt(range.from).from === from);
      const members: number[] = [];
      let pos = scope.range.from;
      for (; pos <= scope.range.to;) {
        const child = state.doc.lineAt(pos);
        if (child.text.trim()) {
          // Whole caret/semantic parents carry only genuine members.
          // A protected ambiguous extent is not permission to move lazy
          // prose. Native text ranges otherwise keep their exact intent.
          if (item && !semantic && !caretAddressesParent && !seenLines.has(child.from)) break;
          if (item && !lineOwnsListIndent(state, item, child)) {
            if (semantic) return true;
            break;
          }
          members.push(child.from);
        }
        pos = child.to + 1;
      }
      if (pos <= scope.range.to) continue;
      subtrees.push(scope);
      const eligible = direction === -1 || allowsIndentationDestination(state, opening, scope.range.kind);
      for (const member of members) {
        seenLines.add(member);
        carriedLines.set(member, eligible);
      }
    }
    for (const from of [...seenLines].sort((a, b) => a - b)) {
      const line = state.doc.lineAt(from);
      if (carriedLines.get(from) === false || isStructuralSeparatorAt(state, from) ||
          intersectsSemanticFold(state, from, line.to)) continue;
      const change = computeIndentChange(line, direction);
      if (!change) continue;
      const target = indentationTarget(state, change);
      // An unresolved or same-line container quote cannot bypass the
      // whole-owner rule by falling back to independent line arithmetic.
      if (target.owner?.kind === 'Blockquote' && !carriedLines.has(from) &&
          state.doc.lineAt(target.owner.node.from).number !==
            state.doc.lineAt(target.owner.node.to - 1).number) return true;
      if (!carriedLines.has(from)) {
        if (!allowsDirectIndentation(state, target)) continue;
        // Direct document text/list targets share the same destination
        // gate as complete scopes. Literal body and blank indentation
        // are local editing, not document-level nesting.
        const kind = target.context.kind === 'list' ? 'ListItem' : target.owner?.kind;
        if (direction === 1 && (kind === 'ListItem' || kind === 'Paragraph' || kind === 'Blockquote') &&
            !allowsIndentationDestination(state, line, kind)) continue;
      }
      proposed.push(target);
    }
    // An immovable subtree is one refused target, not a reason to
    // discard all independent native text-range targets. Re-admit the
    // remaining proposal after dropping a whole failed group; never
    // dispatch a partial subtree or retain an admission from a different
    // provisional parse. Explicit semantic selection retains its
    // all-or-nothing whole-scope contract.
    let candidates = proposed;
    const delta = (target: IndentationTarget) =>
      countColumn(target.edit.insert, INDENT_STEP_SPACES) -
      countColumn(state.sliceDoc(target.edit.from, target.edit.to), INDENT_STEP_SPACES);
    while (candidates.length) {
      const targets = admitStructuralIndentation(state, candidates, direction, subtrees);
      const byLine = new Map(targets.map(target => [target.line.from, target]));
      const moved: SourceBlockScope[] = [];
      const refused: SourceBlockScope[] = [];
      for (const scope of subtrees) {
        const { range } = scope;
        const rootTarget = byLine.get(range.from);
        if (!targets.some(target => target.line.from >= range.from && target.line.from <= range.to)) continue;
        let complete = !!rootTarget;
        for (let pos = range.from; complete && pos <= range.to;) {
          const line = state.doc.lineAt(pos);
          const target = byLine.get(line.from);
          if (line.text.trim() && (!target || delta(target) !== delta(rootTarget!))) complete = false;
          pos = line.to + 1;
        }
        (complete ? moved : refused).push(scope);
      }
      if (!refused.length) {
        dispatchAdmittedIndentation(state, dispatch, targets, direction, moved);
        break;
      }
      if (semantic) break;
      const remaining = candidates.filter(target => !refused.some(({ range }) =>
        target.line.from >= range.from && target.line.from <= range.to));
      if (remaining.length === candidates.length) break;
      candidates = remaining;
    }

    return true;
  };
}

/** Both explicit directions commit through the same final source proof.
 * Native Enter/Backspace and paste keep their existing admission owners. */
function dispatchAdmittedIndentation(state: EditorState, dispatch: (tr: Transaction) => void,
  targets: readonly IndentationTarget[], direction: 1 | -1, subtrees: readonly SourceBlockScope[]) {
  if (!targets.length) return;
  const semantic = inSemanticBlockMode(state);
  const lineLocalLists = !semantic && targets.some(target => target.context.kind === 'list' &&
    !subtrees.some(scope => target.line.from >= scope.range.from && target.line.from <= scope.range.to));
  // Keep the approved prose/quote and semantic suffix exits, but an
  // ordinary list marker dedent must not address unselected siblings.
  const exit = direction === -1 ? planDedentExitSuffix(state, targets, semantic) : { targets, exits: [] };
  if (!exit) return;
  targets = exit.targets;
  const edits = targets.map(target => target.edit);
  const numbered = planNumberedChanges(state, state.changes(edits));
  if (!numbered) return;
  const changeSet = numbered.changes;
  const sourcePlan = { planned: changeSet, targets, direction, subtrees, exits: exit.exits,
    lineLocalLists };
  const userEvent = direction === 1 ? 'input.indent.markdown' : 'delete.dedent.markdown';
  // Unlike in-place formatting, indentation may change the selected
  // units' enclosing owner. Plan exact structural repairs first and
  // retain selection only when the shared source projection proves it.
  const repairPlan = semantic ? planIndentationStructuralRepair(state, changeSet) : null;
  if (semantic && !repairPlan) return;
  const finalChanges = repairPlan?.changes ?? changeSet;
  const preview = semantic ? createMarkdownProofState(state, finalChanges) : null;
  const selection = preview ? selectionAfterIndentation(state, preview, finalChanges) : null;
  if (semantic && (!selection || !preview ||
      !admitsIndentationRevision(state, preview, finalChanges, sourcePlan))) return;
  const tr = semantic
    ? state.update({ changes: finalChanges, selection: selection!,
      effects: setSemanticBlockMode.of(true), annotations: isolateHistory.of('full'),
      userEvent: userEvent + '.block', scrollIntoView: false })
    : state.update({ changes: changeSet,
      selection: direction === -1 ? undefined : state.selection.map(changeSet, 1),
      // Explicit structural steps must undo independently, including
      // immediately reversing Tab with Shift-Tab on the same source.
      annotations: isolateHistory.of('full'),
      userEvent });
  if (!tr || !tr.docChanged || !ensureSyntaxTree(tr.state, tr.newDoc.length, 5000) ||
      !sourceBoundaryRoles(tr.state)) return;
  const repair = semantic ? repairPlan : admittedIndentationStructuralRepair(state, changeSet, tr.changes);
  if (!repair || tr.annotation(Transaction.userEvent) !== (semantic ? userEvent + '.block' : userEvent) ||
      tr.annotation(Transaction.addToHistory) === false ||
      tr.annotation(isolateHistory) !== 'full') return;
  // Coalescence is a final source relationship, not evidence that a
  // separator happened to be removed. The exact repair above may be
  // empty. Preserve the complete-owner proof in both directions and
  // never widen an explicit selected range.
  const allowQuoteCoalescence = !semantic &&
    state.selection.ranges.length === 1 && state.selection.main.empty;
  if (!admitsIndentationRevision(state, tr.state, tr.changes, sourcePlan, allowQuoteCoalescence)) return;
  if (semantic) {
    const mapped = selectionAfterIndentation(state, tr.state, tr.changes);
    if (!mapped || !mapped.eq(selection!) || !tr.newSelection.eq(mapped) ||
        !tr.newDoc.eq(preview!.doc) || !inSemanticBlockMode(tr.state) ||
        tr.scrollIntoView) return;
  } else {
    // Match the existing producer and structural-exit filter's
    // selection mapping, including its explicit forward-affinity
    // handoff. Subsequent normalization maps that selection normally.
    const explicit = direction !== -1 || repair.transition !== undefined;
    let mapped = direction === -1 ? state.selection.map(changeSet) : state.selection.map(changeSet, 1);
    if (repair.transition) mapped = mapped.map(repair.transition, 1);
    mapped = explicit ? mapped.map(repair.normalization) : state.selection.map(tr.changes);
    const expected = snapRootSelection(tr.state, mapped, explicit);
    // Preserve the existing endpoint owner, not an arbitrary later
    // selection rewrite. An isolated grammar-only editor need not
    // install root snapping, but may only retain the exact mapped
    // selection when it is already an admitted endpoint.
    if (inSemanticBlockMode(tr.state) || !tr.newSelection.eq(expected) ||
        expected.ranges.length !== state.selection.ranges.length ||
        expected.mainIndex !== state.selection.mainIndex ||
        planRootCaretRepair(tr.state) !== undefined) return;
  }
  dispatch(tr);
}

export const markdownIndentMore: StateCommand = markdownIndentDirection(1);
export const markdownIndentLess: StateCommand = markdownIndentDirection(-1);

/**
 * `Prec.high`, same precedence `markdownEnterKeymap()` already uses, for
 * the identical reason: it must win over `createEditorView.ts`'s own
 * `indentWithTab` (registered in that file's lowest-priority keymap,
 * added last) without that shared, non-Markdown-specific file needing any
 * change at all. Since this keymap never declines, `indentWithTab` is
 * effectively fully shadowed for Markdown editing — kept anyway as the
 * fallback for any non-Markdown editor CM6 config in this app might reuse.
 */
export function markdownIndentKeymap(): Extension {
  return Prec.high(
    keymap.of([
      { key: 'Tab', run: view => view.composing || markdownIndentMore(view) },
      { key: 'Shift-Tab', run: view => view.composing || markdownIndentLess(view) },
    ])
  );
}
