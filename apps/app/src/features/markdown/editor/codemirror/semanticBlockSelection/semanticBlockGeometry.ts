import { BlockType, type BlockInfo, type EditorView } from '@codemirror/view';
import { textBlock } from '../editorGeometry';
import { isReplacementBlockKind, sourceBlockScopes, sourceScopeAt, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';
import { logicalSemanticBlocks, type SelectionProjection } from './semanticBlockRanges';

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

/** Resolve measured hit surfaces separately from complete selection paint.
 * A parent owns only the physical lines not independently owned by a
 * descendant. Hitting any such line selects its entire subtree; hitting
 * only a descendant must not also hit the parent. Source ownership stays
 * with the existing mounted grammar projection, not a geometry tree.
 * The live root projection is retained until all hierarchy consumers
 * migrate. In that projection preserve the established full-block hit.
 */
export function semanticHitTargets(view: EditorView, low: number, high: number,
  projection: SelectionProjection = 'root'): readonly SemanticBlockRange[] | null {
  const state = view.state;
  const first = view.lineBlockAtHeight(low), last = view.lineBlockAtHeight(high);
  const intersects = (unit: SemanticBlockRange) => {
    const bounds = semanticBlockBounds(view, unit);
    return high >= bounds.top && low < bounds.bottom && bounds.bottom > bounds.top;
  };
  if (projection === 'root') {
    const blocks = logicalSemanticBlocks(state);
    if (!blocks?.length) return null;
    return blocks.filter(unit => unit.to >= first.from && unit.from <= last.to && intersects(unit));
  }

  if (!sourceBlockScopes(state)?.length) return null;
  const hits: SemanticBlockRange[] = [];
  const end = state.doc.lineAt(last.to).number;
  // Bound the walk to the physical lines covered by the measured
  // sweep. Reserved separators have no source target. Use the whole
  // replacement geometry for an atom, native text geometry otherwise.
  for (let n = state.doc.lineAt(first.from).number; n <= end; n++) {
    const line = state.doc.line(n);
    const unit = sourceScopeAt(state, line.from)?.range;
    if (!unit) continue;
    const replacement = isReplacementBlockKind(unit.kind);
    const surface = replacement ? unit : { ...unit, from: line.from, to: line.to };
    if (intersects(surface) && hits[hits.length - 1] !== unit) hits.push(unit);
    if (replacement) n = state.doc.lineAt(unit.to).number;
  }
  return hits;
}
