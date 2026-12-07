import { completionStatus } from '@codemirror/autocomplete';
import { forceParsing } from '@codemirror/language';
import { BlockType, ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { hasOpenOverlay } from '../../../../../components/overlay/hooks/useEscape';
import { tableCellEditor } from '../table-engine/tableCellEditor';
import { edgeScroll, findVerticalScrollAncestor, visibleScrollBounds } from '../selectionDragScroll';
import { textBlock } from '../fencedCode/fencedCodeBlockGeometry';
import { focusEditorAtPoint } from '../editorBottomClick';
import { applySemanticSelection, inSemanticBlockMode, leaveSemanticBlockMode } from './semanticBlockMode';
import { semanticBlockSpan, semanticBlocks, selectionForAtomicSources, toggleSemanticBlock, type SemanticBlockRange } from './semanticBlockRanges';

const ATOMIC = new Set(['Table', 'Embed', 'Image']);
const CONTROLS = 'button, a, input, textarea, select, [role="button"], [data-cell], td, th, .cm-media-control, .cm-pdf-control, .cm-fold-toggle, .cm-table-widget, .cm-media-block';
const DRAG_THRESHOLD = 5;

interface SurfaceHit {
  readonly block: SemanticBlockRange | null;
  readonly clickSelect: boolean;
  readonly clickFocus: boolean;
}

/** The actual root-owned visual extent, excluding separator widgets. */
function blockBounds(view: EditorView, unit: SemanticBlockRange): { top: number; bottom: number } {
  const owned = (line: ReturnType<EditorView['lineBlockAt']>) => {
    if (ATOMIC.has(unit.kind) && Array.isArray(line.type)) {
      return line.type.find(part => part.type !== BlockType.Text && part.from < unit.to && part.to > unit.from) ?? line;
    }
    return textBlock(line);
  };
  return {
    top: owned(view.lineBlockAt(unit.from)).top,
    bottom: owned(view.lineBlockAt(unit.to - 1)).bottom,
  };
}

/** A vertical sweep selects only intersected editor units, not titles,
 * properties, whitespace below the last block or a second editor. The
 * anchor is measured in document coordinates so scrolling cannot move it. */
export function blockSelectionForSweep(view: EditorView, origin: number, current: number) {
  const blocks = semanticBlocks(view.state);
  if (!blocks?.length) return null;
  const low = Math.min(origin, current), high = Math.max(origin, current);
  const firstLine = view.lineBlockAtHeight(low);
  const lastLine = view.lineBlockAtHeight(high);
  const hits = blocks.filter(unit => {
    if (unit.to < firstLine.from || unit.from > lastLine.to) return false;
    const bounds = blockBounds(view, unit);
    return high >= bounds.top && low < bounds.bottom && bounds.bottom > bounds.top;
  });
  if (!hits.length) return null;
  const first = hits[0], last = hits[hits.length - 1];
  return current >= origin
    ? semanticBlockSpan(view.state, first.from, last.from)
    : semanticBlockSpan(view.state, last.from, first.from);
}

/** Check actual painted text on this visual line. Text between words,
 * code indentation, and wrapped text are still native text targets. */
function isUnusedLineArea(view: EditorView, line: HTMLElement, event: MouseEvent): boolean {
  const doc = line.ownerDocument;
  const range = doc.createRange();
  if (typeof range.getClientRects !== 'function') return false;
  const walker = doc.createTreeWalker(line, 4); // NodeFilter.SHOW_TEXT
  let left = Infinity, right = -Infinity;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest('button, [contenteditable="false"], .cm-widgetBuffer')) continue;
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width <= 0 || event.clientY < rect.top || event.clientY > rect.bottom) continue;
      left = Math.min(left, rect.left);
      right = Math.max(right, rect.right);
    }
  }
  if (right !== -Infinity) return event.clientX < left - 2 || event.clientX > right + 2;
  const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
  const caret = pos === null ? null : view.coordsAtPos(pos);
  return caret !== null && (event.clientX > caret.right + 12 || event.clientX < caret.left - 12);
}

/** Only a line that actually owns a concealed standalone media widget
 * may select it on a blank-area click. The widget's live source span
 * must resolve to that exact canonical block, not its enclosing list
 * or paragraph. Explicit source editing remains native. */
function mediaBlockInLine(view: EditorView, line: HTMLElement): SemanticBlockRange | null {
  const media = line.querySelector<HTMLElement>(
    ':scope > .cm-media-block[data-block-range-from][data-block-range-to]');
  if (!media || (media.dataset.embedFrom === undefined &&
      media.dataset.imageSourceRevealed !== 'false') ||
      media.dataset.sourceRevealed === 'true' ||
      media.dataset.imageSourceRevealed === 'true') return null;
  const from = Number(media.dataset.blockRangeFrom), to = Number(media.dataset.blockRangeTo);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from ||
      to > view.state.doc.length) return null;
  const selection = selectionForAtomicSources(view.state, [{ from, to }]);
  if (!selection) return null;
  return semanticBlocks(view.state)?.find(block =>
    (block.kind === 'Embed' || block.kind === 'Image') &&
    block.from === selection.main.from && block.to === selection.main.to) ?? null;
}

/** The editable column of a code line is a caret surface, not an atomic
 * widget. In particular, a short or empty code line must remain
 * editable. Read the actual existing CSS padding rather than treating
 * every pixel beyond the last glyph as a whole-block click target. */
export function isCodeEditingArea(line: HTMLElement, x: number, y: number): boolean {
  if (!line.classList.contains('cm-code-block-line')) return false;
  const header = line.classList.contains('cm-code-block-line--first');
  const footer = line.classList.contains('cm-code-block-line--last');
  if ((header || footer) && !line.classList.contains('cm-code-block-line--editing-fence')) return false;
  const rect = line.getBoundingClientRect();
  const style = line.ownerDocument.defaultView?.getComputedStyle(line);
  const left = rect.left + (parseFloat(style?.paddingLeft ?? '') || 0);
  const right = rect.right - (parseFloat(style?.paddingRight ?? '') || 0);
  return x >= left && x <= right && y >= rect.top && y < rect.bottom;
}

/**
 * One root gesture owner. The page's blank space lies outside contentDOM
 * and its existing mousedown route otherwise places a caret (or appends a
 * blank line). Capture only inert page/root targets and delay that
 * ordinary click until mouseup. A drag never calls the caret route.
 *
 * Mouse events are the shared WebKit/CM6 editing input path; no invisible
 * gutter, pointer-capture element, drag handle, or reorder machinery.
 */
export const semanticBlockMouseSelection = ViewPlugin.fromClass(class {
  private gesture: AbortController | null = null;
  private dragging = false;

  constructor(private readonly view: EditorView) {
    // Resolve the page ancestor at event time: EditorView may construct
    // its plugins before attaching its own DOM to the React host.
    view.dom.ownerDocument.addEventListener('mousedown', this.begin, true);
  }

  private hit(event: MouseEvent): SurfaceHit | null {
    const view = this.view, target = event.target;
    if (!(target instanceof Element) || target.closest(CONTROLS)) return null;
    const root = target.closest('.cm-editor');
    if (root && root !== view.dom) return null;
    const page = view.dom.closest('.page__content');
    const host = view.dom.parentElement;
    const body = view.dom.closest('.page__body');
    if (target === page && page instanceof HTMLElement) {
      const rect = page.getBoundingClientRect();
      // A native scrollbar is not blank document space.
      if (event.clientX >= rect.left + page.clientLeft + page.clientWidth ||
          event.clientY >= rect.top + page.clientTop + page.clientHeight) return null;
    }
    const inRoot = root === view.dom;
    let editingCodeArea = false;
    let ownedLine: HTMLElement | null = null;
    let mediaBlock: SemanticBlockRange | null = null;
    if (!inRoot) {
      // The full page background can be used only when this editor is
      // its unique editable document root. Never capture another daily
      // note, a collection, reference card, title input or property.
      if (target !== host && (!page || !page.contains(target) ||
          !(target === page || target === body || target.matches('.page__header, .page__properties')))) return null;
      if (page && Array.from(page.querySelectorAll('.cm-editor[data-semantic-block-selection]'))
          .some(editor => editor !== view.dom)) return null;
    } else {
      ownedLine = target.closest<HTMLElement>('.cm-line');
      if (ownedLine) {
        // Only the real line's direct rendered media child provides
        // atomic click provenance. No Y-only lookup for click targets.
        mediaBlock = mediaBlockInLine(view, ownedLine);
        if (!mediaBlock && ownedLine.querySelector(':scope > .cm-media-block')) return null;
        editingCodeArea = isCodeEditingArea(ownedLine, event.clientX, event.clientY);
        // A real syntax token inside the editable code column belongs
        // to CM6, even if WebKit reports an incomplete text rectangle.
        if (editingCodeArea && target !== ownedLine) return null;
        // Keep a genuine text hit native. An unused part of the code
        // column may still start a marquee, but on a plain click it
        // returns to caret placement instead of atomic selection.
        if (!mediaBlock && !isUnusedLineArea(view, ownedLine, event)) return null;
      } else if (target !== view.dom && target !== view.scrollDOM && target !== view.contentDOM &&
          !target.matches('.cm-block-separator, .cm-lineWrapping')) return null;
    }

    // Complete the incremental parse only for an eligible inert target,
    // not for ordinary text, controls, or another editor's pointer events.
    if (!semanticBlocks(view.state)) forceParsing(view, view.state.doc.length, 100);
    const y = event.clientY - view.documentTop;
    const blocks = semanticBlocks(view.state);
    if (!blocks?.length) return null;
    const line = view.lineBlockAtHeight(y);
    const alignedBlock = blocks.find(unit => {
      if (unit.to < line.from || unit.from > line.to) return false;
      const bounds = blockBounds(view, unit);
      return y >= bounds.top && y < bounds.bottom;
    }) ?? null;
    // Dragging may begin anywhere in the eligible page background.
    // Clicking is deliberately narrower: only the actual media line
    // or fenced-code chrome owns a block click. Table frame/cell
    // gestures remain with the table controller.
    const codeBlock = ownedLine?.classList.contains('cm-code-block-line') &&
      alignedBlock?.kind === 'FencedCode' && !editingCodeArea ? alignedBlock : null;
    const block = mediaBlock ?? (ownedLine && alignedBlock &&
      !ATOMIC.has(alignedBlock.kind) ? alignedBlock : null);
    const clickSelect = !!(mediaBlock || codeBlock);
    // An outer click aligned with hidden atomic source must not park
    // a caret in it, either. Treat that space as selection dismissal.
    const clickFocus = (inRoot || target === host || target === body) &&
      !(alignedBlock && ATOMIC.has(alignedBlock.kind) && !mediaBlock);
    return { block, clickSelect, clickFocus };
  }

  private begin = (event: MouseEvent): void => {
    const view = this.view;
    if (event.button !== 0 || event.detail > 1 || event.defaultPrevented || event.altKey ||
        view.state.readOnly || view.composing || !view.dom.isConnected ||
        hasOpenOverlay() || completionStatus(view.state) !== null) return;
    const hit = this.hit(event);
    if (!hit) return;
    const active = inSemanticBlockMode(view.state);
    const toggle = event.metaKey || event.ctrlKey;
    if (toggle || event.shiftKey) {
      if (!active || !hit.block || (toggle && event.shiftKey)) return;
      const selection = toggle ? toggleSemanticBlock(view.state, hit.block.from)
        : semanticBlockSpan(view.state, view.state.selection.main.anchor, hit.block.from);
      event.preventDefault(); event.stopPropagation();
      if (selection) applySemanticSelection(view, selection);
      return;
    }
    this.cancel();
    event.preventDefault();
    event.stopPropagation();
    const doc = view.dom.ownerDocument, win = doc.defaultView;
    if (!win) return;
    const abort = new AbortController();
    this.gesture = abort;
    const originX = event.clientX, originY = event.clientY;
    const origin = originY - view.documentTop;
    const initialDoc = view.state.doc;
    let x = originX, y = originY, frame = 0;
    let marquee: HTMLElement | null = null;
    const scrollport = findVerticalScrollAncestor(view.scrollDOM);
    const options = { capture: true, signal: abort.signal };
    const page = view.dom.closest<HTMLElement>('.page__content');
    const drawMarquee = () => {
      if (!marquee) return;
      // The origin follows the document as the page scrolls, while
      // the pointer remains in viewport coordinates. Clip only paint;
      // the existing document sweep is still the selection authority.
      const scope = page ?? scrollport;
      const bounds = scope ? visibleScrollBounds(scope.getBoundingClientRect(),
        scope.clientWidth, scope.clientHeight, win.innerWidth, win.innerHeight) : null;
      const clip = bounds ?? { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
      const startY = origin + view.documentTop;
      const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
      const left = clamp(Math.min(originX, x), clip.left, clip.right);
      const right = clamp(Math.max(originX, x), clip.left, clip.right);
      const top = clamp(Math.min(startY, y), clip.top, clip.bottom);
      const bottom = clamp(Math.max(startY, y), clip.top, clip.bottom);
      marquee.style.left = `${left}px`;
      marquee.style.top = `${top}px`;
      marquee.style.width = `${Math.max(1, right - left)}px`;
      marquee.style.height = `${Math.max(1, bottom - top)}px`;
    };
    const selectAt = () => {
      const selection = blockSelectionForSweep(view, origin, y - view.documentTop);
      if (!selection) return;
      if (!inSemanticBlockMode(view.state) || !view.state.selection.eq(selection)) {
        applySemanticSelection(view, selection, false);
      }
    };
    const tick = () => {
      if (abort.signal.aborted) return;
      if (!view.dom.isConnected || view.state.readOnly || view.composing ||
          view.state.doc !== initialDoc || hasOpenOverlay()) { this.cancel(); return; }
      if (this.dragging && scrollport) {
        const bounds = visibleScrollBounds(scrollport.getBoundingClientRect(),
          scrollport.clientWidth, scrollport.clientHeight, win.innerWidth, win.innerHeight);
        if (bounds) {
          const dy = edgeScroll(y, bounds.top, bounds.bottom);
          if (dy) {
            const before = scrollport.scrollTop;
            scrollport.scrollTop += dy;
            if (scrollport.scrollTop !== before) selectAt();
          }
        }
      }
      drawMarquee();
      frame = win.requestAnimationFrame(tick);
    };
    doc.addEventListener('mousemove', next => {
      if (!(next.buttons & 1)) { this.cancel(); return; }
      x = next.clientX; y = next.clientY;
      if (!this.dragging && Math.hypot(x - originX, y - originY) >= DRAG_THRESHOLD) {
        this.dragging = true;
        view.plugin(tableCellEditor)?.close();
        view.focus();
        marquee = doc.createElement('div');
        marquee.className = 'cm-semantic-block-marquee';
        marquee.setAttribute('aria-hidden', 'true');
        doc.body.appendChild(marquee);
        frame = win.requestAnimationFrame(tick);
      }
      if (this.dragging) { drawMarquee(); selectAt(); }
      next.preventDefault(); next.stopPropagation();
    }, options);
    doc.addEventListener('mouseup', next => {
      if (next.button !== 0) return;
      const dragged = this.dragging;
      if (dragged) { y = next.clientY; selectAt(); }
      const emptySweep = dragged && !blockSelectionForSweep(view, origin, y - view.documentTop);
      this.cancel();
      if (emptySweep && inSemanticBlockMode(view.state)) leaveSemanticBlockMode(view);
      next.preventDefault(); next.stopPropagation();
      if (dragged || view.state.doc !== initialDoc || view.state.readOnly) return;
      if (hit.clickSelect && hit.block) {
        view.plugin(tableCellEditor)?.close();
        view.focus();
        applySemanticSelection(view, semanticBlockSpan(view.state, hit.block.from, hit.block.from));
      } else {
        if (inSemanticBlockMode(view.state)) leaveSemanticBlockMode(view);
        if (hit.clickFocus) focusEditorAtPoint(view, originX, originY);
      }
    }, options);
    // Do not let a mouse gesture outlive a native window/focus transition.
    win.addEventListener('blur', () => this.cancel(), { signal: abort.signal });
    abort.signal.addEventListener('abort', () => {
      win.cancelAnimationFrame(frame);
      marquee?.remove();
      marquee = null;
    }, { once: true });
  };

  private cancel(): void {
    this.gesture?.abort();
    this.gesture = null;
    this.dragging = false;
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.state.readOnly || update.view.composing ||
        (this.dragging && update.selectionSet && !inSemanticBlockMode(update.state))) this.cancel();
  }

  destroy(): void {
    this.cancel();
    this.view.dom.ownerDocument.removeEventListener('mousedown', this.begin, true);
  }
});
