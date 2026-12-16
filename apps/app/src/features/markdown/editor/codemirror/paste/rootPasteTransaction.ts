import { isolateHistory } from '@codemirror/commands';
import { EditorSelection, Transaction, type EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { syntaxTree, ensureSyntaxTree } from '@codemirror/language';
import { isAtxHeadingNode, isHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import { createMarkdownProofState } from '../markdownLanguage';
import { completeSourceMembers, sourceBlockScopes, sourceBoundaryRoles, sourceScopeAt, type SourceBlockScope, type SemanticBlockRange } from '../block-ownership/sourceBlockPartition';
import { MARKDOWN_INDENT_COLUMNS } from '@shared/markdownIndentation';
import { listItemAtMarker } from '../block-ownership/listMarkerSource';
import { listItemContentColumn } from '../list/listLineOwnership';
import { planStructuralOrderedListNormalization, structuralNumberingSource } from '../list/orderedListStructuralNormalization';
import { matchesBlockIdentity, planLogicalBlockSequence } from '../block-ownership/logicalBlockSequence';
import { insertedEmbedEffects } from '../embed/insertedEmbedEffects';
import { normalizeStructuralInsertion } from '../block-ownership/structuralNormalization';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { preservesUnselectedBlocks } from '../semantic-block-selection/semanticBlockOperations';
import { foldsTouching, intersectsSemanticFold, selectedSemanticBlocks, selectionForBlocks, selectionTouchesFold } from '../semantic-block-selection/semanticBlockRanges';
import { findEnclosingTable } from '../table/integration/tableGeometry';
import { isBlockMarkdown, normalizeExternalPaste } from './clipboardMarkdown';
import { pasteContextAt } from './pasteContext';
import type { HtmlPiece } from './htmlToMarkdown';
import { dispatchClipboardTransaction } from './clipboardTransaction';

/**
 * Where block content converted from HTML lands in ordinary text: in a block of its own, so it never glues to the text on
 * the caret's line or turns the next line into part of its last block (a list, a table, a quote). Text before the caret on
 * its line, or after it, is separated by a blank line; a following line gets a blank line too. Inline content (one
 * paragraph's text, `**bold** word`) stays inline, and inside a list item, a quote or code nothing is added — the same
 * contexts `classifyPaste` keeps blocks out of.
 */
function blockBoundaries(state: EditorState, at: { readonly from: number; readonly to: number }, insert: string): { leading: string; body: string; trailing: string } {
  const body = insert.replace(/^\n+|\n+$/g, '');
  if (!isBlockMarkdown(body) || pasteContextAt(state, at.from) !== null) {
    return { leading: '', body: insert, trailing: '' };
  }

  const lineTo = state.doc.lineAt(at.to);
  const textBefore = state.sliceDoc(state.doc.lineAt(at.from).from, at.from).trim() !== '';
  const textAfter = state.sliceDoc(at.to, lineTo.to).trim() !== '';
  const nextLineFilled = !textAfter && lineTo.number < state.doc.lines && state.doc.line(lineTo.number + 1).text.trim() !== '';

  return { leading: textBefore ? '\n\n' : '', body, trailing: textAfter ? '\n\n' : nextLineFilled ? '\n' : '' };
}

export interface RootPastePlan {
  readonly at: { readonly from: number; readonly to: number };
  readonly insert: string;
  readonly block: boolean;
  readonly insertedMedia?: ReadonlySet<string>;
}

/** An independently owned empty formatted leaf is eligible only if its actual parsed
 * marker spans account for every non-whitespace byte. Do not infer
 * empty source from a visually empty widget or strip a marker-looking
 * string in literal code. Descendants and multiline owners are excluded.
 */
function emptyFormattedScope(state: EditorState, at: RootPastePlan['at']): SourceBlockScope | null {
  if (state.readOnly || state.selection.ranges.length !== 1 || inSemanticBlockMode(state) ||
      at.from !== at.to || !state.selection.main.empty || state.selection.main.head !== at.from) return null;
  const line = state.doc.lineAt(at.from);
  if (!line.text.trim() || !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  // Keep the established root path available when unrelated nested
  // ownership is ambiguous. A nested address requires exact scope.
  const root = sourceBoundaryRoles(state)?.selectable.find(block => block.from === line.from && block.to === line.to);
  const scope = root ? { range: root, parent: null } : sourceScopeAt(state, line.from);
  const unit = scope?.range;
  if (!unit || unit.from !== line.from || unit.to !== line.to ||
      intersectsSemanticFold(state, unit.from, unit.to) ||
      !(unit.kind === 'ListItem' || unit.kind === 'Blockquote' || isAtxHeadingNode(unit.kind))) return null;
  const marks: { from: number; to: number; name: string }[] = [];
  syntaxTree(state).iterate({ from: unit.from, to: unit.to, enter(node) {
    if (node.from >= unit.from && node.to <= unit.to &&
        ['ListMark', 'TaskMarker', 'QuoteMark', 'HeaderMark'].includes(node.name)) {
      marks.push({ from: node.from, to: node.to, name: node.name });
    }
  } });
  const allowed = unit.kind === 'ListItem'
    ? (marks.length === 1 || (marks.length === 2 && marks[1]!.name === 'TaskMarker')) &&
      marks[0]?.name === 'ListMark'
    : marks.length === 1 && marks[0]!.name === (unit.kind === 'Blockquote' ? 'QuoteMark' : 'HeaderMark');
  if (!allowed || at.from < marks[marks.length - 1]!.to) return null;
  let cursor = unit.from;
  for (const mark of marks) {
    if (mark.from < cursor || state.sliceDoc(cursor, mark.from).trim()) return null;
    cursor = mark.to;
  }
  return state.sliceDoc(cursor, unit.to).trim() ? null : scope;
}

/** Destination indentation is taken from the actual last selected
 * sibling run, not guessed from preceding text or clipboard provenance.
 * A root destination needs no adaptation, even if earlier independent
 * selected occurrences belong to a list. For a nested destination retain
 * the existing conservative incoming-kind and tab-stop admission.
 */
export function planNestedPasteSource(state: EditorState, at: RootPastePlan['at'],
  selected: readonly SemanticBlockRange[], payload: EditorState,
  earlier: readonly { from: number; to: number; insert: string }[] = []) {
  const destination = sourceScopeAt(state, at.from);
  const parent = destination?.parent;
  if (!destination || (parent && parent.range.kind !== 'ListItem') ||
      destination.range.from !== at.from) return null;
  const before = sourceBlockScopes(state), incoming = sourceBlockScopes(payload);
  if (!before || !incoming?.length) return null;
  const members = new Set(selected);
  const units = before.map(scope => scope.range);
  const covered = new Set<SemanticBlockRange>();
  const admitRange = (from: number, to: number) => {
    const exact = completeSourceMembers(state, units, from, to);
    if (!exact || exact.some(unit => !members.has(unit) || covered.has(unit))) return false;
    for (const unit of exact) covered.add(unit);
    return true;
  };
  if (!admitRange(at.from, at.to) || earlier.some(change => change.insert !== '' ||
      change.to > at.from || state.sliceDoc(change.to - 1, change.to) !== '\n' ||
      !admitRange(change.from, change.to - 1)) || covered.size !== members.size) return null;
  const lastRun = before.filter(scope => members.has(scope.range) &&
    scope.range.from >= at.from && scope.range.to <= at.to);
  if (!lastRun.length || lastRun[0] !== destination || lastRun[lastRun.length - 1]!.range.to !== at.to ||
      lastRun.some(scope => scope.parent !== parent) ||
      selected.some(unit => !before.some(scope => scope.range === unit))) return null;
  let prefix = parent ? /^[ \t]*/.exec(state.doc.lineAt(at.from).text)![0] : '';
  if (parent && !/^ +$/.test(prefix)) return null;
  const incomingRoots = incoming.filter(scope => !scope.parent);
  if (parent && incomingRoots.some(scope => !(scope.range.kind === 'ListItem' ||
      scope.range.kind === 'FencedCode' ||
      ((scope.range.kind === 'Blockquote' || isHeadingNode(scope.range.kind)) &&
       payload.doc.lineAt(scope.range.from).number === payload.doc.lineAt(scope.range.to).number)))) return null;
  if (parent && incomingRoots.some(scope => scope.range.kind === 'FencedCode')) {
    // A standalone fence can already own up to three columns of
    // relative indentation. Adding the destination line's entire
    // prefix would double that indentation. Restore only the actual
    // parent content column, matching standalone copy. Mixed list /
    // fence payloads stay subject to the complete hierarchy proof.
    const parentLine = state.doc.lineAt(parent.range.from);
    const item = listItemAtMarker(state, parentLine.from + /^[ \t]*/.exec(parentLine.text)![0].length);
    const column = item && listItemContentColumn(state, item);
    if (!column || column > prefix.length) return null;
    prefix = ' '.repeat(column);
    // Only an explicitly closed fence may be transferred into the
    // nested destination. A new open fence could capture later source.
    for (const scope of incomingRoots) {
      if (scope.range.kind !== 'FencedCode') continue;
      const node = syntaxTree(payload).resolveInner(payload.doc.lineAt(scope.range.from).from +
        /^[ \t]*/.exec(payload.doc.lineAt(scope.range.from).text)![0].length, 1);
      let fence = node;
      while (fence.name !== 'FencedCode' && fence.parent) fence = fence.parent;
      const open = fence.firstChild, close = fence.lastChild;
      if (fence.name !== 'FencedCode' || open?.name !== 'CodeMark' ||
          close?.name !== 'CodeMark' || open.from === close.from ||
          payload.doc.lineAt(close.from).number === payload.doc.lineAt(open.from).number) return null;
    }
  }

  const prefixes = [];
  for (let n = 1; n <= payload.doc.lines; n++) {
    const line = payload.doc.line(n);
    if (!prefix || !line.length) continue;
    if (prefix.length % MARKDOWN_INDENT_COLUMNS !== 0 && /^[ \t]*\t/.test(line.text)) return null;
    prefixes.push({ from: line.from, insert: prefix });
  }
  const adapted = payload.changes(prefixes);
  const insert = adapted.apply(payload.doc).toString();
  const raw = state.changes([...earlier, { from: at.from, to: at.to, insert }]);

  // Source-only proof of the combined edit, including exactly the
  // existing numbering owner's proposal. No scratch dispatch/history.
  // Additional nested gap repair must still be explicitly admitted.
  const provisional = createMarkdownProofState(state, raw);
  if (!provisional) return null;
  const edits = planStructuralOrderedListNormalization(state, raw, provisional);
  if (!edits) return null;
  const digits = provisional.changes(edits);
  const mapping = raw.compose(digits);
  const proof = digits.empty ? provisional : createMarkdownProofState(state, mapping);
  const actual = proof && sourceBlockScopes(proof);
  if (!proof || !actual) return null;
  const removed = new Set<SourceBlockScope>();
  const ancestorStarts = new Set<number>();
  const shortenedAncestors = new Map<number, number>();
  for (const scope of before) {
    if (members.has(scope.range)) {
      removed.add(scope);
      for (let ancestor = scope.parent; ancestor; ancestor = ancestor.parent) {
        ancestorStarts.add(ancestor.range.from);
        // A complete earlier deletion consumes its following newline.
        // An ancestor ending there instead ends at the preceding
        // physical newline, just as in bounded sequence admission.
        const deletion = earlier.find(change => change.to === ancestor!.range.to + 1 &&
          change.from <= scope.range.from && scope.range.to <= change.to - 1);
        if (deletion) shortenedAncestors.set(ancestor.range.from, deletion.from);
      }
    } else if (scope.parent && removed.has(scope.parent)) removed.add(scope);
  }
  const oldStart = (scope: SourceBlockScope) => digits.mapPos(
    raw.mapPos(scope.range.from, ancestorStarts.has(scope.range.from) ? -1 : 1), -1);
  const expected = before.filter(scope => !removed.has(scope)).map(scope => {
    const shortenedAt = shortenedAncestors.get(scope.range.from);
    const to = shortenedAt === undefined
      ? mapping.mapPos(scope.range.to, ancestorStarts.has(scope.range.from) || scope.range.from === scope.range.to ? 1 : -1)
      : digits.mapPos(raw.mapPos(shortenedAt, -1) - 1, 1);
    return { from: oldStart(scope), to, kind: scope.range.kind,
      parentFrom: scope.parent ? oldStart(scope.parent) : null };
  });
  const insertionStart = raw.mapPos(at.from, -1);
  const insertedAt = (pos: number, assoc: -1 | 1) =>
    digits.mapPos(insertionStart + adapted.mapPos(pos, assoc), assoc);
  for (const scope of incoming) expected.push({
    from: insertedAt(scope.range.from, -1), to: insertedAt(scope.range.to, 1),
    kind: scope.range.kind,
    parentFrom: scope.parent ? insertedAt(scope.parent.range.from, -1) : parent ? oldStart(parent) : null,
  });
  expected.sort((a, b) => a.from - b.from);
  if (expected.length !== actual.length || actual.some((scope, i) => {
    const member = expected[i]!;
    return scope.range.from !== member.from || scope.range.to !== member.to ||
      scope.range.kind !== member.kind || (scope.parent?.range.from ?? null) !== member.parentFrom;
  })) return null;
  const insertedRoots = incoming.filter(scope => !scope.parent).map(scope =>
    actual.find(candidate => candidate.range.from === insertedAt(scope.range.from, -1))?.range);
  if (!insertedRoots.length || insertedRoots.some(unit => !unit)) return null;
  const roots = insertedRoots as SemanticBlockRange[];
  // Verify the complete physical bytes of each transferred literal
  // fence, including its line delimiters and relative indentation.
  // The earlier exact scope proof independently rejects reparenting,
  // a changed block kind or an absorbed neighbouring occurrence.
  for (const [i, scope] of incomingRoots.entries()) {
    if (scope.range.kind !== 'FencedCode') continue;
    const from = adapted.mapPos(scope.range.from, -1), to = adapted.mapPos(scope.range.to, 1);
    const unit = roots[i]!;
    if (proof.sliceDoc(unit.from, unit.to) !== insert.slice(from, to)) return null;
  }
  const selection = selectionForBlocks(proof, roots, roots[roots.length - 1]!, 'hierarchical', false);
  if (!selection) return null;
  return { insert, changes: raw, expectedDoc: proof.doc, selection, landing: insertedAt(payload.doc.length, 1) };
}

/** Empty formatted and semantic replacement share the exact same
 * nested source planner; the existing root writer owns publication. */
function planNestedFormattedPaste(state: EditorState, destination: SourceBlockScope,
  payload: EditorState): Transaction | null {
  const at = destination.range;
  const source = planNestedPasteSource(state, at, [at], payload);
  if (!source) return null;
  const tr = planRootPaste(state, { at, insert: source.insert, block: false });
  if (!tr || !tr.newDoc.eq(source.expectedDoc)) return null;
  // The live paste owner may select an exact child run; ordinary
  // empty formatted text replacement can retain its native caret.
  return inSemanticBlockMode(tr.state)
    ? tr.newSelection.eq(source.selection) ? tr : null
    : tr.newSelection.main.empty && tr.newSelection.main.head === source.landing ? tr : null;
}

/** A narrow extension of the existing root paste transaction. Undefined
 * means ordinary paste still owns the input; null means the structural
 * replacement was applicable but refused, never fall through to a
 * second writer. Only complete recognized formatted payloads participate
 * at this checkpoint; literal code, grids and files keep their
 * existing routes. Actual nested list children share this entrypoint.
 */
export function planEmptyFormattedPaste(state: EditorState, at: RootPastePlan['at'],
  source: string | (() => string)): Transaction | null | undefined {
  const destination = emptyFormattedScope(state, at);
  if (!destination) return undefined;
  const empty = destination.range;
  // Native conversion can be deferred until the destination is
  // eligible, rather than doing it twice for every ordinary paste.
  const insert = typeof source === 'string' ? source : source();
  if (!insert.trim()) return undefined;
  const payload = createMarkdownProofState(state, state.changes({ from: 0, to: state.doc.length, insert }));
  const incoming = payload && sourceBoundaryRoles(payload)?.editable;
  if (!payload || !incoming?.length) return undefined;
  const first = incoming[0]!;
  if (!(first.kind === 'ListItem' || first.kind === 'Blockquote' || isHeadingNode(first.kind))) return undefined;
  if (destination.parent) return planNestedFormattedPaste(state, destination, payload);
  // Use the same insertion normalization, filter order and history as
  // the existing rich/native structural producers. No alternate write.
  const tr = planRootPaste(state, { at: empty, insert, block: false });
  if (!tr || !ensureSyntaxTree(tr.state, tr.newDoc.length, 100)) return null;
  return provesRootPasteReplacement(state, tr, empty, payload, incoming) ? tr : null;
}

/** One occurrence proof for empty replacement and splitting an ordinary
 * prose owner. Retained source maps to its actual position; incoming
 * source and any surviving fragments must be independent physical units.
 * Only the existing parsed ordered-marker identity exception applies.
 */
function provesRootPasteReplacement(state: EditorState, tr: Transaction, replaced: SemanticBlockRange,
  payload: EditorState, incoming: readonly SemanticBlockRange[], left = '', right = ''): boolean {
  const previous = sourceBoundaryRoles(state)?.editable;
  const next = sourceBoundaryRoles(tr.state)?.editable;
  if (!previous || !next) return false;
  const index = previous.indexOf(replaced);
  const { mapOld } = structuralNumberingSource(tr);
  const count = incoming.length + Number(!!left) + Number(!!right);
  if (index < 0 || next.length !== previous.length - 1 + count) return false;
  for (let i = 0; i < previous.length; i++) {
    if (i === index) continue;
    const old = previous[i]!;
    const actual = next[i < index ? i : i + count - 1]!;
    if (!matchesBlockIdentity(state, old, tr.state, actual) ||
        mapOld(old.from, 1, -1) !== actual.from ||
        mapOld(old.to, old.from === old.to ? 1 : -1) !== actual.to) return false;
  }
  const matchesFragment = (unit: SemanticBlockRange, text: string) =>
    unit.kind === 'Paragraph' && tr.state.sliceDoc(unit.from, unit.to) === text;
  if (left && !matchesFragment(next[index]!, left)) return false;
  const first = index + Number(!!left);
  for (let i = 0; i < incoming.length; i++) {
    if (!matchesBlockIdentity(payload, incoming[i]!, tr.state, next[first + i]!)) return false;
  }
  return !right || matchesFragment(next[first + incoming.length]!, right);
}

/** Structural paste into ordinary nonempty root prose. Only a complete
 * single-line physical owner participates; existing literal, formatted
 * container, protected multiline, table and asset lanes stay distinct.
 * Try the fewest physical line breaks, using the shared structural
 * normalizer and final source proof rather than blanket double newlines.
 * Undefined means ordinary native/legacy paste remains the owner.
 */
function planOrdinaryStructuralPaste(state: EditorState, at: RootPastePlan['at'],
  source: () => string): Transaction | null | undefined {
  if (state.readOnly || state.selection.ranges.length !== 1 || inSemanticBlockMode(state) ||
      at.from !== state.selection.main.from || at.to !== state.selection.main.to ||
      pasteContextAt(state, at.from) !== null) return undefined;
  const line = state.doc.lineAt(at.from);
  if (!line.text.trim() || at.to > line.to || !ensureSyntaxTree(state, state.doc.length, 100)) return undefined;
  const unit = sourceBoundaryRoles(state)?.selectable.find(block =>
    block.kind === 'Paragraph' && block.from === line.from && block.to === line.to);
  if (!unit) return undefined;
  const insert = source();
  if (!insert.trim()) return undefined;
  const payload = createMarkdownProofState(state, state.changes({ from: 0, to: state.doc.length, insert }));
  const incoming = payload && sourceBoundaryRoles(payload)?.editable;
  if (!payload || !incoming?.some(block => block.kind !== 'Paragraph' && block.kind !== 'BlankLine')) return undefined;
  if (intersectsSemanticFold(state, unit.from, unit.to)) return null;
  // A split through existing inline syntax is not ordinary prose
  // fragmentation. Leave that source intact rather than discard marks.
  let split = false;
  syntaxTree(state).iterate({ from: unit.from, to: unit.to, enter(node) {
    if (node.name === 'Document' || node.name === 'Paragraph') return;
    if ((node.from < at.from && at.from < node.to) || (node.from < at.to && at.to < node.to)) split = true;
  } });
  if (split) return null;
  const left = state.sliceDoc(unit.from, at.from), right = state.sliceDoc(at.to, unit.to);
  if ((left && !left.trim()) || (right && !right.trim())) return null;
  // Do not trim clipboard margins. Existing payload whitespace is
  // part of the proof; add only line boundaries that are not present.
  const leading = left && !insert.startsWith('\n') ? '\n' : '';
  const trailing = right && !insert.endsWith('\n') ? '\n' : '';
  const canLead = !!left || unit.from > 0;
  const canTrail = !!right || unit.to < state.doc.length;
  // Native grammar can require a blank to distinguish a list/quote,
  // Setext or literal block from its neighbour. Four bounded candidates
  // in increasing added-gap count, all through the same root writer.
  for (const [before, after] of [[false, false], [false, true], [true, false], [true, true]]) {
    if ((before && !canLead) || (after && !canTrail)) continue;
    const text = (before ? '\n' : '') + leading + insert + trailing + (after ? '\n' : '');
    const tr = planRootPaste(state, { at, insert: text, block: false });
    if (tr && ensureSyntaxTree(tr.state, tr.newDoc.length, 100) &&
        provesRootPasteReplacement(state, tr, unit, payload, incoming, left, right)) return tr;
  }
  return null;
}

/** Shared admitted text destination. Evaluate conversion once for
 * eligible targets. Empty formatted source and ordinary prose splitting
 * are mutually exclusive; neither is a separate clipboard writer.
 */
export function planTextStructuralPaste(state: EditorState, at: RootPastePlan['at'],
  source: string | (() => string)): Transaction | null | undefined {
  let input: string | undefined;
  const text = () => input ??= typeof source === 'string' ? source : source();
  if (inSemanticBlockMode(state)) return planRootPaste(state, { at, insert: text(), block: false });
  const empty = planEmptyFormattedPaste(state, at, text);
  return empty === undefined ? planOrdinaryStructuralPaste(state, at, text) : empty;
}

/** The existing local sequence deletion planner removes earlier runs.
 * Keep those edits disjoint from the last replacement; the root paste
 * writer composes them before normalization/history. A structurally
 * sensitive earlier run not admitted by the local planner is refused.
 * Each earlier removal must prove its own bounded sibling sequence.
 */
function earlierSemanticPasteRemovals(state: EditorState, selected: readonly SemanticBlockRange[], wholeFolds = false) {
  const edits: { from: number; to: number; insert: string }[] = [];
  const last = state.selection.ranges[state.selection.ranges.length - 1]!;
  for (const range of state.selection.ranges.slice(0, -1)) {
    const units = selected.filter(unit => unit.from >= range.from && unit.to <= range.to);
    const removal = planLogicalBlockSequence(state, [], units);
    const change = removal?.change;
    if (!change || change.from !== range.from || change.to !== range.to + 1 ||
        change.to > last.from || change.insert !== '' ||
        (!wholeFolds && intersectsSemanticFold(state, change.from, change.to))) return null;
    edits.push(change);
  }
  return edits;
}

/** Verify the final whole-source replacement against the complete expected
 * root occurrence sequence. Earlier selected runs contribute nothing;
 * the last contributes exactly one parsed payload, in document order.
 * Retained source/coordinates are independently checked by the existing
 * preservesUnselectedBlocks guard. A required terminal writing line
 * may be added by its normal owner, but is never part of selection.
 */
function provesRootSemanticPaste(tr: Transaction, selected: readonly SemanticBlockRange[],
  insert: string, requireExactSelection = true): boolean {
  const state = tr.startState;
  const before = sourceBoundaryRoles(state)?.editable;
  const after = sourceBoundaryRoles(tr.state);
  const standalone = state.changes({ from: 0, to: state.doc.length, insert });
  // Single-run text replacement also permits the existing affected-root
  // prefix normalization. Derive its expected payload through that same
  // source planner, not the live filtered result under examination.
  const payloadChanges = requireExactSelection ? standalone
    : normalizeStructuralInsertion(state, standalone).changes;
  const payload = createMarkdownProofState(state, payloadChanges);
  const incoming = payload && sourceBoundaryRoles(payload)?.editable;
  if (!before || !after || !payload || !incoming?.length) return false;
  const removed = new Set(selected);
  const last = selected[selected.length - 1]!;
  const expected: { source: EditorState; unit: SemanticBlockRange; inserted: boolean }[] = [];
  for (const unit of before) {
    if (unit === last) expected.push(...incoming.map(unit => ({ source: payload, unit, inserted: true })));
    else if (!removed.has(unit)) expected.push({ source: state, unit, inserted: false });
  }
  const actual = after.editable;
  const extraTerminal = actual.length === expected.length + 1 && after.terminal === actual[actual.length - 1];
  if (actual.length !== expected.length && !extraTerminal) return false;
  if (!expected.every((entry, index) => matchesBlockIdentity(entry.source, entry.unit, tr.state, actual[index]!))) return false;
  // Single-run replacement retains the existing semantic paste
  // selection/caret admission (including intentional trailing margins).
  // The independent payload proof is about the committed source, not a
  // competing selection owner. Disjoint and whole-fold replacements
  // still require an exact selected inserted run.
  if (!requireExactSelection) return true;
  const inserted = expected.flatMap((entry, index) =>
    entry.inserted && actual[index] !== after.terminal ? [actual[index]!] : []);
  const selection = selectedSemanticBlocks(tr.state, tr.newSelection, 'root', false);
  return !!inserted.length && inSemanticBlockMode(tr.state) && selection?.length === inserted.length &&
    selection.every((unit, index) => unit === inserted[index]);
}

/** Custom clipboard producers use the existing filtered root transaction.
 * Native clipboard text stays with CM6. Never dispatch a scratch state. */
export function planRootPaste(state: EditorState, plan: RootPastePlan): Transaction | null {
  const { insert } = plan;
  let { at } = plan;
  const semantic = inSemanticBlockMode(state);
  const wholeFolds = semantic && selectionTouchesFold(state);
  const multiple = state.selection.ranges.length > 1;
  if (!insert || state.readOnly || (multiple && (!semantic || plan.insertedMedia?.size)) ||
      at.from < 0 || at.to > state.doc.length || at.to < at.from) return null;
  if (wholeFolds && plan.insertedMedia?.size) return null;
  // Native partial selections do not carry semantic fold ownership.
  // The ordinary writer may still insert at a visible native edge.
  if (!semantic && foldsTouching(state, at.from, at.to).some(fold =>
    at.from === at.to ? fold.from < at.from && at.from < fold.to :
      at.from < fold.to && at.to > fold.from)) return null;
  if (!semantic && plan.block && !plan.insertedMedia?.size) {
    const replacement = planTextStructuralPaste(state, at, insert);
    if (replacement !== undefined) return replacement;
  }
  const selected = semantic ? selectedSemanticBlocks(state) : null;
  if (semantic && (!selected?.length || at.from !== state.selection.main.from ||
      at.to !== state.selection.main.to)) return null;
  const earlier = multiple ? earlierSemanticPasteRemovals(state, selected!, wholeFolds) : [];
  if (!earlier) return null;
  if (multiple) at = state.selection.ranges[state.selection.ranges.length - 1]!;
  if (semantic && !wholeFolds && intersectsSemanticFold(state, at.from, at.to)) return null;
  // A whole table block is a document replacement, not a cell target.
  // Preserve the legacy root-table fallback only for non-semantic input.
  const inTable = !semantic && findEnclosingTable(state, at.from) !== null;
  let { leading, body, trailing } = plan.block && !inTable
    ? blockBoundaries(state, at, insert) : { leading: '', body: insert, trailing: '' };
  if (semantic) {
    // A whole physical source unit already has line boundaries,
    // including zero-width BlankLine. Preserve edge whitespace.
    // The existing structural admission still rejects unsafe merges.
    leading = '';
    trailing = '';
    body = insert;
  }
  const rootUnits = semantic ? sourceBoundaryRoles(state)?.selectable : undefined;
  const nested = semantic && selected?.some(unit => !rootUnits?.includes(unit));
  // Any selected child requires the same full hierarchy proof,
  // including when the final independent destination is at the root.
  // The actual last sibling run decides the inherited indentation.
  const payload = nested && !plan.insertedMedia?.size
    ? createMarkdownProofState(state, state.changes({ from: 0, to: state.doc.length, insert: body })) : null;
  const nestedSource = payload && selected ? planNestedPasteSource(state, at, selected, payload, earlier) : null;
  if (nested && !nestedSource) return null;
  if (nestedSource) body = nestedSource.insert;
  const text = leading + body + trailing;
  const original = nestedSource?.changes ?? state.changes([...earlier, { from: at.from, to: at.to, insert: text }]);
  const insertionStart = original.mapPos(at.from, -1);
  const normalized = inTable ? null : normalizeStructuralInsertion(state, original);
  const changes = normalized?.changes ?? original;
  const map = (pos: number, assoc: -1 | 1) => normalized?.boundaries.mapPos(pos, assoc) ?? pos;
  const selection = EditorSelection.cursor(map(insertionStart + leading.length + body.length, -1));
  const inserted = plan.insertedMedia;
  // Only used to resolve post-change occurrence ranges. The real
  // transaction below always runs the host's structural filters.
  const effects = !inTable && inserted?.size
    ? insertedEmbedEffects(state.update({ changes, selection, filter: false }).state,
        map(insertionStart, -1), map(insertionStart + text.length, 1), raw => inserted.has(raw), true)
    : [];
  const tr = state.update({ changes, selection, effects, scrollIntoView: true,
    annotations: isolateHistory.of('full'), userEvent: 'input.paste' });
  if (!tr.docChanged || !tr.isUserEvent('input.paste') ||
      tr.annotation(Transaction.addToHistory) === false ||
      tr.annotation(isolateHistory) !== 'full' ||
      (semantic && !preservesUnselectedBlocks(tr)) ||
      (nestedSource && (!tr.newDoc.eq(nestedSource.expectedDoc) ||
        !inSemanticBlockMode(tr.state) || !tr.newSelection.eq(nestedSource.selection))) ||
      (!nestedSource && (multiple || wholeFolds) && !provesRootSemanticPaste(tr, selected!, insert)) ||
      // Ordinary single-run root text also needs an independent
      // inserted-source proof; unchanged neighbours alone are not
      // evidence that the clipboard payload survived a filter.
      // Keep blank-only and resolved media transport on their existing
      // scoped paths, and leave table-cell/grid producers independent.
      (semantic && !nestedSource && !multiple && !wholeFolds && !inserted?.size &&
        !!insert.trim() && !provesRootSemanticPaste(tr, selected!, insert, false))) return null;
  return tr;
}

export function insertRootPaste(view: EditorView, plan: RootPastePlan): boolean {
  if (view.composing || !view.dom.isConnected) return false;
  const tr = planRootPaste(view.state, plan);
  if (!tr || !dispatchClipboardTransaction(view, tr)) return false;
  return true;
}

/** Synchronous rich text shares the exact same root admission as
 * resolved assets, but never enters the asynchronous asset lifecycle. */
export function insertRichMarkdown(view: EditorView, pieces: readonly HtmlPiece[]): boolean {
  if (!pieces.length || pieces.some(piece => piece.kind !== 'markdown')) return false;
  const insert = normalizeExternalPaste(pieces.map(piece => piece.kind === 'markdown' ? piece.text : '').join('\n\n'), { origin: 'html' });
  const { from, to } = view.state.selection.main;
  return insertRootPaste(view, { at: { from, to }, insert, block: true });
}
