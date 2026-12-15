import { BlockType, type BlockInfo, type EditorView } from '@codemirror/view';
import { foldedRanges } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { textBlock } from '../editorGeometry';
import { isReplacementBlockKind, sourceBlockScopes, sourceScopeAt, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';
import { logicalSemanticBlocks, semanticFoldMembers, selectedSemanticBlocks, type SelectionProjection } from './semanticBlockRanges';

/** A canonical source unit's complete measured vertical extent for paint
 * and root-scope hit testing. A composite line may include zero-width
 * separator widgets; those never own source or expand the edge.
 * Rendered atom replacements can instead own an actual nonempty range.
 */
function ownedPart(line: BlockInfo, unit: SemanticBlockRange): BlockInfo {
  if (isReplacementBlockKind(unit.kind) && Array.isArray(line.type)) {
    const replacement = line.type.find(part => part.type !== BlockType.Text &&
      part.from < part.to && part.from < unit.to && part.to > unit.from);
    if (replacement) return replacement;
  }
  return textBlock(line);
}

export function semanticBlockBounds(view: EditorView, unit: SemanticBlockRange): { top: number; bottom: number } {
  return {
    top: ownedPart(view.lineBlockAt(unit.from), unit).top,
    bottom: ownedPart(view.lineBlockAt(Math.max(unit.from, unit.to - 1)), unit).bottom,
  };
}

/** Transient presentation span over canonical source members, not a
 * replacement source block. A collapsed heading may own several root
 * members but contributes one visible surface. */
interface SemanticSurface {
  readonly first: SemanticBlockRange;
  readonly last: SemanticBlockRange;
}

function foldSurfaces(state: EditorState, from: number, to: number,
  projection: SelectionProjection): readonly SemanticSurface[] | null {
  const surfaces: SemanticSurface[] = [];
  let valid = true;
  foldedRanges(state).between(from, Math.min(state.doc.length, to + 1), (a, b) => {
    if (a > to || b <= from) return;
    const members = semanticFoldMembers(state, { from: a, to: b }, projection);
    if (!members) { valid = false; return; }
    surfaces.push({ first: members[0]!, last: members[members.length - 1]! });
  });
  if (!valid) return null;
  // Nested collapses have no independently visible hit surface.
  const outer: SemanticSurface[] = [];
  for (const surface of surfaces.sort((a, b) => a.first.from - b.first.from || b.last.to - a.last.to)) {
    const previous = outer[outer.length - 1];
    if (previous && surface.first.from < previous.last.to) {
      if (surface.last.to > previous.last.to) return null;
      continue;
    }
    outer.push(surface);
  }
  return outer;
}

export function semanticSurfaceBounds(view: EditorView, surface: SemanticSurface): { top: number; bottom: number } {
  if (surface.first === surface.last) return semanticBlockBounds(view, surface.first);
  return { top: semanticBlockBounds(view, surface.first).top,
    bottom: semanticBlockBounds(view, surface.last).bottom };
}

/** Group only already admitted selected members. The parent keeps its
 * existing complete paint; only an actual fold spanning several sibling
 * members coalesces their measured surfaces. No selection expansion. */
export function semanticPaintSurfaces(state: EditorState,
  projection: SelectionProjection = 'root', wholeFolds = false): readonly SemanticSurface[] {
  const selected = selectedSemanticBlocks(state, state.selection, projection, wholeFolds);
  if (!selected) return [];
  if (!wholeFolds) return selected.map(unit => ({ first: unit, last: unit }));
  const result: SemanticSurface[] = [];
  for (const range of state.selection.ranges) {
    const folds = foldSurfaces(state, range.from, range.to, projection);
    if (!folds) return [];
    const members = selected.filter(unit => range.from <= unit.from && unit.to <= range.to);
    for (let i = 0; i < members.length; i++) {
      const unit = members[i]!;
      const fold = folds.find(surface => surface.first === unit && surface.last.to > unit.to);
      if (!fold) { result.push({ first: unit, last: unit }); continue; }
      const end = members.indexOf(fold.last, i);
      if (end < i) return [];
      result.push(fold);
      i = end;
    }
  }
  return result;
}

/** Resolve measured hit surfaces separately from complete selection paint.
 * A parent owns only the physical lines not independently owned by a
 * descendant. Hitting any such line selects its entire subtree; hitting
 * only a descendant must not also hit the parent. Source ownership stays
 * with the existing mounted grammar projection, not a geometry tree.
 * The live root projection is retained until all hierarchy consumers
 * migrate. In that projection preserve the established full-block hit.
 */
export function semanticHitTargets(view: EditorView, low: number, high: number,
  projection: SelectionProjection = 'root', wholeFolds = false): readonly SemanticBlockRange[] | null {
  const state = view.state;
  const first = view.lineBlockAtHeight(low), last = view.lineBlockAtHeight(high);
  const intersects = (unit: SemanticBlockRange) => {
    const bounds = semanticBlockBounds(view, unit);
    return high >= bounds.top && low < bounds.bottom && bounds.bottom > bounds.top;
  };
  // Preserve the established hot path until the whole-fold migration is live.
  if (projection === 'root' && !wholeFolds) {
    const blocks = logicalSemanticBlocks(state);
    if (!blocks?.length) return null;
    return blocks.filter(unit => unit.to >= first.from && unit.from <= last.to && intersects(unit));
  }
  const folds = wholeFolds ? foldSurfaces(state, first.from, last.to, projection) : [];
  if (!folds) return null;
  const hits: SemanticBlockRange[] = [];
  const add = (unit: SemanticBlockRange) => {
    // A parent's own trailing line can occur after a child. Preserve
    // physical hit order for the moving edge, not first-occurrence order.
    if (hits[hits.length - 1] !== unit) hits.push(unit);
  };
  const hitsFold = (surface: SemanticSurface) => {
    const bounds = semanticSurfaceBounds(view, surface);
    return high >= bounds.top && low < bounds.bottom && bounds.bottom > bounds.top;
  };
  // A hidden member is not an independent hit, even if CM6 maps its
  // source position onto the same measured placeholder row.
  const concealed = (unit: SemanticBlockRange) => folds.some(surface =>
    surface.first.from <= unit.from && unit.to <= surface.last.to);
  if (projection === 'root') {
    const blocks = logicalSemanticBlocks(state);
    if (!blocks?.length) return null;
    for (const surface of folds) if (hitsFold(surface)) add(surface.first);
    for (const unit of blocks) {
      if (!concealed(unit) && unit.to >= first.from && unit.from <= last.to && intersects(unit)) add(unit);
    }
    return hits.sort((a, b) => a.from - b.from);
  }

  if (!sourceBlockScopes(state)?.length) return null;
  const end = state.doc.lineAt(last.to).number;
  // Bound the walk to the physical lines covered by the measured
  // sweep. Reserved separators have no source target. Use the whole
  // replacement geometry for an atom, native text geometry otherwise.
  for (let n = state.doc.lineAt(first.from).number; n <= end; n++) {
    const line = state.doc.line(n);
    const fold = folds.find(surface => surface.first.from <= line.from && line.from <= surface.last.to);
    if (fold) {
      if (hitsFold(fold)) add(fold.first);
      n = state.doc.lineAt(fold.last.to).number;
      continue;
    }
    const unit = sourceScopeAt(state, line.from)?.range;
    if (!unit) continue;
    const replacement = isReplacementBlockKind(unit.kind);
    const surface = replacement ? unit : { ...unit, from: line.from, to: line.to };
    if (intersects(surface)) add(unit);
    if (replacement) n = state.doc.lineAt(unit.to).number;
  }
  return hits;
}
