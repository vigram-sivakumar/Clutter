import { ensureSyntaxTree } from '@codemirror/language';
import { isQuoteNodeName, quotePrefixOf } from '@core/vault/ingest/grammar/quoteNodes';
import { isDividerNode } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { isAtxHeadingNode, isSetextHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import { leadingIndentColumns } from '@shared/markdownIndentation';
import { listItemAtMarker, listItemMarker, taskContentBoundaryAfter } from './listMarkerSource';
import { isTaskMarkerChecked, taskMarkerOfListItem } from '../task/taskEngagement';
import { METADATA_TOKEN_PATTERN, RECOGNIZED_METADATA_KEYS, scanTaskLineWithDueDateRange } from '@core/vault/ingest/grammar/taskLineScanner';
import type { SyntaxNode } from '@lezer/common';
import { deletesProtectedCompletionMetadata, hasAtxClosingDelimiter, pairedHeadingTextRange, preservesProtectedTextJoins, sourceLineBoundaries } from './sourceLineBoundaries';
import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { lineOwnsListIndent } from '../list/listLineOwnership';
import { planStructuralGapEdit } from './structuralGapReconciliation';
import type { ChangeSet, EditorState, Text } from '@codemirror/state';
import { blankRunEnd, blankRunStart, allowsTextBoundaryMerge, blockIndexAt, requiresStructuralSeparator, sourceBoundaryRoles, sourceBlockScopes, sourceScopeAt, sourceUnitsAdjacent, nestedStructuralSeparators, isStructuralSeparatorAt, structuralSeparatorSide, isParsedRootBlockKind, type SemanticBlockRange, type SourceBlockScope } from './sourceBlockPartition';

/** Source-only planning for a block that needs an independent Markdown
 * paragraph boundary. Never rewrite existing whitespace or insert an
 * artificial blank at a document edge. A whole-block replacement can
 * retain its existing admitted boundaries; the caller still validates
 * the resulting parse. No rendering, selection or transaction policy. */
export function planSeparatedBlockInsertion(source: string, from: number, to: number,
  body: string, preserveBoundaries = false, state?: EditorState) {
  const before = source.slice(0, from);
  const after = source.slice(to);
  let left = preserveBoundaries || !before || /\n[ \t]*\n$/.test(before) ||
    (!before.trim() && before.endsWith('\n')) ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  let right = preserveBoundaries || !after || /^\n[ \t]*\n/.test(after) ||
    (!after.trim() && after.startsWith('\n')) ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  // When a new table is placed beside an existing intentional blank
  // run, do not silently appropriate one of its editable members as
  // the table's structural separator. Source consumers without a
  // canonical state retain their previous insertion contract.
  const roles = state && state.doc.toString() === source ? sourceBoundaryRoles(state) : null;
  if (roles && !preserveBoundaries) {
    const beforeUnits = roles.raw.filter(unit => unit.to < from);
    const afterUnits = roles.raw.filter(unit => unit.from > to);
    const needsExtra = (units: readonly (typeof roles.raw)[number][], reverse: boolean) => {
      let blankCount = 0, reserved = false;
      for (const unit of reverse ? [...units].reverse() : units) {
        if (unit.kind !== 'BlankLine') return blankCount > 0 && !reserved;
        blankCount++;
        reserved ||= roles.structural.has(unit);
      }
      return false; // leading/trailing intentional whitespace stays editable
    };
    if (!left && state!.doc.lineAt(from).from === from && needsExtra(beforeUnits, true)) left = '\n';
    if (!right && state!.doc.lineAt(to).to === to && needsExtra(afterUnits, false)) right = '\n';
  }
  const at = from + left.length;
  const insert = left + body + right;
  return { from, to, at, insert, expected: before + insert + after,
    trailingBoundary: right, suffixStartsWithNewline: after.startsWith('\n') };
}

/** Plan the exceptional Enter where an ordinary newline would be
 * reserved as a structural separator instead of creating an editable
 * line. A compact imported table boundary is left byte-for-byte intact
 * until an explicit edit needs to create a real blank. Also support an
 * explicitly addressed reserved blank during the projection migration.
 * Null delegates to the normal Markdown Enter command.
 */
export function planEditableLineAtStructuralBoundary(state: EditorState, position: number):
  { from: number; insert: string; anchor: number } | null {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  const index = blockIndexAt(roles.raw, position);
  const unit = roles.raw[index];
  if (!unit) return null;
  if (roles.structural.has(unit)) {
    const first = blankRunStart(roles.raw, index);
    const end = blankRunEnd(roles.raw, index);
    const after = roles.raw[end];
    const side = structuralSeparatorSide(roles.raw[first - 1]?.kind, after?.kind, end - first > 1,
      after && state.sliceDoc(after.from, after.to));
    // Insert before a separator owned by the following table, or after
    // one owned by the preceding table. Preserve its exact whitespace.
    if (side === 'before') return { from: unit.from, insert: '\n', anchor: unit.from };
    if (side === 'after') return { from: unit.to, insert: '\n', anchor: unit.to + 1 };
    return null;
  }
  // An existing compact EOF writing line must not disappear visually
  // when Enter creates the first reservable gap.
  if (unit.kind === 'BlankLine' && index === roles.raw.length - 1 &&
      structuralSeparatorSide(roles.raw[index - 1]?.kind, undefined, true) === 'after' &&
      position === unit.to) {
    return { from: position, insert: '\n\n', anchor: position + 2 };
  }
  // Explicit Enter at the start of independent prose after a compact
  // trailing boundary creates an editable blank as well as separation.
  if (unit.kind === 'Paragraph' && position === unit.from &&
      structuralSeparatorSide(roles.raw[index - 1]?.kind, undefined, true) === 'after') {
    return { from: position, insert: '\n\n', anchor: position + 2 };
  }
  // Explicit Enter at the end of root prose, a divider or selected media, followed
  // by a compact table without an intervening blank. Two newlines
  // produce one editable blank plus the now-required separator.
  const following = roles.raw[index + 1];
  if (position === unit.to && (['Paragraph', 'Embed', 'Image'].includes(unit.kind) || isDividerNode(unit.kind)) &&
      structuralSeparatorSide(unit.kind, following?.kind, false,
        following && state.sliceDoc(following.from, following.to)) === 'before') {
    return { from: position, insert: '\n\n', anchor: position + 1 };
  }
  return null;
}

/** Native Enter can change adjacent indented prose into a real code
 * block. Its newly created writing line must not be appropriated as
 * the code's reserved leading separator. Preserve the native prefix
 * and caret; add only the missing structural member using the shared
 * gap planner. Existing code and existing editable blanks are not
 * reinterpreted by this adapter. Coordinates are post-native-edit.
 */
export function planNewlyReservedCodeWritingLine(old: EditorState, changes: ChangeSet,
  next: EditorState, position: number): ChangeSet | null | undefined {
  if (old.selection.ranges.length !== 1 || !old.selection.main.empty) return undefined;
  const at = old.selection.main.head;
  const line = old.doc.lineAt(at);
  if (at !== line.to || !line.text.trim() || line.number === old.doc.lines) return undefined;
  let count = 0, newline = false;
  changes.iterChanges((from, to, _fromB, toB, inserted) => {
    count++;
    newline = from === at && to === at && toB === position &&
      /^\n[ \t]*$/.test(inserted.toString());
  });
  if (count !== 1 || !newline || !/^[ \t]*\S/.test(old.doc.line(line.number + 1).text)) return undefined;
  if (!ensureSyntaxTree(old, old.doc.length, 100) || !ensureSyntaxTree(next, next.doc.length, 100)) return undefined;
  const previous = sourceBoundaryRoles(old), proposed = sourceBoundaryRoles(next);
  if (!previous || !proposed) return undefined;
  const owner = previous.raw[blockIndexAt(previous.raw, at)];
  const following = previous.raw[previous.raw.indexOf(owner!) + 1];
  if (owner?.kind !== 'Paragraph' || owner.to !== at || following?.kind !== 'Paragraph' ||
      following.from !== old.doc.line(line.number + 1).from) return undefined;
  const blank = proposed.raw[blockIndexAt(proposed.raw, position)];
  if (blank?.kind !== 'BlankLine' || blank.to !== position || !proposed.structural.has(blank)) return undefined;
  const index = proposed.raw.indexOf(blank);
  const before = proposed.raw[index - 1], code = proposed.raw[index + 1];
  if (before?.kind !== 'Paragraph' || before.from !== changes.mapPos(owner.from, 1) ||
      before.to !== changes.mapPos(owner.to, -1) || code?.kind !== 'CodeBlock' ||
      code.from !== changes.mapPos(following.from, 1) ||
      structuralSeparatorSide(before.kind, code.kind, false, next.sliceDoc(code.from, code.to)) !== 'before') return undefined;

  const gap = planStructuralGapEdit([], new Set<SemanticBlockRange>(), 'before', blank.from, code.from);
  const repair = next.changes(gap.changes);
  const checked = next.update({ changes: repair, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return null;
  const final = sourceBoundaryRoles(checked);
  if (!final || final.raw.length !== proposed.raw.length + 1 ||
      !preservesProtectedTextJoins(old, checked, changes.compose(repair))) return null;
  const byStart = new Map(final.raw.map(unit => [unit.from, unit]));
  for (const unit of proposed.raw) {
    const from = repair.mapPos(unit.from, 1);
    const to = repair.mapPos(unit.to, unit.from === unit.to ? 1 : -1);
    const actual = byStart.get(from);
    if (!actual || actual.kind !== unit.kind || actual.to !== to ||
        checked.sliceDoc(from, to) !== next.sliceDoc(unit.from, unit.to) ||
        final.structural.has(actual) !== (unit !== blank && proposed.structural.has(unit))) return null;
  }
  const inserted = byStart.get(repair.mapPos(code.from, -1));
  if (!inserted || !final.structural.has(inserted) ||
      final.structural.has(byStart.get(repair.mapPos(blank.from, 1))!) ||
      repair.mapPos(position, 1) !== position) return null;
  return repair;
}

/** Preserve an already editable root line after a boundary owner (currently
 * a table with GFM lazy row continuation). Derive the repair from the OLD
 * source ownership, never the potentially absorbed new parse. Returned
 * coordinates address the proposed source. Null delegates to normal admission.
 */
export function planStructuralExitLineEdit(state: EditorState, changes: ChangeSet, next: Text) {
  let edit: { from: number; to: number; fromB: number; toB: number } | undefined;
  let count = 0;
  changes.iterChanges((from, to, fromB, toB) => {
    count++;
    edit = { from, to, fromB, toB };
  });
  if (count !== 1 || !edit) return null;
  const line = state.doc.lineAt(edit.from);
  if (line.number === 1 || edit.to > line.to) return null;
  const mappedStart = changes.mapPos(line.from, -1);
  const nextLine = next.lineAt(mappedStart);
  const wasBlank = /^[ \t]*$/.test(line.text);
  const nowBlank = /^[ \t]*$/.test(nextLine.text);
  const fills = wasBlank && !nowBlank;
  const clears = !wasBlank && nowBlank && edit.toB <= nextLine.to;
  if (!fills && !clears) return null;
  // Only a proven local blank transition needs a complete old parse.
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return null;

  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  const index = blockIndexAt(roles.raw, line.from);
  const unit = roles.raw[index];
  if (!unit || unit.from !== line.from || unit.to !== line.to ||
      roles.structural.has(unit) || (fills ? unit.kind !== 'BlankLine' : unit.kind !== 'Paragraph')) return null;
  const first = blankRunStart(roles.raw, index);
  const owner = roles.raw[first - 1];
  if (!owner || (!requiresStructuralSeparator(owner.kind, 'after') &&
      structuralSeparatorSide(owner.kind, 'Paragraph', false, fills ? nextLine.text : line.text) !== 'after')) return null;
  const blanks = roles.raw.slice(first, index);
  const reserved = blanks.find(blank => roles.structural.has(blank));

  // A contextual trailing requirement (list -> flush-left prose) is
  // not a requirement for every nonblank replacement of a writing line.
  // If the mounted grammar proves a different independent destination
  // with no required gap, keep the original writing line and owner.
  // Still repair lazy prose absorbed by a container, or ambiguous source.
  if (fills && !requiresStructuralSeparator(owner.kind, 'after')) {
    const proposed = state.update({ changes, filter: false }).state;
    if (ensureSyntaxTree(proposed, proposed.doc.length, 100)) {
      const actual = sourceBoundaryRoles(proposed);
      const retained = actual?.raw.find(candidate =>
        candidate.kind === owner.kind &&
        candidate.from === changes.mapPos(owner.from, 1) &&
        candidate.to === changes.mapPos(owner.to, -1));
      const destination = actual?.raw.find(candidate => candidate.from === nextLine.from &&
        candidate.to >= nextLine.to && candidate.kind !== 'BlankLine');
      if (retained && destination && proposed.sliceDoc(retained.from, retained.to) === state.sliceDoc(owner.from, owner.to) &&
          structuralSeparatorSide(retained.kind, destination.kind, false,
            proposed.sliceDoc(destination.from, destination.to)) === null) return null;
    }
  }

  // Filling a compact writing line with an explicit quote marker can
  // continue the same parsed quote. Preserve that intent before treating
  // the line as independent prose. An unmarked lazy continuation does
  // not qualify: the old editable writing line still needs protection.
  if (fills && !blanks.length && isQuoteNodeName(owner.kind) &&
      quotePrefixOf(nextLine.text).count > 0) {
    const proposed = state.update({ changes, filter: false }).state;
    if (ensureSyntaxTree(proposed, proposed.doc.length, 100)) {
      const from = changes.mapPos(owner.from, 1);
      const previousEnd = changes.mapPos(owner.to, -1);
      const continuation = sourceBoundaryRoles(proposed)?.raw.find(unit =>
        unit.kind === owner.kind && unit.from === from && unit.to >= nextLine.to);
      if (continuation && proposed.sliceDoc(from, previousEnd) === state.sliceDoc(owner.from, owner.to)) return null;
    }
  }

  const clearsLast = clears && reserved && structuralSeparatorSide(owner.kind, undefined, true) === null &&
    /^[ \t\n]*$/.test(next.sliceString(nextLine.to));
  if ((fills && !reserved) || clearsLast) {
    // Existing editable lines carry their identity across the change.
    // On fill the gap becomes interior; clearing the final content
    // releases an obsolete separator but keeps the writing destination.
    const mapped = blanks.map(original => ({ original,
      from: changes.mapPos(original.from, -1), to: changes.mapPos(original.to, -1) }));
    const candidates = new Set(mapped.filter(blank => blank.original === reserved));
    const at = changes.mapPos(blanks[0]?.from ?? line.from, -1);
    const gap = planStructuralGapEdit(mapped, candidates, fills ? 'after' : null, at,
      changes.mapPos(line.from, -1));
    if (gap.changes.length === 1) return { owner, change: gap.changes[0]! };
  }
  return null;
}

/** Recognise a physical line within an independently owned quote.
 * This adapter identifies the actual source owner and enclosing list
 * item, never infers nesting from indentation alone. Empty first-line
 * exits retain their existing native owner; nonempty lines may detach
 * at either edge or from the middle of the quote. */
export function quoteExitLine(state: EditorState, position: number) {
  const line = state.doc.lineAt(position);
  const prefix = quotePrefixOf(line.text);
  const blank = !line.text.slice(prefix.end).trim();
  const offset = position - line.from;
  if (prefix.count !== 1 ||
      (offset !== prefix.end && !(blank && offset >= prefix.end))) return undefined;
  const tree = ensureSyntaxTree(state, state.doc.length, 100);
  if (!tree) return undefined;
  const previous = sourceBoundaryRoles(state);
  if (!previous) return undefined;
  const physical = previous.raw[blockIndexAt(previous.raw, line.from)];
  const scope = physical?.kind === 'ListItem' ? sourceScopeAt(state, line.from) : null;
  const parent = scope?.parent ?? null;
  const owner = parent ? scope!.range : physical;
  if (!owner || !isQuoteNodeName(owner.kind) || (blank && owner.from >= line.from)) return undefined;
  let quote = tree.resolveInner(line.from + /^[ \t]*/.exec(line.text)![0].length, 1);
  while (quote.parent && !isQuoteNodeName(quote.name)) quote = quote.parent;
  if (!isQuoteNodeName(quote.name) || state.doc.lineAt(quote.from).from !== owner.from ||
      state.doc.lineAt(quote.to - 1).to !== owner.to) return undefined;
  let raw = previous.raw, structural = previous.structural;
  if (parent) {
    const parentLine = state.doc.lineAt(parent.range.from);
    const item = listItemAtMarker(state, parentLine.from + parentLine.text.length - parentLine.text.trimStart().length);
    const scopes = sourceBlockScopes(state);
    const gaps = nestedStructuralSeparators(state);
    if (!item || !scopes || !gaps || quote.parent?.name !== 'ListItem' ||
        quote.parent.from !== item.from || !lineOwnsListIndent(state, item, line)) return undefined;
    const siblings = scopes.filter(candidate => candidate.parent === parent).map(candidate => candidate.range);
    const index = siblings.indexOf(owner);
    if (index < 0) return undefined;
    const local: SemanticBlockRange[] = [owner];
    const reserved = new Set<SemanticBlockRange>();
    for (let i = index + 1; i < siblings.length; i++) {
      const right = siblings[i]!, left = local[local.length - 1]!;
      if (!sourceUnitsAdjacent(state, left, right)) break;
      for (let n = state.doc.lineAt(left.to).number + 1; n < state.doc.lineAt(right.from).number; n++) {
        const gap = gaps.get(state.doc.line(n).from);
        if (!gap) return undefined;
        local.push(gap);
        reserved.add(gap);
      }
      local.push(right);
      if (right.kind !== 'BlankLine') break;
    }
    // A trailing container-local writing line has no independent
    // sibling role yet. Keep its existing continuation handling.
    if (blank && line.to === owner.to && !local.slice(1).some(unit => unit.kind !== 'BlankLine')) return undefined;
    raw = local;
    structural = reserved;
  } else if (quote.parent?.name !== 'Document') return undefined;
  // Nonempty list/code/nested content retains its current editing owner.
  if (!blank && !quote.getChildren('Paragraph').some(node =>
    node.from <= position && node.to >= line.from + line.text.trimEnd().length)) return undefined;
  return { line, prefix, blank, owner, previous, quote, parent, raw, structural };
}

/** Admit an exact empty Enter, marker Backspace or native selected
 * marker deletion. Other syntax adapters may prove their detach intent
 * and use the same structural split below. No keyboard event may
 * independently manufacture a structural gap. */
export function planQuoteLineExit(old: EditorState, changes: ChangeSet, next: EditorState):
  { changes: ChangeSet; caret: number } | null | undefined {
  // Only an exact, local removal of the final quote marker is an exit.
  // Native range/forward deletion can remove just '>'; complete its
  // separator as part of the same transaction, not a later text edit.
  let edit: { from: number; to: number } | undefined;
  let count = 0;
  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    count++;
    if (!inserted.length && to > from) edit = { from, to };
  });
  if (count !== 1 || !edit) return undefined;
  const line = old.doc.lineAt(edit.from);
  const prefix = quotePrefixOf(line.text);
  const markerFrom = line.from + /^[ \t]*/.exec(line.text)![0].length;
  const end = line.from + prefix.end;
  const blank = !line.text.slice(prefix.end).trim();
  if (prefix.count !== 1 || edit.from !== markerFrom ||
      (edit.to !== end && edit.to !== markerFrom + 1 && !(blank && edit.to <= line.to && edit.to > end))) return undefined;
  const context = quoteExitLine(old, blank && edit.to > end ? edit.to : end);
  if (!context) return undefined;
  const { owner, previous, quote, parent, raw, structural } = context;
  const facts = sourceLineBoundaries(old, quote);
  if (facts.joinedAfter.has(line.number - 1) || facts.joinedAfter.has(line.number)) return null;
  const completion = edit.to < end ? next.changes({
    from: changes.mapPos(edit.to, -1), to: changes.mapPos(end, 1), insert: '',
  }) : next.changes([]);
  const provisional = completion.empty ? next : next.update({ changes: completion, filter: false }).state;
  const composed = changes.compose(completion);
  const content = provisional.doc.lineAt(line.from).text;
  if (content !== old.sliceDoc(line.from, markerFrom) + line.text.slice(Math.max(prefix.end, edit.to - line.from))) return null;
  const repair = planStructuralLineSplit(old, composed, provisional, previous, owner, line,
    content.trim() ? 'Paragraph' : 'BlankLine', content, parent, raw, structural);
  // Map the explicit content edge in the two actual revisions.
  // Composing removal of the separator space with insertion of the
  // hidden newline can map the old deletion endpoint onto the gap.
  return repair === null ? null : {
    changes: completion.compose(repair),
    caret: repair.mapPos(markerFrom, 1),
  };
}

/** A syntax-independent split of one previously owned, physical line.
 * The caller proves the original construct and protected joins. This
 * owner reconciles the newly independent line and old outer gap using
 * the same directional policy as logical block mutations. Preserve
 * exact unaffected source, all intentional blanks and both surviving
 * fragments; a scratch parse proves the new partition and hidden gaps.
 * Undefined is reserved for nonapplicable syntax adapters; null refuses
 * an unproven structural mutation. */
function planStructuralLineSplit(old: EditorState, changes: ChangeSet, next: EditorState,
  previous: NonNullable<ReturnType<typeof sourceBoundaryRoles>>, owner: SemanticBlockRange,
  line: { from: number; to: number }, kind: SemanticBlockRange['kind'], content: string,
  parent: SourceBlockScope | null, raw: readonly SemanticBlockRange[], structural: ReadonlySet<SemanticBlockRange>): ChangeSet | null {
  const index = raw.indexOf(owner);
  if (index < 0 || owner.from > line.from || owner.to < line.to) return null;
  const nested = parent !== null;
  const hasPrefix = owner.from < line.from, hasSuffix = line.to < owner.to;
  const specs: { from: number; to: number; insert: string }[] = [];
  const affectedSeparators = new Set<SemanticBlockRange>();
  const removedSeparators = new Set<SemanticBlockRange>();
  if (hasPrefix) {
    // The preceding quote fragment owns the required gap, including
    // the extra visible writing member of an empty continuation.
    const side = structuralSeparatorSide(owner.kind, kind === 'BlankLine' ? undefined : kind, true, content, nested);
    if (side !== 'after') return null;
    specs.push(...planStructuralGapEdit([], new Set<SemanticBlockRange>(), side, line.from, line.from).changes);
  } else if (!nested && index > 0) {
    // A root quote may have interrupted a list (including its nested
    // quote). Removing the marker must not let lazy parsing absorb the
    // resulting independent paragraph. Reconcile the original leading
    // gap from old ownership, preserving every editable blank.
    const start = blankRunStart(raw, index);
    const left = raw[start - 1];
    const blanks = raw.slice(start, index).map(original => ({
      original, from: changes.mapPos(original.from, -1), to: changes.mapPos(original.to, 1),
    }));
    const candidates = new Set(blanks.filter(item => structural.has(item.original)));
    const side = structuralSeparatorSide(left?.kind, kind, false, content);
    const gap = planStructuralGapEdit(blanks, candidates, side,
      left ? changes.mapPos(left.to, -1) + 1 : line.from, line.from);
    candidates.forEach(item => affectedSeparators.add(item.original));
    gap.removed.forEach(item => removedSeparators.add(item.original));
    specs.push(...gap.changes);
  }
  if (!hasSuffix) {
    // The old quote's trailing separator may no longer be necessary.
    // Reconcile that same gap, retaining every intentional blank. If the
    // detached line is empty, it belongs to the preceding quote's new
    // writing gap; the old reserved member must not become an extra line.
    const end = blankRunEnd(raw, index + 1);
    const blanks = raw.slice(index + 1, end);
    const following = raw[end];
    const mapped = blanks.map(original => ({ original,
      from: changes.mapPos(original.from, 1), to: changes.mapPos(original.to, original.from === original.to ? 1 : -1) }));
    const candidates = new Set(mapped.filter(item => structural.has(item.original)));
    candidates.forEach(item => affectedSeparators.add(item.original));
    const trailingSide = kind === 'BlankLine' ? null : structuralSeparatorSide(kind, following?.kind,
      !nested && blanks.some(item => !structural.has(item)),
      following && old.sliceDoc(following.from, following.to), nested);
    const after = next.doc.lineAt(line.from).to + 1;
    const gap = planStructuralGapEdit(mapped, candidates, trailingSide, after,
      following ? changes.mapPos(following.from, 1) : next.doc.length);
    gap.removed.forEach(item => removedSeparators.add(item.original));
    specs.push(...gap.changes);
  }
  const repair = next.changes(specs);
  const checked = next.update({ changes: repair, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return null;
  const final = sourceBoundaryRoles(checked);
  if (!final) return null;
  const byStart = new Map(final.raw.map(unit => [unit.from, unit]));
  const composed = changes.compose(repair);
  if (parent) {
    const scopes = sourceBlockScopes(old), finalScopes = sourceBlockScopes(checked);
    const beforeGaps = nestedStructuralSeparators(old), afterGaps = nestedStructuralSeparators(checked);
    if (!scopes || !finalScopes || !beforeGaps || !afterGaps ||
        !preservesProtectedTextJoins(old, checked, composed)) return null;
    const byScope = new Map(finalScopes.map(scope => [scope.range.from, scope]));
    const startOf = (unit: SemanticBlockRange) => composed.mapPos(unit.from, 1);
    const endOf = (unit: SemanticBlockRange) => composed.mapPos(unit.to, unit.from === unit.to ? 1 : -1);
    const parentFrom = startOf(parent.range);
    const ancestors = new Set<SemanticBlockRange>();
    for (let scope: SourceBlockScope | null = parent; scope; scope = scope.parent) ancestors.add(scope.range);
    const matchesChild = (kind: SemanticBlockRange['kind'], from: number, to: number, source: string) => {
      const actual = byScope.get(from);
      return actual?.range.kind === kind && actual.range.to === to &&
        actual.parent?.range.from === parentFrom && checked.sliceDoc(from, to) === source;
    };
    const target = repair.mapPos(line.from, 1);
    const prefixEnd = hasPrefix ? composed.mapPos(line.from - 1, -1) : -1;
    if ((hasPrefix && !matchesChild(owner.kind, startOf(owner), prefixEnd, old.sliceDoc(owner.from, line.from - 1))) ||
        !matchesChild(kind, target, target + content.length, content)) return null;
    if (hasSuffix && !matchesChild(owner.kind, composed.mapPos(line.to + 1, 1), endOf(owner),
        old.sliceDoc(line.to + 1, owner.to))) return null;
    const same = (unit: SemanticBlockRange, actual: SemanticBlockRange | undefined) =>
      actual !== undefined && actual.kind === unit.kind && actual.from === startOf(unit) &&
      actual.to === endOf(unit) && (ancestors.has(unit) ||
        checked.sliceDoc(actual.from, actual.to) === old.sliceDoc(unit.from, unit.to));
    if (finalScopes.length !== scopes.length + Number(hasPrefix) + Number(hasSuffix) ||
        previous.raw.length !== final.raw.length) return null;
    for (const scope of scopes) {
      if (scope.range === owner) continue;
      const actual = byScope.get(startOf(scope.range));
      if (!same(scope.range, actual?.range) ||
          (actual?.parent?.range.from ?? null) !== (scope.parent ? startOf(scope.parent.range) : null)) return null;
    }
    for (let i = 0; i < previous.raw.length; i++) {
      const unit = previous.raw[i]!, actual = final.raw[i]!;
      if (!same(unit, actual) || previous.structural.has(unit) !== final.structural.has(actual) ||
          (previous.terminal === unit) !== (final.terminal === actual)) return null;
    }
    const insertions = specs.filter(spec => spec.insert === '\n');
    if (afterGaps.size !== beforeGaps.size - removedSeparators.size + insertions.length) return null;
    for (const gap of beforeGaps.values()) {
      if (!removedSeparators.has(gap) && !same(gap, afterGaps.get(startOf(gap)))) return null;
    }
    for (const spec of insertions) {
      const at = repair.mapPos(spec.from, -1);
      const gap = afterGaps.get(at);
      if (!gap || gap.from !== at || gap.to !== at) return null;
    }
    return repair;
  }
  const matches = (kind: SemanticBlockRange['kind'], from: number, to: number, source: string,
    structural = false) => {
    const actual = byStart.get(from);
    return actual?.kind === kind && actual.to === to &&
      final.structural.has(actual) === structural && checked.sliceDoc(from, to) === source;
  };
  const target = repair.mapPos(line.from, 1);
  if ((hasPrefix && !matches(owner.kind, owner.from, line.from - 1, old.sliceDoc(owner.from, line.from - 1))) ||
      !matches(kind, target, target + content.length, content) ||
      !preservesProtectedTextJoins(old, checked, composed)) return null;
  if (hasSuffix && !matches(owner.kind, composed.mapPos(line.to + 1, 1),
      composed.mapPos(owner.to, -1), old.sliceDoc(line.to + 1, owner.to))) return null;
  for (const unit of previous.raw) {
    if (unit === owner || affectedSeparators.has(unit)) continue;
    const from = composed.mapPos(unit.from, 1);
    const to = composed.mapPos(unit.to, unit.from === unit.to ? 1 : -1);
    if (!matches(unit.kind, from, to, old.sliceDoc(unit.from, unit.to), previous.structural.has(unit))) return null;
  }
  for (const unit of affectedSeparators) {
    if (removedSeparators.has(unit)) continue;
    const from = composed.mapPos(unit.from, 1), to = composed.mapPos(unit.to, unit.from === unit.to ? 1 : -1);
    if (!matches(unit.kind, from, to, old.sliceDoc(unit.from, unit.to), true)) return null;
  }
  for (const spec of specs) {
    if (spec.insert !== '\n') continue;
    const unit = byStart.get(repair.mapPos(spec.from, -1));
    if (!unit || !final.structural.has(unit)) return null;
  }
  return repair;
}

/** Join adjacent compatible sibling text, retaining the preceding kind.
 * The old partition proves consumed units and any following marker;
 * the shared gap policy reconciles the new outgoing boundary.
 * Undefined delegates; null refuses an applicable merge. */
export function planStructuralBoundaryMerge(state: EditorState, left: SemanticBlockRange,
  right: SemanticBlockRange, direction: -1 | 1 = -1,
  removedBlank?: SemanticBlockRange): { changes: ChangeSet; caret: number } | null | undefined {
  const quotePair = isQuoteNodeName(left.kind) && left.kind === right.kind;
  const internal = quotePair && left === right;
  const keepQuoteLines = quotePair && !internal && (direction < 0 || removedBlank !== undefined);
  if (removedBlank && (!quotePair || internal)) return undefined;
  if (left === right && !internal) return undefined;
  if (internal && (direction < 0
    ? state.doc.lineAt(state.selection.main.head).from === left.from
    : state.doc.lineAt(state.selection.main.head).to === left.to)) return undefined;
  const terminalBlank = right.kind === 'BlankLine' && right.to === state.doc.length &&
    isQuoteNodeName(left.kind);
  // Ordinary blank deletion and plain paragraph joins keep their
  // native owners. All formatted text pairs share one capability,
  // independent of direction; actual grammar proves each prefix edit.
  if (left.kind === 'BlankLine' || (right.kind === 'BlankLine' && !terminalBlank)) return undefined;
  if (!allowsTextBoundaryMerge(left.kind) || (!terminalBlank && !allowsTextBoundaryMerge(right.kind))) return null;
  if (left.kind === 'Paragraph' && right.kind === 'Paragraph') return undefined;
  if (state.readOnly) return null;
  const tree = ensureSyntaxTree(state, state.doc.length, 100);
  if (!tree) return null;
  const roles = sourceBoundaryRoles(state);
  if (!roles || (!internal && !keepQuoteLines && !isSetextHeadingNode(right.kind) &&
      state.doc.lineAt(right.from).to !== right.to) ||
      roles.structural.has(right) || roles.terminal === right) return null;
  let raw = roles.raw, structural = roles.structural;
  const nested = !raw.includes(left) || !raw.includes(right);
  const leftScope = nested ? sourceScopeAt(state, left.from) : null;
  const rightScope = nested ? sourceScopeAt(state, right.from) : null;
  const parent = leftScope?.parent ?? null;
  const scopes = nested ? sourceBlockScopes(state) : null;
  if (nested) {
    if (!parent || !scopes || leftScope?.range !== left || rightScope?.range !== right ||
        rightScope.parent !== parent || terminalBlank) return null;
    const siblings = scopes.filter(scope => scope.parent === parent).map(scope => scope.range);
    let start = siblings.indexOf(left), end = siblings.indexOf(right) + 1;
    if (start < 0 || end !== start + (internal ? 1 : removedBlank ? 3 : 2) ||
        (!internal && (removedBlank
          ? siblings[start + 1] !== removedBlank || !sourceUnitsAdjacent(state, left, removedBlank) ||
            !sourceUnitsAdjacent(state, removedBlank, right)
          : !sourceUnitsAdjacent(state, left, right)))) return null;
    while (start > 0 && sourceUnitsAdjacent(state, siblings[start - 1]!, siblings[start]!)) start--;
    while (end < siblings.length && sourceUnitsAdjacent(state, siblings[end - 1]!, siblings[end]!)) end++;
    const local: SemanticBlockRange[] = [], reserved = new Set<SemanticBlockRange>();
    const gaps = nestedStructuralSeparators(state);
    if (!gaps) return null;
    for (const unit of siblings.slice(start, end)) {
      const previous = local[local.length - 1];
      if (previous) {
        for (let n = state.doc.lineAt(previous.to).number + 1; n < state.doc.lineAt(unit.from).number; n++) {
          const gap = gaps.get(state.doc.line(n).from);
          if (!gap) return null;
          local.push(gap);
          reserved.add(gap);
        }
      }
      local.push(unit);
    }
    raw = local;
    structural = reserved;
  }
  const leftIndex = raw.indexOf(left), rightIndex = raw.indexOf(right);
  if (leftIndex < 0 || (!internal && rightIndex <= leftIndex) ||
      (removedBlank && (removedBlank.kind !== 'BlankLine' || structural.has(removedBlank) ||
        !raw.slice(leftIndex + 1, rightIndex).includes(removedBlank))) ||
      raw.slice(leftIndex + 1, rightIndex).some(unit => unit !== removedBlank && !structural.has(unit))) return null;
  if (quotePair) {
    // Joining is explicit, never an automatic normalization of two
    // independent blocks. Their physical container prefix must agree.
    const indent = (unit: SemanticBlockRange) => /^[ \t]*/.exec(state.doc.lineAt(unit.from).text)![0];
    if (indent(left) !== indent(right)) return null;
  }

  // Resolve only actual parsed text owners. A list's physical extent
  // alone does not prove the last line is an eligible marker-line
  // paragraph. A simple paired heading has a distinct text end and
  // physical suffix. Task marker consumption must separately
  // prove compatible checkbox state and retained metadata meaning.
  const textOwner = (revision: EditorState, parsed: NonNullable<ReturnType<typeof ensureSyntaxTree>>,
    kind: SemanticBlockRange['kind'], from: number, to: number, following: boolean):
    { node: SyntaxNode; contentFrom: number; contentTo?: number; task: string | null } | null => {
    const line = revision.doc.lineAt(from);
    const markerFrom = line.from + line.text.length - line.text.trimStart().length;
    const oneLine = line.to === to;
    const parentLine = parent && revision.doc.lineAt(parent.range.from);
    const container = parentLine
      ? listItemAtMarker(revision, parentLine.from + parentLine.text.length - parentLine.text.trimStart().length)
      : parsed.topNode;
    if (!container || (parentLine && !lineOwnsListIndent(revision, container, line))) return null;
    const exactOwner = () => container.getChildren(kind).find(node =>
      revision.doc.lineAt(node.from).from === from && revision.doc.lineAt(node.to - 1).to === to);
    if (kind === 'Paragraph') {
      const node = container.getChildren('Paragraph').find(node =>
        revision.doc.lineAt(node.from).from <= from && revision.doc.lineAt(node.to - 1).to >= to);
      // Only consume an independently parsed incoming paragraph's
      // physical container prefix, never the first line of a lazy tail.
      if (!node || (nested && following && node.from !== markerFrom)) return null;
      return { node, contentFrom: nested ? markerFrom : from, task: null };
    }
    if (isAtxHeadingNode(kind) || isSetextHeadingNode(kind)) {
      const node = exactOwner();
      if (!node) return null;
      const paired = pairedHeadingTextRange(revision, node);
      if (paired?.sourceEnd === to) {
        return { node, contentFrom: paired.from, contentTo: paired.to, task: null };
      }
      if (!isAtxHeadingNode(kind) || !oneLine) return null;
      const marker = node.firstChild;
      if (marker?.name !== 'HeaderMark' || marker.from !== markerFrom ||
          hasAtxClosingDelimiter(node, line.text.slice(marker.to - line.from))) return null;
      const contentFrom = marker.to + (/^[ \t]*/.exec(revision.sliceDoc(marker.to, to))?.[0].length ?? 0);
      return contentFrom < to ? { node, contentFrom, task: null } : null;
    }
    if (kind === 'ListItem' && oneLine) {
      const item = listItemAtMarker(revision, markerFrom);
      const marker = item && listItemMarker(item);
      const content = marker?.nextSibling;
      if (!item || !marker || !content || content.nextSibling ||
          !item.parent || !isListContainerNode(item.parent.name) ||
          item.parent.parent?.name !== container.name || item.parent.parent?.from !== container.from ||
          revision.doc.lineAt(item.to - 1).to !== to) return null;
      const task = taskMarkerOfListItem(item, revision);
      if (task) {
        if (content.name !== 'Task') return null;
        const contentFrom = taskContentBoundaryAfter(revision, task);
        return contentFrom < to
          ? { node: content, contentFrom, task: revision.sliceDoc(task.from, task.to) } : null;
      }
      if (content.name !== 'Paragraph') return null;
      const contentFrom = marker.to + (/^[ \t]*/.exec(revision.sliceDoc(marker.to, to))?.[0].length ?? 0);
      if (contentFrom >= to || content.from < contentFrom) return null;
      return { node: content, contentFrom, task: null };
    }
    if (!isQuoteNodeName(kind)) return null;
    const quote = exactOwner();
    const paragraph = quote?.lastChild;
    if (!paragraph || paragraph.name !== 'Paragraph' || revision.doc.lineAt(paragraph.to - 1).to !== to) return null;
    if (!quote) return null;
    for (let child = quote.firstChild; child; child = child.nextSibling) {
      if (child.name !== 'Paragraph' && child.name !== 'QuoteMark') return null;
    }
    if (!following || keepQuoteLines) return { node: paragraph, contentFrom: from, task: null };
    const prefix = quotePrefixOf(line.text);
    const marker = quote?.firstChild;
    if (!oneLine || prefix.count !== 1 || marker?.name !== 'QuoteMark' || marker.from !== markerFrom ||
        marker.to !== markerFrom + 1 || marker.nextSibling?.from !== paragraph.from ||
        paragraph.from < from + prefix.end || !line.text.slice(prefix.end).trim() ||
        !/^[ \t]*$/.test(revision.sliceDoc(from + prefix.end, paragraph.from))) return null;
    // Quote-to-quote forward Delete removes the marker, not the
    // literal separator following it. Other compatible merges retain
    // their existing prefix-removal contract.
    return { node: paragraph, contentFrom: quotePair ? marker.to : from + prefix.end, task: null };
  };
  const destination = textOwner(state, tree, left.kind, left.from, left.to, false);
  const incoming = terminalBlank || internal ? null : textOwner(state, tree, right.kind, right.from, right.to, true);
  // Complex quote contents retain their original native/structural
  // editing owners; the new internal join applies to simple text only.
  if (!destination) return internal ? undefined : null;
  if (!terminalBlank && !internal && !incoming) return null;
  const contentFrom = incoming?.contentFrom ?? right.from;
  let caret = left.to;
  let edit = { from: left.to, to: terminalBlank ? right.to : contentFrom, insert: keepQuoteLines ? '\n' : '' };
  if (!internal && !keepQuoteLines && !terminalBlank &&
      (destination.contentTo !== undefined || incoming?.contentTo !== undefined)) {
    // Replace only the paired syntax and intervening boundary. Retain
    // the preceding heading's suffix byte-for-byte after the incoming
    // text; consume the following heading's paired syntax, never its text.
    const end = destination.contentTo ?? left.to;
    const incomingEnd = incoming?.contentTo ?? right.to;
    caret = end;
    edit = { from: end, to: right.to,
      insert: state.sliceDoc(contentFrom, incomingEnd) + state.sliceDoc(end, left.to) };
  }
  if (internal) {
    // The same admitted merge path also owns physical line joins within
    // one simple quote. Resolve the actual paragraph and marker, not a
    // second independent block or an invented structural separator.
    const head = state.selection.main.head;
    const current = state.doc.lineAt(head);
    const targetNumber = current.number + (direction > 0 ? 1 : 0);
    if (targetNumber <= 1 || targetNumber > state.doc.lines) return undefined;
    const target = state.doc.line(targetNumber), preceding = state.doc.line(targetNumber - 1);
    if (preceding.from < left.from || target.to > left.to) return undefined;
    const prefix = quotePrefixOf(target.text);
    const markFrom = target.from + /^[ \t]*/.exec(target.text)![0].length;
    const quote = destination.node.parent;
    if (!quote || !isQuoteNodeName(quote.name)) return null;
    const paragraph = quote.getChildren('Paragraph').find(node =>
      node.from <= preceding.to && node.to >= target.to);
    if (!paragraph || !target.text.slice(prefix.end).trim()) return undefined;
    const facts = sourceLineBoundaries(state, paragraph);
    if (facts.joinedAfter.has(preceding.number) ||
        (direction < 0 && facts.joinedAfter.has(target.number))) return null;
    if (prefix.count === 1) {
      // The parsed mark may be a child of the paragraph or the quote.
      const mark = tree.resolveInner(markFrom, 1);
      if (mark.name !== 'QuoteMark' || mark.from !== markFrom || mark.to !== markFrom + 1) return null;
      if ((direction > 0 && head === preceding.to) ||
          (direction < 0 && head === target.from)) {
        edit = { from: preceding.to, to: mark.to, insert: '' };
      } else return undefined; // marker removal belongs to the structural exit owner
    } else if (prefix.count === 0 && (direction > 0 && head === preceding.to ||
        direction < 0 && head === target.from)) {
      edit = { from: preceding.to, to: target.from, insert: '' };
    } else return undefined;
    caret = edit.from;
  }
  // The consumed unchecked checkbox is formatting, just like a list
  // marker. Do not collapse incompatible task states or silently discard
  // the independent meaning of a completed/due-dated task.
  if (incoming?.task && (destination.task
    ? isTaskMarkerChecked(incoming.task) !== isTaskMarkerChecked(destination.task)
    : isTaskMarkerChecked(incoming.task))) return null;
  // Consuming a detached ordinary paragraph may restore the compact
  // marked quote that immediately followed it. Include that complete
  // compatible sibling in the same source proof, not a second merge.
  // An existing gap (reserved or editable) is not compact adjacency.
  const tail = raw[rightIndex + 1];
  const joinTail = !internal && isQuoteNodeName(left.kind) && right.kind === 'Paragraph' &&
    tail?.kind === left.kind && tail.from === right.to + 1 &&
    /^[ \t]*/.exec(state.doc.lineAt(left.from).text)![0] ===
      /^[ \t]*/.exec(state.doc.lineAt(tail.from).text)![0] &&
    !!textOwner(state, tree, tail.kind, tail.from, tail.to, false) ? tail : undefined;
  const last = joinTail ?? right;
  const lastIndex = rightIndex + Number(!!joinTail);
  const gapEnd = blankRunEnd(raw, lastIndex + 1);
  const blanks = raw.slice(lastIndex + 1, gapEnd);
  const following = raw[gapEnd];
  // A bounded nested region has no independent terminal gap. Do not
  // classify whitespace outside its proven sibling coverage.
  const candidates = new Set(blanks.filter(unit => structural.has(unit)));
  const side = structuralSeparatorSide(left.kind, following?.kind,
    !nested && blanks.some(unit => !structural.has(unit)),
    following && state.sliceDoc(following.from, following.to), nested);
  const gap = internal
    ? planStructuralGapEdit<SemanticBlockRange>([], new Set(), null, right.to, right.to)
    : planStructuralGapEdit(blanks, candidates, side, last.to + 1, following?.from ?? state.doc.length);
  if (gap.removed.some(unit => unit.to >= state.doc.length) ||
      (gap.insertedAt !== null && gap.insertedAt > state.doc.length)) return null;
  // A sole terminal blank has no text to join. Remove its complete
  // writing line and obsolete structural gap, including horizontal whitespace.
  if (removedBlank && direction > 0) caret = left.to + 1;
  const changes = state.changes([edit, ...gap.changes]);
  const checked = state.update({ changes, filter: false }).state;
  const nextTree = ensureSyntaxTree(checked, checked.doc.length, 100);
  if (!nextTree) return null;
  const final = sourceBoundaryRoles(checked);
  if (!final) return null;
  const mergedSource = state.sliceDoc(left.from, edit.from) + edit.insert + state.sliceDoc(edit.to, last.to);
  const mergedEnd = left.from + mergedSource.length;
  const merged = textOwner(checked, nextTree, left.kind, left.from, mergedEnd, false);
  if (!merged || (!keepQuoteLines && merged.node.from !== changes.mapPos(destination.node.from, -1)) || merged.task !== destination.task ||
      merged.contentFrom !== destination.contentFrom ||
      (destination.contentTo !== undefined &&
        (merged.contentTo === undefined ||
          checked.sliceDoc(merged.contentTo, mergedEnd) !== state.sliceDoc(destination.contentTo, left.to))) ||
      !preservesProtectedTextJoins(state, checked, changes) ||
      deletesProtectedCompletionMetadata(state, changes, checked)) return null;
  if ((destination.task || incoming?.task) &&
      !preservesTaskMergeMetadata(state, checked, changes, left, right, mergedEnd,
        destination.task, incoming?.task ?? null)) return null;
  if (nested) {
    const nextScopes = sourceBlockScopes(checked);
    const beforeGaps = nestedStructuralSeparators(state), afterGaps = nestedStructuralSeparators(checked);
    if (!scopes || !nextScopes || !beforeGaps || !afterGaps || !parent) return null;
    // The text owners above admit only single-line incoming content and
    // direct compatible destinations. Refuse any independently owned
    // descendant of either consumed member, even if the bytes match.
    if (scopes.some(scope => scope.range !== left && scope.range !== right && scope.range !== joinTail &&
        ((scope.range.from >= left.from && scope.range.to <= left.to) ||
         (scope.range.from >= right.from && scope.range.to <= last.to)))) return null;
    const ancestors = new Set<SemanticBlockRange>();
    for (let scope: SourceBlockScope | null = parent; scope; scope = scope.parent) ancestors.add(scope.range);
    const startOf = (unit: SemanticBlockRange) => unit === left ? left.from : changes.mapPos(unit.from, 1);
    const endOf = (unit: SemanticBlockRange) => unit === left ? mergedEnd :
      changes.mapPos(unit.to, unit.from === unit.to ? 1 : -1);
    const same = (unit: SemanticBlockRange, actual: SemanticBlockRange | undefined) =>
      actual !== undefined && actual.kind === unit.kind && actual.from === startOf(unit) &&
      actual.to === endOf(unit) && (ancestors.has(unit) ||
        checked.sliceDoc(actual.from, actual.to) === (unit === left ? mergedSource : state.sliceDoc(unit.from, unit.to)));
    const remaining = scopes.filter(scope => (internal || scope.range !== right) &&
      scope.range !== removedBlank && scope.range !== joinTail);
    if (remaining.length !== nextScopes.length || remaining.some((scope, i) =>
        !same(scope.range, nextScopes[i]!.range) ||
        (nextScopes[i]!.parent?.range.from ?? null) !== (scope.parent ? startOf(scope.parent.range) : null))) return null;
    if (roles.raw.length !== final.raw.length || roles.raw.some((unit, i) =>
        !same(unit, final.raw[i]) ||
        roles.structural.has(unit) !== final.structural.has(final.raw[i]!) ||
        (roles.terminal === unit) !== (final.terminal === final.raw[i]))) return null;
    const retained = [...beforeGaps.values()].filter(unit =>
      !(unit.from > left.to && unit.to < right.from) && !gap.removed.includes(unit));
    if (afterGaps.size !== retained.length + (gap.insertedAt === null ? 0 : 1) ||
        retained.some(unit => !same(unit, afterGaps.get(startOf(unit))))) return null;
    if (gap.insertedAt !== null && !afterGaps.has(changes.mapPos(gap.insertedAt, -1))) return null;
    return { changes, caret };
  }
  const expected = roles.editable.filter(unit => (internal || unit !== right) &&
    unit !== removedBlank && unit !== joinTail);
  if (expected.length !== final.editable.length) return null;
  for (let i = 0; i < expected.length; i++) {
    const unit = expected[i]!, actual = final.editable[i]!;
    const from = unit === left ? left.from : changes.mapPos(unit.from, 1);
    const to = unit === left ? mergedEnd : changes.mapPos(unit.to, unit.from === unit.to ? 1 : -1);
    const source = unit === left ? mergedSource : state.sliceDoc(unit.from, unit.to);
    if (actual.kind !== unit.kind || actual.from !== from || actual.to !== to ||
        checked.sliceDoc(from, to) !== source) return null;
  }
  const finalStructural = new Map(final.raw.filter(unit => final.structural.has(unit)).map(unit => [unit.from, unit]));
  for (const unit of roles.structural) {
    if ((unit.from > left.to && unit.to < right.from) || gap.removed.includes(unit)) continue;
    const from = changes.mapPos(unit.from, 1), to = changes.mapPos(unit.to, -1);
    const actual = finalStructural.get(from);
    if (!actual || actual.to !== to || checked.sliceDoc(from, to) !== state.sliceDoc(unit.from, unit.to)) return null;
  }
  if (gap.insertedAt !== null && !finalStructural.has(changes.mapPos(gap.insertedAt, -1))) return null;
  return { changes, caret };
}

/** Use the ingestion grammar's own token and due-date precedence,
 * not an editor-specific task metadata recogniser. The merge's exact
 * source proof already establishes that all content bytes survive.
 * This additional check protects their meaning after concatenation. */
function preservesTaskMergeMetadata(old: EditorState, next: EditorState, changes: ChangeSet,
  left: SemanticBlockRange, right: SemanticBlockRange, mergedEnd: number,
  destinationTask: string | null, incomingTask: string | null): boolean {
  const leftLine = old.doc.lineAt(left.from), rightLine = old.doc.lineAt(right.from);
  const mergedLine = next.doc.lineAt(left.from);
  if (leftLine.to !== left.to || rightLine.to !== right.to || mergedLine.to !== mergedEnd) return false;
  const before = scanTaskLineWithDueDateRange(leftLine.text);
  const incoming = scanTaskLineWithDueDateRange(rightLine.text);
  const after = scanTaskLineWithDueDateRange(mergedLine.text);
  const hasMetadata = (task: ReturnType<typeof scanTaskLineWithDueDateRange>) =>
    !!task && (task.task.dueDate !== undefined || task.task.completedAt !== undefined);
  // The parser also supports ordered checkboxes that the current
  // ingestion scanner does not recognise. Do not invent their metadata
  // semantics here; metadata-free joins can still retain the marker.
  if ((destinationTask && !before && leftLine.text.includes('@')) ||
      (incomingTask && !incoming && rightLine.text.includes('@')) ||
      (destinationTask && !after && mergedLine.text.includes('@'))) return false;
  if (incomingTask && hasMetadata(incoming)) return false;
  if (destinationTask && !!before !== !!after) return false;
  if (destinationTask && before && after) {
    const a = before.task, b = after.task;
    if (a.completed !== b.completed || a.completedAt !== b.completedAt ||
        a.dueDate !== b.dueDate || a.dueTime !== b.dueTime) return false;
    // Preserve the selected bare-date occurrence, not merely its value:
    // two identical dates may carry different source positions.
    const due = before.dueDateRange, actual = after.dueDateRange;
    if (!!due !== !!actual || (due && actual &&
        (changes.mapPos(leftLine.from + due.from, 1) !== mergedLine.from + actual.from ||
         changes.mapPos(leftLine.from + due.to, -1) !== mergedLine.from + actual.to))) return false;
  }

  // Exact token identities also catch greedy legacy metadata captures
  // that might swallow appended text while a later duplicate overrides
  // the extractor's final value. No new token recognition rule.
  const tokens = (line: typeof leftLine) => [...line.text.matchAll(METADATA_TOKEN_PATTERN)]
    .filter(match => RECOGNIZED_METADATA_KEYS.has(match[1]!))
    .map(match => ({ from: line.from + match.index!, to: line.from + match.index! + match[0].length,
      text: match[0] }));
  const rightTokens = tokens(rightLine);
  if (rightTokens.length) return false; // no new/consumed task metadata owner
  const original = tokens(leftLine), actual = tokens(mergedLine);
  if (original.length !== actual.length || original.some((token, i) =>
    actual[i]!.from !== changes.mapPos(token.from, 1) ||
    actual[i]!.to !== changes.mapPos(token.to, -1) || actual[i]!.text !== token.text)) return false;

  // The permanently hidden completion token is source-backed even
  // outside a task. Its actual parser range must survive as well.
  const completion = (state: EditorState, from: number, to: number) => {
    const ranges: { from: number; to: number }[] = [];
    const tree = ensureSyntaxTree(state, state.doc.length, 100);
    if (!tree) return null;
    tree.iterate({ from, to, enter(node) {
      if (node.name === 'TaskCompletionMetadata') ranges.push({ from: node.from, to: node.to });
    } });
    return ranges;
  };
  const oldCompletion = completion(old, left.from, right.to);
  const newCompletion = completion(next, left.from, mergedEnd);
  return !!oldCompletion && !!newCompletion && oldCompletion.length === newCompletion.length &&
    oldCompletion.every((token, i) => newCompletion[i]!.from === changes.mapPos(token.from, 1) &&
      newCompletion[i]!.to === changes.mapPos(token.to, -1));
}

/** Repair only an exact single-line indentation transition at a list
 * exit. The existing gap planner owns the edit; the active grammar and
 * canonical ranges prove the join or split, never the visual indent.
 */
function planListProseIndentTransition(old: EditorState, changes: ChangeSet, next: EditorState,
  previous: NonNullable<ReturnType<typeof sourceBoundaryRoles>>,
  proposed: NonNullable<ReturnType<typeof sourceBoundaryRoles>>): ChangeSet | null | undefined {
  if (old.doc.lines !== next.doc.lines) return undefined;
  let count = 0, from = 0, to = 0, inserted = '';
  changes.iterChanges((a, b, _c, _d, text) => { count++; from = a; to = b; inserted = text.toString(); });
  if (count !== 1 || !/^[ \t]*$/.test(inserted)) return undefined;
  const oldLine = old.doc.lineAt(from);
  const oldPrefix = /^[ \t]*/.exec(oldLine.text)![0];
  if (!oldLine.text.trim() || to > oldLine.from + oldPrefix.length) return undefined;
  const newLine = next.doc.line(oldLine.number);
  const newPrefix = /^[ \t]*/.exec(newLine.text)![0];
  if (oldPrefix === newPrefix || oldLine.text.slice(oldPrefix.length) !== newLine.text.slice(newPrefix.length)) return undefined;
  const original = previous.raw[blockIndexAt(previous.raw, oldLine.from)];
  const result = proposed.raw[blockIndexAt(proposed.raw, newLine.from)];
  if (!original || !result) return undefined;
  const mappedUnit = (revision: EditorState, map: ChangeSet, unit: SemanticBlockRange) =>
    sourceBoundaryRoles(revision)?.raw[blockIndexAt(sourceBoundaryRoles(revision)!.raw, map.mapPos(unit.from, 1))];
  const exact = (source: EditorState, revision: EditorState, map: ChangeSet, unit: SemanticBlockRange) => {
    const actual = mappedUnit(revision, map, unit);
    return actual && actual.kind === unit.kind && actual.from === map.mapPos(unit.from, 1) &&
      actual.to === map.mapPos(unit.to, unit.from === unit.to ? 1 : -1) &&
      revision.sliceDoc(actual.from, actual.to) === source.sliceDoc(unit.from, unit.to) ? actual : null;
  };
  // The same list-exit rule applies when a final child paragraph
  // moves up one actual container, rather than all the way to root.
  // If that transition reserves an existing internal editable blank,
  // supply a new edge separator instead of appropriating the old one.
  if (original.kind === 'ListItem' && result.kind === 'ListItem' &&
      leadingIndentColumns(newPrefix) < leadingIndentColumns(oldPrefix)) {
    const before = sourceScopeAt(old, oldLine.from);
    const after = sourceScopeAt(next, newLine.from);
    const leaving = before?.parent;
    const destination = leaving?.parent;
    if (before?.range.kind === 'Paragraph' && before.range.from === oldLine.from &&
        before.range.to === oldLine.to && leaving?.range.kind === 'ListItem' &&
        leaving.range.to === oldLine.to && destination &&
        after?.range.kind === 'Paragraph' && after.range.from === newLine.from &&
        after.range.to === newLine.to && after.parent?.range.from === changes.mapPos(destination.range.from, 1)) {
      const left = sourceScopeAt(next, changes.mapPos(leaving.range.from, 1));
      if (left?.range.kind === 'ListItem' && left.parent === after.parent &&
          left.range.to < after.range.from) {
        const first = next.doc.lineAt(left.range.to).number + 1;
        const last = newLine.number - 1;
        const side = structuralSeparatorSide(left.range.kind, after.range.kind, false,
          next.sliceDoc(after.range.from, after.range.to), true);
        if (first <= last && side === 'after') {
          const blanks = Array.from({ length: last - first + 1 }, (_, i) => next.doc.line(first + i));
          const edge = blanks[0]!;
          const newGaps = nestedStructuralSeparators(next);
          const edgeBefore = old.doc.line(first);
          if (blanks.every(line => !line.text.trim()) &&
              newGaps?.has(edge.from) && !isStructuralSeparatorAt(old, edgeBefore.from) &&
              edge.text === edgeBefore.text) {
            const gap = planStructuralGapEdit([], new Set<SemanticBlockRange>(), side, edge.from, newLine.from);
            const repair = next.changes(gap.changes);
            const checked = next.update({ changes: repair, filter: false }).state;
            if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return null;
            const scopes = sourceBlockScopes(next), finalScopes = sourceBlockScopes(checked);
            const final = sourceBoundaryRoles(checked), finalGaps = nestedStructuralSeparators(checked);
            const oldBlankFrom = repair.mapPos(edge.from, 1);
            const oldBlank = sourceScopeAt(checked, oldBlankFrom);
            const reserved = finalGaps?.get(repair.mapPos(edge.from, -1));
            if (!scopes || !finalScopes || !final || !finalGaps ||
                final.raw.length !== proposed.raw.length ||
                finalScopes.length !== scopes.length + 1 || finalGaps.size !== newGaps.size ||
                !reserved || reserved.from !== reserved.to ||
                oldBlank?.range.kind !== 'BlankLine' || oldBlank.range.from !== oldBlankFrom ||
                checked.sliceDoc(oldBlank.range.from, oldBlank.range.to) !== edge.text ||
                oldBlank.parent?.range.from !== repair.mapPos(after.parent!.range.from, 1) ||
                !preservesProtectedTextJoins(old, checked, changes.compose(repair))) return null;
            const startOf = (unit: SemanticBlockRange) => repair.mapPos(unit.from, 1);
            const same = (unit: SemanticBlockRange, actual: SemanticBlockRange | undefined) =>
              actual?.kind === unit.kind && actual.from === startOf(unit) &&
              actual.to === repair.mapPos(unit.to, unit.from === unit.to ? 1 : -1);
            // Only a newline was added. Every provisional scope and
            // parent relation must survive, plus the old editable gap.
            const byStart = new Map(finalScopes.map(scope => [scope.range.from, scope]));
            if (scopes.some(scope => {
              const actual = byStart.get(startOf(scope.range));
              return !same(scope.range, actual?.range) ||
                (actual?.parent?.range.from ?? null) !== (scope.parent ? startOf(scope.parent.range) : null);
            }) || proposed.raw.some((unit, i) => !same(unit, final.raw[i]) ||
              proposed.structural.has(unit) !== final.structural.has(final.raw[i]!) ||
              (proposed.terminal === unit) !== (final.terminal === final.raw[i])) ||
              [...newGaps.values()].some(unit => unit.from !== edge.from &&
                !same(unit, finalGaps.get(startOf(unit))))) return null;
            return repair;
          }
        }
      }
    }
  }

  if (original.kind === 'Paragraph' && original.from === oldLine.from && original.to === oldLine.to &&
      result.kind === 'ListItem' && !oldPrefix && newPrefix) {
    const index = previous.raw.indexOf(original), first = blankRunStart(previous.raw, index);
    const left = previous.raw[first - 1], blanks = previous.raw.slice(first, index);
    const reserved = blanks.find(blank => previous.structural.has(blank));
    if (left?.kind !== 'ListItem' || !reserved) return undefined;
    if (result.from !== changes.mapPos(left.from, 1) || result.to !== newLine.to) return null;
    const mapped = blanks.map(blank => ({ from: changes.mapPos(blank.from, -1),
      to: changes.mapPos(blank.to, -1), original: blank }));
    const removed = mapped.find(blank => blank.original === reserved)!;
    const gap = planStructuralGapEdit(mapped, new Set([removed]), null, mapped[0]!.from, newLine.from);
    const repair = next.changes(gap.changes);
    const checked = next.update({ changes: repair, filter: false }).state;
    if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return null;
    const final = sourceBoundaryRoles(checked), composed = changes.compose(repair);
    if (!final || !preservesProtectedTextJoins(old, checked, composed)) return null;
    const joined = mappedUnit(checked, composed, left);
    if (joined?.kind !== 'ListItem' || joined.from !== composed.mapPos(left.from, 1) ||
        joined.to !== composed.mapPos(original.to, -1) ||
        checked.sliceDoc(joined.from, joined.to) !== next.sliceDoc(result.from, removed.from) +
          next.sliceDoc(removed.to + 1, result.to)) return null;
    const accounted = new Set<SemanticBlockRange>([joined]);
    for (const unit of previous.raw) {
      if (unit === left || unit === original || blanks.includes(unit)) continue;
      const actual = exact(old, checked, composed, unit);
      if (!actual || final.structural.has(actual) !== previous.structural.has(unit)) return null;
      accounted.add(actual);
    }
    return accounted.size === final.raw.length ? repair : null;
  }

  // Dedenting the final genuine continuation may release preceding lazy
  // prose. Reserve its actual exit, preserving every original internal
  // blank as source rather than silently hiding one of them.
  if (original.kind !== 'ListItem' || original.to !== oldLine.to || result.kind !== 'Paragraph' ||
      !oldPrefix || newPrefix) return undefined;
  const oldTree = ensureSyntaxTree(old, old.doc.length, 100);
  if (!oldTree) return null;
  let item: import('@lezer/common').SyntaxNode | null = oldTree.resolveInner(oldLine.from + oldPrefix.length, 1);
  while (item && !(item.name === 'ListItem' && old.doc.lineAt(item.from).from === original.from)) item = item.parent;
  if (!item || !lineOwnsListIndent(old, item, oldLine)) return undefined;
  const left = proposed.raw[blockIndexAt(proposed.raw, changes.mapPos(original.from, 1))];
  if (left?.kind !== 'ListItem' || left.to >= newLine.from) return undefined;
  const tail = proposed.raw.slice(proposed.raw.indexOf(left) + 1, proposed.raw.indexOf(result) + 1);
  const firstProse = tail.find(unit => unit.kind !== 'BlankLine');
  if (!firstProse || tail.some(unit => unit.kind !== 'BlankLine' && unit.kind !== 'Paragraph') ||
      structuralSeparatorSide('ListItem', 'Paragraph', false, next.sliceDoc(firstProse.from, firstProse.to)) !== 'after') return undefined;
  for (let n = old.doc.lineAt(changes.invertedDesc.mapPos(firstProse.from, 1)).number; n < oldLine.number; n++) {
    const line = old.doc.line(n);
    if (line.text.trim() && lineOwnsListIndent(old, item, line)) return null;
  }
  const gap = planStructuralGapEdit([], new Set<SemanticBlockRange>(), 'after', left.to + 1, firstProse.from);
  const repair = next.changes(gap.changes);
  const checked = next.update({ changes: repair, filter: false }).state;
  const parsed = ensureSyntaxTree(checked, checked.doc.length, 100);
  const final = parsed && sourceBoundaryRoles(checked), composed = changes.compose(repair);
  if (!parsed || !final || !preservesProtectedTextJoins(old, checked, composed)) return null;
  const insertedGap = final.raw[blockIndexAt(final.raw, repair.mapPos(left.to + 1, -1))];
  if (!insertedGap || !final.structural.has(insertedGap)) return null;
  const accounted = new Set<SemanticBlockRange>([insertedGap]);
  for (const unit of proposed.raw) {
    const actual = exact(next, checked, repair, unit);
    if (!actual || final.structural.has(actual) !== (proposed.structural.has(unit) && !tail.includes(unit))) return null;
    accounted.add(actual);
  }
  return accounted.size === final.raw.length ? repair : null;
}

/** Reconcile the directional gaps of a root type transition. The old
 * canonical partition proves independent neighbours; the active parser
 * proves the resulting kind. In particular, a paragraph may swallow a
 * newly indented line until the grammar-required leading gap is present.
 * Probe that candidate using the same pairwise policy, not a key binding
 * or an alternative parser. Preserve editable blanks and never split a
 * protected or explicitly joined unit. Both old and new kinds participate:
 * a disappearing boundary owner matters just as much as a new one.
 * Undefined delegates; null refuses an unproven repair. Coordinates
 * address the proposed source. */
export function planStructuralTypeTransition(old: EditorState, changes: ChangeSet, next: EditorState,
  options: { readonly inferIndentedCode?: boolean } = {}): ChangeSet | null | undefined {
  const root = planRootStructuralTypeTransition(old, changes, next, options);
  if (root === null) return null;
  const composed = root ? changes.compose(root) : changes;
  const repaired = root && !root.empty ? next.update({ changes: root, filter: false }).state : next;
  const nested = planReleasedNestedSeparators(old, composed, repaired);
  return nested && !nested.empty ? (root ? root.compose(nested) : nested) : root;
}

/** A real code/quote dedent, not mere equality of resulting kinds.
 * Compare the selected physical marker line's unchanged non-prefix
 * bytes. The caller must still prove its resulting parsed quote owner. */
function explicitQuoteDedentAt(old: EditorState, changes: ChangeSet, next: EditorState,
  unit: SemanticBlockRange, kind: SemanticBlockRange['kind']): boolean {
  if ((unit.kind !== 'CodeBlock' && !isQuoteNodeName(unit.kind)) || !isQuoteNodeName(kind)) return false;
  const before = old.doc.lineAt(unit.from);
  const after = next.doc.lineAt(changes.mapPos(before.to, -1));
  const prefix = (text: string) => /^[ \t]*/.exec(text)![0].length;
  return prefix(before.text) > prefix(after.text) &&
    before.text.slice(prefix(before.text)) === after.text.slice(prefix(after.text)) &&
    quotePrefixOf(after.text).count > 0;
}

/** Exact prefix activation, not an arbitrary edit to existing quote text.
 * One actual marker may be typed in front of an existing paragraph, or
 * its separator completed on the next keystroke. Match the original
 * indentation and unchanged content; the caller proves actual owners.
 */
function explicitQuoteActivationAt(old: EditorState, changes: ChangeSet, next: EditorState,
  unit: SemanticBlockRange, kind: SemanticBlockRange['kind']): boolean {
  if (!isQuoteNodeName(kind) || (unit.kind !== 'Paragraph' && !isQuoteNodeName(unit.kind))) return false;
  const before = old.doc.lineAt(unit.from);
  const after = next.doc.lineAt(changes.mapPos(before.to, -1));
  const indent = /^[ \t]*/.exec(before.text)![0];
  if (!after.text.startsWith(indent) || /^[ \t]*/.exec(after.text)![0] !== indent) return false;
  const a = before.text.slice(indent.length), z = after.text.slice(indent.length);
  if (unit.kind === 'Paragraph') {
    return !!a.trim() && !a.startsWith('>') && (z === '> ' + a || z === '>' + a);
  }
  return /^>[^ \t>]/.test(a) && z === '> ' + a.slice(1);
}

function explicitQuoteJoinAt(old: EditorState, changes: ChangeSet, next: EditorState,
  unit: SemanticBlockRange, kind: SemanticBlockRange['kind']): boolean {
  return explicitQuoteDedentAt(old, changes, next, unit, kind) ||
    explicitQuoteActivationAt(old, changes, next, unit, kind);
}

/** Reconcile previously proven nested separator source after a local
 * type/ownership transition. Do not infer a new blank role from the
 * edit or remove an existing intentional line. This runs in the same
 * transition owner before the ordinary missing-gap normalizer. */
function planReleasedNestedSeparators(old: EditorState, changes: ChangeSet, next: EditorState): ChangeSet | undefined {
  if (changes.empty) return undefined;
  // Ordinary edits without a nearby blank cannot release an existing
  // separator. Avoid projecting the full hierarchy on that path.
  const windows: { from: number; to: number }[] = [];
  changes.iterChangedRanges((from, to) => {
    const first = old.doc.lineAt(from).number, last = old.doc.lineAt(to).number;
    windows.push({ from: Math.max(1, first - 1), to: Math.min(old.doc.lines, last + 1) });
  });
  const blank = (n: number) => n >= 1 && n <= old.doc.lines && !old.doc.line(n).text.trim();
  if (!windows.some(window => {
    for (let n = window.from; n <= window.to; n++) if (blank(n)) return true;
    return false;
  })) return undefined;
  if (!ensureSyntaxTree(old, old.doc.length, 100) || !ensureSyntaxTree(next, next.doc.length, 100)) return undefined;
  const oldRoles = sourceBoundaryRoles(old);
  if (!oldRoles?.raw.some(unit => unit.kind === 'ListItem')) return undefined;
  const previous = nestedStructuralSeparators(old);
  if (!previous?.size) return undefined;
  const scopes = sourceBlockScopes(next);
  const roles = sourceBoundaryRoles(next);
  if (!scopes || !roles) return undefined;
  const released = new Set<SemanticBlockRange>();
  // Actual provisional quote occurrences joined by the same admitted
  // removal of a previously reserved separator.
  const quoteJoins = new Map<SemanticBlockRange, SemanticBlockRange>();
  const consumedGaps = new Set<SemanticBlockRange>();
  const specs: { from: number; to: number; insert: string }[] = [];
  for (const gap of previous.values()) {
    const line = old.doc.lineAt(gap.from);
    let first = line.number, last = line.number;
    while (blank(first - 1)) first--;
    while (blank(last + 1)) last++;
    if (!windows.some(window => window.from <= last + 1 && window.to >= first - 1)) continue;
    if (first <= 1 || last >= old.doc.lines) continue;
    const oldLeft = sourceScopeAt(old, old.doc.line(first - 1).to);
    const oldRight = sourceScopeAt(old, old.doc.line(last + 1).from);
    if (!oldLeft?.parent || oldRight?.parent !== oldLeft.parent ||
        oldLeft.range.to !== old.doc.line(first - 1).to ||
        oldRight.range.from !== old.doc.line(last + 1).from) continue;
    // The old gap must survive the user's edit literally, including
    // its own newline. A selected/replaced blank is not cleanup input.
    let touched = false;
    changes.iterChangedRanges((from, to) => {
      if (from <= gap.to && to >= gap.from) touched = true;
    });
    if (touched) continue;
    const from = changes.mapPos(gap.from, 1), to = changes.mapPos(gap.to, gap.from === gap.to ? 1 : -1);
    const mappedLine = next.doc.lineAt(from);
    if (mappedLine.from !== from || mappedLine.to !== to ||
        mappedLine.text !== line.text) continue;
    const left = sourceScopeAt(next, changes.mapPos(oldLeft.range.to, -1));
    const right = sourceScopeAt(next, changes.mapPos(oldRight.range.from, -1));
    if (!left || !right || left === right || left.parent !== right.parent ||
        left.range.to !== changes.mapPos(oldLeft.range.to, -1) ||
        right.range.from !== changes.mapPos(oldRight.range.from, -1)) continue;
    const reserved = nestedStructuralSeparators(next)?.get(from);
    const samePrefix = (a: SemanticBlockRange, b: SemanticBlockRange) =>
      /^[ \t]*/.exec(next.doc.lineAt(a.from).text)![0] === /^[ \t]*/.exec(next.doc.lineAt(b.from).text)![0];
    // An explicitly activated or dedented quote may join a quote run only
    // when the original gap and the proposed gap each contain exactly
    // one reserved line. A genuine user blank always stops the join.
    const join = !!reserved && first === last && left.parent !== null &&
      left.range.kind === right.range.kind && isQuoteNodeName(left.range.kind) &&
      left.range.to + 1 === from && to + 1 === right.range.from &&
      samePrefix(left.range, right.range) &&
      (explicitQuoteJoinAt(old, changes, next, oldLeft.range, left.range.kind) ||
       explicitQuoteJoinAt(old, changes, next, oldRight.range, right.range.kind));
    const current = sourceScopeAt(next, from);
    const candidate = join ? reserved : current?.range;
    if (!candidate || candidate.kind !== 'BlankLine' || candidate.from !== from || candidate.to !== to) continue;
    if (!join && (isStructuralSeparatorAt(next, from) || current?.parent !== left.parent ||
        structuralSeparatorSide(left.range.kind, right.range.kind, false,
          next.sliceDoc(right.range.from, right.range.to), left.parent !== null))) continue;
    // Only a contiguous whitespace run between these actual siblings
    // may lose its former reserved member; all other blanks survive.
    let complete = true;
    for (let n = next.doc.lineAt(left.range.to).number + 1; n < next.doc.lineAt(right.range.from).number; n++) {
      const candidate = next.doc.line(n);
      if (candidate.text.trim()) { complete = false; break; }
    }
    if (!complete || to >= next.doc.length) continue;
    const plan = planStructuralGapEdit([candidate], new Set([candidate]), null, from, to + 1);
    if (plan.changes.length !== 1) continue;
    if (join) {
      // Multiple adjacent approved pairs form one complete run, not
      // independent pairwise edits with conflicting expected owners.
      quoteJoins.set(left.range, right.range);
      consumedGaps.add(candidate);
    } else released.add(candidate);
    specs.push(...plan.changes);
  }
  if (!specs.length) return undefined;
  const repair = next.changes(specs.sort((a, b) => a.from - b.from));
  const checked = next.update({ changes: repair, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return undefined;
  const final = sourceBoundaryRoles(checked), finalScopes = sourceBlockScopes(checked);
  const oldGaps = nestedStructuralSeparators(next), finalGaps = nestedStructuralSeparators(checked);
  if (!final || !finalScopes || !oldGaps || !finalGaps ||
      oldGaps.size !== finalGaps.size + consumedGaps.size ||
      !preservesProtectedTextJoins(next, checked, repair)) return undefined;
  const joined = new Set(quoteJoins.values());
  const expected = scopes.filter(scope => !released.has(scope.range) && !joined.has(scope.range));
  if (expected.length !== finalScopes.length) return undefined;
  const ancestors = new Set<SemanticBlockRange>();
  for (const scope of scopes) if (released.has(scope.range) || joined.has(scope.range)) {
    for (let parent = scope.parent; parent; parent = parent.parent) ancestors.add(parent.range);
  }
  const startOf = (unit: SemanticBlockRange) => repair.mapPos(unit.from, 1);
  const same = (unit: SemanticBlockRange, actual: SemanticBlockRange | undefined) => {
    if (!actual || actual.kind !== unit.kind || actual.from !== startOf(unit)) return false;
    let last = unit;
    let expectedSource = next.sliceDoc(unit.from, unit.to);
    for (let following = quoteJoins.get(last); following; following = quoteJoins.get(last)) {
      expectedSource += '\n' + next.sliceDoc(following.from, following.to);
      last = following;
    }
    return actual.to === repair.mapPos(last.to, last.from === last.to ? 1 : -1) &&
      (ancestors.has(unit) || checked.sliceDoc(actual.from, actual.to) === expectedSource);
  };
  for (let i = 0; i < expected.length; i++) {
    const before = expected[i]!, after = finalScopes[i]!;
    if (!same(before.range, after.range) ||
        (after.parent?.range.from ?? null) !== (before.parent ? startOf(before.parent.range) : null)) return undefined;
  }
  const raw = roles.raw.filter(unit => !released.has(unit));
  if (raw.length !== final.raw.length || raw.some((unit, i) => !same(unit, final.raw[i]) ||
      roles.structural.has(unit) !== final.structural.has(final.raw[i]!) ||
      (roles.terminal === unit) !== (final.terminal === final.raw[i]))) return undefined;
  for (const unit of oldGaps.values()) {
    if (!consumedGaps.has(unit) && !same(unit, finalGaps.get(startOf(unit)))) return undefined;
  }
  return repair;
}

function planRootStructuralTypeTransition(old: EditorState, changes: ChangeSet, next: EditorState,
  options: { readonly inferIndentedCode?: boolean }): ChangeSet | null | undefined {
  const edits: { from: number; to: number; fromB: number; toB: number }[] = [];
  changes.iterChanges((from, to, fromB, toB) => {
    edits.push({ from, to, fromB, toB });
  });
  if (!edits.length) return undefined;
  const changedLines = edits.map(edit => next.doc.lineAt(edit.fromB));
  const indentationChanged = edits.some((edit, index) =>
    /^[ \t]*/.exec(old.doc.lineAt(edit.from).text)![0] !== /^[ \t]*/.exec(changedLines[index]!.text)![0]);
  // A marker removal may leave only an ordinary paragraph in the new
  // tree. Inspect both source windows, not the event name or only the
  // resulting kind. Most ordinary text edits never need a full partition.
  const touchesBoundaryKind = (state: EditorState, before: boolean): boolean => {
    // Contextual leading requirements also depend on the predecessor.
    // Inspect the nearest physical nonblank neighbours across any blank
    // run, not just the edited kind (e.g. heading -> prose before a rule).
    // The complete canonical partition below still proves the real gap.
    const windows = edits.map(edit => {
      let first = state.doc.lineAt(before ? edit.from : edit.fromB).number;
      let last = state.doc.lineAt(before ? edit.to : edit.toB).number;
      if (first > 1) {
        first--;
        while (first > 1 && /^[ \t]*$/.test(state.doc.line(first).text)) first--;
      }
      if (last < state.doc.lines) {
        last++;
        while (last < state.doc.lines && /^[ \t]*$/.test(state.doc.line(last).text)) last++;
      }
      return { from: state.doc.line(first).from, to: state.doc.line(last).to };
    });
    let end = 0;
    for (const window of windows) end = Math.max(end, window.to);
    const tree = ensureSyntaxTree(state, end, 100);
    if (!tree) return false;
    let relevant = false;
    for (const window of windows) {
      tree.iterate({ ...window, enter(node) {
        if (isParsedRootBlockKind(node.name) &&
            (requiresStructuralSeparator(node.name) || (before && isDividerNode(node.name)))) relevant = true;
        if (relevant) return false;
      } });
      if (relevant) break;
    }
    return relevant;
  };
  if (!indentationChanged && !touchesBoundaryKind(next, false) && !touchesBoundaryKind(old, true)) return undefined;
  if (!ensureSyntaxTree(old, old.doc.length, 100) || !ensureSyntaxTree(next, next.doc.length, 100)) return undefined;
  const previous = sourceBoundaryRoles(old), proposed = sourceBoundaryRoles(next);
  if (!previous || !proposed) return undefined;
  if (indentationChanged) {
    const listRepair = planListProseIndentTransition(old, changes, next, previous, proposed);
    if (listRepair !== undefined) return listRepair;
  }
  // Multiline replacements within a single old canonical unit may also
  // change its kind. An edit spanning unit boundaries belongs to the
  // existing insertion/sequence owner; do not infer a transition there.
  const touched = new Set<SemanticBlockRange>();
  for (const edit of edits) {
    const unit = previous.raw[blockIndexAt(previous.raw, edit.from)];
    if (!unit || edit.to > unit.to) return undefined;
    touched.add(unit);
  }

  // A complete root quote can become the final independent child of
  // a preceding list item. Its old outgoing root separator then
  // belongs to a different pair of root owners. Release only that
  // previously reserved member when the new pair requires none.
  // This is the same structural gap reconciliation, not a second
  // indentation command or a new source ownership rule.
  if (indentationChanged && touched.size === 1) {
    const unit = [...touched][0]!;
    if (unit.kind === 'Blockquote') {
      const index = previous.raw.indexOf(unit);
      const left = previous.raw[blankRunStart(previous.raw, index) - 1];
      const end = blankRunEnd(previous.raw, index + 1);
      const following = previous.raw[end];
      const oldBlanks = previous.raw.slice(index + 1, end);
      const reserved = oldBlanks.filter(blank => previous.structural.has(blank));
      const from = changes.mapPos(unit.from, -1), to = changes.mapPos(unit.to, 1);
      const quote = sourceScopeAt(next, from), parent = quote?.parent;
      // The destination may already end in a compatible nested quote.
      // Its complete old scope must be the immediately preceding
      // source; do not make an editable intervening blank disappear.
      const oldTail = left && sourceScopeAt(old, left.to);
      const coalesced = left !== undefined && oldTail?.range.kind === 'Blockquote' &&
        oldTail.parent?.range === left && oldTail.range.to === left.to &&
        quote?.range.from === changes.mapPos(oldTail.range.from, -1) &&
        changes.mapPos(oldTail.range.to, -1) + 1 === from;
      let increased = old.doc.lines === next.doc.lines;
      let delta: number | undefined;
      for (let n = old.doc.lineAt(unit.from).number; increased && n <= old.doc.lineAt(unit.to).number; n++) {
        const a = old.doc.line(n).text, b = next.doc.line(n).text;
        const difference = leadingIndentColumns(b) - leadingIndentColumns(a);
        if (difference <= 0 || (delta !== undefined && difference !== delta) ||
            a.trimStart() !== b.trimStart()) increased = false;
        delta = difference;
      }
      if (increased && left?.kind === 'ListItem' && following &&
          reserved.length === 1 && quote?.range.kind === unit.kind &&
          (quote.range.from === from || coalesced) && quote.range.to === to &&
          parent?.range.kind === 'ListItem' && !parent.parent &&
          parent.range.from === changes.mapPos(left.from, -1) && parent.range.to === to &&
          !structuralSeparatorSide(parent.range.kind, following.kind, false, old.sliceDoc(following.from, following.to))) {
        const mappedBlanks = oldBlanks.map(original => ({
          from: changes.mapPos(original.from, -1), to: changes.mapPos(original.to, 1), original,
        }));
        const candidate = mappedBlanks.find(blank => blank.original === reserved[0])!;
        const blank = proposed.raw.find(raw => raw.kind === 'BlankLine' &&
          raw.from === candidate.from && raw.to === candidate.to);
        if (blank && !proposed.structural.has(blank) &&
            next.sliceDoc(blank.from, blank.to) === old.sliceDoc(reserved[0]!.from, reserved[0]!.to)) {
          const gap = planStructuralGapEdit(mappedBlanks, new Set([candidate]), null, to + 1,
            changes.mapPos(following.from, -1));
          const repair = next.changes(gap.changes);
          const checked = next.update({ changes: repair, filter: false }).state;
          if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return null;
          const final = sourceBoundaryRoles(checked);
          const scopes = sourceBlockScopes(next), after = sourceBlockScopes(checked);
          const oldNested = nestedStructuralSeparators(next), newNested = nestedStructuralSeparators(checked);
          if (!final || !scopes || !after || !oldNested || !newNested ||
              !preservesProtectedTextJoins(next, checked, repair)) return null;
          const same = (before: SemanticBlockRange, actual: SemanticBlockRange | undefined) =>
            !!actual && actual.kind === before.kind &&
            actual.from === repair.mapPos(before.from, 1) &&
            actual.to === repair.mapPos(before.to, before.from === before.to ? 1 : -1) &&
            checked.sliceDoc(actual.from, actual.to) === next.sliceDoc(before.from, before.to);
          const raw = proposed.raw.filter(unit => unit !== blank);
          const kept = scopes.filter(scope => scope.range !== blank);
          if (raw.length !== final.raw.length || raw.some((unit, i) =>
              !same(unit, final.raw[i]) ||
              proposed.structural.has(unit) !== final.structural.has(final.raw[i]!) ||
              (proposed.terminal === unit) !== (final.terminal === final.raw[i])) ||
              kept.length !== after.length || kept.some((scope, i) =>
                !same(scope.range, after[i]?.range) ||
                (after[i]?.parent?.range.from ?? null) !==
                  (scope.parent ? repair.mapPos(scope.parent.range.from, 1) : null)) ||
              oldNested.size !== newNested.size || [...oldNested.values()].some(unit =>
                !same(unit, newNested.get(repair.mapPos(unit.from, 1))))) return null;
          return repair;
        }
      }
    }
  }

  const insertions = new Set<number>();
  const specs: { from: number; to: number; insert: string }[] = [];
  const protectedUnits = new Set<SemanticBlockRange>();
  const transformed = new Map<SemanticBlockRange, SemanticBlockRange['kind']>();
  const resultingKinds = new Map<SemanticBlockRange, SemanticBlockRange['kind']>();
  const handledGaps = new Set<number>();
  const mapped = (unit: SemanticBlockRange) => ({ from: changes.mapPos(unit.from, -1), to: changes.mapPos(unit.to, 1) });
  const joinedRuns: { members: SemanticBlockRange[]; kind: SemanticBlockRange['kind'] }[] = [];
  // A dedented or newly marked quote can become an explicit
  // continuation of a neighbour. The shared predicate requires exact
  // prefix intent and unchanged content; lazy prose is not join intent.
  const explicitQuoteJoin = (unit: SemanticBlockRange, kind: SemanticBlockRange['kind']) =>
    explicitQuoteJoinAt(old, changes, next, unit, kind);
  const exactOwner = (revision: EditorState, kind: SemanticBlockRange['kind'], from: number, to: number) =>
    sourceBoundaryRoles(revision)?.raw.some(unit => unit.kind === kind && unit.from === from && unit.to === to) === true;

  for (const unit of touched) {
    if (unit.kind === 'BlankLine') continue; // existing exit-line admission
    const range = mapped(unit);
    if (range.to <= range.from) continue;
    const index = previous.raw.indexOf(unit);
    const first = blankRunStart(previous.raw, index);
    const left = previous.raw[first - 1];
    const owner = proposed.raw[blockIndexAt(proposed.raw, range.from)];
    let kind = owner?.from === range.from && owner.to >= range.to ? owner.kind : undefined;
    // A compact explicit dedent can already sit inside an owner that
    // spans both neighbours. The complete run proof below decides
    // whether this is a compatible join, not a two-member range test.
    if (!kind && owner && owner.from <= range.from && owner.to >= range.to &&
        explicitQuoteJoin(unit, owner.kind)) {
      kind = owner.kind;
    }

    // A direct source edit may express an independent code block or
    // divider masked by paragraph grammar. Admitted indentation and
    // pure leading-whitespace reduction must not infer code from whitespace.
    // Actual parsed transitions still reconcile their required gaps.
    const source = next.sliceDoc(range.from, range.to);
    const codeCandidate = options.inferIndentedCode !== false && indentationChanged && unit.kind !== 'CodeBlock' &&
      ['Paragraph', 'Blockquote'].includes(unit.kind) &&
      /^(?: {4}| {0,3}\t)[ \t]*\S/.test(source);
    const candidate = codeCandidate ? 'CodeBlock' : isDividerNode(unit.kind) ? 'HorizontalRule' : undefined;
    if (candidate && kind !== candidate && old.doc.lineAt(unit.from).to === unit.to &&
        next.doc.lineAt(range.from).to === range.to && first === index &&
        left && !touched.has(left) && structuralSeparatorSide(left.kind, candidate, false, source) === 'before') {
      const probe = next.changes(planStructuralGapEdit([], new Set<SemanticBlockRange>(),
        'before', range.from, range.from).changes);
      const scratch = next.update({ changes: probe, filter: false }).state;
      if (ensureSyntaxTree(scratch, scratch.doc.length, 100)) {
        const from = probe.mapPos(range.from, 1);
        const to = probe.mapPos(range.to, -1);
        const proven = sourceBoundaryRoles(scratch)?.raw.find(unit =>
          unit.kind === candidate && unit.from === from && unit.to === to);
        if (proven) kind = proven.kind;
      }
    }
    if (kind) resultingKinds.set(unit, kind);
  }

  // Establish complete compatible runs before reconciling independent
  // boundaries. A reserved gap is only a *candidate* for removal; an
  // editable blank stops the run. Explicit prefix activation or
  // quote/code-to-quote dedent proves join intent, not matching names.
  // The same gap projection and active grammar prove the whole owner.
  const effectiveKind = (unit: SemanticBlockRange) => resultingKinds.get(unit) ?? unit.kind;
  const content = previous.raw.filter(unit => unit.kind !== 'BlankLine');
  const rawIndex = new Map(previous.raw.map((unit, index) => [unit, index]));
  const internalGaps = new Set<number>();
  const compatibleGap = (left: SemanticBlockRange, right: SemanticBlockRange) => {
    const kind = effectiveKind(left);
    if (kind !== effectiveKind(right) || !isQuoteNodeName(kind) ||
        (touched.has(left) && !resultingKinds.has(left)) ||
        (touched.has(right) && !resultingKinds.has(right)) ||
        !(explicitQuoteJoin(left, kind) || explicitQuoteJoin(right, kind))) return null;
    // Match the actual resulting physical indentation before joining,
    // as the nested sibling repair does. Do not flatten two independently
    // indented quote runs merely because their parsed names agree.
    const prefix = (unit: SemanticBlockRange) =>
      /^[ \t]*/.exec(next.doc.lineAt(mapped(unit).from).text)![0];
    if (prefix(left) !== prefix(right)) return null;
    const start = rawIndex.get(left)! + 1;
    const blanks = previous.raw.slice(start, rawIndex.get(right)!);
    if (!blanks.every(blank => previous.structural.has(blank) && !touched.has(blank))) return null;
    return { start, blanks, left, right };
  };
  for (let i = 0; i + 1 < content.length;) {
    const members = [content[i]!];
    const gaps: NonNullable<ReturnType<typeof compatibleGap>>[] = [];
    while (i + 1 < content.length) {
      const gap = compatibleGap(content[i]!, content[i + 1]!);
      if (!gap) break;
      gaps.push(gap);
      members.push(content[++i]!);
    }
    i++;
    if (!gaps.length) continue;
    const kind = effectiveKind(members[0]!);
    const removalSpecs = gaps.flatMap(({ blanks, left, right }) => {
      const candidates = blanks.map(mapped);
      return planStructuralGapEdit(candidates, new Set(candidates), null,
        mapped(left).to + 1, mapped(right).from).changes;
    });
    const removal = next.changes(removalSpecs);
    const scratch = removal.empty ? next : next.update({ changes: removal, filter: false }).state;
    const from = mapped(members[0]!).from, to = mapped(members[members.length - 1]!).to;
    if (!ensureSyntaxTree(scratch, scratch.doc.length, 100) ||
        !exactOwner(scratch, kind, removal.mapPos(from, 1), removal.mapPos(to, -1))) continue;
    joinedRuns.push({ members, kind });
    gaps.forEach(gap => internalGaps.add(gap.start));
    specs.push(...removalSpecs);
  }

  for (const [unit, kind] of resultingKinds) {
    const range = mapped(unit);
    const index = previous.raw.indexOf(unit);
    const first = blankRunStart(previous.raw, index);
    let repaired = false;
    for (const side of ['before', 'after'] as const) {
      const start = side === 'before' ? first : index + 1;
      const stop = side === 'before' ? index : blankRunEnd(previous.raw, start);
      const neighbour = previous.raw[side === 'before' ? start - 1 : stop];
      const blanks = previous.raw.slice(start, stop);
      if (blanks.some(blank => touched.has(blank)) ||
          (neighbour && touched.has(neighbour) && !resultingKinds.has(neighbour))) continue;
      if (!neighbour && side === 'before') continue;
      // Process each gap once, including a pair of simultaneously edited
      // units whose resulting kinds can both be proven.
      if (handledGaps.has(start)) continue;
      handledGaps.add(start);
      const neighbourKind = neighbour ? resultingKinds.get(neighbour) ?? neighbour.kind : undefined;
      const right = side === 'before' ? range : neighbour && mapped(neighbour);
      const rightSource = right && next.sliceDoc(right.from, right.to);
      const oldRight = side === 'before' ? unit : neighbour;
      const oldRightSource = oldRight && old.sliceDoc(oldRight.from, oldRight.to);
      const oldSide = side === 'before'
        ? structuralSeparatorSide(neighbour?.kind, unit.kind, false, oldRightSource)
        : structuralSeparatorSide(unit.kind, neighbour?.kind, blanks.length > 1, oldRightSource);
      const newSide = side === 'before'
        ? structuralSeparatorSide(neighbourKind, kind, false, rightSource)
        : structuralSeparatorSide(kind, neighbourKind, blanks.some(blank => !previous.structural.has(blank)), rightSource);
      // Proven internal boundaries have already been reconciled as a
      // complete run. Only independent external boundaries remain here.
      if (internalGaps.has(start)) continue;
      // A kind can remain unchanged while its source-sensitive requirement
      // changes (e.g. *** versus ---). Conversely do not rewrite a compact
      // gap for an ordinary edit whose two requirements are unchanged.
      if (kind === unit.kind && neighbourKind === neighbour?.kind && newSide === oldSide) continue;
      const mappedBlanks = blanks.map(original => ({ ...mapped(original), original }));
      const candidates = new Set(mappedBlanks.filter(blank => previous.structural.has(blank.original)));
      const leftEnd = side === 'before' ? mapped(neighbour!).to : range.to;
      const gap = planStructuralGapEdit(mappedBlanks, candidates, newSide, leftEnd + 1, right?.from ?? next.doc.length);
      if (!gap.changes.length) continue;
      if (gap.removed.some(removal => removal.to >= next.doc.length)) return null;
      specs.push(...gap.changes);
      if (gap.insertedAt !== null) {
        const at = gap.insertedAt;
        if (at > next.doc.length || next.doc.lineAt(at).from !== at) return null;
        insertions.add(at);
      }
      blanks.filter(blank => !previous.structural.has(blank)).forEach(blank => protectedUnits.add(blank));
      if (neighbour) {
        if (touched.has(neighbour)) transformed.set(neighbour, neighbourKind!);
        else protectedUnits.add(neighbour);
      }
      repaired = true;
    }
    if (repaired) transformed.set(unit, kind);
  }
  if (!specs.length && !joinedRuns.length) return undefined;
  specs.sort((a, b) => a.from - b.from || a.to - b.to);
  if (specs.some((spec, i) => i > 0 && specs[i - 1]!.to > spec.from)) return null;
  const repair = next.changes(specs);
  const checked = next.update({ changes: repair, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return null;
  const final = sourceBoundaryRoles(checked);
  if (!final) return null;
  const byStart = new Map(final.raw.map(unit => [unit.from, unit]));
  const survives = (kind: SemanticBlockRange['kind'], from: number, to: number) => {
    const start = repair.mapPos(from, 1);
    const end = repair.mapPos(to, from === to ? 1 : -1);
    const actual = byStart.get(start);
    return actual?.kind === kind && actual.to === end &&
      checked.sliceDoc(start, end) === next.sliceDoc(from, to) && !final.structural.has(actual);
  };
  // Reprove the complete run after every outgoing/incoming independent
  // gap repair is composed, even when the join itself removed no bytes.
  const joinedMembers = new Set<SemanticBlockRange>();
  for (const { members, kind } of joinedRuns) {
    members.forEach(unit => joinedMembers.add(unit));
    if (!exactOwner(checked, kind, repair.mapPos(mapped(members[0]!).from, 1),
        repair.mapPos(mapped(members[members.length - 1]!).to, -1))) return null;
  }
  for (const unit of joinedMembers) {
    const range = mapped(unit);
    const from = repair.mapPos(range.from, 1), to = repair.mapPos(range.to, -1);
    if (checked.sliceDoc(from, to) !== next.sliceDoc(range.from, range.to) ||
        (!touched.has(unit) && old.sliceDoc(unit.from, unit.to) !== next.sliceDoc(range.from, range.to))) return null;
  }
  for (const unit of protectedUnits) {
    const range = mapped(unit);
    if ((!joinedMembers.has(unit) && !survives(unit.kind, range.from, range.to)) ||
        old.sliceDoc(unit.from, unit.to) !== next.sliceDoc(range.from, range.to)) return null;
  }
  for (const [unit, kind] of transformed) {
    const range = mapped(unit);
    if (!joinedMembers.has(unit) && !survives(kind, range.from, range.to)) return null;
  }
  for (const at of insertions) {
    const unit = byStart.get(repair.mapPos(at, -1));
    if (!unit || !final.structural.has(unit)) return null;
  }
  return repair.empty ? undefined : repair;
}


/** Split an ambiguous root list prefix only when its final parsed
 * paragraph contains a flush-left exit followed by ordinary prose.
 * The canonical contiguous owner stays authoritative: repair the real
 * Markdown boundary, not the selection range. Never detach a nested
 * construct or spanning inline syntax. On an
 * editing transaction consider only the affected list item; incoming
 * normalization uses the existing explicit, undoable source path.
 */
export function planListProseExits(state: EditorState, changed: ChangeSet | null): ChangeSet {
  const empty = state.changes([]);
  if (changed?.empty) return empty;
  const affected: { from: number; to: number }[] = [];
  changed?.iterChangedRanges((_a, _b, from, to) => affected.push({ from, to }));
  if (changed) {
    const end = Math.max(...affected.map(range => state.doc.lineAt(range.to).to));
    const partial = ensureSyntaxTree(state, end, 100);
    if (!partial) return empty;
    let relevant = false;
    for (const range of affected) {
      partial.iterate({ from: state.doc.lineAt(range.from).from, to: state.doc.lineAt(range.to).to,
        enter(node) { if (node.name === 'ListItem') relevant = true; } });
      if (relevant) break;
    }
    if (!relevant) return empty;
  }
  const tree = ensureSyntaxTree(state, state.doc.length, 100);
  if (!tree) return empty;
  const roles = sourceBoundaryRoles(state);
  if (!roles) return empty;
  const exits = new Map<SemanticBlockRange, number>();
  for (let list = tree.topNode.firstChild; list; list = list.nextSibling) {
    if (!isListContainerNode(list.name)) continue;
    for (let item = list.firstChild; item; item = item.nextSibling) {
      if (item.name !== 'ListItem') continue;
      const paragraph = item.lastChild;
      if (paragraph?.name !== 'Paragraph') continue;
      const start = state.doc.lineAt(item.from).from;
      const owner = roles.raw[blockIndexAt(roles.raw, start)];
      if (owner?.kind !== 'ListItem' || owner.from !== start ||
          (changed && !affected.some(range => range.from <= owner.to && range.to >= owner.from))) continue;
      const first = state.doc.lineAt(paragraph.from).number;
      const last = state.doc.lineAt(owner.to - 1).number;
      if (last <= first) continue;
      const facts = sourceLineBoundaries(state, item);
      for (let n = first + 1; n <= last; n++) {
        const line = state.doc.line(n);
        if (!/^[^ \t\n]/.test(line.text)) continue;
        // Only a compact, unmarked prose exit; the remaining text must
        // be the same final paragraph, with no protected line boundary.
        const previous = state.doc.line(n - 1);
        if (!previous.text.trim() || !lineOwnsListIndent(state, item, previous) ||
            facts.joinedAfter.has(n - 1) || line.from < paragraph.from ||
            owner.to > state.doc.lineAt(paragraph.to - 1).to) break;
        let plain = true;
        for (let m = n; m <= last; m++) {
          if (!state.doc.line(m).text.trim() || facts.joinedAfter.has(m)) { plain = false; break; }
        }
        if (plain && structuralSeparatorSide('ListItem', 'Paragraph', false, line.text) === 'after') {
          exits.set(owner, line.from);
        }
        break;
      }
    }
  }
  if (!exits.size) return empty;
  const repair = state.changes([...exits.values()].flatMap(from =>
    planStructuralGapEdit([], new Set<SemanticBlockRange>(), 'after', from, from).changes));
  const checked = state.update({ changes: repair, filter: false }).state;
  const parsed = ensureSyntaxTree(checked, checked.doc.length, 100);
  const final = parsed && sourceBoundaryRoles(checked);
  if (!parsed || !final || !preservesProtectedTextJoins(state, checked, repair)) return empty;
  const byStart = new Map(final.raw.map(unit => [unit.from, unit]));
  const accounted = new Set<SemanticBlockRange>();
  const rootParagraphStarts = new Set<number>();
  for (let node = parsed.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === 'Paragraph') rootParagraphStarts.add(checked.doc.lineAt(node.from).from);
  }
  for (const original of roles.raw) {
    const from = repair.mapPos(original.from, 1);
    const to = repair.mapPos(original.to, original.from === original.to ? 1 : -1);
    const actual = byStart.get(from);
    const split = exits.get(original);
    if (split === undefined) {
      if (!actual || actual.kind !== original.kind || actual.to !== to ||
          final.structural.has(actual) !== roles.structural.has(original) ||
          checked.sliceDoc(from, to) !== state.sliceDoc(original.from, original.to)) return empty;
      accounted.add(actual);
      continue;
    }
    const blankAt = repair.mapPos(split, -1);
    const proseAt = repair.mapPos(split, 1);
    const blank = byStart.get(blankAt);
    if (actual?.kind !== 'ListItem' || actual.to !== blankAt - 1 ||
        checked.sliceDoc(from, actual.to) !== state.sliceDoc(original.from, split - 1) ||
        !blank || !final.structural.has(blank) || !rootParagraphStarts.has(proseAt) ||
        checked.sliceDoc(proseAt, to) !== state.sliceDoc(split, original.to)) return empty;
    accounted.add(actual);
    accounted.add(blank);
    let pos = proseAt;
    while (pos <= to) {
      const unit = byStart.get(pos);
      if (unit?.kind !== 'Paragraph' || unit.to > to || final.structural.has(unit) ||
          checked.doc.lineAt(pos).to !== unit.to) return empty;
      accounted.add(unit);
      if (unit.to === to) break;
      pos = unit.to + 1;
    }
  }
  return accounted.size === final.raw.length ? repair : empty;
}

/** Insert missing gaps between already independent source units. The
 * same directional policy drives sequence planning and measured hiding.
 * Opening checks the whole document; an edit checks only affected gaps.
 * Existing blanks and document edges are never rewritten here. */
export function planRequiredStructuralSeparators(state: EditorState, changed: ChangeSet | null): ChangeSet {
  const empty = state.changes([]);
  if (changed?.empty) return empty;
  const affected: { from: number; to: number }[] = [];
  changed?.iterChangedRanges((_fromA, _toA, from, to) => { affected.push({ from, to }); });
  // Don't force a whole-note parse/partition on unrelated ordinary typing.
  // Inspect the actual grammar in the edited lines and adjacent lines first.
  if (changed) {
    const windows = affected.map(range => ({
      from: state.doc.line(Math.max(1, state.doc.lineAt(range.from).number - 1)).from,
      to: state.doc.line(Math.min(state.doc.lines, state.doc.lineAt(range.to).number + 1)).to,
    }));
    let end = 0;
    for (const window of windows) end = Math.max(end, window.to);
    const tree = ensureSyntaxTree(state, end, 100);
    if (!tree) return empty;
    let relevant = false;
    for (const window of windows) {
      tree.iterate({ ...window, enter(node) {
        if (isParsedRootBlockKind(node.name) && requiresStructuralSeparator(node.name)) relevant = true;
      } });
      if (relevant) break;
    }
    if (!relevant) return empty;
  }
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return empty;
  const roles = sourceBoundaryRoles(state);
  if (!roles) return empty;
  type Gap = { readonly at: number; readonly parent: SourceBlockScope | null };
  const rootGaps: Gap[] = [], nestedGaps: Gap[] = [];
  const addGap = (left: SemanticBlockRange, right: SemanticBlockRange,
    parent: SourceBlockScope | null) => {
    if (left.kind === 'BlankLine' || right.kind === 'BlankLine' ||
        left.to + 1 !== right.from || !structuralSeparatorSide(left.kind, right.kind, false,
          state.sliceDoc(right.from, right.to), parent !== null)) return;
    if (changed && !affected.some(range => range.from <= right.to && range.to >= left.from)) return;
    (parent ? nestedGaps : rootGaps).push({ at: right.from, parent });
  };
  for (let i = 1; i < roles.raw.length; i++) {
    addGap(roles.raw[i - 1]!, roles.raw[i]!, null);
  }
  // Read existing derived scopes, not a second parser or guessed indent.
  // An editable blank or unresolved parent-owned line stops adjacency.
  const scopes = roles.raw.some(unit => unit.kind === 'ListItem') ? sourceBlockScopes(state) : null;
  if (scopes) {
    const previous = new Map<SourceBlockScope, SemanticBlockRange>();
    for (const scope of scopes) {
      if (!scope.parent) continue;
      const left = previous.get(scope.parent);
      if (left) addGap(left, scope.range, scope.parent);
      previous.set(scope.parent, scope.range);
    }
  }

  const admit = (gaps: readonly Gap[]): ChangeSet | null => {
    if (!gaps.length) return empty;
    const ordered = [...gaps].sort((a, b) => a.at - b.at);
    if (ordered.some((gap, i) => i > 0 && ordered[i - 1]!.at === gap.at)) return null;
    const repair = state.changes(ordered.flatMap(({ at }) =>
      planStructuralGapEdit([], new Set<SemanticBlockRange>(), 'before', at, at).changes));
    const checked = state.update({ changes: repair, filter: false }).state;
    if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return null;
    const final = sourceBoundaryRoles(checked);
    const roots = ordered.filter(gap => !gap.parent);
    const nested = ordered.filter(gap => gap.parent);
    if (!final || final.raw.length !== roles.raw.length + roots.length) return null;
    const byStart = new Map(final.raw.map(unit => [unit.from, unit]));
    const ancestors = new Set<SemanticBlockRange>();
    for (const gap of nested) {
      for (let owner = gap.parent; owner; owner = owner.parent) ancestors.add(owner.range);
    }
    const startOf = (unit: SemanticBlockRange) => repair.mapPos(unit.from, 1);
    const endOf = (unit: SemanticBlockRange) => repair.mapPos(unit.to, unit.from === unit.to ? 1 : -1);
    const same = (unit: SemanticBlockRange, actual: SemanticBlockRange | undefined) =>
      actual !== undefined && actual.kind === unit.kind && actual.from === startOf(unit) &&
      actual.to === endOf(unit) && (ancestors.has(unit) ||
        checked.sliceDoc(actual.from, actual.to) === state.sliceDoc(unit.from, unit.to));
    // Only insertions of a newline at the proven boundaries are proposed.
    // A containing list may grow by those insertions; all unaffected
    // physical units must retain their exact bytes and role.
    for (const unit of roles.raw) {
      const actual = byStart.get(startOf(unit));
      if (!same(unit, actual) || final.structural.has(actual!) !== roles.structural.has(unit) ||
          (final.terminal === actual) !== (roles.terminal === unit)) return null;
    }
    for (const { at } of roots) {
      const blank = byStart.get(repair.mapPos(at, -1));
      if (!blank || !final.structural.has(blank)) return null;
    }
    if (nested.length) {
      const nextScopes = sourceBlockScopes(checked);
      const beforeGaps = nestedStructuralSeparators(state);
      const afterGaps = nestedStructuralSeparators(checked);
      if (!scopes || !nextScopes || !beforeGaps || !afterGaps ||
          nextScopes.length !== scopes.length || afterGaps.size !== beforeGaps.size + nested.length ||
          !preservesProtectedTextJoins(state, checked, repair)) return null;
      for (let i = 0; i < scopes.length; i++) {
        const before = scopes[i]!, after = nextScopes[i]!;
        if (!same(before.range, after.range) ||
            (after.parent?.range.from ?? null) !== (before.parent ? startOf(before.parent.range) : null)) return null;
      }
      for (const unit of beforeGaps.values()) {
        if (!same(unit, afterGaps.get(startOf(unit)))) return null;
      }
      for (const { at } of nested) {
        const from = repair.mapPos(at, -1);
        const blank = afterGaps.get(from);
        if (!blank || blank.from !== from || blank.to !== from || blank.kind !== 'BlankLine') return null;
      }
    }
    return repair;
  };
  // An unavailable or ambiguous nested projection must not prevent an
  // independently provable root repair. Never publish a partial nested
  // plan or guess ownership to force a repair through.
  return admit([...rootGaps, ...nestedGaps]) ?? (nestedGaps.length ? admit(rootGaps) : null) ?? empty;
}
