import {
  EditorState,
  Prec,
  type ChangeSpec,
  type Extension,
  type Line,
  type StateCommand,
} from '@codemirror/state';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { keymap } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { planOrderedListNormalization } from '../list/orderedListTabNormalization';
import { markdownLanguageExtension } from '../markdownLanguage';
import { INDENT_STEP_SPACES, resolveLineIndentContext } from './markdownIndentContext';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { selectedSemanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { createSelectedTextBlockTransaction } from '../semanticBlockSelection/ownedBlockTransaction';
import { isParsedRootBlockKind } from '../blockOwnership/sourceBlockPartition';
import { isStandaloneEmbed } from '../blockOwnership/standaloneMediaSource';

/** Markdown-aware Tab/Shift-Tab. Arithmetic stays source-local and uses
 * the canonical four-space unit and five-level ceiling. Tab admits only
 * edits preserving parsed block identity and a real indentation
 * destination. Existing code and blank lines remain indentable; the
 * wide-marker list exception is retained. Ordered renumbering follows
 * admitted edits in the same root transaction. Shift-Tab is unchanged.
 */

const MAX_INDENT_LEVELS = 5;
const MAX_INDENT_SPACES = MAX_INDENT_LEVELS * INDENT_STEP_SPACES;

function lineIndentChange(line: Line, direction: 1 | -1): ChangeSpec | null {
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

const NESTABLE_LIST_NAMES: ReadonlySet<string> = new Set(['BulletList', 'OrderedList', 'EmojiList']);

/** Whether a list item has an item to nest under: an earlier item in its list, or a list directly before its list. */
function hasItemToNestUnder(state: EditorState, markerFrom: number): boolean {
  let item: SyntaxNode | null = syntaxTree(state).resolveInner(markerFrom, 1);
  while (item && item.name !== 'ListItem') {
    item = item.parent;
  }
  if (!item) {
    return true;
  }
  if (item.prevSibling) {
    return true;
  }
  const before = item.parent?.prevSibling;
  return !!before && NESTABLE_LIST_NAMES.has(before.name);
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

function isFenceMarkerLine(state: EditorState, owner: SyntaxNode, line: Line): boolean {
  return owner.getChildren('CodeMark').some(mark => state.doc.lineAt(mark.from).from === line.from);
}

/** Extend the existing provisional-parse list admission pass. Reparse
 * after refusing the earliest unsafe edit so the selected lines below
 * it can still nest. Retain wide ordered-marker intermediate presses.
 */
function admitStructuralIndentation(state: EditorState, edits: ChangeSpec[]): ChangeSpec[] {
  if (!edits.length || !ensureSyntaxTree(state, state.doc.length, 5000)) return [];
  let kept = edits as { from: number; to: number; insert: string }[];
  const nestable = new Map<number, boolean>();
  const owners = new Map<number, ReturnType<typeof indentationOwner>>();
  for (const edit of kept) {
    const line = state.doc.lineAt(edit.from);
    if (!line.text.trim()) continue;
    const context = resolveLineIndentContext(state, line);
    if (context.kind === 'list') {
      nestable.set(edit.from, hasItemToNestUnder(state, context.markerFrom));
    } else {
      owners.set(edit.from, indentationOwner(state, line));
    }
  }
  if (!nestable.size && !owners.size) return edits;

  while (kept.length) {
    const changeSet = state.changes(kept);
    const provisional = EditorState.create({
      doc: changeSet.apply(state.doc),
      extensions: [markdownLanguageExtension()],
    });
    if (!ensureSyntaxTree(provisional, provisional.doc.length, 5000)) return [];
    const mappedLine = (edit: { from: number }) =>
      provisional.doc.lineAt(changeSet.mapPos(edit.from, -1));
    const nextContext = (edit: { from: number }) =>
      resolveLineIndentContext(provisional, mappedLine(edit));
    const stopsBeingAListItem = (edit: { from: number }) =>
      nestable.has(edit.from) && nextContext(edit).kind !== 'list';

    const stuck = kept.filter(edit => stopsBeingAListItem(edit) && !nestable.get(edit.from));
    let refused = stuck.length ? Math.min(...stuck.map(edit => edit.from)) : undefined;
    if (refused === undefined) {
      const invalid = kept.filter(edit => {
        if (!owners.has(edit.from)) return false;
        const before = owners.get(edit.from);
        const line = mappedLine(edit);
        const after = indentationOwner(provisional, line);
        if (!before || !after || before.kind !== after.kind) return true;
        if (before.kind === 'Paragraph') return !hasParagraphDestination(after.node, line);
        if (before.kind === 'FencedCode') {
          // Closing fence can become literal text while the outer
          // FencedCode node survives. Preserve delimiter roles.
          return isFenceMarkerLine(state, before.node, state.doc.lineAt(edit.from)) !==
            isFenceMarkerLine(provisional, after.node, line);
        }
        return false;
      });
      if (invalid.length) refused = Math.min(...invalid.map(edit => edit.from));
    }
    if (refused !== undefined) {
      kept = kept.filter(edit => edit.from !== refused);
      continue;
    }
    const next = kept.filter(edit => !(stopsBeingAListItem(edit) && nextContext(edit).kind === 'code'));
    if (next.length === kept.length) return kept;
    kept = next;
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
    const seenLines = new Set<number>();
    const changes: ChangeSpec[] = [];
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
          const change = lineIndentChange(line, direction);
          if (change) {
            changes.push(change);
          }
        }
        pos = line.to + 1;
      }
    }

    const edits = direction === 1 ? admitStructuralIndentation(state, changes) : changes;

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
      if (semantic) {
        // Only same-kind canonical edits are admitted; list reparenting
        // or unrelated renumbering cannot silently consume selection.
        const tr = createSelectedTextBlockTransaction(state, allChanges,
          direction === 1 ? 'input.indent.block' : 'delete.dedent.block', allowedKinds);
        if (tr) dispatch(tr);
        return true;
      }
      const changeSet = state.changes(allChanges);
      dispatch(
        state.update({
          changes: allChanges,
          // Tab's changes are pure insertions of new leading whitespace.
          // CM6's default selection mapping (`assoc = -1`, used whenever
          // a transaction leaves `selection` unset) keeps a position that
          // sits exactly at an insertion point *behind* the inserted
          // text — so a caret at true content-start (no existing
          // indentation before it) stayed put while the indentation was
          // inserted in front of it. Mapping the selection forward
          // through the same `changeSet` with `assoc = 1` instead keeps
          // the caret attached to the content it was next to, matching
          // the already-correct behavior at every other caret position.
          // Shift-Tab's changes are replacements/deletions, not pure
          // insertions at the caret, so its default mapping is already
          // correct and is left untouched. Mapped through `changeSet`
          // (the *combined* whitespace + normalization changes), not just
          // the whitespace-only `changes` array, so the caret still lands
          // correctly on the rare press whose own line got renumbered too.
          selection: direction === 1 ? state.selection.map(changeSet, 1) : undefined,
          userEvent: direction === 1 ? 'input.indent' : 'delete.dedent',
        })
      );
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
