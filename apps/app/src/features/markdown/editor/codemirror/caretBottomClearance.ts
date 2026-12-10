import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/** Lines of breathing room inside the usable page viewport. */
const BREATHING_LINES = 2.5;
const FALLBACK_VIEWPORT_CLEARANCE = 48;
const FALLBACK_LINE_HEIGHT = 24;
/** CM6's own default for the horizontal axis, kept as is. */
const HORIZONTAL_MARGIN = 5;

function readPx(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Native CM6 uses one symmetric margin: the shared page viewport clearance
 * plus a few lines of breathing room.
 * The line height is the editor's own pixel-valued `--lh-md-body`, read from `root`.
 */
export function caretBottomClearance(root: HTMLElement): number {
  const style = getComputedStyle(root);
  const inset = readPx(style.getPropertyValue('--scroll-viewport-clearance'), FALLBACK_VIEWPORT_CLEARANCE);
  const lineHeight = readPx(style.getPropertyValue('--lh-md-body'), FALLBACK_LINE_HEIGHT);
  return inset + BREATHING_LINES * lineHeight;
}

/**
 * Keeps the caret inside the usable page viewport while typing. CM6's native scroll-into-view already scrolls
 * the page's scroller (it walks up from the overflow-visible `.cm-scroller`) but stops 5px from the edge,
 * under the fade, so this raises that distance with `cursorScrollMargin`.
 *
 * Not `scrollMargins`: CM6's tooltip placement treats that region as covered and parks any tooltip whose
 * caret falls inside it off-screen (y ≈ -10000), which hid every autocomplete popup (`[[`, `@`, `#`, `![[`)
 * typed within that distance of the end of the note. `cursorScrollMargin` only affects scrolling. The cost is
 * that it applies to both edges, and CM6 caps it at the editor's own height.
 *
 * Read once when the editor is built. Main page editor only: embeds and reference previews do not install it.
 * Active table cells consume the root's margin through caretReveal, without the child-height cap.
 */
export function caretBottomClearanceExtension(root: HTMLElement = document.documentElement): Extension {
  return EditorView.cursorScrollMargin.of({ x: HORIZONTAL_MARGIN, y: caretBottomClearance(root) });
}
