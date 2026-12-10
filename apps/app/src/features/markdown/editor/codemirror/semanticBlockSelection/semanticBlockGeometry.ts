import { BlockType, type BlockInfo, type EditorView } from '@codemirror/view';
import { textBlock } from '../fencedCode/fencedCodeBlockGeometry';
import { isReplacementBlockKind, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';

/** A canonical source unit's measured vertical extent, shared by paint
 * and sweep hit testing. A composite line may include zero-width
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
