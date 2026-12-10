import type { EditorView } from '@codemirror/view';
import { textBlock } from '../editorGeometry';

export { textBlock, docRelativeBase } from '../editorGeometry';

/**
 * The real, rendered vertical bounds `[top, bottom]` of a `FencedCode`
 * node — exactly `[first owned line's own top, last owned line's own
 * bottom]`, never wider. `node.to` may coincide with the synthetic empty
 * line CM6 adds after a trailing newline (which has no `FencedCode` owner
 * of its own), so `lastRealPos` probes one position back, the same guard
 * `fencedCodeBlockLineDecoration.ts`'s own `--last` computation already
 * established. A folded block's hidden lines contribute zero height to
 * this computation (CM6's heightmap already excludes folded ranges), so
 * a collapsed block's bounds shrink to its one remaining visible line
 * automatically.
 */
export function fencedCodeVisualBounds(
  view: EditorView,
  node: { from: number; to: number }
): { top: number; bottom: number } {
  const lastRealPos = node.to > node.from ? node.to - 1 : node.to;
  const topBlock = textBlock(view.lineBlockAt(node.from));
  const bottomBlock = textBlock(view.lineBlockAt(lastRealPos));
  return { top: topBlock.top, bottom: bottomBlock.bottom };
}
