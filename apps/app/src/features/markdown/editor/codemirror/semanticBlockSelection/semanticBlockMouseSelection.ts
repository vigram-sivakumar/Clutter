import { completionStatus } from '@codemirror/autocomplete';
import { forceParsing } from '@codemirror/language';
import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { hasOpenOverlay } from '../../../../../components/overlay/hooks/useEscape';
import { tableCellEditor } from '../table-engine/tableCellEditor';
import { TABLE_CONTROL_SELECTOR } from '../table/tableControlTargets';
import { findVerticalScrollAncestor } from '../selectionDragScroll';
import { advanceVerticalDragScroll, visibleUsableScrollBounds, createDragFrameLoop, createDragScrollIntent, isPageMarqueeBackground, marqueePaintBounds } from '@shared/interaction';
import { semanticBlockBounds } from './semanticBlockGeometry';
import { isReplacementBlockKind } from '../blockOwnership/sourceBlockPartition';
import { concealedMediaSource } from '../blockRangeSelection';
import { tableAtCaret } from '../table/tableRootSelectionSnap';
import { focusEditorAtPoint } from '../editorBottomClick';
import { applySemanticSelection, inSemanticBlockMode, leaveSemanticBlockMode, toggleSemanticSelection } from './semanticBlockMode';
import { focusEditorIfNeeded } from '../editorFocus';
import { semanticBlockSpan, semanticBlocks, logicalSemanticBlocks, atomicBlockForSource, type SemanticBlockRange } from './semanticBlockRanges';

// A media resize handle is a non-button gesture owner. Classify it
// alongside buttons in both native and structural pointer admission.
const INTERACTIVE_CONTROLS = 'button, a, input, textarea, select, [role="button"], .cm-media-control, .cm-pdf-control, .cm-fold-toggle, .cm-media-resize-handle';
const CONTROLS = `${INTERACTIVE_CONTROLS}, [data-cell], td, th, .cm-table-widget, .cm-media-block`;
const DRAG_THRESHOLD = 5;

interface SurfaceHit {
  readonly block: SemanticBlockRange | null;
  readonly clickSelect: boolean;
  readonly clickFocus: boolean;
  readonly inertClick?: true;
}

/** A vertical sweep selects only intersected editor units, not titles,
 * properties, whitespace below the last block or a second editor. The
 * anchor is measured in document coordinates so scrolling cannot move it. */
export function blockSelectionForSweep(view: EditorView, origin: number, current: number) {
  const blocks = logicalSemanticBlocks(view.state);
  if (!blocks?.length) return null;
  const low = Math.min(origin, current), high = Math.max(origin, current);
  const firstLine = view.lineBlockAtHeight(low);
  const lastLine = view.lineBlockAtHeight(high);
  const hits = blocks.filter(unit => {
    if (unit.to < firstLine.from || unit.from > lastLine.to) return false;
    const bounds = semanticBlockBounds(view, unit);
    return high >= bounds.top && low < bounds.bottom && bounds.bottom > bounds.top;
  });
  if (!hits.length) return null;
  const first = hits[0]!, last = hits[hits.length - 1]!;
  return current >= origin
    ? semanticBlockSpan(view.state, first.from, last.from)
    : semanticBlockSpan(view.state, last.from, first.from);
}

/** An editable source line owns native caret placement and text dragging
 * across its entire width, including its trailing horizontal whitespace
 * and every wrapped visual row. Only a genuinely blank physical line
 * may initiate a structural sweep. Fail closed for unmappable DOM. */
function isBlankSourceLine(view: EditorView, line: HTMLElement): boolean {
  try {
    const pos = view.posAtDOM(line, 0);
    return view.state.doc.lineAt(pos).text.trim() === '';
  } catch {
    return false;
  }
}

/** Only a line that actually owns a concealed standalone media widget
 * may select it on a blank-area click. The widget's live source span
 * must resolve to that exact canonical block, not its enclosing list
 * or paragraph. Explicit source editing remains native. */
function mediaBlockInLine(view: EditorView, line: HTMLElement): SemanticBlockRange | null {
  const media = line.querySelector<HTMLElement>(
    ':scope > .cm-media-block[data-block-range-from][data-block-range-to]');
  const source = media && concealedMediaSource(view, media);
  if (!source) return null;
  if (!semanticBlocks(view.state)) forceParsing(view, view.state.doc.length, 100);
  return atomicBlockForSource(view.state, source);
}

/**
 * One root marquee lifecycle. Capture inert page/root targets and delay
 * their ordinary click until mouseup. On a native text-origin press,
 * observe coordinates only: CM6 still owns the mouse gesture, selection,
 * and scrolling. Show the same marquee when its pointer transaction
 * promotes into semantic mode, and remove it on reversal.
 *
 * Mouse events are the shared WebKit/CM6 editing input path; no invisible
 * gutter, pointer-capture element, drag handle, or reorder machinery.
 */
export const semanticBlockMouseSelection = ViewPlugin.fromClass(class {
  private gesture: AbortController | null = null;
  private dragging = false;
  private nativePointerPaint: (() => void) | null = null;
  private widgetPointer = false;
  private suppressWidgetClick = false;

  constructor(private readonly view: EditorView) {
    // Resolve the page ancestor at event time: EditorView may construct
    // its plugins before attaching its own DOM to the React host.
    view.dom.ownerDocument.addEventListener('mousedown', this.begin, true);
    view.dom.ownerDocument.addEventListener('pointerdown', this.beginWidget, true);
    view.dom.ownerDocument.addEventListener('click', this.consumeWidgetClick, true);
  }

  private hit(event: MouseEvent): SurfaceHit | null {
    const view = this.view, target = event.target;
    if (!(target instanceof Element) || target.closest(CONTROLS)) return null;
    const root = target.closest('.cm-editor');
    if (root && root !== view.dom) return null;
    const page = view.dom.closest<HTMLElement>('.page__content');
    const host = view.dom.parentElement;
    const body = view.dom.closest('.page__body');
    if (target === page && !isPageMarqueeBackground(page, target, event.clientX, event.clientY)) return null;
    const inRoot = root === view.dom;
    // Spacing is not a source line or an atomic block. It can start the
    // shared sweep, but a click must preserve the existing selection and
    // focus even when the separator is next to concealed source.
    if (inRoot && target.closest('.cm-block-separator')) {
      if (!semanticBlocks(view.state)) forceParsing(view, view.state.doc.length, 100);
      return { block: null, clickSelect: false, clickFocus: false, inertClick: true };
    }
    const modifyingBlocks = inSemanticBlockMode(view.state) &&
      (event.metaKey || event.ctrlKey || event.shiftKey);
    let ownedLine: HTMLElement | null = null;
    let mediaBlock: SemanticBlockRange | null = null;
    if (!inRoot) {
      // Shared page background admission is based on actual interaction
      // ownership, not exact wrapper class names. Multiple editor roots
      // or a collection on the same page cannot claim ambiguous space.
      if (target !== host && (!page || !isPageMarqueeBackground(page, target, event.clientX, event.clientY))) return null;
      if (page && (page.querySelector('[data-collection-marquee-root]') ||
          Array.from(page.querySelectorAll('.cm-editor[data-semantic-block-selection]'))
            .some(editor => editor !== view.dom))) return null;
    } else {
      ownedLine = target.closest<HTMLElement>('.cm-line');
      if (ownedLine) {
        // Fenced code is native editable Markdown, not a concealed
        // object. Its entire real line (including empty space and fence
        // syntax) belongs to CM6's caret and text drag. Never classify a
        // code-line press using glyph/padding geometry.
        if (!modifyingBlocks && ownedLine.classList.contains('cm-code-block-line')) return null;
        mediaBlock = mediaBlockInLine(view, ownedLine);
        if (!mediaBlock && ownedLine.querySelector(':scope > .cm-media-block')) return null;
        if (!mediaBlock && !modifyingBlocks && !isBlankSourceLine(view, ownedLine)) return null;
      } else if (target !== view.dom && target !== view.scrollDOM && target !== view.contentDOM &&
          !target.matches('.cm-lineWrapping')) return null;
    }

    // Complete the incremental parse only for an eligible inert target,
    // not for ordinary text, controls, or another editor's pointer events.
    if (!semanticBlocks(view.state)) forceParsing(view, view.state.doc.length, 100);
    const y = event.clientY - view.documentTop;
    const blocks = logicalSemanticBlocks(view.state);
    if (!blocks?.length) return null;
    const line = view.lineBlockAtHeight(y);
    const alignedBlock = blocks.find(unit => {
      if (unit.to < line.from || unit.from > line.to) return false;
      const bounds = semanticBlockBounds(view, unit);
      return y >= bounds.top && y < bounds.bottom;
    }) ?? null;
    // Dragging may begin anywhere in the eligible page background.
    // Clicking is deliberately narrower: only the actual concealed
    // media line owns an atomic click. Table frame/cell gestures remain
    // with the table controller; fenced code stays native.
    const block = mediaBlock ?? (ownedLine && alignedBlock &&
      !isReplacementBlockKind(alignedBlock.kind) ? alignedBlock : null);
    // Blank source lines may start a structural sweep, but a stationary
    // click must enter text editing, even when that line is already selected.
    const clickSelect = !!mediaBlock;
    // An outer click aligned with hidden atomic source must not park
    // a caret in it, either. Treat that space as selection dismissal.
    // The shared scroller's bottom padding is bare page DOM rather
    // than body DOM. Only the area after the body is a caret target.
    const bottomPadding = target === page && !!body &&
      event.clientY >= body.getBoundingClientRect().bottom;
    const clickFocus = (inRoot || target === host || target === body || bottomPadding) &&
      !(alignedBlock && isReplacementBlockKind(alignedBlock.kind) && !mediaBlock);
    // Newly admitted header/section wrappers may initiate a drag, but a
    // stationary press there must not move the editor caret or dismiss
    // its selection. Existing body and bare header click rules remain.
    const inertClick = !inRoot && target !== host && target !== body && target !== page &&
      !target.matches('.page__header, .page__properties');
    return { block, clickSelect, clickFocus, ...(inertClick ? {inertClick: true as const} : {}) };
  }

  /** A native text press is only observed, never intercepted. Match the
   * editable root line, excluding nested editors, widget/control targets,
   * and modifier gestures owned by other CM6 features. */
  private observesNativeText(event: MouseEvent): boolean {
    const target = event.target;
    const view = this.view;
    if (!(target instanceof Element) || target.closest(CONTROLS) ||
        target.closest('.cm-editor') !== view.dom ||
        event.shiftKey || event.metaKey || event.ctrlKey) return false;
    const line = target.closest('.cm-line');
    return !!line && view.contentDOM.contains(line);
  }

  /** Observe a widget press before its own click/selection owner. Do not
   * consume a press unless it turns into a drag; this preserves controls,
   * modifier selection, table-cell editing and double-click navigation. */
  private beginWidget = (event: PointerEvent): void => {
    this.suppressWidgetClick = false;
    if (event.button !== 0 || event.defaultPrevented || event.altKey ||
        event.shiftKey || event.metaKey || event.ctrlKey ||
        (event.pointerType && event.pointerType !== 'mouse') || event.detail > 1) return;
    const target = event.target;
    const view = this.view;
    if (!(target instanceof Element)) return;
    const control = target.closest(INTERACTIVE_CONTROLS);
    const media = target.closest<HTMLElement>('.cm-media-block[data-block-range-from][data-block-range-to]');
    let block: SemanticBlockRange | null = null;
    if (media && media.closest('.cm-editor') === view.dom) {
      // The image itself is a button; its single/double click already
      // selects/opens the atom. All other controls keep their own gesture.
      if (control && !control.matches('.cm-image-button')) return;
      const source = concealedMediaSource(view, media);
      if (!source) return;
      if (!semanticBlocks(view.state)) forceParsing(view, view.state.doc.length, 100);
      block = atomicBlockForSource(view.state, source);
    } else {
      const table = target.closest<HTMLElement>('.cm-table-widget');
      if (!table || table.closest('.cm-editor') !== view.dom || control ||
          target.closest(`[data-cell], td, th, .cm-table-handle, .cm-table-controls, ${TABLE_CONTROL_SELECTOR}`)) return;
      // Frame gestures only: the existing table controller owns cells,
      // handles and grid selection in edit mode.
      if (!semanticBlocks(view.state)) forceParsing(view, view.state.doc.length, 100);
      const from = Number(table.dataset.tableFrom);
      const source = tableAtCaret(view.state, from);
      if (source && source.from === from) block = atomicBlockForSource(view.state, source);
    }
    if (block) this.startGesture(event, { block, clickSelect: false, clickFocus: false }, true);
  };

  private consumeWidgetClick = (event: MouseEvent): void => {
    if (!this.suppressWidgetClick) return;
    this.suppressWidgetClick = false;
    // Keyboard activation (detail 0) is independent of a pointer drag.
    if (event.detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private begin = (event: MouseEvent): void => {
    if (this.widgetPointer) return;
    this.startGesture(event);
  };

  private startGesture(event: MouseEvent, widgetHit?: SurfaceHit, widgetPointer = false): void {
    const view = this.view;
    if (event.button !== 0 || event.defaultPrevented || event.altKey ||
        view.composing || !view.dom.isConnected ||
        hasOpenOverlay() || completionStatus(view.state) !== null) return;
    // Only a single press owns inert/background sweep entry. A double
    // or triple text press remains native but may later drag into block
    // mode and use the same passive marquee observer.
    const hit = widgetHit ?? (event.detail > 1 ? null : this.hit(event));
    const native = !hit && this.observesNativeText(event);
    if (!hit && !native) return;
    const active = inSemanticBlockMode(view.state);
    const toggle = event.metaKey || event.ctrlKey;
    if (toggle || event.shiftKey) {
      if (!active || !hit?.block || (toggle && event.shiftKey)) return;
      event.preventDefault(); event.stopPropagation();
      if (toggle) toggleSemanticSelection(view, hit.block.from);
      else applySemanticSelection(view, semanticBlockSpan(view.state, view.state.selection.main.anchor, hit.block.from), 'preserve');
      return;
    }
    this.cancel();
    if (!native && !widgetPointer) {
      event.preventDefault();
      event.stopPropagation();
    }
    const doc = view.dom.ownerDocument, win = doc.defaultView;
    if (!win) return;
    const abort = new AbortController();
    this.gesture = abort;
    this.widgetPointer = widgetPointer;
    const originX = event.clientX, originY = event.clientY;
    const scrollIntent = createDragScrollIntent({x:originX,y:originY}, DRAG_THRESHOLD);
    const origin = originY - view.documentTop;
    const initialDoc = view.state.doc;
    const initialReadOnly = view.state.readOnly;
    let x = originX, y = originY;
    let marquee: HTMLElement | null = null;
    const scrollport = findVerticalScrollAncestor(view.scrollDOM);
    const options = { capture: true, signal: abort.signal };
    const page = view.dom.closest<HTMLElement>('.page__content');
    const drawMarquee = () => {
      if (!marquee) return;
      // The origin follows the document as the page scrolls, while
      // the pointer remains in viewport coordinates. Clip only paint;
      // the existing document sweep is still the selection authority.
      const bounds = marqueePaintBounds(view.dom, page ?? scrollport);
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
      marquee.style.visibility = 'visible';
    };
    const showMarquee = () => {
      if (marquee) return;
      marquee = doc.createElement('div');
      marquee.className = 'cm-semantic-block-marquee';
      marquee.setAttribute('aria-hidden', 'true');
      // No unpositioned flash when first created from a CM6 update.
      marquee.style.visibility = 'hidden';
      doc.body.appendChild(marquee);
      loop.start();
    };
    const hideMarquee = () => {
      loop.stop();
      marquee?.remove();
      marquee = null;
    };
    const selectAt = () => {
      const selection = blockSelectionForSweep(view, origin, y - view.documentTop);
      if (!selection) return;
      if (!inSemanticBlockMode(view.state) || !view.state.selection.eq(selection)) {
        applySemanticSelection(view, selection, 'preserve');
      }
    };
    const loop = createDragFrameLoop(win, elapsed => {
      if (abort.signal.aborted || !marquee) return false;
      if (!view.dom.isConnected || view.state.readOnly !== initialReadOnly || view.composing ||
          view.state.doc !== initialDoc || hasOpenOverlay()) { this.cancel(); return false; }
      // A promoted native drag uses CM6's existing autoscroll; never
      // start a second scroll/selection owner for the same gesture.
      if (!native && this.dragging && scrollport) {
        const bounds = visibleUsableScrollBounds(scrollport);
        if (bounds && advanceVerticalDragScroll(scrollport, {x,y}, bounds, elapsed, undefined, scrollIntent)) selectAt();
      }
      drawMarquee();
      return !!marquee && !abort.signal.aborted;
    });
    if (native) {
      let moved = false;
      this.nativePointerPaint = () => {
        if (moved && inSemanticBlockMode(view.state)) showMarquee();
        else hideMarquee();
      };
      doc.addEventListener('mousemove', next => {
        if (!(next.buttons & 1)) { this.cancel(); return; }
        x = next.clientX; y = next.clientY;
        moved ||= x !== originX || y !== originY;
        // The selection transaction runs later in the native CM6 event
        // path. update() observes that result; this listener never
        // prevents, stops, focuses, scrolls or dispatches.
      }, options);
      doc.addEventListener('mouseup', next => {
        if (next.button === 0) this.cancel();
      }, options);
      doc.addEventListener('dragstart', () => this.cancel(), options);
    } else {
      // hit is guaranteed for the actively owned structural gesture.
      if (!hit) { this.cancel(); return; }
      const moveEvent = widgetPointer ? 'pointermove' : 'mousemove';
      const upEvent = widgetPointer ? 'pointerup' : 'mouseup';
      doc.addEventListener(moveEvent, next => {
        if (!(next.buttons & 1)) { this.cancel(); return; }
        x = next.clientX; y = next.clientY;
        scrollIntent.move({x,y});
        if (!this.dragging && Math.hypot(x - originX, y - originY) >= DRAG_THRESHOLD) {
          this.dragging = true;
          view.plugin(tableCellEditor)?.close();
          focusEditorIfNeeded(view);
          showMarquee();
        }
        if (this.dragging) { drawMarquee(); selectAt(); }
        if (!widgetPointer || this.dragging) { next.preventDefault(); next.stopPropagation(); }
      }, options);
      doc.addEventListener(upEvent, next => {
        if (next.button !== 0) return;
        const dragged = this.dragging;
        if (dragged) { y = next.clientY; selectAt(); }
        const emptySweep = dragged && !blockSelectionForSweep(view, origin, y - view.documentTop);
        this.cancel();
        if (widgetPointer && !dragged) return; // existing widget owns its click
        if (widgetPointer) this.suppressWidgetClick = true;
        if (emptySweep && inSemanticBlockMode(view.state)) leaveSemanticBlockMode(view);
        next.preventDefault(); next.stopPropagation();
        if (dragged || hit.inertClick || view.state.doc !== initialDoc || view.state.readOnly !== initialReadOnly) return;
        if (hit.clickSelect && hit.block) {
          view.plugin(tableCellEditor)?.close();
          focusEditorIfNeeded(view);
          applySemanticSelection(view, semanticBlockSpan(view.state, hit.block.from, hit.block.from), 'preserve');
        } else if (hit.clickFocus) {
          // Resolve against the unchanged viewport. The final caret (or
          // bottom insertion) clears semantic intent in the same transaction.
          // Never publish an intermediate adjacent caret before hit testing.
          focusEditorAtPoint(view, originX, originY);
        } else if (inSemanticBlockMode(view.state)) {
          // An inert gutter aligned with a widget still dismisses using
          // the established adjacent-edge/neutral-focus policy.
          leaveSemanticBlockMode(view);
        }
      }, options);
      if (widgetPointer) {
        doc.addEventListener('pointercancel', () => this.cancel(), options);
        doc.addEventListener('dragstart', next => next.preventDefault(), options);
      }
    }
    // Do not let a mouse gesture outlive a native window/focus transition.
    win.addEventListener('blur', () => this.cancel(), { signal: abort.signal });
    abort.signal.addEventListener('abort', hideMarquee, { once: true });
  }

  private cancel(): void {
    this.gesture?.abort();
    this.gesture = null;
    this.dragging = false;
    this.widgetPointer = false;
    this.nativePointerPaint = null;
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.startState.readOnly !== update.state.readOnly || update.view.composing ||
        (update.focusChanged && !update.view.hasFocus) ||
        (this.dragging && update.selectionSet && !inSemanticBlockMode(update.state))) {
      this.cancel();
      return;
    }
    if (this.nativePointerPaint && update.selectionSet) {
      // Only actual pointer selection changes may create this paint.
      // Keyboard/programmatic changes end the observed mouse gesture.
      // Layout reads wait for the shared animation frame.
      if (update.transactions.some(tr => tr.selection && tr.isUserEvent('select.pointer'))) {
        this.nativePointerPaint();
      } else this.cancel();
    }
  }

  destroy(): void {
    this.cancel();
    this.view.dom.ownerDocument.removeEventListener('mousedown', this.begin, true);
    this.view.dom.ownerDocument.removeEventListener('pointerdown', this.beginWidget, true);
    this.view.dom.ownerDocument.removeEventListener('click', this.consumeWidgetClick, true);
  }
});
