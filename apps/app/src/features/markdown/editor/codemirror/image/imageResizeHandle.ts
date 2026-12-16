import type { EditorView } from '@codemirror/view';

import { computeImagePresentationUpdate, getImagePresentation } from '../media-presentation/mediaPresentationUpdate';
import {
  cancelPendingDimensionTransitions,
  clampMediaWidth,
  measureBox,
} from '../media-presentation/mediaLayoutStyle';
import { commitMediaPresentation } from '../media-presentation/mediaPresentationCommit';
import { attachMediaResizeGesture } from '../media-presentation/mediaResizeGesture';

/**
 * Custom pointer-driven resize, replacing the browser's native CSS
 * `resize: both`/`resize: horizontal` (previously on `.cm-image-container
 * --fill`/`--fit`, MarkdownEditor.css) — the native mechanism exposes no
 * "resize finished" event, only continuous `ResizeObserver` firings
 * during the drag, which is why an earlier interactive-resize
 * implementation (removed, see `4711c187`) fought `ResizeObserver`,
 * flickered, and produced overlapping resize sessions. This
 * implementation deliberately never uses `ResizeObserver`,
 * `requestAnimationFrame`, timers, or CSS transitions to drive the drag —
 * `pointermove` mutates the container's own inline `width`/`height`
 * directly (a plain, synchronous DOM write, no CM6 involvement at all),
 * and exactly one CM6 transaction commits the result on `pointerup`,
 * reusing the existing presentation-write path
 * (`mediaPresentationUpdate.ts`'s `computeImagePresentationUpdate`) — the
 * same one `MarkdownEditor.tsx`'s `handleSelectImageDisplayMode` already
 * uses for a Fill/Fit mode change.
 *
 * **Both bottom corners exist in both modes, with the same corner-shaped
 * cursor in both (2026-09 UX correction)** — `ImageWidget.ts` always
 * attaches one handle per `ImageResizeSide` ('left'/'right'), for both
 * Fill and Fit alike, and the cursor is always `nwse-resize`/
 * `nesw-resize` by corner — **never `ew-resize`**, even under Fit, where
 * the drag only ever changes width: the handle is visually a corner in
 * both modes, so its cursor stays a corner cursor regardless of which
 * fields the drag actually persists. What a drag actually *changes*
 * (width-only vs. width+height) is decided here, live, at `pointerdown`
 * time — by reading the container's own current `--fill`/`--fit` class,
 * the same authoritative signal
 * `ImageWidget.ts`'s `updateDOM` already keeps in sync — rather than a
 * fixed value baked in when the handle was attached.
 *
 * **No `setImageUiState` effect is dispatched here, unlike
 * `handleSelectImageDisplayMode`.** That call site also *changes* a
 * `ui.displayMode` field, which requires writing a new `imageUiState`
 * RangeSet entry with correctly-remapped post-change coordinates (its own
 * doc comment covers a real crash that shape of bug once caused). A
 * resize changes no `ui` field at all — `imageUiStateField.update`
 * already remaps every existing entry's `[from, to)` span across any
 * transaction's `changes` via `RangeSet.map` (an edit strictly inside an
 * entry's tracked span grows/shrinks it automatically, same file's own
 * doc comment) — so an ordinary `changes`-only transaction already keeps
 * an existing entry (if any) correctly positioned with no explicit effect
 * needed.
 *
 * The live source is captured by the shared gesture at drag-start and revalidated at commit time
 * rather than captured once — the node's own `to` can have shifted since
 * this handle was attached (an alignment/mode change via the options
 * menu, an unrelated edit above it) exactly the same reason
 * `ImageWidget.ts`'s own `makeEditButton`/size button read a live
 * `container.dataset.nodeTo` instead of a stale closed-over field.
 */
export type ImageResizeSide = 'left' | 'right';

const MIN_HEIGHT_PX = 40;

/**
 * Wires one bottom-corner resize handle element to drag-resize
 * `container`. `side` only affects the pointer math (dragging the left
 * corner further left grows the width, mirroring the right corner's
 * further-right convention — see the class doc comment above for why
 * this is deliberately just a delta-sign flip, not anchor-preserving
 * repositioning) — the current Fill/Fit mode (read live, not passed in)
 * decides whether height participates in live layout. Both modes persist
 * the measured height; Fit still derives its displayed height from aspect ratio.
 */
export function attachImageResizeHandle(
  handle: HTMLElement,
  container: HTMLElement,
  side: ImageResizeSide,
  view: EditorView,
  getTo: () => number
): void {
  const cursorClass = side === 'right' ? 'cm-image-resizing-nwse' : 'cm-image-resizing-nesw';
  attachMediaResizeGesture(handle, container, view, getTo, cursorClass, event => {
    cancelPendingDimensionTransitions(container);
    const resizesHeight = container.classList.contains('cm-image-container--fill');
    const widthStyle = container.style.width, heightStyle = container.style.height;
    const defaultWidth = container.hasAttribute('data-media-width-default');
    const startBox = measureBox(container);
    const visualWidth = container.querySelector('.cm-image-button')?.getBoundingClientRect().width;
    const startWidth = defaultWidth && visualWidth ? visualWidth : startBox.width;
    return {
      move(next) {
        const deltaX = next.clientX - event.clientX;
        const width = clampMediaWidth(view, startWidth + (side === 'left' ? -deltaX : deltaX));
        container.removeAttribute('data-media-width-default');
        container.style.width = `${width}px`;
        if (resizesHeight) container.style.height = `${Math.max(MIN_HEIGHT_PX, startBox.height + next.clientY - event.clientY)}px`;
      },
      rollback() {
        // Widget updates cancel before applying new authoritative layout.
        container.style.width = widthStyle;
        container.style.height = heightStyle;
        container.toggleAttribute('data-media-width-default', defaultWidth);
      },
      commit(source) {
        const box = measureBox(container);
        if (!Number.isFinite(box.width) || !Number.isFinite(box.height) || box.width <= 0 || box.height <= 0) return false;
        const next = { ...getImagePresentation(view.state, source.to),
          width: Math.max(1, Math.round(box.width)), height: Math.max(1, Math.round(box.height)) };
        return commitMediaPresentation(view, source, computeImagePresentationUpdate(view.state, source.to, next));
      },
    };
  });
}
