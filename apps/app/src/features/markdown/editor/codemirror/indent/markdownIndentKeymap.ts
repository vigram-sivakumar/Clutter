import {
  EditorState,
  Prec,
  countColumn,
  Transaction,
  type ChangeDesc,
  type ChangeSet,
  type Extension,
  type Line,
  type StateCommand,
} from '@codemirror/state';
import { ensureSyntaxTree, indentService, indentUnit, syntaxTree } from '@codemirror/language';
import { indentSelection } from '@codemirror/commands';
import { keymap } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { planOrderedListNormalization } from '../list/orderedListTabNormalization';
import { createMarkdownProofState } from '../markdownLanguage';
import { INDENT_STEP_SPACES, resolveLineIndentContext } from './markdownIndentContext';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { intersectsSemanticFold, selectedSemanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { createSelectedTextBlockTransaction } from '../semanticBlockSelection/ownedBlockTransaction';
import { blockIndexAt, isParsedRootBlockKind, isStructuralSeparatorAt, sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { lineOwnsListIndent } from '../list/listLineOwnership';
import { preservesProtectedTextJoins } from '../blockOwnership/sourceLineBoundaries';
import { admittedIndentationStructuralRepair } from '../blockOwnership/structuralNormalization';
import { snapRootSelection } from '../table/tableRootSelectionSnap';
import { planRootCaretRepair } from '../semanticBlockSelection/rootCaretAdmission';
import { classifyMarkerNode, hasTaskChild, listItemMarker, listMarkAt, separatorRangeAfter } from '../blockOwnership/listMarkerSource';
import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { isStandaloneEmbed } from '../blockOwnership/standaloneMediaSource';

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

type IndentEdit = { from: number; to: number; insert: string };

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

function listItemAtMarker(state: EditorState, markerFrom: number): SyntaxNode | null {
  const marker = listMarkAt(state, markerFrom);
  return marker?.from === markerFrom ? marker.parent : null;
}

/** Whether a list item has an item to nest under: an earlier item in its list, or a list directly before its list. */
function hasItemToNestUnder(state: EditorState, markerFrom: number): boolean {
  const item = listItemAtMarker(state, markerFrom);
  if (!item) return false;
  if (item.prevSibling) {
    return true;
  }
  const before = item.parent?.prevSibling;
  return !!before && isListContainerNode(before.name);
}

/** Canonical grammar names also identify nested constructs; the root
 * partition alone would hide a heading or quote inside a list item. */
function indentationOwner(state: EditorState, line: Line): { kind: string; node: SyntaxNode } | null {
  const probe = line.from + /^[ \t]*/.exec(line.text)![0].length;
  const leaf = syntaxTree(state).resolve(probe, 1);
  // Later explicit quote marks can be children of the preceding
  // Paragraph in the grammar. Their owner is still the enclosing quote,
  // not that paragraph. Use the actual marker (not a raw > spelling)
  // so a literal code line or lazy unmarked prose is not reclassified.
  if (leaf.name === 'QuoteMark' && leaf.from === probe) {
    for (let node: SyntaxNode | null = leaf.parent; node; node = node.parent) {
      if (node.name === 'Blockquote') return { kind: node.name, node };
    }
  }
  // Table rows, including delimiter and body rows, belong to the
  // table's source owner rather than the root text indentation command.
  for (let node: SyntaxNode | null = leaf; node; node = node.parent) {
    if (node.name === 'Table') return { kind: node.name, node };
  }
  for (let node: SyntaxNode | null = leaf; node; node = node.parent) {
    if ((node.name === 'Embed' || node.name === 'Image') && isStandaloneEmbed(state, node)) {
      return { kind: node.name, node };
    }
    if (node.name === 'Task') return { kind: 'Paragraph', node };
    if (isParsedRootBlockKind(node.name) && node.name !== 'ListItem' && node.name !== 'EmojiList') {
      return { kind: node.name, node };
    }
  }
  return null;
}

/** Prose can indent into an earlier text flow or an already-open
 * container, but cannot manufacture a parent from its own first line. */
function hasParagraphDestination(owner: SyntaxNode, line: Line): boolean {
  for (let node: SyntaxNode | null = owner; node; node = node.parent) {
    if (node.from < line.from &&
        ['Paragraph', 'Task', 'ListItem', 'Blockquote'].includes(node.name)) return true;
  }
  return false;
}

/** Compare a real list marker through the existing source classifier,
 * including task identity. Every committed indentation retains it. */
function listIdentity(state: EditorState, markerFrom: number) {
  const item = listItemAtMarker(state, markerFrom);
  const marker = item && listItemMarker(item);
  const kind = marker && classifyMarkerNode(marker, state);
  if (!item || !marker || !kind) return null;
  // Ordered-list normalization may rewrite digits, but not the
  // delimiter, checkbox, metadata or any other selected source bytes.
  return { kind, task: hasTaskChild(item), source: state.sliceDoc(
    kind === 'ordered' ? marker.to - 1 : marker.from, state.doc.lineAt(marker.from).to) };
}

type IndentationTarget = {
  readonly edit: IndentEdit;
  readonly line: Line;
  readonly context: ReturnType<typeof resolveLineIndentContext>;
  readonly owner: ReturnType<typeof indentationOwner>;
  readonly list: ReturnType<typeof listIdentity>;
  readonly nestable: boolean;
};

function indentationTarget(state: EditorState, edit: IndentEdit): IndentationTarget {
  const line = state.doc.lineAt(edit.from);
  const context = resolveLineIndentContext(state, line);
  return {
    edit, line, context,
    owner: line.text.trim() ? indentationOwner(state, line) : null,
    list: context.kind === 'list' ? listIdentity(state, context.markerFrom) : null,
    nestable: context.kind === 'list' && hasItemToNestUnder(state, context.markerFrom),
  };
}

/** Map the content end, not the line start: structural reconciliation
 * may insert a reserved newline immediately before the edited line. */
function mappedIndentLine(next: EditorState, mapping: ChangeDesc, line: Line): Line {
  return next.doc.lineAt(mapping.mapPos(line.to, line.from === line.to ? 1 : -1));
}

/** Protect the entire delimiter pair, not just the selected line's
 * boolean role. A dedented opener must not swallow following content;
 * a dedented closer must not orphan its original fence. Setext headings
 * likewise keep the full paired source span. */
function preservesPairedOwner(before: SyntaxNode, after: SyntaxNode, mapping: ChangeDesc): boolean {
  if (after.from !== mapping.mapPos(before.from, 1) || after.to !== mapping.mapPos(before.to, -1)) return false;
  if (before.name !== 'FencedCode') return true;
  const marks = before.getChildren('CodeMark'), nextMarks = after.getChildren('CodeMark');
  return marks.length === nextMarks.length && marks.every((mark, i) =>
    nextMarks[i]!.from === mapping.mapPos(mark.from, 1) &&
    nextMarks[i]!.to === mapping.mapPos(mark.to, -1));
}

/** One admission predicate for both directions and both revisions.
 * The root filters may adjust gaps/numbering, but must not undo the
 * command's approved block identity or leading-whitespace intent. */
function admitsTarget(target: IndentationTarget, next: EditorState, mapping: ChangeDesc,
  direction: 1 | -1, automatic = false): boolean {
  const line = mappedIndentLine(next, mapping, target.line);
  if (/^[ \t]*/.exec(line.text)![0] !== target.edit.insert ||
      isStructuralSeparatorAt(next, line.from)) return false;
  // A table may remain a valid parsed Table after arbitrary row
  // whitespace changes. Same-kind survival is not admission: its
  // cell transport/structural commands own such edits.
  if (target.owner?.kind === 'Table') return false;
  if (!target.line.text.trim()) return !line.text.trim();
  const context = resolveLineIndentContext(next, line);
  if (target.context.kind === 'list') {
    if (context.kind === 'list') {
      const identity = listIdentity(next, context.markerFrom);
      return !!target.list && !!identity &&
        target.list.kind === identity.kind && target.list.task === identity.task &&
        target.list.source === identity.source;
    }
    // Never commit a transient paragraph or literal code in place
    // of a list marker. The proposal owner may try the next valid level.
    return false;
  }
  if (line.text.slice(target.edit.insert.length) !== target.line.text.slice(target.edit.to - target.line.from)) return false;
  const after = indentationOwner(next, line);
  if (!target.owner) return false;
  if (!automatic && direction === -1 && target.owner.kind === 'CodeBlock') {
    // Dedent of existing literal code is the approved type-transition
    // exception. The final proof still requires recognised source.
    return !!after || (context.kind === 'list' && !!listIdentity(next, context.markerFrom));
  }
  if (!after || target.owner.kind !== after.kind) return false;
  if (direction === 1 && after.kind === 'Paragraph' && !hasParagraphDestination(after.node, line)) return false;
  if (after.kind === 'FencedCode' || after.kind.startsWith('SetextHeading')) {
    return preservesPairedOwner(target.owner.node, after.node, mapping);
  }
  return true;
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

/** Actual continuation ownership, not merely CommonMark lazy ancestry.
 * Marker lines can reparent under the source-local list contract; an
 * unedited genuine continuation must keep its own marker owner. */
function genuineListParent(state: EditorState, line: Line, owner: SyntaxNode): Line | null {
  for (let node: SyntaxNode | null = owner; node; node = node.parent) {
    if (node.name !== 'ListItem' || !lineOwnsListIndent(state, node, line)) continue;
    const marker = listItemMarker(node);
    if (marker) return state.doc.lineAt(marker.from);
  }
  return null;
}

function ownerKey(node: SyntaxNode): string {
  return node.name + ':' + node.from + ':' + node.to;
}

/** Prove every original physical line against the command's planned
 * bytes, including the existing renumbering plan. The only additional
 * physical lines may be canonical reserved separators. Previously
 * editable or literal whitespace cannot disappear into a hidden gap.
 * Check unselected block identity as well as bytes: a valid Markdown
 * parse alone is not proof that surrounding source survived the edit. */
function preservesAffectedSource(state: EditorState, next: EditorState, mapping: ChangeDesc,
  planned: ChangeSet, targets: readonly IndentationTarget[], direction: 1 | -1 | 'automatic'): boolean {
  const previous = sourceBoundaryRoles(state), final = sourceBoundaryRoles(next);
  if (!previous || !final || !preservesProtectedTextJoins(state, next, mapping)) return false;
  const expected = planned.apply(state.doc);
  if (expected.lines !== state.doc.lines) return false;
  const selected = new Set(targets.map(target => target.line.from));
  const dedentedCode = new Set(targets.flatMap(target =>
    direction === -1 && target.owner?.kind === 'CodeBlock' ? [ownerKey(target.owner.node)] : []));
  // A list's canonical contiguous prefix can include ambiguous lazy
  // prose before its last genuine descendant. Explicitly dedenting that
  // final paragraph can shorten the prefix and release those lazy lines.
  // This is not permission to detach any unedited genuine descendant or
  // absorb an unrelated paragraph on Tab. Prove the same marker owner
  // survives and the selected final paragraph really leaves that owner.
  const releasedLazyTailOwners = new Set<number>();
  if (direction === -1) for (const target of targets) {
    const unit = previous.raw[blockIndexAt(previous.raw, target.line.from)];
    if (unit?.kind !== 'ListItem' || target.line.to !== unit.to ||
        target.owner?.kind !== 'Paragraph' || target.context.kind !== 'paragraph' ||
        !genuineListParent(state, target.line, target.owner.node)) continue;
    const mapped = mappedIndentLine(next, mapping, target.line);
    const result = final.raw[blockIndexAt(final.raw, mapped.from)];
    const after = indentationOwner(next, mapped);
    if (result?.kind !== 'Paragraph' || after?.kind !== 'Paragraph' ||
        genuineListParent(next, mapped, after.node)) continue;
    const rootLine = state.doc.lineAt(unit.from);
    const mappedRoot = mappedIndentLine(next, mapping, rootLine);
    const remaining = final.raw[blockIndexAt(final.raw, mappedRoot.from)];
    const markerBefore = resolveLineIndentContext(state, rootLine);
    const markerAfter = resolveLineIndentContext(next, mappedRoot);
    if (remaining?.kind === 'ListItem' && remaining.from === mappedRoot.from &&
        remaining.to < mapped.from &&
        markerBefore.kind === 'list' && markerAfter.kind === 'list' &&
        mapping.mapPos(markerBefore.markerFrom, 1) === markerAfter.markerFrom) {
      releasedLazyTailOwners.add(unit.from);
    }
  }
  const seen = new Set<number>();
  const retainedReserved = new Set<number>();
  const checkedPairs = new Set<string>();

  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    const originalUnit = previous.raw[blockIndexAt(previous.raw, line.from)];
    const mapped = mappedIndentLine(next, mapping, line);
    const actualUnit = final.raw[blockIndexAt(final.raw, mapped.from)];
    const reserved = actualUnit !== undefined && final.structural.has(actualUnit);
    if (originalUnit && previous.structural.has(originalUnit)) {
      // The gap owner may remove/reposition a reserved line. It cannot
      // turn it into extra editable source or rewrite its literal text.
      if (reserved && mapped.text === line.text) retainedReserved.add(mapped.from);
      continue;
    }
    if (seen.has(mapped.from) || reserved || mapped.text !== expected.line(n).text) return false;
    seen.add(mapped.from);
    if (selected.has(line.from) || !line.text.trim()) continue;

    const beforeContext = resolveLineIndentContext(state, line);
    const afterContext = resolveLineIndentContext(next, mapped);
    if (beforeContext.kind === 'list') {
      if (afterContext.kind !== 'list') return false;
      const before = listIdentity(state, beforeContext.markerFrom);
      const after = listIdentity(next, afterContext.markerFrom);
      if (!before || !after || before.kind !== after.kind || before.task !== after.task ||
          before.source !== after.source) return false;
      // Existing source-local marker reparenting is intentional; the
      // unselected marker and its bytes must survive, not its depth.
      continue;
    }
    const before = indentationOwner(state, line), after = indentationOwner(next, mapped);
    if (!before) return false;
    // A partially dedented literal code block may split/reveal the
    // remaining lines of that SAME old owner (standard Markdown).
    if (before.kind === 'CodeBlock' && dedentedCode.has(ownerKey(before.node))) {
      if (!after && !(afterContext.kind === 'list' && listIdentity(next, afterContext.markerFrom))) return false;
      continue;
    }
    if (!after || before.kind !== after.kind) return false;

    const parent = genuineListParent(state, line, before.node);
    const nextParent = genuineListParent(next, mapped, after.node);
    if (originalUnit?.kind !== actualUnit?.kind) {
      // The old conservative prefix is derived, not a genuine parent
      // relationship for this lazy line. Exact bytes and protected joins
      // were checked above; do not allow the inverse absorption or a
      // release of any actually nested line.
      if (originalUnit?.kind !== 'ListItem' || actualUnit?.kind !== 'Paragraph' ||
          before.kind !== 'Paragraph' || parent || nextParent ||
          !releasedLazyTailOwners.has(originalUnit.from)) return false;
    }
    if (parent && (!nextParent || mappedIndentLine(next, mapping, parent).from !== nextParent.from)) return false;

    // A fence, Setext heading or table may be affected by edits on a
    // different physical line. Reuse the paired-owner proof, once per
    // owner, including nested fences. Ordinary prose/list containers
    // can legitimately change extent under admitted nesting.
    if (before.kind === 'FencedCode' || before.kind === 'Table' || before.kind.startsWith('SetextHeading')) {
      const key = ownerKey(before.node);
      if (!checkedPairs.has(key)) {
        if (!preservesPairedOwner(before.node, after.node, mapping)) return false;
        checkedPairs.add(key);
      }
    }
  }

  // Account for all newly present lines: a filter cannot insert an
  // unrequested paragraph, editable blank, or nonempty reserved source.
  for (let n = 1; n <= next.doc.lines; n++) {
    const line = next.doc.line(n);
    if (seen.has(line.from)) continue;
    if (!isStructuralSeparatorAt(next, line.from) ||
        (line.text !== '' && !retainedReserved.has(line.from))) return false;
  }
  return true;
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
