import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { quotePrefixOf } from '@core/vault/ingest/grammar/quoteNodes';
import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { listItemContentColumn } from '../list/listLineOwnership';
import type { SyntaxNode } from '@lezer/common';
import { countColumn, EditorSelection, type EditorState, type StateCommand, type Transaction } from '@codemirror/state';
import { MARKDOWN_INDENT_COLUMNS } from '@shared/markdownIndentation';
import { classifyMarkerText, firstSameLineListMark, isListContinuationLine, listItemMarker, listMarkAt, separatorRangeAfter, taskContentBoundaryAfter } from '../blockOwnership/listMarkerSource';
import { isRiskyRenumberRewrite, nextOrderedMarker, type RenumberEdit } from '../list/orderedListRenumbering';
import { isTaskMarkerChecked, taskMarkerOfListItem } from '../task/taskEngagement';
import { intersectsSemanticFold } from '../semanticBlockSelection/semanticBlockRanges';
import { isolateHistory } from '@codemirror/commands';
import { explicitRootCaretLanding } from '../semanticBlockSelection/semanticHistoryIntent';

const continueMarkup = insertNewlineContinueMarkupCommand({
  nonTightLists: false,
});

/** Selected marker-line text shares the existing collapsed split owners.
 * Bound the range to the actual marker line and complete owner. Each
 * caller retains its own marker and completion-token admission checks;
 * never split folded or ambiguously owned descendant source. */
function selectedMarkerTextFits(state: EditorState, owner: SyntaxNode, contentStart: number): boolean {
  const { from, to } = state.selection.main;
  const line = state.doc.lineAt(contentStart);
  return from >= contentStart && to <= line.to && to <= owner.to &&
    !intersectsSemanticFold(state, line.from, owner.to);
}

/** Prove a selected split against the actual filtered root transaction:
 * the original and inserted markers are adjacent siblings in the same
 * list, with exact source and a single admitted caret. No second
 * selection, numbering, or history owner. */
function provesSelectedMarkerSplit(tr: Transaction, changes: readonly RenumberEdit[],
  selection: EditorSelection, original: SyntaxNode, freshFrom: number, freshText: string): boolean {
  const old = tr.startState;
  if (!tr.newDoc.eq(old.changes(changes).apply(old.doc)) || !tr.newSelection.eq(selection)) return false;
  const tree = ensureSyntaxTree(tr.state, tr.newDoc.length, 100);
  if (!tree) return false;
  const markerAt = (at: number) => {
    let item: SyntaxNode | null = tree.resolveInner(at, 1);
    while (item && item.name !== 'ListItem') item = item.parent;
    const mark = item && listItemMarker(item);
    return mark?.from === at ? mark : null;
  };
  const retained = markerAt(original.from), fresh = markerAt(freshFrom);
  // Compare actual list siblings, not intervening grammar tokens.
  const siblings = retained?.parent?.parent?.getChildren('ListItem') ?? [];
  const index = siblings.findIndex(item => item.from === retained?.parent?.from && item.to === retained?.parent?.to);
  const sibling = index < 0 ? undefined : siblings[index + 1];
  if (!retained || !fresh || retained.name !== original.name ||
      tr.state.sliceDoc(retained.from, retained.to) !== old.sliceDoc(original.from, original.to) ||
      fresh.name !== original.name || tr.state.sliceDoc(fresh.from, fresh.to) !== freshText ||
      sibling?.name !== 'ListItem' || sibling.from !== fresh.parent?.from ||
      sibling.to !== fresh.parent?.to) return false;

  // The right sibling inherits untouched child blocks below the split.
  // Compare actual grammar children and their mapped source, not just
  // marker positions or indentation width. Spanning inline/paragraph
  // source needs a different proof; do not infer its ownership here.
  const item = original.parent;
  if (!item) return false;
  const oldLine = old.doc.lineAt(original.from);
  if (item.to <= oldLine.to) return true;
  const newLine = tr.newDoc.lineAt(fresh.from);
  const childrenBelow = (owner: SyntaxNode, end: number): SyntaxNode[] | null => {
    const result: SyntaxNode[] = [];
    for (let child = owner.firstChild; child; child = child.nextSibling) {
      if (child.from > end) result.push(child);
      else if (child.to > end) return null;
    }
    return result;
  };
  const before = childrenBelow(item, oldLine.to);
  const after = childrenBelow(sibling, newLine.to);
  if (!before || !after || before.length !== after.length ||
      sibling.to !== tr.changes.mapPos(item.to, -1) ||
      retained.parent!.to > tr.newDoc.lineAt(retained.from).to) return false;
  // Retain the physical inter-child whitespace and every nested byte.
  if (old.sliceDoc(oldLine.to, item.to) !== tr.state.sliceDoc(newLine.to, sibling.to)) return false;
  // A wider parent marker consumes more of the same physical indent.
  // The nested list container's start may shift within that whitespace;
  // its actual item markers and grammar must not move or disappear.
  const sameChild = (child: SyntaxNode, actual: SyntaxNode): boolean => {
    if (actual.name !== child.name ||
        actual.to !== tr.changes.mapPos(child.to, -1) ||
        actual.toString() !== child.toString()) return false;
    const mappedFrom = tr.changes.mapPos(child.from, 1);
    if (actual.from === mappedFrom) return true;
    if (!isListContainerNode(child.name) ||
        tr.newDoc.lineAt(actual.from).from !== tr.newDoc.lineAt(mappedFrom).from ||
        !/^[ \t]*$/.test(tr.state.sliceDoc(Math.min(actual.from, mappedFrom),
          Math.max(actual.from, mappedFrom)))) return false;
    const items = child.getChildren('ListItem'), actualItems = actual.getChildren('ListItem');
    return items.length > 0 && items.length === actualItems.length && items.every((item, i) => {
      const mark = listItemMarker(item), actualMark = listItemMarker(actualItems[i]!);
      return !!mark && !!actualMark &&
        actualMark.name === mark.name &&
        actualMark.from === tr.changes.mapPos(mark.from, 1) &&
        actualMark.to === tr.changes.mapPos(mark.to, -1) &&
        actualItems[i]!.to === tr.changes.mapPos(item.to, -1);
    });
  };
  return before.every((child, i) => sameChild(child, after[i]!));
}

/** Continue the first visible marker of a parsed same-line chain,
 * rather than the innermost invisible level. Keep the original bytes
 * and use the existing numbering owner. Ordinary paragraph splits at
 * any text edge share this rule; raw marker and task-prefix edits keep
 * their specialised commands. The historical end-of-line continuation
 * remains available for other already-admitted chain shapes.
 */
export const continueFirstSameLineListLevel: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (state.readOnly || selection.ranges.length !== 1) return false;
  const selected = !selection.main.empty;
  const pos = selection.main.from;
  const end = selection.main.to;
  const line = state.doc.lineAt(pos);
  // Only widen the historical end-of-line route to actual text of a
  // same-line paragraph, not marker bytes or literal code. Resolve the
  // right side at content-start, where the left side may be the marker.
  if (pos !== line.to) {
    let paragraph: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
    while (paragraph && paragraph.name !== 'Paragraph') paragraph = paragraph.parent;
    if (!paragraph || paragraph.parent?.name !== 'ListItem' ||
        paragraph.from < line.from || pos < paragraph.from || end > paragraph.to ||
        end > line.to) return false;
  }

  const first = firstSameLineListMark(state, pos);
  if (!first) {
    return false;
  }

  const marker = listMarkAt(state, first.from);
  const listItem = marker?.parent;
  if (!marker || !listItem) {
    return false;
  }

  if (selected) {
    if (!selectedMarkerTextFits(state, listItem, first.to)) return true;
    let protectedMetadata = false;
    syntaxTree(state).iterate({ from: listItem.from, to: listItem.to, enter(node) {
      if (node.name === 'TaskCompletionMetadata') protectedMetadata = true;
    } });
    if (protectedMetadata) return true;
  }
  const indent = state.sliceDoc(line.from, first.from);
  const markerText = state.sliceDoc(marker.from, marker.to);
  const separator = state.sliceDoc(marker.to, first.to);
  const { insertMarkerText, tailShiftEdits } =
    first.kind === 'ordered'
      ? nextOrderedMarker(state, listItem, markerText, marker.from, first.to)
      : { insertMarkerText: markerText, tailShiftEdits: [] as RenumberEdit[] };
  const insert = state.lineBreak + indent + insertMarkerText + separator;
  const changes = [{ from: pos, to: end, insert }, ...tailShiftEdits].sort((a, b) => a.from - b.from);
  const landing = EditorSelection.single(pos + insert.length);
  const tr = state.update({
    changes, selection: landing, scrollIntoView: true, userEvent: 'input',
    ...(selected ? { annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)] } : {}),
  });
  if (selected && !provesSelectedMarkerSplit(tr, changes, landing, marker,
      pos + state.lineBreak.length + indent.length, insertMarkerText)) return true;
  dispatch(tr);
  return true;
};

/**
 * Preserves the complete `marker + separator` (e.g. `"- "`/`"1. "`) on the
 * *original* line when Enter splits a list item exactly at content-start
 * (`- |Text`/`1. |Text`).
 *
 * Root cause this works around: `insertNewlineContinueMarkupCommand`
 * (`@codemirror/lang-markdown`) computes the *new* line's marker correctly,
 * but derives the deleted range's `from` by walking backward over any
 * whitespace immediately before the cursor — which, at content-start, is
 * exactly the marker's own separator. The resulting change deletes that
 * separator and never re-emits it on the old line, so `- Text` becomes
 * `-` / `- Text` instead of `- ` / `- Text`. Confirmed this is entirely
 * upstream and decoration-independent: identical with `listMarkerDecoration()`
 * present, absent, and under a from-scratch `Decoration.mark` probe — see
 * `listMarkerDecoration.ts`'s own doc comment for that investigation.
 *
 * **Bullet markers** (`-`/`*`/`+`): the marker+separator is copied verbatim
 * onto both resulting lines — there is no numbering concept, so "preserve
 * exactly what the user typed" has no alternative.
 *
 * **Ordered markers** (2026-08-31, locked product decision superseding the
 * original 2026-08-29 "copy verbatim, never invent a number" choice —
 * confirmed via direct reproduction that the verbatim-copy choice does not
 * generalize past a *single* Enter press: repeating the press from the
 * freshly-created, still-content-start-positioned empty line re-triggers
 * this same command again, compounding one duplicate literal into an
 * unbounded stack of them, e.g. `3.` five times in a row before `3. Three`
 * — never a valid product state): splitting an ordered-list item creates a
 * new sibling **at** the split position and shifts the original item and
 * its sequential tail forward by one. `"3. |Three"` + Enter produces
 * `"3.\n4. Three"` — the item *before* the cursor (newly created from
 * nothing) keeps the split point's own literal number; the item *after*
 * the cursor (the original line's own content, now on its own line) and
 * every item after it in the existing sequential run shift forward by one,
 * reusing `renumberSequentialTail` (`orderedListRenumbering.ts`) completely
 * unmodified — the *exact* same shared primitive Tab/Backspace already use
 * for their own "anchor plus signed shift" renumbering, not a second
 * numbering algorithm. `listItem` (the original, pre-edit `ListItem`) is
 * passed as `renumberSequentialTail`'s own anchor with `shift = 1`: its own
 * literal seeds the sequential-run check and is never itself rewritten by
 * that call (the split-point's own new number is instead baked directly
 * into the freshly *inserted* text below, not a separate rewrite of
 * existing text) — irregular runs still stop shifting at the first break,
 * exactly as every other `renumberSequentialTail` call site already
 * guarantees, so a manually-authored, non-sequential number later in the
 * list (e.g. `1. One / 99. Two / 100. |Three`, nothing after `100`) is
 * left completely untouched beyond the split point itself. The digit-width
 * growth on the split point's own new number (e.g. a `9.`→`10.` transition
 * moving into two digits) is gated through `isRiskyRenumberRewrite`
 * exactly like every other digit-rewrite in this codebase — **except**
 * when `nestedContentSurvivesGrowth` (`orderedListRenumbering.ts`) proves
 * growth is safe for that specific item's own content shape and actual
 * indentation margin, which `isRiskyRenumberRewrite`'s own coarser,
 * width-only heuristic cannot see (it declines *any* growth on *any*
 * multi-line item, whether or not that item's own content actually has
 * enough margin to survive it — see that function's own doc comment for
 * the full investigation/proof, including why a genuine nested list/quote/
 * code child with sufficient margin is *also* safe, not only plain
 * wrapped paragraph text). When neither check clears the growth (a
 * genuine nested block whose own indentation sits at or below the old
 * content column, with no margin to spare), this
 * falls back to the original verbatim-copy behavior for *that specific
 * split* rather than growing unsafely — matching this file's own
 * risk-gating pattern everywhere else, not a new fallback rule invented
 * for this call site. `isRiskyRenumberRewrite` itself is never modified;
 * every other call site (Tab, Backspace, the ordinary end-of-line Enter
 * tail-shift) is completely unaffected by this refinement.
 *
 * This is a *within-list* edit — the resulting new item and the shifted
 * tail all remain direct children of the exact same `OrderedList` node
 * before and after, confirmed directly (with `orderedListStructuralNormalization()`
 * present and absent, byte-identical output either way) — so the
 * transaction-level structural normalizer (`list/orderedListStructuralNormalization.ts`)
 * never sees this as a membership change and is not, and should not
 * become, involved in producing this result.
 *
 * Collapsed content-start guard (selected visible text uses the same
 * split and numbering plan with the additional exact sibling proof):
 * 1. Single collapsed cursor.
 * 2. Cursor's nearest `ListItem` ancestor exists, and its `firstChild` is a
 *    `ListMark` matching `classifyMarkerText` (bullet or ordered; task
 *    items are separately excluded — this only inspects a `ListItem`'s own
 *    `ListMark` text, which is never itself a `TaskMarker`).
 * 3. A real, same-physical-line, whitespace-only separator exists after
 *    the marker (never crossing into a nested list starting on a later
 *    line — the same boundary `separatorRangeAfter` in
 *    `listMarkerDecoration.ts` already establishes).
 * 4. The cursor sits exactly at content-start (`separator.to`) — not
 *    before the marker, not mid-marker, not mid-word, not at end-of-line.
 * 5. Real (non-whitespace) content actually follows on this line — an
 *    empty item (`- |` with nothing after) is `continueMarkup`'s own
 *    "exit the list" gesture, untouched here.
 *
 * When all five hold, this dispatches one atomic transaction: an
 * *insertion* (no deletion) of `"\n" + indent + marker + separator` at the
 * cursor — the original line's own `marker + separator` is never part of
 * this insertion, so its own text is never directly rewritten — composed,
 * for ordered markers only, with the tail-shift edits above into the same
 * `changes` array/single dispatch, matching the one-atomic-transaction
 * guarantee every other list-editing fix in this codebase already
 * provides. Every other case (before the marker, mid-marker, mid-word,
 * end-of-line, empty item, non-list constructs) retains the existing
 * collapsed command routing. A single visible text selection replaces
 * only its selected bytes, using the same marker plan and native history.
 */
export const preserveListMarkerOnContentStartSplit: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (state.readOnly || selection.ranges.length !== 1) return false;
  const selected = !selection.main.empty;
  const pos = selection.main.from;
  const end = selection.main.to;
  let listItem: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, selected ? 1 : -1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      listItem = node;
      break;
    }
  }
  if (!listItem) {
    return false;
  }

  const marker = listItem.firstChild;
  if (!marker || marker.name !== 'ListMark') {
    return false;
  }

  const markerText = state.sliceDoc(marker.from, marker.to);
  const markerKind = classifyMarkerText(markerText);
  if (!markerKind) {
    return false;
  }

  const line = state.doc.lineAt(pos);
  const separatorFrom = marker.to;
  const nextSibling = marker.nextSibling;
  const separatorTo = Math.min(nextSibling ? nextSibling.from : separatorFrom + 1, line.to, state.doc.length);
  if (separatorTo <= separatorFrom) {
    return false;
  }

  const gap = state.sliceDoc(separatorFrom, separatorTo);
  if (gap.trim() !== '') {
    return false;
  }

  if (selected) {
    // Task text is handled by the existing task split below, not by
    // treating the outer list marker as the visible task boundary.
    if (nextSibling?.name !== 'Paragraph' || state.doc.lineAt(marker.from).from !== line.from ||
        pos < separatorTo || end > line.to || end > nextSibling.to || firstSameLineListMark(state, pos)) return false;
    if (!selectedMarkerTextFits(state, listItem, separatorTo) ||
        nextSibling.getChildren('TaskCompletionMetadata').length) return true;
  } else if (pos !== separatorTo) {
    return false;
  }

  if (!/\S/.test(state.doc.sliceString(separatorTo, line.to))) {
    return false;
  }
  if (nextSibling?.name === 'Paragraph' &&
      firstSameLineListMark(state, pos)) return false;

  const indent = state.sliceDoc(line.from, marker.from);

  const { insertMarkerText, tailShiftEdits } = nextOrderedMarker(
    state, listItem, markerText, marker.from, separatorTo);
  const insert = state.lineBreak + indent + insertMarkerText + gap;
  const changes = [{ from: pos, to: end, insert }, ...tailShiftEdits].sort((a, b) => a.from - b.from);
  const landing = EditorSelection.single(pos + insert.length);
  const tr = state.update({
    changes,
    selection: landing,
    scrollIntoView: true,
    userEvent: 'input',
    ...(selected ? { annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)] } : {}),
  });
  if (selected && !provesSelectedMarkerSplit(tr, changes, landing, marker,
      pos + state.lineBreak.length + indent.length, insertMarkerText)) return true;
  dispatch(tr);
  return true;
};

/** Preserve the original task checkbox and its separator when splitting
 * at content-start. The same task split owns a checked marker-line's
 * trailing parsed completion token: move its syntax to the original
 * checked task, never to the new unchecked sibling (UX16). Reuse the
 * existing marker/numbering plan for both caret and single-line text
 * replacement; other collapsed ordinary tasks remain native. Empty
 * tasks without visible content retain their existing exit behavior;
 * ambiguous metadata shapes are
 * not silently reassigned. The complete split is one root transaction.
 */
export const preserveTaskContentOnContentStartSplit: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (state.readOnly || selection.ranges.length !== 1) return false;
  const selected = !selection.main.empty;
  const pos = selection.main.from;
  const end = selection.main.to;
  let listItem: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, selected ? 1 : -1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      listItem = node;
      break;
    }
  }
  if (!listItem) {
    return false;
  }

  const taskMarker = taskMarkerOfListItem(listItem, state);
  if (!taskMarker) {
    return false;
  }

  const contentStart = taskContentBoundaryAfter(state, taskMarker);
  const insideCheckbox = pos > taskMarker.from && pos <= taskMarker.to;
  const line = state.doc.lineAt(taskMarker.from);
  const atStart = insideCheckbox || pos === contentStart;
  const parsedMetadata = taskMarker.parent?.getChildren('TaskCompletionMetadata') ?? [];
  const metadata = isTaskMarkerChecked(state.sliceDoc(taskMarker.from, taskMarker.to))
    ? parsedMetadata : [];
  const ownsSplit = metadata.length > 0 && pos >= contentStart && pos <= line.to;
  if (selected) {
    if (pos < contentStart || end > line.to || end > (taskMarker.parent?.to ?? line.to)) return false;
    if (!selectedMarkerTextFits(state, listItem, contentStart) ||
        parsedMetadata.length !== metadata.length) return true;
  } else if (!atStart && !ownsSplit) return false;

  let splitAt = atStart ? contentStart : pos;
  let completion = '';
  let suffixFrom = line.to;
  if (metadata.length) {
    // A single trailing parsed token with a real separator can move
    // without reinterpreting ordinary inline text or other task data.
    const token = metadata[0]!;
    if (metadata.length !== 1 || token.from < contentStart || token.to > line.to ||
        !/^[ \t]*$/.test(state.sliceDoc(token.to, line.to)) ||
        intersectsSemanticFold(state, line.from, listItem.to) ||
        (pos > token.from && pos < token.to)) return true;
    const separator = /[ \t]*$/.exec(state.sliceDoc(contentStart, token.from))![0];
    suffixFrom = token.from - separator.length;
    // Completion-only tasks and missing separators are not proven
    // visible-content splits. Do not turn their date into a new task.
    if (suffixFrom <= contentStart || !separator || (selected && end > suffixFrom)) return true;
    splitAt = Math.min(splitAt, suffixFrom);
    completion = state.sliceDoc(splitAt === contentStart ? token.from : suffixFrom, line.to);
  }
  if (!/\S/.test(state.doc.sliceString(contentStart, line.to))) {
    // Empty task: defer to continueMarkup's own established list-exit behavior.
    return false;
  }

  const marker = listItem.firstChild!; // validated by taskMarkerOfListItem
  const markerText = state.sliceDoc(marker.from, marker.to);
  const markerKind = classifyMarkerText(markerText);
  const indent = state.sliceDoc(line.from, marker.from);
  const markerSeparator = state.sliceDoc(marker.to, taskMarker.from);

  const { insertMarkerText, tailShiftEdits } =
    markerKind === 'ordered'
      ? nextOrderedMarker(state, listItem, markerText, marker.from, contentStart)
      : { insertMarkerText: markerText, tailShiftEdits: [] as RenumberEdit[] };

  const insert = completion + state.lineBreak + indent + insertMarkerText + markerSeparator + '[ ] ';
  const changes = [{ from: splitAt, to: completion && splitAt === suffixFrom ? line.to : selected ? end : splitAt, insert },
    ...(completion && splitAt < suffixFrom ? [{ from: suffixFrom, to: line.to, insert: '' }] : []),
    ...tailShiftEdits].sort((a, b) => a.from - b.from);
  const caret = splitAt + insert.length;
  const selectionAfter = EditorSelection.single(caret);
  const tr = state.update({
    changes,
    selection: selectionAfter,
    scrollIntoView: true,
    userEvent: 'input',
    // A metadata-preserving split can place the new caret beyond the
    // native mapping of the original visible content edge. Existing
    // root history captures the validated landing for replay.
    ...(completion || selected ? { annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)] } : {}),
  });
  const freshFrom = caret - (insertMarkerText.length + markerSeparator.length + '[ ] '.length);
  if ((selected || (completion && listItem.to > line.to)) &&
      !provesSelectedMarkerSplit(tr, changes, selectionAfter, marker, freshFrom, insertMarkerText)) return true;
  if (completion || selected) {
    // Confirm the actual filtered transaction, not only the provisional
    // string. The retained marker owns the one original token, and the
    // new sibling has a real unchecked marker with no completion token.
    if (!tr.newDoc.eq(state.changes(changes).apply(state.doc)) ||
        !tr.newSelection.eq(selectionAfter)) return true;
    const tree = ensureSyntaxTree(tr.state, tr.newDoc.length, 100);
    if (!tree) return true;
    const taskAt = (markerFrom: number) => {
      let item: SyntaxNode | null = tree.resolveInner(markerFrom, 1);
      while (item && item.name !== 'ListItem') item = item.parent;
      return item && taskMarkerOfListItem(item, tr.state);
    };
    const retained = taskAt(marker.from);
    const fresh = taskAt(freshFrom);
    const dates = retained?.parent?.getChildren('TaskCompletionMetadata') ?? [];
    if (!retained || !fresh || retained.from !== taskMarker.from ||
        tr.state.sliceDoc(retained.from, retained.to) !== state.sliceDoc(taskMarker.from, taskMarker.to) ||
        tr.state.sliceDoc(fresh.from, fresh.to) !== '[ ]' || fresh.parent?.getChildren('TaskCompletionMetadata').length ||
        dates.length !== metadata.length || (completion && tr.state.sliceDoc(dates[0]!.from, dates[0]!.to) !==
          state.sliceDoc(metadata[0]!.from, metadata[0]!.to))) return true;
  }
  dispatch(tr);
  return true;
};

/**
 * `isRiskyRenumberRewrite` and `renumberSequentialTail` moved to the
 * neutral `../list/orderedListRenumbering` module (2026-08-30, Tab/
 * Shift-Tab numbering normalization) — Tab/Shift-Tab's own membership-
 * change normalizer needs the identical width-safety check and sibling-
 * shift walk this file already built for Enter/Backspace, and per
 * explicit product decision this file should not be the owner of
 * functionality three different commands now share. Both are imported
 * above, unchanged in behavior — see that module for their full
 * documentation; docs/editor/list-item-contract.md §15/§19/§20 still
 * record the original reasoning and evidence.
 */

/**
 * Guards `continueMarkup`'s own upstream ordered-list renumbering
 * (`renumberList`, `@codemirror/lang-markdown`) against a confirmed
 * structural-corruption defect — recorded in full in
 * docs/editor/list-item-contract.md §15, not re-derived here:
 * renumbering a sibling's digit run to keep a sequence consistent is a
 * pure text rewrite with zero awareness of that sibling's own descendant
 * content. When the rewrite changes the digit run's *width* — crossing
 * `9`→`10`, `99`→`100`, `999`→`1000`, or simply stripping a leading-
 * zero-padded marker's own padding (`"008."`→`"9."`, confirmed live:
 * `renumberList` converts through a bare `Number`, which never
 * round-trips zero-padding) — the sibling's own content column shifts,
 * and any already-correctly-nested child whose indentation was
 * calibrated to the *old* width falls out of that item's tolerance
 * window on the next reparse: either flattened into a top-level sibling
 * `ListItem` (the new indentation now reads as CommonMark's own 0-3-
 * space "new marker" tolerance) or silently absorbed as lazy-
 * continuation text of the renumbered item's own paragraph (the new
 * indentation now lands in neither-sibling-nor-nested territory — this
 * document's own §14.9 already measured and named that same gap for a
 * different, Tab-driven case). Confirmed live against the installed
 * `@codemirror/lang-markdown@6.5.2`/`@lezer/markdown@1.7.2`: `"8.
 * A\n9. B\n   1. Child"` + Enter at the end of `A` renumbers `"9."`→
 * `"10."` and destroys the nested list under `B`.
 *
 * This does **not** reimplement, replace, or second-guess
 * `renumberList` — it only inspects the transaction `continueMarkup`
 * *already computed* and would have dispatched unchanged, and drops
 * *only* the specific renumbering edits that would corrupt structure —
 * every other edit in the same transaction, including a later, otherwise-
 * unrelated sibling's own safe renumber that happens to come after a
 * declined one in document order, is kept byte-identical to what
 * upstream produced. This was verified, not assumed: an earlier version
 * of this guard truncated *every* edit from the first risky one onward,
 * which silently left later, independently-safe siblings un-renumbered
 * too (confirmed via direct transaction inspection — `9. A / 9. B[risky]
 * / 10. C[safe] / 11. D[safe]` — the risky-only version keeps C and D's
 * own correct renumbers; the truncating version dropped them for no
 * reason, which is exactly the "more aggressive than necessary" failure
 * mode this design explicitly avoids). Each renumbering edit targets an
 * independent, non-overlapping digit-run position, and upstream's own
 * `renumberList` already computes every rewritten value from each
 * sibling's own *original* literal number (not from any other rewrite in
 * the same walk) — so declining one specific rewrite has no bearing on
 * whether any other rewrite in the same transaction remains correct on
 * its own.
 *
 * Every case that doesn't hit this specific hazard (the overwhelming
 * majority: no ordered-list renumbering at all, or renumbering that
 * never crosses a digit-width boundary, or a boundary crossing where the
 * affected item has no descendant content to break) dispatches exactly
 * as `continueMarkup` alone would — nothing about this wrapper changes
 * any already-correct Enter behavior, and it never touches Tab/Shift-Tab
 * or Backspace.
 *
 * Declining a would-be-corrupting rewrite leaves that one item
 * numerically out of sequence rather than structurally broken —
 * deliberately: this document's own standing principle (§1, §7, §13.6)
 * is "never silently author a document shape the user didn't ask for,"
 * and a non-sequential number is a far smaller, purely cosmetic
 * consequence than a destroyed nested list. This wrapper does not
 * attempt to *repair* the resulting gap (e.g. by compensating
 * whitespace) — that would be exactly the kind of new, invented editing
 * behavior this codebase's Tab/Enter architecture treats as requiring
 * its own deliberate design pass (see the ordered-list-normalization
 * addendum tracked in §9/§14), not something to fold into a narrow
 * corruption guard.
 */
/**
 * A run of one or more digits and nothing else — exactly upstream
 * `renumberList`'s own rewrite shape (`insert: String(prev + 2 + offset)`,
 * always a bare numeric string, always replacing another bare digit run —
 * the `ListMark`'s own `\d+` portion, never the delimiter). Used only to
 * *identify* which of `continueMarkup`'s own changes are `renumberList`
 * output, never to compute or validate a number itself.
 */
const BARE_DIGIT_RUN = /^\d+$/;

/** A list marker (bullet or ordered) immediately followed by its separator, matched anywhere in a string — the same shape `LIST_MARKER_LINE`/`classifyMarkerText` already recognize elsewhere in this codebase, searched unanchored here since a genuinely new item's own `insert` text can be preceded by blockquote/blank-line padding. */
const LIST_MARKER_WITH_SEPARATOR = /(?:[-+*]|\d{1,9}[.)])[ \t]/;

/**
 * Detects and drops a confirmed defect in upstream `@codemirror/lang-
 * markdown`'s own `insertNewlineContinueMarkupCommand`: whenever the
 * innermost context is an `OrderedList`, it calls its private
 * `renumberList(inner.item, doc, changes)` *unconditionally* — before
 * checking whether this exact Enter press is actually going to insert a
 * new item's marker at all. When the cursor sits inside a `ListItem`'s own
 * multi-line lazy-continuation `Paragraph` (a later physical line than the
 * item's own marker, with no marker-eligible prefix on that line —
 * confirmed via direct tree/transaction inspection, not inferred), the
 * marker-insertion branch correctly produces no new marker text at all —
 * but `renumberList` still runs, shifting every subsequent sibling's
 * literal number up by one to make room for an item that was never
 * created. Reproduced identically against the completely unmodified
 * upstream grammar (no Clutter extensions registered at all), confirming
 * this predates and is unrelated to `listMarkerParagraphInterrupt` or
 * `insertOrderedListMarkerSeparator`.
 *
 * **Identifying the "no new marker" shape, from the transaction alone,
 * without duplicating any of `continueMarkup`'s own internal branching
 * logic**: `continueMarkup` always emits its own primary split-edit with
 * `to` equal to the pre-Enter cursor position, in every branch (confirmed
 * by direct inspection of the installed `@codemirror/lang-markdown`
 * source: `changes.push({from, to: pos, insert: ...})` in the general
 * continuation branch, `{from: delTo, to: pos, insert}` in the
 * empty-line-exit branch — `pos` is always the original cursor). That
 * edit is "no new marker" when the text it *replaces* is whitespace-only
 * (confirmed empirically: Bug 1's own main edit is a zero-width `""`→`"\n"`
 * insertion; a version with trailing whitespace before the cursor
 * produces the same shape, just non-zero-width) and its own *inserted*
 * text contains no list-marker-plus-separator substring anywhere.
 *
 * **Why this cannot collide with the legitimate empty-line-exit
 * gap-closing renumber** (confirmed via direct transaction inspection of
 * `"1. One\n2. |\n3. Three"`, cursor at the end of the empty second item):
 * that branch's own primary edit *deletes* the departing item's real
 * marker text (`"2. "`, not whitespace) to remove it from the list
 * entirely — so it never satisfies "replaces whitespace-only text," and
 * its own accompanying `renumberList(..., -2)` gap-closing rewrite is
 * correctly left untouched. The two hazards are structurally
 * distinguishable by what the primary edit *replaces*, not by what it
 * inserts, which is why both conditions (whitespace-only replacement *and*
 * no marker in the insertion) are checked on the *same* edit.
 *
 * **Only a change whose own replaced-and-inserted text are both bare
 * digit runs is ever dropped** (`BARE_DIGIT_RUN`) — the exact, unmistakable
 * shape of a `renumberList` rewrite and nothing else `continueMarkup`
 * produces (e.g. the separate, unrelated "two aligned empty quoted lines"
 * blockquote-joining branch deletes real `>`/whitespace text, never a bare
 * digit run, so it can never be mistaken for this).
 */
function isSpuriousTailRenumber(
  state: EditorState,
  originalPos: number,
  transaction: Transaction
): boolean {
  let mainEditIsMarkerless = false;

  transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    if (toA !== originalPos) {
      return;
    }
    const replaced = state.doc.sliceString(fromA, toA);
    if (!/^\s*$/.test(replaced)) {
      return;
    }
    mainEditIsMarkerless = !LIST_MARKER_WITH_SEPARATOR.test(inserted.toString());
  }, true);

  return mainEditIsMarkerless;
}

export const continueMarkupPreservingStructure: StateCommand = ({ state, dispatch }) => {
  // Native Markdown reconstructs quoted-list continuation indentation
  // from the list marker width. For actual later prose in that item,
  // retain the physical quote and whitespace prefix instead. This is
  // not marker-line continuation or a lazy unindented paragraph.
  const { main, ranges } = state.selection;
  if (!state.readOnly && ranges.length === 1) {
    const line = state.doc.lineAt(main.from);
    const quote = quotePrefixOf(line.text);
    if (quote.count && main.to <= line.to && line.text.slice(quote.end).trim()) {
      const prefix = line.text.slice(0, quote.end) + /^[ \t]*/.exec(line.text.slice(quote.end))![0];
      const tree = ensureSyntaxTree(state, state.doc.length, 100);
      const probe = Math.max(line.from + prefix.length, main.from);
      let paragraph: SyntaxNode | null = tree?.resolveInner(probe, probe === line.to ? -1 : 1) ?? null;
      while (paragraph && paragraph.name !== 'Paragraph') paragraph = paragraph.parent;
      const item = paragraph?.parent;
      const marker = item?.name === 'ListItem' ? listItemMarker(item) : null;
      const column = item && marker ? listItemContentColumn(state, item) : null;
      if (paragraph && marker && column !== null && marker.from < line.from &&
          main.from >= line.from + prefix.length && main.from >= paragraph.from && main.to <= paragraph.to &&
          countColumn(prefix, MARKDOWN_INDENT_COLUMNS) >= column) {
        const markerLine = state.doc.lineAt(marker.from);
        const markerQuote = quotePrefixOf(markerLine.text);
        if (markerQuote.count === quote.count) {
          const insert = state.lineBreak + prefix;
          dispatch(state.update({ changes: { from: main.from, to: main.to, insert },
            selection: EditorSelection.cursor(main.from + insert.length),
            userEvent: 'input', scrollIntoView: true }));
          return true;
        }
      }
    }
  }
  if (state.selection.ranges.length === 1 && isListContinuationLine(state, state.selection.main.head)) {
    return false;
  }
  let captured: Transaction | null = null;
  const handled = continueMarkup({
    state,
    dispatch: (tr) => {
      captured = tr;
    },
  });
  if (!handled || !captured) {
    return handled;
  }

  const transaction: Transaction = captured;
  const originalPos = state.selection.main.head;
  const suppressTailRenumber = isSpuriousTailRenumber(state, originalPos, transaction);

  const kept: { from: number; to: number; insert: string }[] = [];
  let declinedAny = false;

  transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    const insertedText = inserted.toString();
    const isDigitRunRewrite = toA !== originalPos && BARE_DIGIT_RUN.test(insertedText) && BARE_DIGIT_RUN.test(state.doc.sliceString(fromA, toA));
    if (suppressTailRenumber && isDigitRunRewrite) {
      declinedAny = true;
      return;
    }
    if (isRiskyRenumberRewrite(state, fromA, toA, inserted.length)) {
      declinedAny = true;
      return;
    }
    kept.push({ from: fromA, to: toA, insert: insertedText });
  }, true);

  if (!declinedAny) {
    dispatch(transaction);
    return true;
  }

  dispatch(
    state.update({
      changes: kept,
      selection: EditorSelection.cursor(transaction.state.selection.main.head),
      scrollIntoView: true,
      userEvent: 'input',
    })
  );
  return true;
};

/**
 * Enter inside an emoji list item (`🍒 Item`) — CM6's own
 * `insertNewlineContinueMarkup` only knows `BulletList`/`OrderedList`
 * parents, so this is the one emoji-specific Enter rule; everything else
 * (nested bullets, continuation paragraphs, blockquotes) still goes through
 * the commands below.
 *
 * Fires only on the item's own marker line, with the cursor past the
 * marker (a cursor in front of the emoji is plain text, left to Enter's
 * default):
 *
 * - **Empty item** (nothing after the marker and its separator): the marker
 *   and its indentation are removed and the line becomes a plain empty
 *   paragraph — only a blockquote prefix survives. The same "empty item
 *   exits" rule bullets and ordered items follow, so a second Enter never
 *   makes another emoji item.
 * - **Otherwise**: a new item is inserted at the cursor carrying the *same*
 *   emoji, separator and leading indentation, so the text after the cursor
 *   moves into it. At content-start this leaves an empty item above the
 *   moved text, the same shape bullets produce. The cursor lands right
 *   after the new item's separator.
 *
 * Only source text is rewritten: no list structure is tracked, and the new
 * item's nesting is whatever its indentation parses to, exactly like Tab.
 */
export const continueEmojiListItem: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (state.readOnly || selection.ranges.length !== 1) {
    return false;
  }
  const { from, to } = selection.main;
  const line = state.doc.lineAt(from);
  if (to > line.to) {
    return false;
  }

  let item: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, -1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      item = node;
      break;
    }
  }
  const marker = item && listItemMarker(item);
  if (!item || !marker || marker.name !== 'EmojiListMark' || state.doc.lineAt(marker.from).from !== line.from) {
    return false;
  }

  if (from <= marker.from) {
    return false;
  }

  const separatorEnd = marker.to + /^[ \t]*/.exec(line.text.slice(marker.to - line.from))![0].length;
  const beforeMarker = line.text.slice(0, marker.from - line.from);

  if (from >= separatorEnd && marker.nextSibling?.name === 'Paragraph' &&
      /\S/.test(state.sliceDoc(separatorEnd, line.to)) &&
      firstSameLineListMark(state, from)) return false;

  if (from >= marker.to && !/\S/.test(state.sliceDoc(marker.to, line.to))) {
    const parent = item.parent?.parent;
    // A terminal empty emoji child can exit to the actual enclosing
    // list's next sibling, exactly like native empty-item continuation.
    // Reuse marker/numbering facts; no descendant reindent or promotion.
    if (parent?.name === 'ListItem' && item.nextSibling === null &&
        state.doc.lineAt(parent.to - 1).to === line.to) {
      const parentMark = listItemMarker(parent);
      const gap = parentMark && separatorRangeAfter(state, parentMark);
      if (parentMark && gap && parentMark.from < line.from) {
        const parentLine = state.doc.lineAt(parentMark.from);
        const indent = state.sliceDoc(parentLine.from, parentMark.from);
        const outer = quotePrefixOf(indent);
        if (!indent.slice(outer.end).trim()) {
          const markerText = state.sliceDoc(parentMark.from, parentMark.to);
          const task = taskMarkerOfListItem(parent, state);
          const next = nextOrderedMarker(state, parent, markerText, parentMark.from, gap.to);
          const insert = indent + next.insertMarkerText + state.sliceDoc(gap.from, gap.to) + (task ? '[ ] ' : '');
          dispatch(state.update({
            changes: [{ from: line.from, to: line.to, insert }, ...next.tailShiftEdits],
            selection: EditorSelection.cursor(line.from + insert.length),
            userEvent: 'input', scrollIntoView: true,
          }));
          return true;
        }
      }
    }
    const quote = /^(?:[ \t]*>[ \t]?)*/.exec(beforeMarker)![0];
    dispatch(
      state.update({
        changes: { from: line.from, to: line.to, insert: quote },
        selection: EditorSelection.cursor(line.from + quote.length),
        scrollIntoView: true,
        userEvent: 'input',
      })
    );
    return true;
  }

  // Only `>` survives from what precedes the marker: any other list marker on the same line
  // (`- 🍎 Text`) would otherwise be copied and start a second nested item.
  const prefix = beforeMarker.replace(/[^>\s]/g, ' ');
  const insert = state.lineBreak + prefix + state.sliceDoc(marker.from, marker.to) + (state.sliceDoc(marker.to, separatorEnd) || ' ');
  // Never split inside the marker's own separator: a cursor there behaves as content-start.
  const at = Math.max(from, separatorEnd);
  const selected = from !== to;
  if (selected && from < separatorEnd) return false;
  if (selected && (!selectedMarkerTextFits(state, item, separatorEnd) ||
      marker.nextSibling?.getChildren('TaskCompletionMetadata').length)) return true;
  const changes = [{ from: at, to: Math.max(to, at), insert }];
  const landing = EditorSelection.single(at + insert.length);
  const tr = state.update({
    changes, selection: landing, scrollIntoView: true, userEvent: 'input',
    ...(selected ? { annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)] } : {}),
  });
  if (selected && !provesSelectedMarkerSplit(tr, changes, landing, marker,
      at + state.lineBreak.length + prefix.length, state.sliceDoc(marker.from, marker.to))) return true;
  dispatch(tr);
  return true;
};
