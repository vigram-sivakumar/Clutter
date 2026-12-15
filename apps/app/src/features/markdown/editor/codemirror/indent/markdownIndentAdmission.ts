import { syntaxTree } from '@codemirror/language';
import { countColumn, EditorSelection, type ChangeDesc, type ChangeSet, type EditorState, type Line, type Text } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { resolveLineIndentContext } from './markdownIndentContext';
import { blockDefinition, blockIndexAt, isParsedRootBlockKind, isStructuralSeparatorAt, sourceBlockScopes, sourceBoundaryRoles, sourceScopeAt, type SourceBlockScope } from '../blockOwnership/sourceBlockPartition';
import { genuineListParent, lazyQuoteTextOwner, preservesProtectedTextJoins } from '../blockOwnership/sourceLineBoundaries';
import { leadingIndentColumns } from '@shared/markdownIndentation';
import { listItemContentColumn } from '../list/listLineOwnership';
import { classifyMarkerNode, hasTaskChild, listItemAtMarker, listItemMarker } from '../blockOwnership/listMarkerSource';
import { isStandaloneEmbed } from '../blockOwnership/standaloneMediaSource';
import { intersectsSemanticFold, logicalSemanticBlocks, selectedSemanticBlocks, type SelectionProjection } from '../semanticBlockSelection/semanticBlockRanges';

/** Source-only admission shared by explicit indentation and native
 * whitespace reductions. Producers retain their own arithmetic,
 * selection, numbering and transaction lifecycle. No filters here. */
export type IndentEdit = { from: number; to: number; insert: string };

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
  const lazyQuote = lazyQuoteTextOwner(state, line);
  if (lazyQuote) return { kind: lazyQuote.name, node: lazyQuote };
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
    if (isParsedRootBlockKind(node.name) && node.name !== 'ListItem') {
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

export type IndentationTarget = {
  readonly edit: IndentEdit;
  readonly line: Line;
  readonly context: ReturnType<typeof resolveLineIndentContext>;
  readonly owner: ReturnType<typeof indentationOwner>;
  readonly list: ReturnType<typeof listIdentity>;
  readonly nestable: boolean;
};

export function indentationTarget(state: EditorState, edit: IndentEdit): IndentationTarget {
  const line = state.doc.lineAt(edit.from);
  const context = resolveLineIndentContext(state, line);
  return {
    edit, line, context,
    owner: line.text.trim() ? indentationOwner(state, line) : null,
    list: context.kind === 'list' ? listIdentity(state, context.markerFrom) : null,
    nestable: context.kind === 'list' && hasItemToNestUnder(state, context.markerFrom),
  };
}

/** Direct Tab/Shift-Tab eligibility belongs to the canonical grammar
 * owner, not to a successful provisional reparse. A complete parent
 * subtree may carry protected children through the existing common
 * delta and final ownership proof; this guard is only for independent
 * physical targets. Native Backspace and literal code exposure keep
 * their existing separate admission.
 */
export function allowsDirectIndentation(state: EditorState, target: IndentationTarget): boolean {
  if (target.context.kind === 'list') return !!target.list && blockDefinition('ListItem')?.directIndent === 'line';
  const blank = !target.line.text.trim();
  // A whitespace-only physical line can still be literal fence body.
  const owner = target.owner ?? (blank ? indentationOwner(state, target.line) : null);
  if (owner?.kind === 'FencedCode') {
    if (blockDefinition(owner.kind)?.directIndent !== 'fence-body') return false;
    const fence = owner.node;
    if (state.selection.ranges.some(range => range.from <= fence.from && range.to >= fence.to)) return false;
    // The opening line (including info string) and actual parsed
    // closing marker are protected, even if a proposed shift would
    // preserve the fence's kind. Marker-looking literal body is not.
    if (fence.from >= target.line.from && fence.from <= target.line.to) return false;
    return !fence.getChildren('CodeMark').some(mark =>
      mark.from >= target.line.from && mark.from <= target.line.to);
  }
  if (blank) return blockDefinition('BlankLine')?.directIndent === 'line';
  return blockDefinition(owner?.kind)?.directIndent === 'line';
}

/** Document-level indentation has a common destination gate before
 * grammar/ownership admission. Look at the last nonblank source line,
 * not a rendered row, a reserved gap or an arbitrary earlier ancestor.
 * A protected previous owner must not be skipped in search of a parent.
 * Literal code/blank editing and the table-cell owner do not use this
 * document nesting permission. Whole carried scopes check only their
 * opening destination, never each already-owned descendant. */
export function allowsIndentationDestination(state: EditorState, opening: Line, kind: string): boolean {
  let n = opening.number - 1;
  while (n > 0 && !state.doc.line(n).text.trim()) n--;
  if (!n) return false;
  const previous = sourceScopeAt(state, state.doc.line(n).from);
  if (!previous || !blockDefinition(previous.range.kind)?.indentDestination) return false;
  // A root quote is not a quote nesting destination. Preserve the
  // distinct existing compatible quote coalescence inside a real list.
  return !(kind === 'Blockquote' && previous.range.kind === 'Blockquote' && !previous.parent);
}

interface DedentExit {
  readonly parent: SourceBlockScope;
  readonly roots: readonly SourceBlockScope[];
}

/** Complete the explicit exit of a child from a list. The following
 * actual sibling suffix shares the same physical column reduction,
 * not a guessed visual hierarchy. Earlier siblings and unrelated
 * roots stay untouched. Existing parser, scope, numbering and gap
 * owners prove the resulting transaction. Null refuses an incomplete
 * or folded suffix; ordinary local whitespace reductions are unchanged. */
export function planDedentExitSuffix(state: EditorState, targets: readonly IndentationTarget[]):
  { targets: readonly IndentationTarget[]; exits: readonly DedentExit[] } | null {
  if (!targets.length) return { targets, exits: [] };
  const scopes = sourceBlockScopes(state);
  if (!scopes) return null;
  const edits = new Map(targets.map(target => [target.line.from, target]));
  const exits: DedentExit[] = [];
  const carried = new Set<number>();
  for (const target of targets) {
    const from = target.line.from;
    if (carried.has(from)) continue;
    const scope = sourceScopeAt(state, from);
    const parent = scope?.parent;
    if (!scope || scope.range.from !== from || !parent ||
        parent.range.kind !== 'ListItem' ||
        !['Paragraph', 'ListItem', 'Blockquote'].includes(scope.range.kind) ||
        edits.has(parent.range.from)) continue;
    const parentLine = state.doc.lineAt(parent.range.from);
    const context = resolveLineIndentContext(state, parentLine);
    const item = context.kind === 'list' ? listItemAtMarker(state, context.markerFrom) : null;
    const column = item && listItemContentColumn(state, item);
    const before = leadingIndentColumns(target.line.text);
    const after = leadingIndentColumns(target.edit.insert);
    const reduction = before - after;
    if (column === null || reduction <= 0 || after >= column) continue;
    const roots = scopes.filter(member => member.parent === parent &&
      member.range.from >= from && member.range.kind !== 'BlankLine');
    if (roots.length < 2) continue;
    // A native range (or a complete set of prefix reductions) may
    // already address every remaining physical member. Its existing
    // admission owns the result, including ordinary lazy prose and
    // independently addressed quote/list roots. Do not reinterpret
    // an already complete batch as an implicit sibling carry.
    let complete = true;
    for (let pos = from; pos <= parent.range.to;) {
      const line = state.doc.lineAt(pos);
      const addressed = edits.get(line.from);
      if (line.text.trim() && (!addressed ||
          leadingIndentColumns(line.text) - leadingIndentColumns(addressed.edit.insert) !== reduction)) {
        complete = false;
        break;
      }
      pos = line.to + 1;
    }
    if (complete) continue;
    if (roots[0] !== scope || roots[roots.length - 1]!.range.to !== parent.range.to) return null;
    let last = from - 1;
    for (const root of roots) {
      if (intersectsSemanticFold(state, root.range.from, root.range.to)) return null;
      // Only already-owned sibling scopes and actual whitespace may
      // lie inside this exit. Never infer a move for detached lazy prose.
      for (let pos = last + 1; pos < root.range.from;) {
        const line = state.doc.lineAt(pos);
        if (line.text.trim()) return null;
        pos = line.to + 1;
      }
      for (let pos = root.range.from; pos <= root.range.to;) {
        const line = state.doc.lineAt(pos);
        if (line.text.trim()) {
          const prefix = /^[ \t]*/.exec(line.text)![0];
          const next = leadingIndentColumns(prefix) - reduction;
          if (next < 0 || isStructuralSeparatorAt(state, line.from)) return null;
          const edit = { from: line.from, to: line.from + prefix.length, insert: ' '.repeat(next) };
          const existing = edits.get(line.from);
          if (existing && (existing.edit.to !== edit.to || existing.edit.insert !== edit.insert)) return null;
          if (!existing) edits.set(line.from, indentationTarget(state, edit));
          carried.add(line.from);
        }
        pos = line.to + 1;
      }
      last = root.range.to;
    }
    exits.push({ parent, roots });
  }
  return { targets: [...edits.values()].sort((a, b) => a.line.from - b.line.from), exits };
}

/** A successful exit is not merely a same-kind reparse. The old
 * container must actually end before the moved suffix, and all moved
 * siblings must become peers at its former parent. Internal children
 * retain their exact scope via the existing whole-subtree proof. */
function preservesDedentExits(state: EditorState, next: EditorState, mapping: ChangeDesc,
  exits: readonly DedentExit[]): boolean {
  return exits.every(({ parent, roots }) => {
    const mapStart = (scope: SourceBlockScope) =>
      mappedIndentLine(next, mapping, state.doc.lineAt(scope.range.from)).from;
    const first = mapStart(roots[0]!);
    const from = mapStart(parent);
    const retained = sourceScopeAt(next, from);
    const destination = parent.parent ? mapStart(parent.parent) : null;
    if (retained?.range.kind !== 'ListItem' || retained.range.from !== from ||
        retained.range.to >= first || (retained.parent?.range.from ?? null) !== destination) return false;
    return roots.every(root => {
      const start = mapStart(root);
      const actual = sourceScopeAt(next, start);
      return actual?.range.kind === root.range.kind && actual.range.from === start &&
        (actual.parent?.range.from ?? null) === destination;
    }) && preservesIndentedSubtrees(state, next, mapping, roots);
  });
}

/** Map the content end, not the line start: structural reconciliation
 * may insert a reserved newline immediately before the edited line. */
export function mappedIndentLine(next: EditorState, mapping: ChangeDesc, line: Line): Line {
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
export function admitsTarget(target: IndentationTarget, next: EditorState, mapping: ChangeDesc,
  direction: 1 | -1): boolean {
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

function ownerKey(node: SyntaxNode): string {
  return node.name + ':' + node.from + ':' + node.to;
}

/** Prove every original physical line against the command's planned
 * bytes, including the existing renumbering plan. The only additional
 * physical lines may be canonical reserved separators. Previously
 * editable or literal whitespace cannot disappear into a hidden gap.
 * Check unselected block identity as well as bytes: a valid Markdown
 * parse alone is not proof that surrounding source survived the edit. */
export function preservesAffectedSource(state: EditorState, next: EditorState, mapping: ChangeDesc,
  planned: ChangeSet, targets: readonly IndentationTarget[], direction: 1 | -1): boolean {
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
    const reserved = isStructuralSeparatorAt(next, mapped.from);
    if (isStructuralSeparatorAt(state, line.from)) {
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

/** Whole-subtree indentation may change only the root's enclosing
 * parent. Re-resolve every actual descendant from the final grammar;
 * compare complete extents and each internal parent relation. The
 * existing affected-source proof already checks the exact line bytes
 * and numbering/structural-gap changes. A collapsed caret's explicit
 * indentation in either direction may coalesce complete quote owners
 * at the destination, even when no separator edit is necessary.
 * Semantic selection still requires exact extent.
 * No separate tree or gap planner is stored here. */
export function preservesIndentedSubtrees(state: EditorState, next: EditorState, mapping: ChangeDesc,
  subtrees: readonly SourceBlockScope[], allowQuoteCoalescence = false): boolean {
  if (!subtrees.length) return true;
  const before = sourceBlockScopes(state), after = sourceBlockScopes(next);
  if (!before || !after) return false;
  for (const root of subtrees) {
    const from = mappedIndentLine(next, mapping, state.doc.lineAt(root.range.from)).from;
    const to = mappedIndentLine(next, mapping, state.doc.lineAt(root.range.to)).to;
    const actual = sourceScopeAt(next, from);
    if (!actual || actual.range.kind !== root.range.kind) return false;
    if (actual.range.from !== from || actual.range.to !== to) {
      if (!allowQuoteCoalescence || root.range.kind !== 'Blockquote' ||
          actual.range.from > from || actual.range.to < to) return false;
      // The moved root may change parent; the stationary quotes must
      // already belong to the resulting parent. Account for the entire
      // final quote as a contiguous run of complete original scopes,
      // with identical resulting opening columns and no editable gaps.
      // The caller has already proved every physical source line and
      // admitted the exact structural repair (which may be empty).
      const mappedParent = (scope: SourceBlockScope) => scope.parent
        ? mappedIndentLine(next, mapping, state.doc.lineAt(scope.parent.range.from)).from : null;
      const parentFrom = actual.parent?.range.from ?? null;
      if (actual.parent && !before.some(scope => scope.range.kind === 'ListItem' &&
          mappedIndentLine(next, mapping, state.doc.lineAt(scope.range.from)).from === parentFrom)) return false;
      const column = leadingIndentColumns(next.doc.lineAt(from).text);
      let end = actual.range.from - 1;
      let includesRoot = false;
      for (const scope of before) {
        if (scope.range.kind !== 'Blockquote') continue;
        const start = mappedIndentLine(next, mapping, state.doc.lineAt(scope.range.from)).from;
        const stop = mappedIndentLine(next, mapping, state.doc.lineAt(scope.range.to)).to;
        if (stop < actual.range.from || start > actual.range.to) continue;
        if (start !== end + 1 || stop > actual.range.to ||
            leadingIndentColumns(next.doc.lineAt(start).text) !== column ||
            (scope !== root && mappedParent(scope) !== parentFrom)) return false;
        end = stop;
        if (scope === root) includesRoot = true;
      }
      if (!includesRoot || end !== actual.range.to) return false;
      continue;
    }
    const owned = before.filter(scope => scope.range.from >= root.range.from && scope.range.to <= root.range.to);
    const mapped = after.filter(scope => scope.range.from >= from && scope.range.to <= to);
    if (owned.length !== mapped.length) return false;
    for (let i = 0; i < owned.length; i++) {
      const old = owned[i]!, member = mapped[i]!;
      const start = mappedIndentLine(next, mapping, state.doc.lineAt(old.range.from)).from;
      const end = mappedIndentLine(next, mapping, state.doc.lineAt(old.range.to)).to;
      if (member.range.from !== start || member.range.to !== end || member.range.kind !== old.range.kind) return false;
      if (old !== root && (!old.parent || !member.parent ||
          member.parent.range.from !== mappedIndentLine(next, mapping, state.doc.lineAt(old.parent.range.from)).from)) return false;
    }
  }
  return true;
}

/** The complete source admission is identical for preview, final command
 * readback and native prefix reduction. Producers supply only the
 * exact intended bytes and addressed scopes; selection, event/history
 * and normalization/numbering order remain with their existing owners.
 * The native producer cannot invent implicitly carried edits. */
export function admitsIndentationRevision(state: EditorState, next: EditorState, mapping: ChangeDesc,
  plan: { readonly planned: ChangeSet; readonly targets: readonly IndentationTarget[];
    readonly direction: 1 | -1; readonly subtrees: readonly SourceBlockScope[];
    readonly exits: readonly DedentExit[] }, allowQuoteCoalescence = false): boolean {
  const { planned, targets, direction, subtrees, exits } = plan;
  return targets.every(target => admitsTarget(target, next, mapping, direction)) &&
    preservesAffectedSource(state, next, mapping, planned, targets, direction) &&
    preservesIndentedSubtrees(state, next, mapping, subtrees, allowQuoteCoalescence) &&
    preservesDedentExits(state, next, mapping, exits);
}

/** Map independently selected whole source roots through an already
 * admitted indentation proposal. Reparenting is permitted, widening
 * to a new ancestor or swallowing an unselected sibling is not.
 * The original direction and main native range remain authoritative.
 * Live hierarchical selection retains the exact independent member.
 */
export function selectionAfterIndentation(old: EditorState, next: EditorState, mapping: ChangeDesc,
  selection = old.selection, projection: SelectionProjection = 'hierarchical'): EditorSelection | null {
  const selected = selectedSemanticBlocks(old, selection, projection, false);
  const candidates = logicalSemanticBlocks(next, projection);
  if (!selected || !candidates) return null;
  const byStart = new Map(candidates.map(unit => [unit.from, unit]));
  const mapped = selected.map(unit => {
    const from = mappedIndentLine(next, mapping, old.doc.lineAt(unit.from)).from;
    const to = mappedIndentLine(next, mapping, old.doc.lineAt(unit.to)).to;
    const member = byStart.get(from);
    if (member?.to === to && member.kind === unit.kind) return [member];
    // Existing literal-code dedent is the only permitted kind-changing
    // indentation. The caller proves the actual edit direction and all
    // affected bytes/owners. Accept only complete final source members
    // within the exact old selected extent, never an enclosing ancestor
    // or an unselected neighbour. This also permits a multiline literal
    // block to expose several independent ordinary text blocks.
    if (unit.kind !== 'CodeBlock' ||
        leadingIndentColumns(next.doc.lineAt(from).text) >=
          leadingIndentColumns(old.doc.lineAt(unit.from).text)) return null;
    return selectedSemanticBlocks(next, EditorSelection.single(from, to), projection, false);
  });
  if (mapped.some(group => !group?.length)) return null;
  const expected = mapped.flatMap(group => group!);
  if (new Set(expected).size !== expected.length) return null;
  const ranges = selection.ranges.map(range => {
    const first = selected.findIndex(unit => unit.from === range.from);
    const last = selected.findIndex(unit => unit.to === range.to);
    if (first < 0 || last < first) return null;
    const from = mapped[first]![0]!.from, lastGroup = mapped[last]!;
    const to = lastGroup[lastGroup.length - 1]!.to;
    return range.anchor > range.head ? EditorSelection.range(to, from) : EditorSelection.range(from, to);
  });
  if (ranges.some(range => !range)) return null;
  const result = EditorSelection.create(ranges.map(range => range!), selection.mainIndex);
  if (result.ranges.length !== selection.ranges.length || result.mainIndex !== selection.mainIndex) return null;
  const actual = selectedSemanticBlocks(next, result, projection, false);
  return actual?.length === expected.length && actual.every((unit, i) => unit === expected[i]) ? result : null;
}

/** Recognise a pure leading horizontal-whitespace reduction. Keep
 * native Backspace's column alignment and empty-continuation Enter's
 * one-unit arithmetic; neither expresses new code creation intent.
 * Edits of markers, text, or physical newlines retain their owners. */
export function leadingWhitespaceReductions(old: EditorState, changes: ChangeSet, next: Text): number[] | null {
  if (next.lines !== old.doc.lines) return null;
  const lines = new Set<number>();
  let valid = true;
  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    const line = old.doc.lineAt(from);
    const prefix = /^[ \t]*/.exec(line.text)![0];
    if (to > line.from + prefix.length || !/^[ \t]*$/.test(inserted.toString())) {
      valid = false;
      return;
    }
    lines.add(line.number);
  });
  if (!valid || !lines.size) return null;
  for (const n of lines) {
    const before = old.doc.line(n).text, after = next.line(n).text;
    const a = /^[ \t]*/.exec(before)![0], b = /^[ \t]*/.exec(after)![0];
    if (before.slice(a.length) !== after.slice(b.length) ||
        countColumn(b, old.tabSize) >= countColumn(a, old.tabSize)) return null;
  }
  return [...lines];
}

/** Native deletion can remove only part of the prefix. Reconstruct
 * its exact full-prefix proposal from the already calculated native
 * document rather than substituting the Tab/Shift-Tab arithmetic.
 * Validate the repaired intermediate revision before downstream
 * normalization; native numbering remains with its existing filter. */
export function admitsNativeWhitespaceReduction(old: EditorState, proposed: EditorState,
  checked: EditorState, planned: ChangeSet, mapping: ChangeDesc, lines: readonly number[]): boolean {
  const targets = lines.map(n => {
    const line = old.doc.line(n);
    const prefix = /^[ \t]*/.exec(line.text)![0];
    return indentationTarget(old, { from: line.from, to: line.from + prefix.length,
      insert: /^[ \t]*/.exec(proposed.doc.line(n).text)![0] });
  });
  const exit = planDedentExitSuffix(old, targets);
  return !!exit && exit.targets.length === targets.length &&
    admitsIndentationRevision(old, checked, mapping, {
      planned, targets, direction: -1, subtrees: [], exits: exit.exits,
    });
}
