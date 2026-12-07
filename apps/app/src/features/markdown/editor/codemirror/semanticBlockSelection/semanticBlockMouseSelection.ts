import { completionStatus } from '@codemirror/autocomplete';
import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { hasOpenOverlay } from '../../../../../components/overlay/hooks/useEscape';
import { tableCellEditor } from '../table-engine/tableCellEditor';
import { edgeScroll, findVerticalScrollAncestor, visibleScrollBounds } from '../selectionDragScroll';
import { docRelativeBase, fencedCodeVisualBounds, textBlock } from '../fencedCode/fencedCodeBlockGeometry';
import { applySemanticSelection, inSemanticBlockMode, selectAtomicBlock } from './semanticBlockMode';
import { semanticBlockSpan, semanticBlocks, toggleSemanticBlock } from './semanticBlockRanges';

/**
 * The selection lane lies outside CM6's contentDOM event domain, so
 * mouseSelectionStyle cannot own its initial event. A bounded pointer
 * gesture delivers native EditorSelection ranges, not a second
 * selection model. It never performs block reordering or text dragging.
 */
export const semanticBlockMouseSelection = ViewPlugin.fromClass(class {
  private readonly lane: HTMLElement;
  private gesture: AbortController | null = null;

  constructor(private readonly view: EditorView) {
    const lane = view.dom.ownerDocument.createElement('div');
    lane.className = 'cm-semantic-selection-lane';
    lane.setAttribute('aria-hidden', 'true');
    view.dom.appendChild(lane);
    lane.addEventListener('pointerdown', this.begin);
    view.dom.addEventListener('mousedown', this.onSurfaceMouseDown, true);
    this.lane = lane;
  }

  private positionAt(y: number, nearest: boolean): number | null {
    const view = this.view;
    const blocks = semanticBlocks(view.state);
    if (!blocks?.length) return null;
    const rect = view.contentDOM.getBoundingClientRect();
    const blockAtHeight = view.lineBlockAtHeight(y - view.documentTop);
    // Resolve the height-map source interval, not text hidden behind
    // a table/media widget or the DOM of a nested editor.
    const candidates = blocks.filter(block => block.from <= blockAtHeight.to &&
      block.to >= blockAtHeight.from);
    for (const block of candidates) {
      const first = view.lineBlockAt(block.from);
      const last = view.lineBlockAt(block.to - 1);
      const owned = (line: typeof first) => {
        if (['Table', 'Embed', 'Image'].includes(block.kind) && Array.isArray(line.type)) {
          return line.type.find(part => part.from < block.to && part.to > block.from) ?? line;
        }
        return textBlock(line);
      };
      const top = view.documentTop + owned(first).top;
      const bottom = view.documentTop + owned(last).bottom;
      if (y >= top && y < bottom) return block.from;
    }
    if (!nearest) return null;
    if (y <= rect.top) return blocks[0].from;
    if (y >= rect.bottom) return blocks[blocks.length - 1].from;
    // In a separator gap, retain the nearest complete source unit.
    const probe = view.posAndSideAtCoords({
      x: rect.left + 1, y,
    }, false).pos;
    let best = blocks[0];
    let distance = Infinity;
    for (const block of blocks) {
      const next = Math.min(Math.abs(probe - block.from), Math.abs(probe - block.to));
      if (next < distance) { best = block; distance = next; }
    }
    return best.from;
  }


  /** The code card is editable: only pixels beyond the rendered code
   * are a block-selection target. Use actual visual-line text rectangles
   * (wrapping, proportional syntax tokens, zoom and scrolling), not
   * character counts or a guessed monospace width. */
  private isEmptyCodeArea(line: HTMLElement, event: MouseEvent): boolean {
    const doc = line.ownerDocument;
    const range = doc.createRange();
    if (typeof range.getClientRects !== 'function') return false;
    const walker = doc.createTreeWalker(line, 4); // NodeFilter.SHOW_TEXT
    let hasTextAtY = false, right = -Infinity, left = Infinity;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('button, [contenteditable="false"], .cm-widgetBuffer')) continue;
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width <= 0 || event.clientY < rect.top || event.clientY > rect.bottom) continue;
        hasTextAtY = true;
        right = Math.max(right, rect.right);
        left = Math.min(left, rect.left);
      }
    }
    // A click in the normal editable column of an empty physical line
    // is still a caret target. Preserve that essential code-edit path.
    if (!hasTextAtY) {
      const position = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
      const caret = position === null ? null : this.view.coordsAtPos(position);
      return caret !== null && event.clientX > caret.right + 12;
    }
    return event.clientX > right + 2 || event.clientX < left - 2;
  }

  private onSurfaceMouseDown = (event: MouseEvent): void => {
    const view = this.view;
    const target = event.target;
    if (event.button !== 0 || event.detail > 1 || event.defaultPrevented || event.altKey ||
        view.state.readOnly || view.composing || hasOpenOverlay() || completionStatus(view.state) !== null ||
        !(target instanceof Element) || target.closest('.cm-editor') !== view.dom ||
        target.closest('button, a, input, textarea, select, [role="button"], [data-cell], td, th, .cm-media-control, .cm-pdf-control, .cm-table-widget, .cm-media-block, .cm-semantic-selection-lane')) return;
    const content = view.contentDOM.getBoundingClientRect();
    if (event.clientX < content.left || event.clientX > content.right ||
        event.clientY < content.top || event.clientY > content.bottom) return;
    const blocks = semanticBlocks(view.state);
    if (!blocks) return;
    // A narrow media card may leave unused space in its owned physical
    // line. Use widget provenance and real vertical geometry. Never
    // intercept the widget's own controls, double-click or resize path.
    for (const widget of Array.from(view.contentDOM.querySelectorAll<HTMLElement>(
      '.cm-media-block[data-block-range-from][data-block-range-to], .cm-table-widget[data-block-range-from][data-block-range-to]'))) {
      if (widget.closest('.cm-editor') !== view.dom) continue;
      if (widget.dataset.sourceRevealed === 'true' || widget.dataset.imageSourceRevealed === 'true') continue;
      const rect = widget.getBoundingClientRect();
      if (event.clientY < rect.top || event.clientY >= rect.bottom ||
          (event.clientX >= rect.left && event.clientX <= rect.right)) continue;
      if (selectAtomicBlock(view, Number(widget.dataset.blockRangeFrom), Number(widget.dataset.blockRangeTo), event)) {
        event.preventDefault(); event.stopPropagation(); return;
      }
    }
    // No paragraph/list/quote hit testing. Only a top-level fenced
    // card is eligible for this new empty-area interaction.
    const line = target.closest<HTMLElement>('.cm-line.cm-code-block-line');
    if (!line || !this.isEmptyCodeArea(line, event)) return;
    const y = event.clientY - docRelativeBase(view).top;
    const block = blocks.find(unit => {
      if (unit.kind !== 'FencedCode') return false;
      const bounds = fencedCodeVisualBounds(view, unit);
      return y >= bounds.top && y < bounds.bottom;
    });
    if (block && selectAtomicBlock(view, block.from, block.to, event)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  private begin = (event: PointerEvent) => {
    const view = this.view;
    if (event.button !== 0 || !event.isPrimary || event.pointerType === 'touch' ||
        event.altKey || view.state.readOnly || view.composing ||
        hasOpenOverlay() || completionStatus(view.state) !== null) return;
    this.cancel();
    const position = this.positionAt(event.clientY, false);
    if (position === null) return;
    const active = inSemanticBlockMode(view.state);
    const toggle = event.metaKey || event.ctrlKey;
    if ((toggle || event.shiftKey) && !active) return;
    if (toggle && event.shiftKey) return;
    const anchor = active && event.shiftKey ? view.state.selection.main.anchor : position;
    const selection = toggle ? toggleSemanticBlock(view.state, position) :
      semanticBlockSpan(view.state, anchor, position);
    if (!selection) return;

    event.preventDefault();
    event.stopPropagation();
    // The current cell owner must release its interaction before the
    // root becomes the selection target. Do not edit any cell source.
    view.plugin(tableCellEditor)?.close();
    view.focus();
    if (!applySemanticSelection(view, selection)) return;
    if (toggle || event.shiftKey) return;

    const doc = view.dom.ownerDocument;
    const win = doc.defaultView;
    if (!win) return;
    const abort = new AbortController();
    this.gesture = abort;
    const id = event.pointerId;
    const originX = event.clientX, originY = event.clientY;
    let x = originX, y = originY, moved = false, frame = 0;
    const scrollport = findVerticalScrollAncestor(view.scrollDOM);
    const options = { capture: true, signal: abort.signal };
    const hit = (cy: number) => {
      const head = this.positionAt(cy, true);
      if (head === null) return;
      const range = semanticBlockSpan(view.state, anchor, head);
      if (range && !view.state.selection.eq(range)) applySemanticSelection(view, range);
    };
    const tick = () => {
      if (abort.signal.aborted) return;
      if (!view.dom.isConnected || view.state.readOnly || view.composing ||
          !inSemanticBlockMode(view.state)) { this.cancel(); return; }
      if (moved && scrollport) {
        const bounds = visibleScrollBounds(scrollport.getBoundingClientRect(),
          scrollport.clientWidth, scrollport.clientHeight, win.innerWidth, win.innerHeight);
        if (bounds) {
          const dy = edgeScroll(y, bounds.top, bounds.bottom);
          if (dy) {
            const before = scrollport.scrollTop;
            scrollport.scrollTop += dy;
            if (before !== scrollport.scrollTop) {
              hit(Math.max(bounds.top + 1, Math.min(bounds.bottom - 1, y)));
            }
          }
        }
      }
      if (!abort.signal.aborted) frame = win.requestAnimationFrame(tick);
    };
    try { this.lane.setPointerCapture?.(id); } catch { /* synthetic pointer */ }
    frame = win.requestAnimationFrame(tick);
    abort.signal.addEventListener('abort', () => {
      win.cancelAnimationFrame(frame);
      try {
        if (this.lane.hasPointerCapture?.(id)) this.lane.releasePointerCapture(id);
      } catch { /* pointer already ended */ }
    }, { once: true });
    doc.addEventListener('pointermove', next => {
      if (next.pointerId !== id) return;
      if (!(next.buttons & 1)) { this.cancel(); return; }
      x = next.clientX; y = next.clientY;
      moved ||= Math.hypot(x - originX, y - originY) >= 5;
      if (moved) hit(y);
      next.preventDefault();
    }, options);
    const finish = (next: PointerEvent) => { if (next.pointerId === id) this.cancel(); };
    doc.addEventListener('pointerup', finish, options);
    doc.addEventListener('pointercancel', finish, options);
    win.addEventListener('blur', () => this.cancel(), { signal: abort.signal });
  };

  private cancel(): void {
    this.gesture?.abort();
    this.gesture = null;
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.state.readOnly || update.view.composing ||
        (update.selectionSet && !inSemanticBlockMode(update.state))) this.cancel();
  }

  destroy(): void {
    this.cancel();
    this.view.dom.removeEventListener('mousedown', this.onSurfaceMouseDown, true);
    this.lane.removeEventListener('pointerdown', this.begin);
    this.lane.remove();
  }
});
