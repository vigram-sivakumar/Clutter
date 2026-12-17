import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, indentUnit, language, syntaxTree } from '@codemirror/language';
import { quotePrefixOf } from '@core/vault/ingest/grammar/quoteNodes';
import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { METADATA_TOKEN_PATTERN } from '@core/vault/ingest/grammar/taskLineScanner';
import { listItemContentColumn } from '../list/listLineOwnership';
import type { SyntaxNode } from '@lezer/common';
import { countColumn, EditorSelection, EditorState, type ChangeSet, type StateCommand, type Transaction } from '@codemirror/state';
import { MARKDOWN_INDENT_COLUMNS } from '@shared/markdownIndentation';
import { classifyMarkerText, firstSameLineListMark, isListContinuationLine, listItemMarker, listMarkAt, taskContentBoundaryAfter } from '../block-ownership/listMarkerSource';
import { listItemLiteralNumber } from '../list/orderedListRenumbering';
import { planNumberedChanges } from '../list/orderedListStructuralNormalization';
import { taskMarkerOfListItem, taskCompletionRemovalRanges, taskCompletionSuffixStart } from '../task/taskEngagement';
import { intersectsSemanticFold } from '../semantic-block-selection/semanticBlockRanges';
import { isolateHistory } from '@codemirror/commands';
import { explicitRootCaretLanding } from '../semantic-block-selection/semanticHistoryIntent';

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
function provesSelectedMarkerSplit(tr: Transaction, changes: ChangeSet,
  selection: EditorSelection, original: SyntaxNode, freshFrom: number): boolean {
  const old = tr.startState;
  if (!tr.newDoc.eq(changes.apply(old.doc)) || !tr.newSelection.eq(selection)) return false;
  const tree = ensureSyntaxTree(tr.state, tr.newDoc.length, 100);
  if (!tree) return false;
  const markerAt = (at: number) => {
    let item: SyntaxNode | null = tree.resolveInner(at, 1);
    while (item && item.name !== 'ListItem') item = item.parent;
    const mark = item && listItemMarker(item);
    return mark?.from === at ? mark : null;
  };
  const retained = markerAt(changes.mapPos(original.from, -1)), fresh = markerAt(freshFrom);
  const family = (text: string) => classifyMarkerText(text) === 'ordered' ? text.slice(-1) : text;
  const originalFamily = family(old.sliceDoc(original.from, original.to));
  // Compare actual list siblings, not intervening grammar tokens.
  const siblings = retained?.parent?.parent?.getChildren('ListItem') ?? [];
  const index = siblings.findIndex(item => item.from === retained?.parent?.from && item.to === retained?.parent?.to);
  const sibling = index < 0 ? undefined : siblings[index + 1];
  if (!retained || !fresh || retained.name !== original.name ||
      family(tr.state.sliceDoc(retained.from, retained.to)) !== originalFamily ||
      fresh.name !== original.name || family(tr.state.sliceDoc(fresh.from, fresh.to)) !== originalFamily ||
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
  const tree = ensureSyntaxTree(state, line.to, 100);
  if (!tree) return true;
  // Only widen the historical end-of-line route to actual text of a
  // same-line paragraph, not marker bytes or literal code. Resolve the
  // right side at content-start, where the left side may be the marker.
  if (pos !== line.to) {
    let paragraph: SyntaxNode | null = tree.resolveInner(pos, 1);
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
    tree.iterate({ from: listItem.from, to: listItem.to, enter(node) {
      if (node.name === 'TaskCompletionMetadata') protectedMetadata = true;
    } });
    if (protectedMetadata) return true;
  }
  const indent = state.sliceDoc(line.from, first.from);
  const markerText = state.sliceDoc(marker.from, marker.to);
  const separator = state.sliceDoc(marker.to, first.to);
  const insert = state.lineBreak + indent + markerText + separator;
  const numbered = planNumberedChanges(state, state.changes({ from: pos, to: end, insert }));
  if (!numbered) return true;
  const { changes, digits } = numbered;
  const landing = EditorSelection.single(digits.mapPos(pos + insert.length, 1));
  const tr = state.update({
    changes, selection: landing, scrollIntoView: true, userEvent: 'input',
    ...(selected ? { annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)] } : {}),
  });
  if (selected && !provesSelectedMarkerSplit(tr, changes, landing, marker,
      digits.mapPos(pos + state.lineBreak.length + indent.length, -1))) return true;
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
 * Ordered marker copies are provisional. The existing root source
 * numbering owner derives final ordinals after the primary split and
 * validates actual descendant ownership before dispatch.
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
 * this insertion, so its own text is never directly rewritten — composed with canonical numbering in the same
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
  const tree = ensureSyntaxTree(state, state.doc.lineAt(pos).to, 100);
  if (!tree) return true;
  let listItem: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = tree.resolveInner(pos, selected ? 1 : -1); node; node = node.parent) {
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

  const insert = state.lineBreak + indent + markerText + gap;
  const numbered = planNumberedChanges(state, state.changes({ from: pos, to: end, insert }));
  if (!numbered) return true;
  const { changes, digits } = numbered;
  const landing = EditorSelection.single(digits.mapPos(pos + insert.length, 1));
  const tr = state.update({
    changes,
    selection: landing,
    scrollIntoView: true,
    userEvent: 'input',
    ...(selected ? { annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)] } : {}),
  });
  if (selected && !provesSelectedMarkerSplit(tr, changes, landing, marker,
      digits.mapPos(pos + state.lineBreak.length + indent.length, -1))) return true;
  dispatch(tr);
  return true;
};

/** Plan only the task-owned concealed bytes which would otherwise
 * cross the split or be removed by its selection. Keep earlier tokens
 * in place. The shared range owner supplies each syntax separator and
 * the contiguous trailing suffix (including its existing whitespace).
 * No raw @-text recognition or second task metadata grammar. */
function planTaskCompletionSplit(state: EditorState, contentStart: number, lineEnd: number,
  from: number, to: number, metadata: ReturnType<typeof taskCompletionRemovalRanges>,
  suffixStart: number | undefined) {
  const spans: { from: number; to: number }[] = metadata
    .filter(range => suffixStart === undefined || range.from < suffixStart);
  if (suffixStart !== undefined) {
    spans.push({ from: suffixStart, to: lineEnd });
    // The entire trailing concealed suffix is the visible end edge.
    from = Math.min(from, suffixStart);
  }
  // A range endpoint inside a concealed occurrence represents that
  // occurrence's visible edge, not permission to split its spelling.
  for (const span of spans) {
    if (span.from < from && from < span.to) from = span.from;
  }
  to = Math.max(from, to);
  const removals: { from: number; to: number; insert: string }[] = [];
  let completion = '';
  for (const span of spans) {
    if (span.to <= from) continue;
    const raw = state.sliceDoc(span.from, span.to);
    // At content-start the existing checkbox separator suffices. At
    // any other edge keep the actual separator, supplying one only
    // when the relocated token would otherwise have no syntax boundary.
    completion += !completion && from === contentStart
      ? raw.replace(/^[ \t]*/, '')
      : /^[ \t]/.test(raw) ? raw : ' ' + raw;
    // Extend the primary replacement over any touched concealed span,
    // including one exactly adjacent to the selection. Later spans
    // are removed separately, leaving all intervening visible bytes.
    if (span.from <= to) to = Math.max(to, span.to);
    else removals.push({ from: span.from, to: span.to, insert: '' });
  }
  return { from, to, completion, removals };
}

/** Preserve the original task checkbox and its separator when splitting
 * at content-start. A task with owned concealed completion metadata
 * uses this same split at any marker-line content edge, regardless of
 * token count, placement, checkbox state or visible content length.
 * Keep the original marker's metadata, not the new unchecked sibling's.
 * Empty tasks without metadata and other ordinary collapsed tasks
 * retain native continuation. One root transaction and history event. */
export const preserveTaskContentOnContentStartSplit: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (state.readOnly || selection.ranges.length !== 1) return false;
  const selected = !selection.main.empty;
  const pos = selection.main.from;
  const end = selection.main.to;
  const tree = ensureSyntaxTree(state, state.doc.lineAt(pos).to, 100);
  if (!tree) return true;
  let listItem: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = tree.resolveInner(pos, selected ? 1 : -1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      listItem = node;
      break;
    }
  }
  if (!listItem) return false;

  const taskMarker = taskMarkerOfListItem(listItem, state);
  if (!taskMarker) return false;

  const contentStart = taskContentBoundaryAfter(state, taskMarker);
  const insideCheckbox = pos > taskMarker.from && pos <= taskMarker.to;
  const line = state.doc.lineAt(taskMarker.from);
  const atStart = insideCheckbox || pos === contentStart;
  if (!atStart && (pos < contentStart || pos > line.to)) return false;
  if (line.text.includes('@completed:') && !ensureSyntaxTree(state, line.to, 100)) return true;
  const metadata = taskCompletionRemovalRanges(state, taskMarker);
  const hasMetadata = metadata.length > 0;
  if (selected) {
    if (pos < contentStart || end > line.to) return false;
    const taskEnd = taskMarker.parent!.to;
    if (hasMetadata) {
      // The parser may end before physical trailing whitespace. It is
      // still the same editable row, not a reason to fall through to a
      // native replacement that could erase concealed source.
      if (end > taskEnd && !/^[ \t]*$/.test(state.sliceDoc(taskEnd, end))) return true;
    } else {
      if (end > taskEnd) return false;
      if (!selectedMarkerTextFits(state, listItem, contentStart)) return true;
    }
  } else if (!atStart && !hasMetadata) return false;
  if (hasMetadata && intersectsSemanticFold(state, line.from, listItem.to)) return true;

  if (!hasMetadata && !/\S/.test(state.sliceDoc(contentStart, line.to))) {
    // Truly empty task: defer to the established native list exit.
    return false;
  }
  const splitAt = atStart ? contentStart : pos;
  const split = planTaskCompletionSplit(state, contentStart, line.to,
    splitAt, selected ? end : splitAt, metadata, hasMetadata ? taskCompletionSuffixStart(state, taskMarker) : undefined);

  const marker = listItem.firstChild!; // validated by taskMarkerOfListItem
  const markerText = state.sliceDoc(marker.from, marker.to);
  const indent = state.sliceDoc(line.from, marker.from);
  const markerSeparator = state.sliceDoc(marker.to, taskMarker.from);
  const insert = split.completion + state.lineBreak + indent + markerText + markerSeparator + '[ ] ';
  const source = state.changes([{ from: split.from, to: split.to, insert }, ...split.removals]);
  const numbered = planNumberedChanges(state, source);
  if (!numbered) return true;
  const { changes, digits } = numbered;
  const caret = split.from + insert.length;
  const selectionAfter = EditorSelection.single(digits.mapPos(caret, 1));
  const tr = state.update({
    changes,
    selection: selectionAfter,
    scrollIntoView: true,
    userEvent: 'input',
    ...(hasMetadata || selected ? { annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)] } : {}),
  });
  const freshFrom = digits.mapPos(caret - (markerText.length + markerSeparator.length + '[ ] '.length), -1);
  if ((selected || hasMetadata) &&
      !provesSelectedMarkerSplit(tr, changes, selectionAfter, marker, freshFrom)) return true;
  if (hasMetadata || selected) {
    // Verify actual sibling markers and every exact owned token, in
    // original order. A relocated occurrence must still parse; no
    // completion token may be manufactured or assigned to the fresh
    // task. The normal numbering, child, fold and caret proofs stand.
    const tree = ensureSyntaxTree(tr.state, tr.newDoc.length, 100);
    if (!tree) return true;
    const taskAt = (markerFrom: number) => {
      let item: SyntaxNode | null = tree.resolveInner(markerFrom, 1);
      while (item && item.name !== 'ListItem') item = item.parent;
      return item && taskMarkerOfListItem(item, tr.state);
    };
    const retained = taskAt(changes.mapPos(marker.from, -1));
    const fresh = taskAt(freshFrom);
    if (!retained || !fresh || retained.from !== changes.mapPos(taskMarker.from, 1) ||
        tr.state.sliceDoc(retained.from, retained.to) !== state.sliceDoc(taskMarker.from, taskMarker.to) ||
        tr.state.sliceDoc(fresh.from, fresh.to) !== '[ ]') return true;
    const dates = taskCompletionRemovalRanges(tr.state, retained);
    if (taskCompletionRemovalRanges(tr.state, fresh).length || dates.length !== metadata.length ||
        metadata.some((token, i) => tr.state.sliceDoc(dates[i]!.tokenFrom, dates[i]!.to) !==
          state.sliceDoc(token.tokenFrom, token.to))) return true;
    // The ingestion grammar can capture a malformed suffix beyond a
    // parsed date (for example adjacent punctuation). Preserve the
    // actual token interpretation as well as its parsed spelling;
    // don't relocate that suffix as hidden content or change it silently.
    if (hasMetadata) {
      const rawTokens = (row: typeof line) => new Map([...row.text.matchAll(METADATA_TOKEN_PATTERN)]
        .map(match => [row.from + match.index!, match[0]] as const));
      const before = rawTokens(line), after = rawTokens(tr.newDoc.lineAt(retained.from));
      if (metadata.some((token, i) => before.get(token.tokenFrom) !== after.get(dates[i]!.tokenFrom))) return true;
    }
    // Check both physical rows, including any newly parsed occurrence
    // outside the task container. The row-local owner is authoritative.
    let occurrence = 0, valid = true;
    tree.iterate({ from: tr.newDoc.lineAt(retained.from).from, to: tr.newDoc.lineAt(fresh.from).to, enter(node) {
      if (node.name !== 'TaskCompletionMetadata') return;
      const expected = dates[occurrence++];
      if (!expected || node.from !== expected.tokenFrom || node.to !== expected.to) valid = false;
    } });
    if (!valid || occurrence !== dates.length) return true;
  }
  dispatch(tr);
  return true;
};

/** Use the native primary markup edit; the root numbering owner is responsible
 * for all actual list ordinals. Discard native digit-only rewrites of retained
 * ListMark nodes before numbering the complete source proposal. */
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
  if (state.readOnly) return false;
  const tree = ensureSyntaxTree(state, Math.max(...ranges.map(range => state.doc.lineAt(range.to).to)), 100);
  if (!tree) return true;
  const ordered = ranges.some(range => {
    for (const assoc of [-1, 1] as const) {
      for (let node: SyntaxNode | null = tree.resolveInner(range.head, assoc); node; node = node.parent) {
        if (node.name === 'OrderedList') return true;
      }
    }
    return false;
  });
  if (!ordered) return continueMarkup({ state, dispatch });

  // A disposable grammar-only command proposal, not a second editor.
  // Do not let native literal-tail mutations reach the live filters
  // before the shared numbering owner has validated the primary edit.
  const active = state.facet(language);
  if (!active) return true;
  const proposal = EditorState.create({
    doc: state.doc, selection: state.selection,
    extensions: [active.extension, indentUnit.of(state.facet(indentUnit)),
      EditorState.tabSize.of(state.tabSize),
      EditorState.lineSeparator.of(state.lineBreak),
      EditorState.allowMultipleSelections.of(state.facet(EditorState.allowMultipleSelections))],
  });
  const complete = ensureSyntaxTree(proposal, proposal.doc.length, 5000);
  if (!complete) return true;
  let captured: Transaction | null = null;
  // Publish the completed parse only on this disposable grammar state,
  // as CM6 forceParsing does; never dispatch a live editor parse update.
  const native = syntaxTree(proposal) === complete ? proposal : proposal.update({ filter: false }).state;
  const handled = continueMarkup({ state: native, dispatch: tr => { captured = tr; } });
  if (!handled || !captured) return handled;

  const transaction: Transaction = captured;
  if (!transaction.docChanged) return true;
  const restores: { from: number; to: number; insert: string }[] = [];
  transaction.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
    const insertedText = inserted.toString();
    // Native ordinary splits emit a fresh marker whose literal width
    // may already detach the moved right-hand content. Neutralize the
    // generated digits to the actual origin marker before the final
    // grammar/ownership proof. Empty nested-list exits retain native
    // markup construction (they can change marker families).
    const origin = state.selection.ranges.find(range => range.empty && range.head === toA);
    if (origin && insertedText.includes('\n')) {
      let item: SyntaxNode | null = complete.resolveInner(origin.head, -1);
      while (item && item.name !== 'ListItem') item = item.parent;
      const info = item && item.parent?.name === 'OrderedList' && listItemLiteralNumber(state, item);
      if (info && state.doc.lineAt(info.marker.from).number === state.doc.lineAt(origin.head).number &&
          state.sliceDoc(info.marker.to, origin.head).trim()) {
        // The insertion is native markup, not user text. Match only its
        // generated marker following the new line and physical prefix.
        const generated = /\n[ \t>]*(\d+)([.)])(?=[ \t]|$)/.exec(insertedText);
        if (generated && generated[2] === state.sliceDoc(info.marker.to - 1, info.marker.to)) {
          const local = generated.index + generated[0].lastIndexOf(generated[1]!);
          restores.push({ from: fromB + local, to: fromB + local + generated[1]!.length, insert: info.digits });
        }
      }
    }
    if (!/^\d+$/.test(insertedText) || !/^\d+$/.test(state.sliceDoc(fromA, toA))) return;
    let item: SyntaxNode | null = complete.resolveInner(fromA, 1);
    while (item && item.name !== 'ListItem') item = item.parent;
    const info = item && item.parent?.name === 'OrderedList' && listItemLiteralNumber(state, item);
    if (info && info.marker.from === fromA && info.marker.from + info.digits.length === toA) {
      restores.push({ from: fromB, to: toB, insert: info.digits });
    }
  }, true);
  const undoDigits = transaction.state.changes(restores.sort((a, b) => a.from - b.from));
  const source = transaction.changes.compose(undoDigits);
  const numbered = planNumberedChanges(state, source);
  if (!numbered) return true;
  const selection = transaction.newSelection.map(undoDigits, 1).map(numbered.digits, 1);
  dispatch(state.update({ changes: numbered.changes, selection,
    scrollIntoView: true, userEvent: 'input' }));
  return true;
};
