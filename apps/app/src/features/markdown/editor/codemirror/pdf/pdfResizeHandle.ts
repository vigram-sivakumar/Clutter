import type { EditorView } from '@codemirror/view';

import { computePdfPresentationUpdate, getPdfPresentation } from '../media-presentation/mediaPresentationUpdate';
import { clampMediaWidth, measureBox } from '../media-presentation/mediaLayoutStyle';
import { commitMediaPresentation } from '../media-presentation/mediaPresentationCommit';
import { attachMediaResizeGesture } from '../media-presentation/mediaResizeGesture';

/**
 * Custom pointer-driven resize for the inline PDF embed
 * (`PdfEmbedWidget.ts`) — the PDF counterpart to `image/imageResizeHandle.ts`,
 * following the same architecture (pointerdown → pointermove mutates the
 * live DOM only → pointerup commits exactly one CM6 transaction) but a
 * deliberately separate, PDF-specific module: a PDF embed has no
 * Fill/Fit mode, no persisted `height` field at all
 * (`mediaPresentationModel.ts`'s `PdfPresentation` — width + alignment
 * only), and a materially different rendering pipeline (PDF.js canvas +
 * text-layer, fit-scaled from the page's own natural aspect ratio) — see
 * this module's own "why no live re-render" account below. Reuses
 * `clampMediaWidth`/`measureBox` from the shared `mediaLayoutStyle.ts`
 * both widgets already depend on (the same clamp `applyMediaWidth`
 * itself uses), never anything from `image/imageResizeHandle.ts` — the
 * shared gesture layer owns pointer capture, revision checks, cancellation
 * and commit admission. The two preview/layout implementations remain distinct.
 *
 * **Width-only, always — there is no height to independently resize.**
 * `PdfEmbedWidget.ts`'s own `renderCurrentPage` always derives the
 * rendered page's height from `computeFitScale(availableWidth,
 * baseWidth)` — the page's own natural aspect ratio scaled to whatever
 * width is available — so aspect ratio is preserved structurally: this
 * module never persists a height value; it derives temporary page height only for preview.
 *
 * **Why the live drag never triggers a real PDF.js re-render (no
 * "PDF.js re-rendering during pointermove").** `PdfEmbedWidget.ts`
 * already runs a `ResizeObserver` on its `pageHost` element specifically
 * to re-render the current page whenever the *editor column* resizes —
 * and `pageHost`'s own measured width tracks `container`'s width via
 * ordinary block-flow layout (no explicit `width: 100%` needed), so
 * mutating `container.style.width` on every `pointermove` would already
 * re-trigger that same observer on every single tick, reproducing
 * exactly the flicker/overlapping-render problem an earlier interactive
 * PDF/image resize implementation was removed for (`4711c187`). This
 * module never creates or drives its own `ResizeObserver` — it instead
 * calls `hooks.onResizeStart()`/`hooks.onResizeEnd()` so
 * `PdfEmbedWidget.ts`'s own `renderWorking` can pause that *existing*
 * observer's callback for exactly the drag's duration and force exactly
 * one settle-render at the final width once the drag ends — "after the
 * final [width] the normal PDF rendering/layout system... settle[s] to
 * the new width," never mid-drag.
 *
 * **Live visual responsiveness during the drag, without any PDF.js
 * involvement — including the *container's own height*.** Unlike an
 * `<img>` (`width: 100%; height: auto`), nothing in the rendered page's
 * chain has real *layout* dimensions tied to the container's width:
 * `pdfPageRenderer.ts` sets the canvas's CSS box in absolute pixels
 * matching the *last real render's* fit scale, and `.pdf-viewer__page`
 * (`pageWrap`) is `width: fit-content` with no height rule of its own —
 * it just shrink-wraps to whatever fixed size the canvas happens to be.
 * `.cm-pdf-embed-page` (`pageHost`) has no explicit height either, so its
 * own rendered height (and therefore the outer `.cm-pdf-embed-container`'s
 * own overall height) is *entirely* derived from `pageWrap`'s real layout
 * box. **`transform`/`scale()` cannot fix this — it is a permanently
 * ruled-out approach, not a fallback**: `transform` is paint-only and
 * never participates in layout, so it can only ever change what's
 * *drawn*, never `pageWrap`'s actual box — which is exactly the value
 * `pageHost`'s and `container`'s own auto-heights read. Applying it would
 * leave the container's height completely frozen while its width
 * visibly changes, the opposite of the goal.
 *
 * The one mechanism used instead gives `pageWrap` a genuine **layout**
 * width/height for the drag's duration, computed to preserve the page's
 * own aspect ratio (read straight off the canvas's own intrinsic
 * pixel-buffer dimensions, `canvas.width`/`canvas.height` — always
 * correct regardless of any CSS override, no separate bookkeeping
 * needed), and makes the canvas's existing raster stretch to fill that
 * box via ordinary percentage CSS sizing (`width: 100%; height: 100%`)
 * — the same "browser stretches existing raster content" behavior an
 * `<img>` gets for free, applied explicitly here. Setting `pageWrap`'s
 * own inline `width`/`height` overrides its `width: fit-content` default
 * (which has no competing height rule to fight) with a real box; that
 * real height propagates up through `pageHost`'s auto-height to
 * `container`'s own auto-height — genuine reflow, not merely a repaint.
 * `.textLayer` needs no attention: it's `position: absolute; inset: 0`
 * inside `pageWrap`, so its own outer box already tracks `pageWrap`'s new
 * size for free, and its transparent text spans being momentarily stale
 * (still positioned for the old scale) is invisible — nothing
 * user-visible reads their exact position during a drag.
 *
 * Read via the live `hooks.getPageWrap()` hook, never a captured
 * reference — `renderCurrentPage()` replaces `pageWrap` (and its canvas)
 * with brand-new elements on every real render, so a stale reference
 * would silently stop working the moment one occurs. On drag-end, no
 * explicit cleanup of inline preview overrides is needed on successful commit for the same reason:
 * `renderCurrentPage()` (called from `onResizeEnd`) always mounts a
 * wholesale *new* `pageWrap`/canvas and replaces `pageHost`'s children
 * with them, discarding every inline style the drag applied along with
 * the old elements — the temporary preview is replaced by construction,
 * not by resetting styles. Cancellation additionally restores the original inline styles synchronously.
 */
export type PdfResizeSide = 'left' | 'right';

export interface PdfResizeHooks {
  /** Called once, synchronously, at the start of a drag (before the first `pointermove`) — lets the widget suppress its own width-driven re-render for the drag's duration. */
  onResizeStart(): void;
  /** Called once when a gesture finishes, after accepted width or rollback has been applied. Resumes the normal PDF rendering owner; never called without a started gesture. */
  onResizeEnd(): void;
  /**
   * Returns the *currently mounted* `.pdf-viewer__page` element, or
   * `null` if none exists yet (still loading, or broken) — read fresh on
   * every `pointermove`, never captured once, since a real re-render
   * (e.g. a page-nav click mid-drag, however unlikely) replaces this
   * element wholesale.
   */
  getPageWrap(): HTMLElement | null;
}

/**
 * Wires one bottom-corner resize handle to drag-resize `container`'s
 * width only. `side` only affects the pointer math — dragging the left
 * corner further left grows the width, mirroring the right corner's
 * further-right convention, exactly like `image/imageResizeHandle.ts`'s
 * own left/right handling (see that module's doc comment for why this is
 * "different pointer math," never a different visual handle). Styled via
 * the generic `.cm-media-resize-handle--corner-left`/`--corner-right`
 * primitive (`MarkdownEditor.css`) — the same shared handle class Image's
 * own corner handles use; this module owns only the pointer-drag
 * mechanics, never the handle's CSS.
 */
export function attachPdfResizeHandle(
  handle: HTMLElement,
  container: HTMLElement,
  side: PdfResizeSide,
  view: EditorView,
  getTo: () => number,
  hooks: PdfResizeHooks
): void {
  const cursorClass = side === 'right' ? 'cm-pdf-resizing-nwse' : 'cm-pdf-resizing-nesw';
  attachMediaResizeGesture(handle, container, view, getTo, cursorClass, event => {
    const widthStyle = container.style.width;
    const defaultWidth = container.hasAttribute('data-media-width-default');
    const startWidth = measureBox(container).width;
    const pageWrapWidth = hooks.getPageWrap()?.getBoundingClientRect().width ?? 0;
    // Each live wrapper/canvas touched gets its own original styles.
    // Restore synchronously on cancellation, even if PDF.js has not yet
    // mounted the replacement page or the widget is being destroyed.
    const sizes = new Map<HTMLElement, { width: string; height: string }>();
    const remember = (el: HTMLElement) => {
      if (!sizes.has(el)) sizes.set(el, { width: el.style.width, height: el.style.height });
    };
    hooks.onResizeStart();
    return {
      move(next) {
        const deltaX = next.clientX - event.clientX;
        const width = clampMediaWidth(view, startWidth + (side === 'left' ? -deltaX : deltaX));
        container.removeAttribute('data-media-width-default');
        container.style.width = `${width}px`;
        const pageWrap = hooks.getPageWrap();
        const canvas = pageWrap?.querySelector<HTMLCanvasElement>('canvas');
        if (!pageWrap || !canvas || startWidth <= 0 || pageWrapWidth <= 0 || canvas.width <= 0 || canvas.height <= 0) return;
        remember(pageWrap); remember(canvas);
        const newWidth = pageWrapWidth * width / startWidth;
        pageWrap.style.width = `${newWidth}px`;
        pageWrap.style.height = `${newWidth / (canvas.width / canvas.height)}px`;
        canvas.style.width = '100%';
        canvas.style.height = '100%';
      },
      rollback() {
        container.style.width = widthStyle;
        container.toggleAttribute('data-media-width-default', defaultWidth);
        for (const [el, size] of sizes) {
          el.style.width = size.width;
          el.style.height = size.height;
        }
      },
      commit(source) {
        const width = measureBox(container).width;
        if (source.kind !== 'Embed' || !Number.isFinite(width) || width <= 0) return false;
        const next = { ...getPdfPresentation(view.state, source.to), width: Math.max(1, Math.round(width)) };
        return commitMediaPresentation(view, source, computePdfPresentationUpdate(view.state, source.to, next));
      },
      finish: hooks.onResizeEnd,
    };
  });
}
