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

/** One bidirectional text-merge capability. Unknown or protected
 * kinds cannot be consumed by an external text join. */
export function allowsTextBoundaryMerge(kind: string | undefined): boolean {
  return blockDefinition(kind)?.textMerge === true;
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

/** Shared physical prose units, independent of container depth.
 * Actual multiline syntax joins lines; a standalone media occurrence
 * is independent only when no protected join owns its line. Empty
 * lines are accounted for by the caller's source coverage policy. */
function* textSourceUnits(state: EditorState, first: number, last: number,
  facts: SourceLineBoundaries): IterableIterator<SemanticBlockRange> {
  for (let n = first; n <= last;) {
    const line = state.doc.line(n);
    let end = n;
    while (end < last && facts.joinedAfter.has(end)) end++;
    if (line.text.trim() || end > n) {
      yield {
        from: line.from,
        to: state.doc.line(end).to,
        kind: end === n ? facts.standaloneMedia.get(n) ?? 'Paragraph' : 'Paragraph',
      };
    }
    n = end + 1;
  }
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
  function appendText(first: number, last: number, facts: SourceLineBoundaries): boolean {
    for (const unit of textSourceUnits(state, first, last, facts)) if (!push(unit)) return false;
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
    // Its detached trailing prose (including subsequent indented
    // prose) no longer inherits list ownership from lazy parsing.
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
    ? requirement.before || !!requirement.after
    : !!requirement[side]);
}

/** Reserve one separator in an interior gap. The preceding block's after
 * requirement wins when both neighbours require a separator. Document-edge
 * blanks are editable. */
export function structuralSeparatorSide(beforeKind: CanonicalBlockKind | undefined,
  afterKind: CanonicalBlockKind | undefined, afterSource?: string,
  nestedSiblings = false): StructuralSeparatorSide | null {
  if (beforeKind === undefined || afterKind === undefined) return null;
  const after = blockDefinition(beforeKind)?.separator?.after;
  // Trailing requirements may depend on the physical spelling (the
  // shared list interruption predicate is deliberately flush-left).
  if (typeof after === 'function' ? after(afterKind, afterSource) : after) return 'after';
  // Actual same-parent sibling identity has already been established.
  // Its inherited container prefix is not part of a local leading marker.
  if (nestedSiblings) afterSource = afterSource?.replace(/^[ \t]+/, '');
  const requirement = blockDefinition(afterKind)?.separator;
  return requirement?.before && (!requirement.beforeFrom || requirement.beforeFrom.includes(beforeKind)) &&
    (!requirement.beforeSource || (afterSource !== undefined && requirement.beforeSource(afterSource)))
    ? 'before' : null;
}

/** The same directional reservation rule for physically proven sibling
 * sequences. A nested region has no independent terminal writing role. */
function classifyStructuralGaps(state: EditorState, raw: readonly SemanticBlockRange[],
  nestedSiblings = false): ReadonlySet<SemanticBlockRange> {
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
    const side = structuralSeparatorSide(before?.kind, after?.kind,
      after && state.sliceDoc(after.from, after.to), nestedSiblings);
    if (side === 'after') structural.add(raw[start]!);
    else if (side === 'before') structural.add(raw[i - 1]!);
  }
  return structural;
}

/** One deterministic separator per qualifying blank run. Use the blank
 * nearest its owner; an after requirement takes precedence. Extra blanks
 * remain editable, as do all document-edge blanks.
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
  const structural = classifyStructuralGaps(state, raw);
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

/** One positional role query for root and actual nested sibling gaps.
 * Root physical coverage remains disjoint. A nested gap can only be
 * an actual whitespace line inside a proven list owner, never a literal
 * blank, arbitrary indentation or a second physical partition. */
export function isStructuralSeparatorAt(state: EditorState, position: number): boolean {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return false;
  const unit = roles.raw[blockIndexAt(roles.raw, position)];
  if (!unit) return false;
  if (roles.structural.has(unit)) return true;
  if (unit.kind !== 'ListItem') return false;
  const line = state.doc.lineAt(position);
  return !line.text.trim() && (nestedStructuralSeparators(state)?.has(line.from) ?? false);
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

interface SourceScopeProjection {
  readonly selectable: readonly SourceBlockScope[];
  readonly structural: ReadonlyMap<number, SemanticBlockRange>;
}

const scopeCache = new WeakMap<readonly SemanticBlockRange[], SourceScopeProjection | null>();

/** Preorder of selectable roots and independently addressable source
 * inside actual list items. Marker-line content and same-line marker
 * chains remain one target. Structural atoms and quotes retain whole
 * source identity; inline syntax never becomes a separate block. */
function sourceScopeProjection(state: EditorState): SourceScopeProjection | null {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  if (scopeCache.has(roles.selectable)) return scopeCache.get(roles.selectable) ?? null;
  const scopes: SourceBlockScope[] = [];
  function appendChildren(item: SyntaxNode, parent: SourceBlockScope): boolean {
    const markerLine = state.doc.lineAt(item.from);
    const parentEnd = state.doc.lineAt(parent.range.to).number;
    // A child may not split a protected join in the actual containing
    // item. The same source facts bound both the root and nested view.
    const facts = sourceLineBoundaries(state, item);
    function add(range: SemanticBlockRange): SourceBlockScope | null {
      const first = state.doc.lineAt(range.from);
      const last = state.doc.lineAt(range.to);
      if (range.from <= markerLine.to || range.from <= parent.range.from ||
          range.to > parent.range.to || range.from >= range.to ||
          !lineOwnsListIndent(state, item, first) ||
          facts.joinedAfter.has(first.number - 1) || facts.joinedAfter.has(last.number)) return null;
      const scope: SourceBlockScope = { range, parent };
      scopes.push(scope);
      return scope;
    }
    for (let node = item.firstChild; node; node = node.nextSibling) {
      if (isListContainerNode(node.name)) {
        for (let child = node.firstChild; child; child = child.nextSibling) {
          if (child.name !== 'ListItem') return false;
          const line = state.doc.lineAt(child.from);
          if (line.from === markerLine.from) {
            if (!appendChildren(child, parent)) return false;
            continue;
          }
          if (line.from > parent.range.to) continue;
          const physical = wholeLines(state, child, 'ListItem');
          if (!physical) return false;
          const range: SemanticBlockRange = { ...ownedListSourceRange(state, child), kind: 'ListItem' };
          if (range.to > physical.to) return false;
          const scope = add(range);
          if (!scope || !appendChildren(child, scope)) return false;
          // The child's detached prose suffix can still be ordinary
          // content of the enclosing item. Use the existing text-unit
          // projection, not the inner parser ancestry.
          const first = state.doc.lineAt(range.to).number + 1;
          const last = Math.min(state.doc.lineAt(physical.to).number, parentEnd);
          for (const tail of textSourceUnits(state, first, last, facts)) {
            if (!lineOwnsListIndent(state, item, state.doc.lineAt(tail.from))) continue;
            if (!add(tail)) return false;
          }
        }
        continue;
      }
      if (node.from >= node.to) continue;
      if (node.name === 'Paragraph' || node.name === 'Task') {
        // Paragraph/Task parser ancestry alone is not list ownership.
        // Leave the marker line and protected joins intact. Project
        // only genuine complete text units inside the shared endpoint.
        const first = state.doc.lineAt(node.from).number;
        const last = state.doc.lineAt(node.to - 1).number;
        for (const range of textSourceUnits(state, first, last, facts)) {
          if (state.doc.lineAt(range.from).number <= markerLine.number ||
              state.doc.lineAt(range.to).number > parentEnd) continue;
          if (!lineOwnsListIndent(state, item, state.doc.lineAt(range.from))) continue;
          if (!add(range)) return false;
        }
        continue;
      }
      // Recognised non-list blocks share the existing whole-source
      // admission, not a second family allowlist. A construct sharing
      // the marker line cannot be an independent physical target.
      if (!isParsedRootBlockKind(node.name)) continue;
      if (state.doc.lineAt(node.from).number <= markerLine.number ||
          node.from > parent.range.to) continue;
      const range = wholeLines(state, node, node.name);
      if (!range || !add(range)) return false;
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
  // Classify interior whitespace only between actual siblings. Blank
  // lines before the first child, after the last child, or mixed with
  // unresolved parent-owned source are not inferred to be child blocks.
  const children = new Map<SourceBlockScope, SourceBlockScope[]>();
  for (const scope of scopes) {
    if (!scope.parent) continue;
    const siblings = children.get(scope.parent);
    if (siblings) siblings.push(scope);
    else children.set(scope.parent, [scope]);
  }
  const structural = new Map<number, SemanticBlockRange>();
  for (const [parent, siblings] of children) {
    const raw: SemanticBlockRange[] = [];
    const addGaps = () => {
      const reserved = classifyStructuralGaps(state, raw, true);
      for (const range of raw) {
        if (range.kind !== 'BlankLine') continue;
        if (reserved.has(range)) structural.set(range.from, range);
        else scopes.push({ range, parent });
      }
      raw.length = 0;
    };
    for (const sibling of siblings) {
      const previous = raw[raw.length - 1];
      if (previous) {
        const first = state.doc.lineAt(previous.to).number + 1;
        const last = state.doc.lineAt(sibling.range.from).number - 1;
        const blanks: SemanticBlockRange[] = [];
        let complete = true;
        for (let n = first; n <= last; n++) {
          const line = state.doc.line(n);
          if (!/^[ \t]*$/.test(line.text)) { complete = false; break; }
          blanks.push({ from: line.from, to: line.to, kind: 'BlankLine' });
        }
        if (complete) raw.push(...blanks);
        else addGaps();
      }
      raw.push(sibling.range);
    }
    addGaps();
  }
  scopes.sort((a, b) => a.range.from - b.range.from);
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
  const projection = { selectable: scopes, structural };
  scopeCache.set(roles.selectable, projection);
  return projection;
}

export function sourceBlockScopes(state: EditorState): readonly SourceBlockScope[] | null {
  return sourceScopeProjection(state)?.selectable ?? null;
}

/** Read the existing nested gap roles for exact before/after proofs.
 * No additional partition, cache or whitespace classification. */
export function nestedStructuralSeparators(state: EditorState): ReadonlyMap<number, SemanticBlockRange> | null {
  return sourceScopeProjection(state)?.structural ?? null;
}

/** Exact nested structural gap for source plans requiring its identity.
 * Positional caret/presentation policy uses isStructuralSeparatorAt. */
export function nestedStructuralSeparatorAt(state: EditorState, from: number): SemanticBlockRange | undefined {
  const roles = sourceBoundaryRoles(state);
  if (!roles || roles.raw[blockIndexAt(roles.raw, from)]?.kind !== 'ListItem') return undefined;
  return nestedStructuralSeparators(state)?.get(from);
}

/** Deepest independently addressable source scope at the actual hit.
 * A parent hit returns its complete owned range; a child hit never
 * expands upward. Reserved root gaps have no target. */
export function sourceScopeAt(state: EditorState, pos: number): SourceBlockScope | null {
  if (!Number.isInteger(pos) || pos < 0 || pos > state.doc.length) return null;
  const projection = sourceScopeProjection(state);
  if (!projection) return null;
  const scopes = projection.selectable;
  const line = state.doc.lineAt(pos);
  if (projection.structural.has(line.from)) return null;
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

export interface SourceAncestorMarker extends SemanticBlockRange {
  readonly source: string;
}

/** Exact enclosing marker facts, nearest parent first. Reuse the
 * derived scope relation: no stored tree, durable IDs or second parser.
 * An unrelated child may change the parent's complete subtree extent
 * without changing the selected child's actual enclosing marker. */
export function sourceAncestorMarkers(state: EditorState,
  unit: SemanticBlockRange): readonly SourceAncestorMarker[] | null {
  const scope = sourceScopeAt(state, unit.from);
  if (!scope || scope.range !== unit) return null;
  const result: SourceAncestorMarker[] = [];
  for (let parent = scope.parent; parent; parent = parent.parent) {
    const line = state.doc.lineAt(parent.range.from);
    if (line.from !== parent.range.from) return null;
    result.push({ from: line.from, to: line.to, kind: parent.range.kind, source: line.text });
  }
  return result;
}

/** Only a physical newline and already-proven structural separators
 * may connect independently owned units. In particular, nested parent
 * text, unclassified whitespace and intentional editable blanks cannot
 * disappear into a contiguous native selection. */
export function sourceUnitsAdjacent(state: EditorState, left: SemanticBlockRange,
  right: SemanticBlockRange): boolean {
  if (left.to >= right.from) return false;
  const last = state.doc.lineAt(left.to);
  const first = state.doc.lineAt(right.from);
  if (last.to !== left.to || first.from !== right.from || first.number <= last.number) return false;
  for (let n = last.number + 1; n < first.number; n++) {
    const from = state.doc.line(n).from;
    if (!isStructuralSeparatorAt(state, from)) return false;
  }
  return true;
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
    if (!sourceUnitsAdjacent(state, unit, next)) return null;
  }
  return null;
}
