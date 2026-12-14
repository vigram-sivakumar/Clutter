import { syntaxTree } from '@codemirror/language';
import { countColumn, type EditorState } from '@codemirror/state';
import { MARKDOWN_INDENT_COLUMNS, leadingIndentColumns } from '@shared/markdownIndentation';
import type { SyntaxNode } from '@lezer/common';

import { computeListItemDescendantRange } from './listItemDescendantRange';

/**
 * One `{from, to, insert}` digit-run rewrite, in whatever document's
 * coordinates the caller is currently working in. Deliberately the same
 * shape CM6's own `ChangeSpec` uses (a plain object, not a class) so
 * every call site can pass these straight into `state.changes([...])`
 * alongside any other edit, exactly as already done throughout this
 * codebase's list-editing commands.
 */
export interface RenumberEdit {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

/**
 * `renumberList`'s own tolerance for a digit-width change on a multi-line
 * item, before its descendant content's indentation falls out of
 * alignment — confirmed empirically (a programmatic sweep of zero-padded
 * markers shrinking `9.`/`10.`-style pairs at every content-column width
 * from 4 through 9) and consistent with the general nesting-tolerance
 * window a physical line's content stays inside a list item's own nested
 * block for any indentation from that item's content column up to *3
 * columns past it*, falling into CommonMark's Rule #5 laziness (silently
 * absorbed as plain continuation text) beyond that. `3` here is that same
 * constant, not a new one.
 *
 * Originally derived and shipped in `markdownEnterKeymap.ts`
 * (docs/editor/list-item-contract.md §15); moved to this neutral module
 * so Tab/Shift-Tab's own numbering normalizer can reuse the identical
 * rule without making the Enter module the owner of functionality now
 * shared by Tab, Backspace, and Enter alike.
 */
export const MAX_SAFE_SHRINK_COLUMNS = 3;

/**
 * True when `[from, to)` is exactly the digit run of some `ListMark` in
 * `state`'s own tree, that `ListMark`'s own `ListItem` spans more than
 * one physical line (i.e. genuinely owns descendant content — a nested
 * list, a multi-line paragraph — whose own leading whitespace was
 * calibrated to this item's *current* content column, not a re-derived
 * one; a single-line item has nothing that could fall out of alignment
 * regardless of width), **and** the specific width change is not provably
 * safe.
 *
 * `insertedLength` is deliberately compared against the digit run's own
 * `to - from` rather than re-deriving "old width" a second way, so a
 * caller passing mismatched values can't silently disagree with what
 * this function is actually checking.
 *
 * **Growth** (`insertedLength > oldWidth`, e.g. `9`→`10`): always risky
 * for a multi-line item. A newly-widened item's content column only ever
 * *increases*, and a descendant authored at exactly the old column (the
 * common case) has zero margin: even a 1-column growth drops it below the
 * new column.
 *
 * **Shrink** (`insertedLength < oldWidth`, e.g. `10`→`9`, or a
 * zero-padded `"0010."`→`"9."`): risky only when the shrink's own
 * magnitude exceeds `MAX_SAFE_SHRINK_COLUMNS`.
 *
 * Callers: Enter's `continueMarkupPreservingStructure` (guards upstream
 * `renumberList`'s own rewrite), Backspace's `renumberSequentialTail`
 * (below, shared with the empty-item and whole-item-selection deletion
 * cases), and Tab/Shift-Tab's ordered-list membership-change normalizer
 * (`orderedListTabNormalization.ts`) — every site that ever writes a new
 * literal number into a `ListMark`'s digit run must gate that write
 * through this function first, regardless of which command triggered it.
 */
export function isRiskyRenumberRewrite(
  state: EditorState,
  from: number,
  to: number,
  insertedLength: number
): boolean {
  let risky = false;
  syntaxTree(state).iterate({
    enter: (node) => {
      if (risky || node.name !== 'ListItem') {
        return;
      }
      const marker = node.node.firstChild;
      if (!marker || marker.name !== 'ListMark') {
        return;
      }
      if (marker.from !== from || marker.to - 1 !== to) {
        return;
      }
      // **Never `state.doc.lineAt(node.to)` directly** — the raw
      // `ListItem` node's own `.to` can be inflated past its genuine
      // content by CommonMark lazy continuation (an unrelated,
      // zero-indent sibling line with no blank line before it), the exact
      // boundary problem `listItemDescendantRange.ts` exists to correct.
      // `computeListItemDescendantRange` re-derives the item's real boundary via the
      // shared physical-line indentation scan,
      // returning `null` when there is no genuine descendant past the
      // marker's own line — that's a real single-line item for this
      // check's own purposes, not a multi-line one merely because a
      // sibling happened to glue itself onto the same raw node.
      const multiLine = computeListItemDescendantRange(state, state.doc.lineAt(node.from)) !== null;
      if (!multiLine) {
        return;
      }
      const oldWidth = to - from;
      const delta = insertedLength - oldWidth;
      risky = delta > 0 || -delta > MAX_SAFE_SHRINK_COLUMNS;
    },
  });
  return risky;
}

/**
 * True when every direct non-`Paragraph`, non-`ListMark` child of
 * `listItem` — a genuine nested block: `OrderedList`, `BulletList`,
 * `Blockquote`, `FencedCode`, etc. — has enough of its own indentation
 * margin to survive `listItem`'s own marker growing by `widthDelta`
 * columns from `oldContentColumn`.
 *
 * Exists specifically because `isRiskyRenumberRewrite`'s own "any digit-
 * width growth on a multi-line item is risky" policy (above) is coarser
 * than it needs to be: it declines *any* growth on *any* multi-line item,
 * without ever checking how much indentation margin that item's own
 * content actually has. The real, structural rule (2026-08-31 investigation,
 * confirmed via a full-transaction prototype at 9→10/99→100/999→1000, at
 * top level and nested, with both `OrderedList` and `BulletList` children)
 * is purely a column comparison: a nested block's own recognition depends
 * on its leading indentation meeting the *enclosing* item's content
 * column, so growth is safe exactly when that indentation already meets
 * the *new*, grown content column (`oldContentColumn + widthDelta`) — and
 * unsafe when it doesn't (confirmed: a nested block sitting exactly at the
 * *old* content column, zero margin, is detached into a malformed sibling
 * by growth, or — at wider transitions — silently absorbed as plain
 * paragraph text). Every digit-width-crossing increment this codebase's
 * content-start split performs (`9→10`, `99→100`, `999→1000`, ...) grows
 * the marker by exactly one character — a fact of decimal arithmetic, not
 * a hardcoded assumption — but `widthDelta` is a real parameter here, not
 * a literal `1`, so this generalizes to any delta without modification.
 *
 * A `Paragraph` child is always skipped (never checked): a lazy-
 * continuation line's own recognition never depends on any specific
 * column at all (CommonMark's laziness rule — confirmed directly by
 * simulating growth against both zero-margin and wide-margin continuation
 * text at every width above: the tree is unaffected in every case). This
 * means a `listItem` whose only children are `Paragraph`s has nothing
 * left to check in the loop below and returns `true` — the pure-lazy-
 * continuation case falls out as a trivial degenerate case of this same
 * general rule, with no separate branch or special-casing needed.
 *
 * This function answers a strictly *narrower*, more precise question than
 * `isRiskyRenumberRewrite` — "does this specific item's own content shape
 * make *this specific* growth provably safe" — without changing what
 * `isRiskyRenumberRewrite` itself means for its own existing call sites
 * (Tab, Backspace's empty-item gap-closing, the ordinary end-of-line Enter
 * tail-shift): none of those are touched by this function at all. A
 * caller that finds this `true` may skip the `isRiskyRenumberRewrite` gate
 * entirely for that specific rewrite; a caller that finds this `false`
 * should keep using `isRiskyRenumberRewrite` exactly as before — this
 * function only ever *adds* a proven-safe exception, never removes an
 * existing protection.
 *
 * Reasons purely from the syntax tree's own child-node shape and real
 * column arithmetic (`countColumn`, the same tab-aware column utility
 * already used elsewhere in this codebase, e.g.
 * `markdownEnterKeymap.ts`'s own `exitEmptyIndentContinuation`) — no
 * digit-width special-casing, no depth assumption, no hardcoded
 * indentation constant: every value compared here is read from the real
 * document.
 */
export function nestedContentSurvivesGrowth(
  state: EditorState,
  listItem: SyntaxNode,
  oldContentColumn: number,
  widthDelta: number
): boolean {
  const requiredColumn = oldContentColumn + widthDelta;
  for (let child: SyntaxNode | null = listItem.firstChild; child; child = child.nextSibling) {
    if (child.name === 'ListMark' || child.name === 'Paragraph') {
      continue;
    }
    const line = state.doc.lineAt(child.from);
    const column = leadingIndentColumns(line.text);
    if (column < requiredColumn) {
      return false;
    }
  }
  return true;
}

/**
 * The digit-run rewrites needed to keep an already-sequential run of
 * `ListItem` siblings consistent after `anchor`'s own membership in that
 * run changed — `shift` items were removed after it (Backspace/Delete
 * deleting one or more items, or Tab/Shift-Tab moving one or more items
 * *out* of this list into a different one: `shift < 0`), or `shift`
 * items were inserted after it (Tab/Shift-Tab moving one or more items
 * *into* this list, immediately after `anchor`: `shift > 0`).
 *
 * `anchor` is never itself rewritten — its own original number seeds
 * `prevOriginal` for the sequential-run check, exactly matching upstream
 * `@codemirror/lang-markdown`'s own private `renumberList(after, doc,
 * changes, offset)`, which this reimplements against public
 * `@lezer/common` tree APIs (that function is not exported and cannot be
 * called directly — confirmed via the installed package's own `export`
 * list). `anchor.nextSibling` walks only `ListItem`s in the *same*
 * container as `anchor` — for a node inside an `OrderedList`, that means
 * only that same list's own other items, never crossing into a different
 * list, matching every other call site's own already-verified scoping.
 *
 * Each subsequent sibling is compared against the *previous* sibling's
 * own **original** literal number, never an already-rewritten one — an
 * intentionally irregular sequence (`1. / 5. / 9.`) is therefore never
 * touched at all beyond the first break, and every rewrite is filtered
 * through `isRiskyRenumberRewrite` before being included, so this can
 * never reintroduce the digit-width structural-corruption bug that guard
 * exists to prevent, regardless of which direction `shift` moves numbers.
 *
 * `anchor` and every sibling this walks must belong to `state`'s own
 * tree — callers normalizing a Tab/Shift-Tab-driven membership change
 * must pass the tree in which `anchor` and its untouched siblings are
 * both valid (in practice, the *original*, pre-indent-edit state: Tab
 * only ever rewrites a touched line's own leading whitespace, so every
 * sibling this function reads — never itself a touched line, by
 * construction of how callers use this — has an identical position and
 * literal text in the original document as before the indent change).
 */
/**
 * Extracts the literal numeric value of a `ListItem`'s own `ListMark`
 * digit run, or `null` if `item` isn't a digit-led ordered-list marker
 * (defensive only — every caller already walks an `OrderedList`'s own
 * children, which are guaranteed `ListMark`-led by the grammar). Moved
 * here (2026-08-30, marker-creation normalization) from
 * `orderedListTabNormalization.ts`'s own former private copy — a second
 * command (`orderedListMarkerCreation.ts`) now needs the identical
 * digit-run extraction, and this neutral module is already where
 * `isRiskyRenumberRewrite`/`renumberSequentialTail` moved for the same
 * reason (see this file's own earlier such move, referenced from
 * `markdownEnterKeymap.ts`): shared numbering primitives live in one
 * place, imported by every command that needs them, never re-derived
 * per call site.
 */
export function listItemLiteralNumber(
  state: EditorState,
  item: SyntaxNode
): { readonly marker: SyntaxNode; readonly digits: string; readonly literal: number } | null {
  if (item.name !== 'ListItem') return null;
  const marker = item.firstChild;
  if (!marker || marker.name !== 'ListMark') return null;
  const digitMatch = /^(\d+)(?=[.)])/.exec(state.doc.sliceString(marker.from, marker.to));
  if (!digitMatch) return null;
  const digits = digitMatch[1]!;
  return { marker, digits, literal: Number(digits) };
}

export function renumberSequentialTail(
  state: EditorState,
  anchor: SyntaxNode,
  shift: number
): RenumberEdit[] {
  const edits: RenumberEdit[] = [];
  let prevOriginal: number | null = null;

  for (let sib: SyntaxNode | null = anchor; sib; sib = sib.nextSibling) {
    if (sib.name !== 'ListItem') continue;
    const marker = sib.firstChild;
    if (!marker || marker.name !== 'ListMark') break;
    const digitMatch = /^(\d+)(?=[.)])/.exec(state.doc.sliceString(marker.from, marker.to));
    if (!digitMatch) break;
    const digits = digitMatch[1]!;
    const original = Number(digits);

    if (prevOriginal === null) {
      prevOriginal = original;
      continue;
    }
    if (original !== prevOriginal + 1) break;

    const digitFrom = marker.from;
    const digitTo = marker.from + digits.length;
    const newNumber = String(original + shift);
    if (!isRiskyRenumberRewrite(state, digitFrom, digitTo, newNumber.length)) {
      edits.push({ from: digitFrom, to: digitTo, insert: newNumber });
    }
    prevOriginal = original;
  }

  return edits;
}

/**
 * The marker text for the item that follows an ordered item (`4.` -> `5.`) and the edits that shift the later
 * siblings, shared by every Enter command that continues an ordered list itself. Falls back to the unchanged marker,
 * with no sibling edits, when the marker is not `<digits><. or )>` or when growing the number (`9.` -> `10.`) could
 * break nested content.
 */
export function nextOrderedMarker(
  state: EditorState,
  listItem: SyntaxNode,
  markerText: string,
  markerFrom: number,
  contentStart: number
): { insertMarkerText: string; tailShiftEdits: RenumberEdit[] } {
  const digitMatch = /^(\d+)([.)])$/.exec(markerText);
  if (!digitMatch) {
    return { insertMarkerText: markerText, tailShiftEdits: [] };
  }
  const digits = digitMatch[1]!;
  const newDigits = String(Number(digits) + 1);
  const widthDelta = newDigits.length - digits.length;
  const oldContentColumn = countColumn(
    state.sliceDoc(state.doc.lineAt(markerFrom).from, contentStart),
    MARKDOWN_INDENT_COLUMNS
  );
  const growthSafe =
    nestedContentSurvivesGrowth(state, listItem, oldContentColumn, widthDelta) ||
    !isRiskyRenumberRewrite(state, markerFrom, markerFrom + digits.length, newDigits.length);
  if (!growthSafe) {
    return { insertMarkerText: markerText, tailShiftEdits: [] };
  }
  return {
    insertMarkerText: newDigits + digitMatch[2]!,
    tailShiftEdits: renumberSequentialTail(state, listItem, 1),
  };
}
