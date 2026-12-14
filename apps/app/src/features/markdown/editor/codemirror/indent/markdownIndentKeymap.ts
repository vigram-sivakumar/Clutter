import {
  EditorState,
  Prec,
  countColumn,
  Transaction,
  type Extension,
  type Line,
  type StateCommand,
} from '@codemirror/state';
import { ensureSyntaxTree, indentService, indentUnit } from '@codemirror/language';
import { indentSelection } from '@codemirror/commands';
import { keymap } from '@codemirror/view';

import { planOrderedListNormalization } from '../list/orderedListTabNormalization';
import { createMarkdownProofState } from '../markdownLanguage';
import { INDENT_STEP_SPACES, resolveLineIndentContext } from './markdownIndentContext';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { intersectsSemanticFold, selectedSemanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { createSelectedTextBlockTransaction } from '../semanticBlockSelection/ownedBlockTransaction';
import { isStructuralSeparatorAt, sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { admittedIndentationStructuralRepair } from '../blockOwnership/structuralNormalization';
import { snapRootSelection } from '../table/tableRootSelectionSnap';
import { planRootCaretRepair } from '../semanticBlockSelection/rootCaretAdmission';
import { classifyMarkerNode, listItemMarker, separatorRangeAfter } from '../blockOwnership/listMarkerSource';
import { admitsTarget, indentationTarget, listItemAtMarker, mappedIndentLine, preservesAffectedSource,
  type IndentEdit, type IndentationTarget } from './markdownIndentAdmission';

/** Markdown-aware Tab/Shift-Tab. Arithmetic stays source-local and uses
 * the canonical four-space unit and five-level ceiling. Both directions
 * use the same structural admission and final transaction proof. Tab
 * requires a valid destination; dedent can expose literal code syntax.
 * Existing editable blanks and code bodies remain available. A wide
 * ordered parent may require skipping a non-list intermediate level.
 * Reserved separators are never indentation targets.
 */

const MAX_INDENT_LEVELS = 5;
const MAX_INDENT_SPACES = MAX_INDENT_LEVELS * INDENT_STEP_SPACES;

function lineIndentChange(line: Line, direction: 1 | -1): IndentEdit | null {
  const leadingEnd = line.from + /^[ \t]*/.exec(line.text)![0].length;
  const current = leadingEnd - line.from;
  // `Math.max(current, …)` on growth: a line already past the ceiling
  // (pasted/typed content, not reached via Tab) must never be shrunk by
  // pressing Tab — only prevented from growing further.
  const target =
    direction === 1
      ? Math.max(current, Math.min(current + INDENT_STEP_SPACES, MAX_INDENT_SPACES))
      : Math.max(0, current - INDENT_STEP_SPACES);

  if (target === current) {
    return null;
  }

  return { from: line.from, to: leadingEnd, insert: ' '.repeat(target) };
}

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
  const markerColumn = countColumn(state.sliceDoc(line.from, marker.from), 4);
  const contentColumn = countColumn(state.sliceDoc(line.from, separator.to), 4);
  return contentColumn - markerColumn > INDENT_STEP_SPACES &&
    skipped > markerColumn && skipped < contentColumn;
}

/** Keep normal steps unchanged. Only a real list marker facing a wide
 * ordered-parent gap may skip invalid levels. Try the same mounted
 * grammar and admission on the entire current batch; the command's
 * existing final source/numbering proof still gates dispatch. No
 * provenance, inferred list markers or committed intermediate source. */
function nextValidWideListStep(state: EditorState, targets: readonly IndentationTarget[],
  target: IndentationTarget, direction: 1 | -1): IndentationTarget | null {
  if (target.context.kind !== 'list' || !target.list ||
      !/^ *$/.test(state.sliceDoc(target.edit.from, target.edit.to)) ||
      (target.edit.to - target.edit.from) % INDENT_STEP_SPACES !== 0 ||
      (direction === 1 && !target.nestable)) return null;
  const skipped = target.edit.insert.length;
  if (direction === -1 && !wideOrderedParentGap(state, target.context.markerFrom, skipped)) return null;
  for (let size = skipped + direction * INDENT_STEP_SPACES;
       size >= 0 && (direction === -1 || size <= MAX_INDENT_SPACES);
       size += direction * INDENT_STEP_SPACES) {
    const candidate = { ...target, edit: { ...target.edit, insert: ' '.repeat(size) } };
    const changes = state.changes(targets.map(other => other === target ? candidate.edit : other.edit));
    const proof = createMarkdownProofState(state, changes);
    if (!proof || !sourceBoundaryRoles(proof)) return null;
    if (!admitsTarget(candidate, proof, changes, direction)) continue;
    const context = resolveLineIndentContext(proof, mappedIndentLine(proof, changes, target.line));
    if (context.kind !== 'list') continue;
    if (direction === 1 && !wideOrderedParentGap(proof, context.markerFrom, skipped)) continue;
    return candidate;
  }
  return null;
}

/** Reuse the mounted grammar and the same predicate for indent/dedent.
 * Refusing the earliest invalid edit can allow later selected lines to
 * nest under it. The bounded-performance redesign remains a separate
 * open decision; no new parser or transaction filter. */
function admitStructuralIndentation(state: EditorState, targets: IndentationTarget[], direction: 1 | -1): IndentationTarget[] {
  let kept = targets;
  while (kept.length) {
    const changes = state.changes(kept.map(target => target.edit));
    const provisional = createMarkdownProofState(state, changes);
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
    if (!stuck.length) {
      for (const target of refusedTargets) {
        // A candidate advanced once is never advanced again after a
        // different line's change invalidates it.
        if (!targets.includes(target)) continue;
        const replacement = nextValidWideListStep(state, kept, target, direction);
        if (!replacement) continue;
        kept = kept.map(other => other === target ? replacement : other);
        advanced = true;
        break;
      }
    }
    if (advanced) continue;
    const invalid = stuck.length ? stuck : refusedTargets.filter(target =>
      !(direction === 1 && target.context.kind === 'list' && target.nestable && contextOf(target) === 'code'));
    if (invalid.length) {
      const refused = Math.min(...invalid.map(target => target.edit.from));
      kept = kept.filter(target => target.edit.from !== refused);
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
 * Always returns `true` — this keymap never defers to CM6's generic
 * `indentWithTab` beneath it, since every line is always "supported" now.
 * A line already at its direction's limit (Shift-Tab's 0-space floor;
 * Tab's `MAX_INDENT_SPACES` ceiling) simply contributes no change, exactly
 * like a no-op keypress elsewhere in the editor — not a decline.
 */
function markdownIndentDirection(direction: 1 | -1): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly || !ensureSyntaxTree(state, state.doc.length, 5000) || !sourceBoundaryRoles(state)) return true;
    const seenLines = new Set<number>();
    const changes: IndentEdit[] = [];
    const semantic = inSemanticBlockMode(state);
    const ranges = semantic ? (selectedSemanticBlocks(state) ?? []).filter(unit => INDENT_SEMANTIC_KINDS.includes(unit.kind)) :
      state.selection.ranges;

    for (const range of ranges) {
      let pos = range.from;
      while (pos <= range.to) {
        const line = state.doc.lineAt(pos);
        if (!seenLines.has(line.from)) {
          seenLines.add(line.from);
          if (!isStructuralSeparatorAt(state, line.from) && !intersectsSemanticFold(state, line.from, line.to)) {
            const change = lineIndentChange(line, direction);
            if (change) changes.push(change);
          }
        }
        pos = line.to + 1;
      }
    }

    const targets = admitStructuralIndentation(state, changes.map(edit => indentationTarget(state, edit)), direction);
    dispatchAdmittedIndentation(state, dispatch, targets, direction);

    return true;
  };
}

const INDENT_SEMANTIC_KINDS = ['Paragraph', 'ListItem'];

/** Every indentation entry point commits through the same final source
 * proof. Automatic reindent keeps its computed whitespace but cannot
 * expose literal code or skip invalid wide-marker levels. */
function dispatchAdmittedIndentation(state: EditorState, dispatch: (tr: Transaction) => void,
  targets: readonly IndentationTarget[], direction: 1 | -1 | 'automatic') {
  if (!targets.length) return;
  const edits = targets.map(target => target.edit);
  const allChanges = [...edits, ...planOrderedListNormalization(state, edits)];
  const changeSet = state.changes(allChanges);
  const userEvent = direction === 'automatic' ? 'input.indent.markdown.reindent' :
    direction === 1 ? 'input.indent.markdown' : 'delete.dedent.markdown';
  const tr = inSemanticBlockMode(state)
    ? createSelectedTextBlockTransaction(state, allChanges, userEvent + '.block', INDENT_SEMANTIC_KINDS)
    : state.update({ changes: changeSet,
      selection: direction === -1 ? undefined : state.selection.map(changeSet, 1),
      userEvent });
  const directionOf = (target: IndentationTarget) => direction === 'automatic' ?
    (target.edit.insert.length > target.edit.to - target.edit.from ? 1 : -1) : direction;
  if (!tr || !tr.docChanged || !ensureSyntaxTree(tr.state, tr.newDoc.length, 5000) ||
      !sourceBoundaryRoles(tr.state) ||
      !targets.every(target => admitsTarget(target, tr.state, tr.changes, directionOf(target), direction === 'automatic')) ||
      !preservesAffectedSource(state, tr.state, tr.changes, changeSet, targets, direction)) return;
  const repair = admittedIndentationStructuralRepair(state, changeSet, tr.changes);
  if (!repair || tr.annotation(Transaction.userEvent) !== (inSemanticBlockMode(state) ? userEvent + '.block' : userEvent) ||
      tr.annotation(Transaction.addToHistory) === false) return;
  if (!inSemanticBlockMode(state)) {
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

/** Retain CM6's language-driven auto-reindent for Mod-Alt-backslash.
 * Run its real command on a disposable mounted-grammar state, then
 * admit the exact whitespace proposal as one batch. */
export const markdownReindentSelection: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly || !ensureSyntaxTree(state, state.doc.length, 5000) || !sourceBoundaryRoles(state)) return true;
  const scratch = createMarkdownProofState(state, state.changes([]), {
    selection: state.selection,
    extensions: [
      EditorState.allowMultipleSelections.of(state.facet(EditorState.allowMultipleSelections)),
      EditorState.tabSize.of(state.tabSize),
      indentUnit.of(state.facet(indentUnit)),
      ...state.facet(indentService).map(service => indentService.of(service)),
    ],
  });
  if (!scratch) return true;
  let proposal = scratch.doc;
  indentSelection({ state: scratch, dispatch: tr => { proposal = tr.newDoc; } });
  if (proposal.eq(state.doc) || proposal.lines !== state.doc.lines) return true;
  const targets: IndentationTarget[] = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n), next = proposal.line(n);
    if (line.text === next.text) continue;
    const oldPrefix = /^[ \t]*/.exec(line.text)![0], newPrefix = /^[ \t]*/.exec(next.text)![0];
    // Mixed-tab arithmetic remains an open decision. Do not choose new
    // automatic rewrite semantics while that decision is outstanding.
    if (oldPrefix.includes('\t') || newPrefix.includes('\t') ||
        line.text.slice(oldPrefix.length) !== next.text.slice(newPrefix.length) ||
        isStructuralSeparatorAt(state, line.from) || intersectsSemanticFold(state, line.from, line.to)) return true;
    targets.push(indentationTarget(state, { from: line.from, to: line.from + oldPrefix.length, insert: newPrefix }));
  }
  const changes = state.changes(targets.map(target => target.edit));
  if (!changes.apply(state.doc).eq(proposal)) return true;
  const provisional = createMarkdownProofState(state, changes);
  if (!provisional || !sourceBoundaryRoles(provisional) ||
      !targets.every(target => admitsTarget(target, provisional, changes,
        target.edit.insert.length > target.edit.to - target.edit.from ? 1 : -1, true))) return true;
  dispatchAdmittedIndentation(state, dispatch, targets, 'automatic');
  return true;
};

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
      { key: 'Tab', run: markdownIndentMore },
      { key: 'Shift-Tab', run: markdownIndentLess },
      { key: 'Mod-Alt-\\', run: markdownReindentSelection },
    ])
  );
}
