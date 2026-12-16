import type { CellAddress } from './tableCellTransaction';
import type { TableHandleMenuSelection } from '../integration/tableHandleMenuSync';

export interface TableShape { readonly rows: number; readonly cols: number }
export type TableInteraction =
  | { readonly kind: 'none' }
  | { readonly kind: 'editing'; readonly cell: CellAddress }
  | { readonly kind: 'cell'; readonly cell: CellAddress }
  | { readonly kind: 'range'; readonly anchor: CellAddress; readonly head: CellAddress }
  | { readonly kind: 'row' | 'column'; readonly cell: CellAddress; readonly anchorIndex?: number }
  | { readonly kind: 'table'; readonly cell: CellAddress };

export const noInteraction: TableInteraction = { kind: 'none' };
export type Direction = 'left' | 'right' | 'up' | 'down';

export function isValidCell(cell: CellAddress, shape: TableShape): boolean {
  return Number.isInteger(cell.row) && Number.isInteger(cell.col) &&
    cell.row >= 0 && cell.row < shape.rows && cell.col >= 0 && cell.col < shape.cols;
}
export function focusCell(state: TableInteraction): CellAddress | null {
  return state.kind === 'none' ? null : state.kind === 'range' ? state.head : state.cell;
}
/** Axis intent lives in the existing interaction, not in the projected handle.
 * cell is the moving/focus endpoint; anchorIndex is the fixed opposite axis.
 * The omitted anchor is the existing single-axis selection representation. */
export function axisBounds(state: TableInteraction, shape: TableShape): { start: number; end: number } | null {
  if (state.kind !== 'row' && state.kind !== 'column') return null;
  if (!isValidCell(state.cell, shape)) return null;
  const head = state.kind === 'row' ? state.cell.row : state.cell.col;
  const anchor = state.anchorIndex ?? head;
  const size = state.kind === 'row' ? shape.rows : shape.cols;
  if (!Number.isInteger(anchor) || anchor < 0 || anchor >= size) return null;
  return { start: Math.min(anchor, head), end: Math.max(anchor, head) };
}

/** Clamp the moving endpoint to the real axis; never produce an empty range.
 * A dot can shrink to its opposite edge and extend beyond it on reversal. */
export function axisInteraction(axis: 'row' | 'column', anchor: number, head: number, shape: TableShape): TableInteraction {
  const size = axis === 'row' ? shape.rows : shape.cols;
  if (shape.rows < 1 || shape.cols < 1 || !Number.isInteger(anchor) || anchor < 0 || anchor >= size ||
      !Number.isInteger(head)) return noInteraction;
  const index = Math.max(0, Math.min(size - 1, head));
  const cell = axis === 'row' ? { row: index, col: 0 } : { row: 0, col: index };
  return index === anchor ? { kind: axis, cell } : { kind: axis, cell, anchorIndex: anchor };
}

export function clampInteraction(state: TableInteraction, shape: TableShape): TableInteraction {
  if (state.kind === 'none') return state;
  if (!isValidCell(focusCell(state)!, shape)) return noInteraction;
  if (state.kind === 'range' && !isValidCell(state.anchor, shape)) return noInteraction;
  if ((state.kind === 'row' || state.kind === 'column') && !axisBounds(state, shape)) return noInteraction;
  return state;
}
export function selectionBounds(state: TableInteraction, shape: TableShape) {
  const focus = focusCell(state);
  if (!focus || state.kind === 'editing' || !isValidCell(focus, shape)) return null;
  if (state.kind === 'table') return { top: 0, bottom: shape.rows - 1, left: 0, right: shape.cols - 1 };
  if (state.kind === 'row' || state.kind === 'column') {
    const axis = axisBounds(state, shape);
    if (!axis) return null;
    return state.kind === 'row'
      ? { top: axis.start, bottom: axis.end, left: 0, right: shape.cols - 1 }
      : { top: 0, bottom: shape.rows - 1, left: axis.start, right: axis.end };
  }
  const anchor = state.kind === 'range' ? state.anchor : focus;
  if (!isValidCell(anchor, shape)) return null;
  return { top: Math.min(anchor.row, focus.row), bottom: Math.max(anchor.row, focus.row),
    left: Math.min(anchor.col, focus.col), right: Math.max(anchor.col, focus.col) };
}
export function isSelected(state: TableInteraction, cell: CellAddress, shape: TableShape): boolean {
  const bounds = selectionBounds(state, shape);
  return !!bounds && cell.row >= bounds.top && cell.row <= bounds.bottom &&
    cell.col >= bounds.left && cell.col <= bounds.right;
}

/** Resolve the row-major destination without mounting an editor.
 * No destination at the outer boundary. The controller owns activation
 * and caret placement, and decides whether the gesture stays or exits.
 */
export function tabInteraction(state: TableInteraction, shape: TableShape, backwards: boolean): TableInteraction {
  const cell = focusCell(state);
  if (!cell || !isValidCell(cell, shape)) return noInteraction;
  const index = cell.row * shape.cols + cell.col + (backwards ? -1 : 1);
  if (index < 0 || index >= shape.rows * shape.cols) return noInteraction;
  return { kind: 'cell', cell: { row: Math.floor(index / shape.cols), col: index % shape.cols } };
}

/** Arrows remain inside the table. Shift retains the original range anchor. */
export function arrowInteraction(state: TableInteraction, shape: TableShape, direction: Direction, extend: boolean): TableInteraction {
  const cell = focusCell(state);
  if (!cell || !isValidCell(cell, shape)) return noInteraction;
  const delta = direction === 'left' ? [0, -1] : direction === 'right' ? [0, 1] : direction === 'up' ? [-1, 0] : [1, 0];
  const next = { row: cell.row + delta[0]!, col: cell.col + delta[1]! };
  const head = isValidCell(next, shape) ? next : cell;
  if (!extend) return { kind: 'cell', cell: head };
  const anchor = state.kind === 'range' ? state.anchor : cell;
  // Unlike a live pointer gesture, each keypress is a completed selection
  // operation. Returning to the anchor restores ordinary cell semantics.
  return anchor.row === head.row && anchor.col === head.col
    ? { kind: 'cell', cell: head }
    : { kind: 'range', anchor, head };
}
export function extendInteraction(state: TableInteraction, shape: TableShape, head: CellAddress): TableInteraction {
  if (!isValidCell(head, shape)) return noInteraction;
  const anchor = state.kind === 'range' ? state.anchor : focusCell(state);
  return anchor && isValidCell(anchor, shape) ? { kind: 'range', anchor, head } : { kind: 'cell', cell: head };
}

/** Logical menu identity is a normalized contiguous span, not a DOM address. */
export function axisSelectionSpan(selection: TableHandleMenuSelection) {
  const start = selection.kind === 'row' ? selection.rowIndex : selection.columnIndex;
  const end = selection.rangeEnd ?? start;
  return { start, end, count: end - start + 1 };
}

/** A bottom-right grip always keeps the geometric top-left fixed, even
 * when the original text/cell sweep ran in reverse or diagonally. The
 * moving endpoint cannot cross that corner. Keep the range intent alive
 * at one cell so the same pointer gesture can expand again. */
export function resizeRangeInteraction(state: TableInteraction, shape: TableShape, anchor: CellAddress, head: CellAddress): TableInteraction {
  if (state.kind !== 'range' || !isValidCell(anchor, shape) || !isValidCell(head, shape)) return noInteraction;
  const bounds = selectionBounds(state, shape);
  if (!bounds || bounds.top !== anchor.row || bounds.left !== anchor.col) return noInteraction;
  return { kind: 'range', anchor, head: { row: Math.max(anchor.row, head.row), col: Math.max(anchor.col, head.col) } };
}
