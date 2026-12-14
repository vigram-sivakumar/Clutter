import {
  Prec,
  type EditorState,
  type ChangeDesc,
  type Extension,
  type Line,
  type StateCommand,
} from '@codemirror/state';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { keymap } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { planOrderedListNormalization } from '../list/orderedListTabNormalization';
import { createMarkdownProofState } from '../markdownLanguage';
import { INDENT_STEP_SPACES, resolveLineIndentContext } from './markdownIndentContext';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { intersectsSemanticFold, selectedSemanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { createSelectedTextBlockTransaction } from '../semanticBlockSelection/ownedBlockTransaction';
import { isParsedRootBlockKind, isStructuralSeparatorAt, sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { classifyMarkerNode, hasTaskChild, listItemMarker, listMarkAt } from '../blockOwnership/listMarkerSource';
import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { isStandaloneEmbed } from '../blockOwnership/standaloneMediaSource';

/** Markdown-aware Tab/Shift-Tab. Arithmetic stays source-local and uses
 * the canonical four-space unit and five-level ceiling. Both directions
 * use the same structural admission and final transaction proof. Tab
 * requires a valid destination; dedent can expose literal code syntax.
 * Existing editable blanks, code bodies and the wide-marker exception
 * remain available. Reserved separators are never indentation targets.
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
  for (let node: SyntaxNode | null = syntaxTree(state).resolve(probe, 1); node; node = node.parent) {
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
 * including task identity. The historical intermediate Tab exception is
 * deliberately kept in admission until its contract decision is resolved. */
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
function admitsTarget(target: IndentationTarget, next: EditorState, mapping: ChangeDesc, direction: 1 | -1): boolean {
  const line = mappedIndentLine(next, mapping, target.line);
  if (/^[ \t]*/.exec(line.text)![0] !== target.edit.insert ||
      isStructuralSeparatorAt(next, line.from)) return false;
  if (!target.line.text.trim()) return !line.text.trim();
  const context = resolveLineIndentContext(next, line);
  if (target.context.kind === 'list') {
    if (context.kind === 'list') {
      const identity = listIdentity(next, context.markerFrom);
      return !!target.list && !!identity &&
        target.list.kind === identity.kind && target.list.task === identity.task &&
        target.list.source === identity.source;
    }
    // Retain the existing intermediate Tab allowance for a list that
    // can nest but has not yet reached its marker's content column.
    return direction === 1 && target.nestable && context.kind !== 'code' &&
      line.text.slice(target.edit.insert.length) === target.line.text.slice(target.edit.to - target.line.from);
  }
  if (line.text.slice(target.edit.insert.length) !== target.line.text.slice(target.edit.to - target.line.from)) return false;
  const after = indentationOwner(next, line);
  if (!target.owner) return false;
  if (direction === -1 && target.owner.kind === 'CodeBlock') {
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
    const invalid = stuck.length ? stuck : refusedTargets.filter(target =>
      !(direction === 1 && target.context.kind === 'list' && target.nestable && contextOf(target) === 'code'));
    if (invalid.length) {
      const refused = Math.min(...invalid.map(target => target.edit.from));
      kept = kept.filter(target => target.edit.from !== refused);
      continue;
    }
    const refused = new Set(refusedTargets);
    const admitted = kept.filter(target => !refused.has(target));
    kept = admitted;
  }
  return kept;
}

/** The final filtered transaction, not the scratch tree, is admission.
 * Keep every previously editable blank as a distinct surviving physical
 * line. The shared gap planner may remove old reserved separators, never
 * editable ones. This is a command proof, not another gap planner. */
function preservesEditableBlanks(state: EditorState, next: EditorState, mapping: ChangeDesc,
  targets: readonly IndentationTarget[]): boolean {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return false;
  const edits = new Map(targets.map(target => [target.line.from, target.edit.insert]));
  const seen = new Set<number>();
  for (const unit of roles.editable) {
    if (unit.kind !== 'BlankLine') continue;
    const line = state.doc.lineAt(unit.from);
    const mapped = mappedIndentLine(next, mapping, line);
    if (seen.has(mapped.from) || isStructuralSeparatorAt(next, mapped.from) ||
        mapped.text !== (edits.get(line.from) ?? line.text)) return false;
    seen.add(mapped.from);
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
    const allowedKinds = ['Paragraph', 'ListItem'];
    const ranges = semantic ? (selectedSemanticBlocks(state) ?? []).filter(unit => allowedKinds.includes(unit.kind)) :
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
    const edits = targets.map(target => target.edit);

    if (edits.length) {
      // Phase C/D (docs/editor/list-item-contract.md §16.8, §20):
      // `planOrderedListNormalization` never influences the whitespace
      // change above — it only ever *reads* it (as opaque `{from,to,
      // insert}` data) to find which lines were touched, reparses a
      // throwaway provisional state to see whether any touched line's
      // own `OrderedList` membership genuinely changed, and — only then —
      // plans the digit-run rewrites needed to keep both the list it left
      // and the list it joined internally consistent. Composed into the
      // *same* `edits` array so the whitespace edit and any numbering
      // fix-up dispatch as one transaction, one undo step, exactly like
      // every other list-editing fix in this codebase.
      const normalizeEdits = planOrderedListNormalization(state, edits);
      const allChanges = normalizeEdits.length ? [...edits, ...normalizeEdits] : edits;
      const changeSet = state.changes(allChanges);
      const tr = semantic
        ? createSelectedTextBlockTransaction(state, allChanges,
            direction === 1 ? 'input.indent.block' : 'delete.dedent.block', allowedKinds)
        : state.update({
            changes: changeSet,
            // Tab keeps the caret attached to the text after insertion.
            // Dedent retains native mapping through removed whitespace.
            selection: direction === 1 ? state.selection.map(changeSet, 1) : undefined,
            userEvent: direction === 1 ? 'input.indent' : 'delete.dedent',
          });
      if (!tr || !tr.docChanged ||
          !ensureSyntaxTree(tr.state, tr.newDoc.length, 5000) || !sourceBoundaryRoles(tr.state) ||
          !targets.every(target => admitsTarget(target, tr.state, tr.changes, direction)) ||
          !preservesEditableBlanks(state, tr.state, tr.changes, targets)) return true;
      dispatch(tr);
    }

    return true;
  };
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
      { key: 'Tab', run: markdownIndentMore },
      { key: 'Shift-Tab', run: markdownIndentLess },
    ])
  );
}
