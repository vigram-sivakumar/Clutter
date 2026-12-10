import { BlockType, type BlockInfo, type EditorView } from '@codemirror/view';

/**
 * `view.lineBlockAt(pos)` can return a *composite* block, not a single
 * physical line's own bounds — confirmed live, not assumed: a leading
 * block-level widget (e.g. `blockSeparatorDecoration.ts`'s own separator)
 * sitting immediately before a line gets merged by CM6's own height-map
 * into one combined `BlockInfo` whose `.top` is the *widget's* top, not
 * the line's. `BlockInfo.type` being an array of sub-blocks in exactly
 * this case is documented public API ("When querying lines, this may be
 * an array of all the blocks that make up the line") — resolving to the
 * `Text` sub-block's own bounds is the sanctioned way to get the real
 * line geometry, not a workaround.
 */
export function textBlock(block: BlockInfo): BlockInfo {
  if (!Array.isArray(block.type)) {
    return block;
  }
  return block.type.find((sub) => sub.type === BlockType.Text) ?? block;
}

/**
 * The document-relative screen-coordinate origin — confirmed against the
 * installed source's own private `getBase(view)` helper (used internally
 * by `RectangleMarker.forRange`, not exported): the `scrollDOM`'s own
 * screen rect, adjusted for its current scroll offset. Reimplemented here
 * rather than assumed, since it's the one piece of geometry math both of
 * this module's consumers need to convert a raw `event.clientX`/`clientY`
 * (viewport-relative, changes with scroll) into the same document-relative
 * space `view.lineBlockAt(...).top`/`RectangleMarker` already use (which
 * does not change with scroll) — comparing the two coordinate spaces
 * directly, without this conversion, is a real bug this module's own
 * hover consumer hit live (screen Y compared against document-relative
 * bounds, silently always failing whenever the page was scrolled at all
 * from its initial position).
 */
export function docRelativeBase(view: EditorView): { left: number; top: number } {
  const rect = view.scrollDOM.getBoundingClientRect();
  return {
    left: rect.left - view.scrollDOM.scrollLeft,
    top: rect.top - view.scrollDOM.scrollTop,
  };
}
