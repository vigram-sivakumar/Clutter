import { EditorSelection, type Line, type SelectionRange } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

export type CaretDirection = 'left' | 'right' | 'up' | 'down';
export interface CaretHandoff {
  readonly direction: CaretDirection;
  /** CM6's own visual goal, relative to the editable content origin. */
  readonly goalColumn?: number;
}

export function isVerticalArrow(direction: CaretDirection): boolean {
  return direction === 'up' || direction === 'down';
}

/** Capture before the old view is destroyed. Reuse the native goal column
 * when present so short/empty destinations do not erase a longer goal. */
export function captureCaretHandoff(view: EditorView, direction: CaretDirection): CaretHandoff {
  if (!isVerticalArrow(direction)) return { direction };
  const cursor = view.state.selection.main;
  if (cursor.goalColumn !== undefined) return { direction, goalColumn: cursor.goalColumn };
  const content = view.contentDOM.getBoundingClientRect();
  if (content.width <= 0) return { direction };
  const coords = view.coordsAtPos(cursor.head, cursor.assoc || (direction === 'down' ? 1 : -1));
  const goal = coords ? Math.max(0, coords.left - content.left) : undefined;
  return { direction, goalColumn: goal !== undefined && Number.isFinite(goal) ? goal : undefined };
}

/** True only on the outer visual line of the requested physical line.
 * Physical-line checks are owned by the caller; CM6 owns soft-wrap geometry.
 * Unmeasured environments retain the existing physical boundary behaviour. */
export function atVisualLineEdge(view: EditorView, direction: CaretDirection, line: Line): boolean {
  if (!isVerticalArrow(direction) || !view.lineWrapping || view.contentDOM.getBoundingClientRect().width <= 0) return true;
  const forward = direction === 'down';
  const cursor = view.state.selection.main;
  const edge = forward ? line.to : line.from;
  // At a physical boundary use the side belonging to this line, not a
  // preceding/following widget or separator. Within a soft wrap retain
  // CM6's actual caret association.
  const side = cursor.head === line.from ? 1 : cursor.head === line.to ? -1 : cursor.assoc || (forward ? 1 : -1);
  const current = view.coordsAtPos(cursor.head, side);
  const outer = view.coordsAtPos(edge, forward ? -1 : 1);
  // Compare visual rows, not the result of a horizontal Home/End hit
  // test. Decorated text (e.g. a revealed heading prefix) may resolve
  // that hit to another source position even on the same visual row.
  if (current && outer && current.bottom > current.top && outer.bottom > outer.top &&
      [current.top, current.bottom, outer.top, outer.bottom].every(Number.isFinite)) {
    const currentMid = (current.top + current.bottom) / 2;
    const outerMid = (outer.top + outer.bottom) / 2;
    return currentMid > outer.top && currentMid < outer.bottom &&
      outerMid > current.top && outerMid < current.bottom;
  }
  // Preserve the native boundary fallback when layout is unavailable.
  return view.moveToLineBoundary(cursor, forward, true).head === edge;
}

/** Resolve the transferred goal on the first/last visual line of the
 * destination physical line using CM6 hit testing. Do not estimate text
 * widths, carry source character counts or create another caret owner.
 * A bounded fallback is used only if the view has no usable geometry. */
export function landCaretHandoff(view: EditorView, line: Line, handoff: CaretHandoff,
  fallback: number): SelectionRange {
  const { direction, goalColumn } = handoff;
  if (direction === 'left' || direction === 'right') {
    return EditorSelection.cursor(direction === 'left' ? line.to : line.from);
  }
  const boundedFallback = Math.max(line.from, Math.min(line.to, fallback));
  const content = view.contentDOM.getBoundingClientRect();
  if (goalColumn === undefined || content.width <= 0) return EditorSelection.cursor(boundedFallback, 0, undefined, goalColumn);
  const forward = direction === 'down';
  const edge = forward ? line.from : line.to;
  const coords = view.coordsAtPos(edge, forward ? 1 : -1);
  let y: number;
  if (coords && coords.bottom > coords.top) {
    y = (coords.top + coords.bottom) / 2;
  } else {
    const block = view.lineBlockAt(edge);
    const height = Math.min(view.defaultLineHeight, block.height);
    if (!(height > 0)) return EditorSelection.cursor(boundedFallback, 0, undefined, goalColumn);
    y = view.documentTop + (forward ? block.top + height / 2 : block.bottom - height / 2);
  }
  const hit = view.posAndSideAtCoords({ x: content.left + goalColumn, y }, false);
  if (!hit || hit.pos < line.from || hit.pos > line.to) {
    return EditorSelection.cursor(boundedFallback, 0, undefined, goalColumn);
  }
  return EditorSelection.cursor(hit.pos, hit.assoc, undefined, goalColumn);
}
