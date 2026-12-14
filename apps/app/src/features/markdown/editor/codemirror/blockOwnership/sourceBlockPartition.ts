import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { BLOCK_DEFINITIONS, type ParsedRootBlockKind, type CanonicalBlockKind,
  type StructuralSeparatorSide, type StructuralBlockDefinition, type AtomicSourceBlockKind,
  type ReplacementBlockKind } from './structuralBlockPolicy';
export type { CanonicalBlockKind, StructuralSeparatorSide, AtomicSourceBlockKind } from './structuralBlockPolicy';
import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { ownedListSourceRange, sourceLineBoundaries, type SourceLineBoundaries } from './sourceLineBoundaries';
import { listItemAtMarker } from './listMarkerSource';
import { lineOwnsListIndent } from '../list/listLineOwnership';

/** Unknown syntax remains unsupported. An own-property check is
 * essential: parser names must not resolve inherited object members. */
export function blockDefinition(kind: string | undefined): StructuralBlockDefinition | undefined {
  return kind !== undefined && Object.prototype.hasOwnProperty.call(BLOCK_DEFINITIONS, kind)
    ? BLOCK_DEFINITIONS[kind as CanonicalBlockKind] : undefined;
}

/** Only recognised parser roots may enter the canonical partition.
 * Derived source kinds are emitted by physical-line ownership, not admitted here. */
export function isParsedRootBlockKind(kind: string): kind is ParsedRootBlockKind {
  return blockDefinition(kind)?.source === 'root';
}

/**
 * Canonical source-range resolver. Root Markdown remains the sole
 * authority; these ranges are disposable reads of the current parse.
 * No view state, DOM, block IDs, mutation or second selection owner.
 */
export interface SemanticBlockRange {
  readonly from: number;
  readonly to: number;
  readonly kind: CanonicalBlockKind;
}

/** Canonical kinds that may be projected as root replacement widgets.
 * This is eligibility only: actual projection, hit and source proof stay
 * with the existing view owners. Fences retain native text geometry. */
export function isReplacementBlockKind(kind: string): kind is ReplacementBlockKind {
  return blockDefinition(kind)?.replacement === true;
}

/** Whole-source atom eligibility for exact source admission and boundary
 * selection/removal. A fence is native text inside; actual rendered media,
 * folds and transaction admission are proven independently by callers. */
export function isAtomicSourceBlockKind(kind: string): kind is AtomicSourceBlockKind {
  return blockDefinition(kind)?.atomic === true;
}

/**
 * A source unit owns indentation/trailing spaces on its own physical
 * lines, but not the separator newline after its last line. Do not
 * expand across a sibling or guess ownership of mixed-line syntax.
 */
function wholeLines(state: EditorState, node: SyntaxNode, kind: ParsedRootBlockKind): SemanticBlockRange | null {
  if (node.from >= node.to || node.to > state.doc.length) return null;
  const first = state.doc.lineAt(node.from);
  const last = state.doc.lineAt(node.to - 1);
  if (!/^[ \t]*$/.test(state.doc.sliceString(first.from, node.from))) return null;
  if (node.to < last.to && !/^[ \t]*$/.test(state.doc.sliceString(node.to, last.to))) return null;
  if (first.from >= last.to) return null;
  return { from: first.from, to: last.to, kind };
}

/** Null is an unavailable/ambiguous parse, not an empty document. */
const blockCache = new WeakMap<ReturnType<typeof syntaxTree>, { doc: EditorState['doc']; blocks: readonly SemanticBlockRange[] | null }>();

export function semanticBlocks(state: EditorState): readonly SemanticBlockRange[] | null {
  if (!syntaxTreeAvailable(state, state.doc.length)) return null;
  const tree = syntaxTree(state);
  const cached = blockCache.get(tree);
  if (cached?.doc === state.doc) return cached.blocks;
  // Cache completed but unsupported partitions as well. Spacing asks
  // repeatedly during a full-document layout pass, and a failed
  // partition must not trigger a fresh scan for every physical line.
  const blocks = buildSemanticBlocks(state, tree.topNode);
  blockCache.set(tree, { doc: state.doc, blocks });
  return blocks;
}

function buildSemanticBlocks(state: EditorState, root: SyntaxNode): readonly SemanticBlockRange[] | null {
  if (root.name !== 'Document' || root.to !== state.doc.length) return null;
  const result: SemanticBlockRange[] = [];
  function push(unit: SemanticBlockRange): boolean {
    if (unit.from >= unit.to || (result.length && result[result.length - 1]!.to >= unit.from)) return false;
    result.push(unit);
    return true;
  }
  /** Emit the ordinary physical-line units of a parsed text span.
   * Syntax actually spanning a physical boundary joins lines.
   * Empty physical lines are added by the final source coverage pass.
   * Standalone media are atomic only when no protected join owns them.
   */
  function appendText(first: number, last: number, facts: SourceLineBoundaries): boolean {
    for (let n = first; n <= last;) {
      const line = state.doc.line(n);
      let end = n;
      while (end < last && facts.joinedAfter.has(end)) end++;
      if (line.text.trim() || end > n) {
        const kind = end === n ? facts.standaloneMedia.get(n) ?? 'Paragraph' : 'Paragraph';
        if (!push({ from: line.from, to: state.doc.line(end).to, kind })) return false;
      }
      n = end + 1;
    }
    return true;
  }
  function append(node: SyntaxNode): boolean {
    const kind = node.name;
    if (!isParsedRootBlockKind(kind)) return false;
    const unit = wholeLines(state, node, kind);
    if (!unit) return false;
    if (node.name !== 'ListItem' && node.name !== 'Paragraph') return push(unit);
    const first = state.doc.lineAt(unit.from).number;
    const last = state.doc.lineAt(unit.to - 1).number;
    const facts = sourceLineBoundaries(state, node);
    if (node.name === 'Paragraph') return appendText(first, last, facts);

    // The parsed ListItem is an upper bound. Preserve its genuine
    // continuation/descendants and any protected cross-line syntax.
    // Its detached trailing prose no longer inherits list ownership
    // simply because CommonMark's lazy continuation admits it.
    const owned = ownedListSourceRange(state, node, facts);
    if (!push({ ...owned, kind: 'ListItem' })) return false;
    return appendText(state.doc.lineAt(owned.to).number + 1, last, facts);
  }
  for (let node = root.firstChild; node; node = node.nextSibling) {
    if (isListContainerNode(node.name)) {
      // Each top-level item owns its continuation and descendants.
      // Never independently include a nested item inside that range.
      let count = 0;
      for (let item = node.firstChild; item; item = item.nextSibling) {
        if (item.name !== 'ListItem' || !append(item)) return null;
        count++;
      }
      if (!count) return null;
    } else if (!append(node)) return null;
  }
  // Fill only actual unowned physical whitespace lines. Do not split
  // blank lines inside an atomic/structural unit. A zero-width line is
  // represented by a native cursor plus explicit semantic intent.
  // The one implicit line of an entirely empty document is not source.
  const complete: SemanticBlockRange[] = [];
  let index = 0;
  for (let n = 1; n <= state.doc.lines;) {
    const line = state.doc.line(n);
    const unit = result[index];
    if (unit?.from === line.from) {
      complete.push(unit);
      index++;
      n = state.doc.lineAt(unit.to - 1).number + 1;
      continue;
    }
    if (!/^[ \t]*$/.test(line.text)) return null;
    if (state.doc.length) complete.push({ from: line.from, to: line.to, kind: 'BlankLine' });
    n++;
  }
  return index === result.length ? complete : null;
}

export function blockIndexAt(blocks: readonly SemanticBlockRange[], pos: number): number {
  // Canonical units are ordered and disjoint. Spacing, navigation and
  // pointer consumers can query them without a full linear scan.
  let low = 0, high = blocks.length - 1;
  while (low <= high) {
    const index = (low + high) >>> 1;
    const block = blocks[index]!;
    if (pos < block.from) high = index - 1;
    else if (pos > block.to) low = index + 1;
    else return index;
  }
  return -1;
}


/** A derived role of an existing source unit, not a new block kind or
 * persisted record. Raw units stay intact for source coverage, validation
 * and migration; logical consumers use the very same unit objects. */
export function requiresTerminalEditableLine(kind: string): boolean {
  return blockDefinition(kind)?.terminalWritingLine === true;
}

/** An unfinished fence owns its final line; never reserve a line inside it. */
export function openTerminalFenceFrom(state: EditorState): number | null {
  const last = syntaxTree(state).topNode.lastChild;
  return last?.name === 'FencedCode' && last.getChildren('CodeMark').length < 2
    ? last.from : null;
}

export interface SourceBoundaryRoles {
  readonly raw: readonly SemanticBlockRange[];
  /** Source units available for caret landing and physical mutation validation. */
  readonly editable: readonly SemanticBlockRange[];
  /** Semantic content operations exclude both reserved roles. */
  readonly selectable: readonly SemanticBlockRange[];
  readonly terminal: SemanticBlockRange | null;
  readonly structural: ReadonlySet<SemanticBlockRange>;
}

const boundaryRolesCache = new WeakMap<readonly SemanticBlockRange[], SourceBoundaryRoles>();

/** Beginning of the consecutive blank units immediately before index.
 * The index may address a nonblank unit or the end of the sequence. */
export function blankRunStart(units: readonly SemanticBlockRange[], index: number): number {
  while (index > 0 && units[index - 1]!.kind === 'BlankLine') index--;
  return index;
}

/** Exclusive end of the consecutive blank units beginning at index. */
export function blankRunEnd(units: readonly SemanticBlockRange[], index: number): number {
  while (index < units.length && units[index]!.kind === 'BlankLine') index++;
  return index;
}

/** Source grammar separation, independent of visual spacing and EOF writing
 * lines. A side-less query identifies boundary-sensitive source owners. */
export function requiresStructuralSeparator(kind: CanonicalBlockKind | undefined, side?: StructuralSeparatorSide): boolean {
  const requirement = blockDefinition(kind)?.separator;
  return requirement !== undefined && (side === undefined
    ? requirement.before || requirement.after || !!requirement.afterTo?.length
    : requirement[side]);
}

/** Reserve one separator in an interior gap. The preceding block's after
 * requirement wins when both neighbours require a separator. A trailing
 * writing gap can reserve one only if another editable line remains;
 * the caller supplies that fact, never reserve the sole EOF line. */
export function structuralSeparatorSide(beforeKind: CanonicalBlockKind | undefined,
  afterKind: CanonicalBlockKind | undefined, trailingWritingLine = false,
  afterSource?: string): StructuralSeparatorSide | null {
  if (beforeKind === undefined) return null;
  if (afterKind === undefined) return trailingWritingLine &&
    blockDefinition(beforeKind)?.separator?.beforeWritingLine ? 'after' : null;
  if (requiresStructuralSeparator(beforeKind, 'after')) return 'after';
  const preceding = blockDefinition(beforeKind)?.separator;
  if (preceding?.afterTo?.includes(afterKind) &&
      (!preceding.afterTargetSource || (afterSource !== undefined && preceding.afterTargetSource(afterSource)))) return 'after';
  const requirement = blockDefinition(afterKind)?.separator;
  return requirement?.before && (!requirement.beforeFrom || requirement.beforeFrom.includes(beforeKind)) &&
    (!requirement.beforeSource || (afterSource !== undefined && requirement.beforeSource(afterSource)))
    ? 'before' : null;
}

/** One deterministic separator per qualifying blank run. Use the blank
 * nearest its owner; an after requirement takes precedence. Extra blanks
 * remain editable, as does the last line of a trailing writing gap.
 * No structural role inside a protected unit. No source changes,
 * caret dependency or forced parse.
 *
 * Raw and editable views retain the physical units; selectable content
 * excludes the final writing line as well as structural separators.
 */
export function sourceBoundaryRoles(state: EditorState): SourceBoundaryRoles | null {
  const raw = semanticBlocks(state);
  if (!raw) return null;
  const cached = boundaryRolesCache.get(raw);
  if (cached) return cached;
  const structural = new Set<SemanticBlockRange>();
  for (let i = 0; i < raw.length;) {
    if (raw[i]!.kind !== 'BlankLine') {
      i++;
      continue;
    }
    const start = i;
    i = blankRunEnd(raw, i);
    const before = raw[start - 1];
    const after = raw[i];
    const side = structuralSeparatorSide(before?.kind, after?.kind, i - start > 1,
      after && state.sliceDoc(after.from, after.to));
    if (side === 'after') structural.add(raw[start]!);
    else if (side === 'before') structural.add(raw[i - 1]!);
  }
  // Reserve exactly the final blank of a trailing blank run after a
  // completed atomic block. Earlier blanks remain ordinary content.
  // Derive from source every time the canonical partition changes:
  // typing/pasting text into the final line naturally releases the role.
  const last = raw[raw.length - 1];
  const owner = raw[blankRunStart(raw, raw.length) - 1];
  const terminal = last?.kind === 'BlankLine' && owner &&
    requiresTerminalEditableLine(owner.kind) && openTerminalFenceFrom(state) === null ? last : null;
  const editable = structural.size ? raw.filter(unit => !structural.has(unit)) : raw;
  const roles: SourceBoundaryRoles = {
    raw, editable, structural, terminal,
    selectable: terminal ? editable.slice(0, -1) : editable,
  };
  boundaryRolesCache.set(raw, roles);
  return roles;
}

/** Resolve through the canonical raw source index. A zero-width blank
 * has a valid source position too, distinct from both adjacent blocks. */
export function isStructuralSeparatorAt(state: EditorState, position: number): boolean {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return false;
  const unit = roles.raw[blockIndexAt(roles.raw, position)];
  return unit !== undefined && roles.structural.has(unit);
}

/** Nearest physical line edge in the requested direction, ignoring
 * structural-only gaps. Other blocks are not skipped: the caller
 * decides whether the next unit permits a caret, nested entry or
 * neutral focus. Never create a source line as part of this read. */
export function adjacentNonStructuralLineEdge(state: EditorState, position: number,
  direction: -1 | 1): number | null {
  const start = state.doc.lineAt(position).number;
  for (let n = start + direction; n >= 1 && n <= state.doc.lines; n += direction) {
    const line = state.doc.line(n);
    if (isStructuralSeparatorAt(state, line.from)) continue;
    return direction < 0 ? line.to : line.from;
  }
  return null;
}

/** A disposable source-scope relation over the canonical physical
 * partition. Root ranges retain their exact existing object identity.
 * Nested ranges may overlap ancestors, never independent siblings.
 * Do not pass these overlapping ranges to blockIndexAt or raw coverage
 * consumers. No selection state, DOM or mutation authority lives here.
 */
export interface SourceBlockScope {
  readonly range: SemanticBlockRange;
  readonly parent: SourceBlockScope | null;
}

const scopeCache = new WeakMap<readonly SemanticBlockRange[], readonly SourceBlockScope[] | null>();

/** Preorder of selectable roots and independently addressable list
 * marker lines. Same-line marker chains remain one logical target.
 * Other nested constructs keep their current containing scope until
 * their own source/operation admission is established. */
export function sourceBlockScopes(state: EditorState): readonly SourceBlockScope[] | null {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  if (scopeCache.has(roles.selectable)) return scopeCache.get(roles.selectable) ?? null;
  const scopes: SourceBlockScope[] = [];
  function appendChildren(item: SyntaxNode, parent: SourceBlockScope): boolean {
    let previousEnd = state.doc.lineAt(item.from).to;
    for (let container = item.firstChild; container; container = container.nextSibling) {
      if (!isListContainerNode(container.name)) continue;
      for (let child = container.firstChild; child; child = child.nextSibling) {
        if (child.name !== 'ListItem') return false;
        const line = state.doc.lineAt(child.from);
        if (line.from === state.doc.lineAt(item.from).from) {
          // The parsed same-line chain has no independent physical hit.
          if (!appendChildren(child, parent)) return false;
          continue;
        }
        if (line.from > parent.range.to) continue;
        const physical = wholeLines(state, child, 'ListItem');
        if (!physical || !lineOwnsListIndent(state, item, line)) return false;
        const range: SemanticBlockRange = { ...ownedListSourceRange(state, child), kind: 'ListItem' };
        if (range.from <= previousEnd || range.from <= parent.range.from ||
            range.to > parent.range.to || range.to > physical.to || range.from >= range.to) return false;
        const scope: SourceBlockScope = { range, parent };
        scopes.push(scope);
        if (!appendChildren(child, scope)) return false;
        previousEnd = range.to;
      }
    }
    return true;
  }
  for (const range of roles.selectable) {
    const root: SourceBlockScope = { range, parent: null };
    scopes.push(root);
    if (range.kind !== 'ListItem') continue;
    const line = state.doc.lineAt(range.from);
    const item = listItemAtMarker(state, line.from + line.text.length - line.text.trimStart().length);
    if (!item || !appendChildren(item, root)) {
      scopeCache.set(roles.selectable, null);
      return null;
    }
  }
  // Prove laminar coverage, including siblings reached through collapsed
  // same-line chains. Increasing hit starts alone cannot rule out overlap.
  const active: SourceBlockScope[] = [];
  for (let i = 0; i < scopes.length; i++) {
    const scope = scopes[i]!;
    while (active.length && active[active.length - 1]!.range.to < scope.range.from) active.pop();
    if ((active[active.length - 1] ?? null) !== scope.parent ||
        (scope.parent && scope.range.to > scope.parent.range.to) ||
        (i > 0 && scopes[i - 1]!.range.from >= scope.range.from)) {
      scopeCache.set(roles.selectable, null);
      return null;
    }
    active.push(scope);
  }
  scopeCache.set(roles.selectable, scopes);
  return scopes;
}

/** Deepest independently addressable source scope at the actual hit.
 * A parent hit returns its complete owned range; a child hit never
 * expands upward. Reserved root gaps have no target. */
export function sourceScopeAt(state: EditorState, pos: number): SourceBlockScope | null {
  const scopes = sourceBlockScopes(state);
  if (!scopes || !Number.isInteger(pos) || pos < 0 || pos > state.doc.length) return null;
  let lo = 0, hi = scopes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (scopes[mid]!.range.from <= pos) lo = mid + 1;
    else hi = mid;
  }
  let scope: SourceBlockScope | null = scopes[lo - 1] ?? null;
  while (scope && scope.range.to < pos) scope = scope.parent;
  return scope;
}

/** Prove that a native range consists of whole source units, with no
 * unselected own source between them. Accept an ordered disjoint root
 * partition or a preorder of laminar scopes from this source owner.
 * Ancestor coverage subsumes descendants, so each occurrence is
 * returned once. Ordinary nested blanks are not silently reserved.
 */
export function completeSourceMembers(state: EditorState, units: readonly SemanticBlockRange[],
  from: number, to: number): readonly SemanticBlockRange[] | null {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > state.doc.length) return null;
  let lo = 0, hi = units.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (units[mid]!.from < from) lo = mid + 1;
    else hi = mid;
  }
  if (units[lo]?.from !== from) return null;
  const result: SemanticBlockRange[] = [];
  for (let i = lo; i < units.length;) {
    const unit = units[i]!;
    if (unit.to > to || (unit.from === unit.to && unit.kind !== 'BlankLine')) return null;
    result.push(unit);
    if (unit.to === to) return result;
    // Skip only complete descendant coverage, not later siblings.
    i++;
    while (i < units.length && units[i]!.from <= unit.to) {
      if (units[i]!.to > unit.to) return null;
      i++;
    }
    const next = units[i];
    if (!next || next.from > to) return null;
    const last = state.doc.lineAt(unit.to);
    const first = state.doc.lineAt(next.from);
    if (last.to !== unit.to || first.from !== next.from || first.number <= last.number) return null;
    for (let n = last.number + 1; n < first.number; n++) {
      if (!isStructuralSeparatorAt(state, state.doc.line(n).from)) return null;
    }
  }
  return null;
}
