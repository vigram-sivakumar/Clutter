import { RectangleMarker, type EditorView } from '@codemirror/view';
import { docRelativeBase } from '../fencedCode/fencedCodeBlockGeometry';

export interface SurfaceBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Merge adjacent paint rectangles before extending them. A null boundary
 * means an unrelated line/object, not a gap to bridge. Layout is untouched. */
export function mergeRevealSurfaceBounds(
  bounds: readonly (SurfaceBounds | null)[],
  verticalExtension: number,
): SurfaceBounds[] {
  const result: SurfaceBounds[] = [];
  let currentIndex = -1;
  for (const next of bounds) {
    if (!next) {
      currentIndex = -1;
      continue;
    }
    const current = result[currentIndex];
    if (current && current.left === next.left && current.right === next.right &&
        next.top <= current.bottom + verticalExtension * 2 && next.top >= current.top) {
      result[currentIndex] = { ...current, bottom: Math.max(current.bottom, next.bottom) };
    } else {
      result.push(next);
      currentIndex = result.length - 1;
    }
  }
  return result;
}

/** Called only in the CM6 layer measurement phase. Measure actual rendered
 * direct line children so wrapped lines are included, folded/virtual lines
 * are not fabricated, and nested editors never contribute rectangles.
 * Media/card/table owners retain their existing highlight path. */
export function revealSurfaceMarkers(view: EditorView): RectangleMarker[] {
  if (view.dom.getAttribute('data-reveal-highlight') === 'none') return [];
  const base = docRelativeBase(view);
  const bounds: (SurfaceBounds | null)[] = [];
  const extension = Number.parseFloat(getComputedStyle(view.dom).getPropertyValue('--space-2'));
  for (const child of view.contentDOM.children) {
    if (child.classList.contains('cm-block-separator')) continue;
    if (!child.classList.contains('cm-line') ||
        !child.classList.contains('cm-reveal-line') ||
        child.querySelector(':scope > .cm-media-block, :scope > .cm-table-wrapper')) {
      bounds.push(null);
      continue;
    }
    const rect = child.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      bounds.push(null);
      continue;
    }
    bounds.push({
      left: rect.left - base.left,
      right: rect.right - base.left,
      top: rect.top - base.top,
      bottom: rect.bottom - base.top,
    });
  }
  return mergeRevealSurfaceBounds(bounds, Number.isFinite(extension) ? extension : 2).map(
    (rect) => new RectangleMarker('cm-reveal-bg', rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top)
  );
}
