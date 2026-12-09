import { Transaction, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { observeInvocation } from './editorScrollTraceProbe';
import { imageUiStateField } from './image/imageUiState';
import { syntaxTree } from '@codemirror/language';
import { EditorScrollTraceLifecycle } from './editorScrollTraceLifecycle';

const LIMIT = 1200;
type TraceWindow = Window & {
  __clutterEditorScrollTrace?: string[];
  /** Independent opt-in: geometry reads can flush layout. */
  __clutterEditorScrollGeometry?: boolean;
};
let nextViewId = 0;

// Local diagnostics only: no note IDs, text, URLs, key values or DOM content.
// Never set scrollTop, prevent an event, dispatch, or change focus here.
function elementKind(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  for (const selector of ['.cm-content', '.cm-image-button', '.cm-table-widget',
    '.cm-media-block', '.cm-line', '.cm-scroller', '.cm-editor', '.page__content', 'button', 'input', 'textarea']) {
    if (target.matches(selector)) return selector;
  }
  return target.tagName.toLowerCase();
}

// Geometry uses viewport CSS pixels, rounded only for logging. Do not
// inspect content, URLs, arbitrary attributes or text nodes' values.
function rectOf(rect: DOMRectReadOnly) {
  const round = (value: number) => Math.round(value * 10) / 10;
  return { left: round(rect.left), top: round(rect.top), right: round(rect.right),
    bottom: round(rect.bottom), width: round(rect.width), height: round(rect.height) };
}

function nodeKind(node: Node | null) {
  if (!node) return null;
  if (node.nodeType === Node.TEXT_NODE) return '#text';
  return elementKind(node instanceof Element ? node : node.parentElement);
}

function elementGeometry(element: Element | null) {
  if (!element) return null;
  return {
    kind: elementKind(element),
    rect: rectOf(element.getBoundingClientRect()),
    editable: element instanceof HTMLElement ? element.isContentEditable : undefined,
    contentEditable: element.getAttribute('contenteditable'),
  };
}

function endpointGeometry(node: Node | null, offset: number, range: Range) {
  if (!node) return null;
  const point = range.cloneRange();
  // A detached Range read is not a Selection write. Do not call
  // Selection.collapse/extend, change focus or dispatch transactions.
  point.setStart(node, offset);
  point.collapse(true);
  const element = node instanceof Element ? node : node.parentElement;
  return {
    kind: nodeKind(node), offset,
    point: rectOf(point.getBoundingClientRect()),
    element: elementGeometry(element),
    line: elementGeometry(element?.closest('.cm-line') ?? null),
    previousChild: node instanceof Element && offset > 0 ? nodeKind(node.childNodes.item(offset - 1)) : undefined,
    nextChild: node instanceof Element ? nodeKind(node.childNodes.item(offset)) : undefined,
  };
}

const observer = ViewPlugin.fromClass(class {
  private readonly id = ++nextViewId;
  private readonly doc: Document;
  private readonly win: TraceWindow | null;
  private readonly abort = new AbortController();
  private lastTop: number | undefined;
  private frame = 0;
  private geometryFrame = 0;
  private lifecycleFrame = 0;
  private readonly lifecycle: EditorScrollTraceLifecycle;
  private mutationObserver: MutationObserver | undefined;
  private resize: ResizeObserver | undefined;
  private readonly detachProbes: (() => void)[] = [];

  constructor(private readonly view: EditorView) {
    this.doc = view.dom.ownerDocument;
    this.win = this.doc.defaultView;
    this.lifecycle = new EditorScrollTraceLifecycle(view.dom, view.contentDOM);
    const options = { capture: true, passive: true, signal: this.abort.signal };
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'wheel', 'keydown', 'focusin', 'focusout']) {
      this.doc.addEventListener(type, this.input, options);
    }
    this.doc.addEventListener('scroll', this.scrolled, options);
    this.doc.addEventListener('selectionchange', this.nativeSelection, options);
    if (this.win) {
      // EditorView can instantiate plugins before attaching to the page.
      this.frame = this.win.requestAnimationFrame(() => {
        this.frame = 0;
        this.record('mounted');
        this.attachInvocationProbes();
        if (typeof MutationObserver !== 'undefined') {
          this.mutationObserver = new MutationObserver(records => this.recordMutations(records));
          this.mutationObserver.observe(view.contentDOM, { childList: true, subtree: true });
        }
        this.record('lifecycle-mounted', { lifecycle: this.lifecycle.snapshot() });
        if (typeof ResizeObserver !== 'undefined') {
          this.resize = new ResizeObserver(entries => this.record('resize', {
            sizes: entries.map(entry => ({
              target: elementKind(entry.target),
              width: entry.contentRect.width, height: entry.contentRect.height,
            })),
          }));
          this.resize.observe(view.contentDOM);
          const page = this.page();
          if (page) this.resize.observe(page);
        }
      });
    }
  }

  private page(): HTMLElement | null {
    return this.view.dom.closest<HTMLElement>('.page__content');
  }

  private includes(target: EventTarget | null): boolean {
    return target instanceof Node && (this.page() ?? this.view.dom).contains(target);
  }

  /** Log the actual API invocations separately from the later scroll and
   * selectionchange events. No geometry reads during the native calls:
   * forcing layout between collapse and extend could perturb the result. */
  private recordInvocation(event: string, details: Record<string, unknown>): void {
    if (!this.win) return;
    try {
      this.emit({
        ms: Math.round(this.win.performance.now() * 10) / 10,
        view: this.id, event,
        blockMode: this.view.dom.dataset.semanticBlockSelection,
        stack: new Error().stack?.split('\n').slice(1, 9),
        ...details,
      });
    } catch { /* diagnostics only */ }
  }

  private attachInvocationProbes(): void {
    const installed: string[] = [];
    const unavailable: string[] = [];
    const attach = (target: object, key: string, label: string,
      listener: (args: readonly unknown[]) => void) => {
      const detach = observeInvocation(target, key, listener);
      if (detach) { this.detachProbes.push(detach); installed.push(label); }
      else unavailable.push(label);
    };
    const page = this.page();
    if (page) {
      for (const key of ['scrollTop', 'scrollTo', 'scrollBy', 'scroll']) {
        attach(page, key, 'page.' + key, args => {
          // Only scalar scroll arguments; never serialise arbitrary DOM objects.
          const first = args[0];
          this.recordInvocation('js-scroll-write', {
            method: key,
            value: typeof first === 'number' ? first : undefined,
            top: typeof first === 'object' && first !== null && 'top' in first &&
              typeof first.top === 'number' ? first.top : undefined,
            second: typeof args[1] === 'number' ? args[1] : undefined,
          });
        });
      }
    }
    for (const [target, label] of [[this.view, 'view.focus'], [this.view.contentDOM, 'content.focus']] as const) {
      attach(target, 'focus', label, () => this.recordInvocation('focus-call', { method: label }));
    }
    const selection = this.doc.getSelection();
    if (selection) {
      for (const key of ['collapse', 'extend', 'setBaseAndExtent', 'setPosition', 'addRange', 'removeAllRanges']) {
        attach(selection, key, 'selection.' + key, args => {
          const node = args[0] instanceof Node ? args[0] :
            args[0] instanceof Range ? args[0].startContainer : selection.focusNode;
          if (!node || !this.view.dom.contains(node)) return;
          this.recordInvocation('native-selection-call', {
            method: key,
            nodeId: this.lifecycle.id(node),
            target: elementKind(node instanceof Element ? node : node.parentElement),
            offset: typeof args[1] === 'number' ? args[1] : undefined,
            headOffset: typeof args[3] === 'number' ? args[3] : undefined,
          });
        });
      }
    }
    this.record('invocation-probes', { installed, unavailable });
  }

  private emit(data: Record<string, unknown>): void {
    if (!this.win) return;
    const line = JSON.stringify(data);
    const buffer = this.win.__clutterEditorScrollTrace ??= [];
    buffer.push(line);
    if (buffer.length > LIMIT) buffer.splice(0, buffer.length - LIMIT);
    console.info('EDITOR_SCROLL_TRACE ' + line);
  }

  record(event: string, details: Record<string, unknown> = {}): void {
    if (!this.win) return;
    try {
      const page = this.page();
      const top = page?.scrollTop;
      const delta = top !== undefined && this.lastTop !== undefined ? top - this.lastTop : 0;
      this.lastTop = top;
      const state = this.view.state;
      this.emit({
        ms: Math.round(this.win.performance.now() * 10) / 10,
        view: this.id, event, top, delta,
        pageHeight: page?.clientHeight, scrollHeight: page?.scrollHeight,
        editorTop: this.view.scrollDOM.scrollTop,
        cursorMargin: state.facet(EditorView.cursorScrollMargin),
        focused: elementKind(this.doc.activeElement),
        blockMode: this.view.dom.dataset.semanticBlockSelection,
        ranges: state.selection.ranges.map(range => [range.anchor, range.head]),
        ...details,
      });
    } catch {
      // Instrumentation must not interfere with editor handling.
    }
  }

  private geometryEnabled(): boolean {
    return this.win?.__clutterEditorScrollGeometry === true;
  }

  private ownsNode(node: Node | null): boolean {
    const element = node instanceof Element ? node : node?.parentElement;
    return element?.closest('.cm-editor') === this.view.dom;
  }

  private viewportGeometry() {
    const page = this.page();
    if (!page || !this.win) return null;
    const rect = page.getBoundingClientRect();
    const top = rect.top + page.clientTop;
    const bottom = top + page.clientHeight;
    return {
      rect: rectOf(rect),
      scrollTop: page.scrollTop,
      clientTop: page.clientTop,
      visibleTop: Math.max(0, top),
      visibleBottom: Math.min(this.win.innerHeight, bottom),
      windowHeight: this.win.innerHeight,
      windowScrollY: this.win.scrollY,
    };
  }

  private widgetGeometry(widget: HTMLElement) {
    const button = widget.querySelector('.cm-image-button');
    return {
      kind: widget.matches('.cm-image-container') ? 'image' :
        widget.matches('.cm-note-embed') ? 'note' :
        widget.matches('.cm-pdf-embed-container') ? 'pdf' :
        widget.matches('.cm-table-widget') ? 'table' : 'media',
      source: [widget.dataset.blockRangeFrom ?? widget.dataset.tableFrom ?? null,
        widget.dataset.blockRangeTo ?? widget.dataset.tableTo ?? null],
      widget: elementGeometry(widget),
      line: elementGeometry(widget.closest('.cm-line')),
      button: elementGeometry(button),
      image: elementGeometry(button?.querySelector('img') ?? null),
    };
  }

  /** Sample only at the input boundary, never between native selection
   * calls or in a CM6 transaction/update. A separate flag lets the owner
   * compare the original trace without potentially layout-flushing reads. */
  private pointerGeometry(element: Element | null) {
    if (!this.geometryEnabled() || !element || !this.ownsNode(element)) return undefined;
    const widget = element.closest<HTMLElement>('.cm-media-block, .cm-table-widget');
    if (!widget) return undefined;
    try {
      return {
        viewport: this.viewportGeometry(),
        target: this.widgetGeometry(widget),
      };
    } catch { return undefined; }
  }

  /** Snapshot the actual native Range after synchronisation. Endpoints
   * may have empty or full-height rectangles for replaced block lines.
   * Measure both, rather than assuming the visual selection is a caret. */
  private selectionGeometry(selection: Selection) {
    if (!this.geometryEnabled() || !this.ownsNode(selection.anchorNode) ||
        !this.ownsNode(selection.focusNode) || selection.rangeCount !== 1) return undefined;
    try {
      const range = selection.getRangeAt(0);
      const main = this.view.state.selection.main;
      const widgets = Array.from(this.view.contentDOM.querySelectorAll<HTMLElement>(
        '.cm-media-block[data-block-range-from][data-block-range-to], .cm-table-widget[data-table-from]'
      )).filter(widget => {
        if (!this.ownsNode(widget)) return false;
        const from = Number(widget.dataset.blockRangeFrom ?? widget.dataset.tableFrom);
        const to = Number(widget.dataset.blockRangeTo ?? widget.dataset.tableTo);
        // Table markers may only expose their start. Include a table
        // whose start is covered, without guessing its end.
        return Number.isFinite(from) && (Number.isFinite(to)
          ? main.from <= to && main.to >= from
          : main.from <= from && main.to >= from);
      }).slice(0, 4);
      const rects = range.getClientRects();
      return {
        viewport: this.viewportGeometry(),
        nativeRange: rectOf(range.getBoundingClientRect()),
        rectCount: rects.length,
        rects: Array.from({ length: Math.min(rects.length, 12) }, (_, index) => rectOf(rects[index]!)),
        anchor: endpointGeometry(selection.anchorNode, selection.anchorOffset, range),
        focus: endpointGeometry(selection.focusNode, selection.focusOffset, range),
        widgets: widgets.map(widget => this.widgetGeometry(widget)),
      };
    } catch { return undefined; }
  }

  private recordMutations(records: readonly MutationRecord[]): void {
    try {
      const changes = this.lifecycle.mutations(records);
      if (changes.records.length || changes.omitted) this.record('widget-mutations', changes);
    } catch { /* diagnostics only */ }
  }

  private input = (event: Event): void => {
    if (!this.includes(event.target)) return;
    const element = event.target instanceof Element ? event.target : null;
    const mouse = event instanceof MouseEvent ? event : null;
    this.record(event.type, {
      target: elementKind(event.target),
      trusted: event.isTrusted,
      detail: event instanceof UIEvent ? event.detail : undefined,
      media: !!element?.closest('.cm-media-block'),
      table: !!element?.closest('.cm-table-widget'),
      ...(event.type === 'pointerdown' ? { geometry: this.pointerGeometry(element),
        lifecycle: this.lifecycle.snapshot() } : {}),
      ...(mouse ? { x: mouse.clientX, y: mouse.clientY, buttons: mouse.buttons, shift: mouse.shiftKey,
        meta: mouse.metaKey, ctrl: mouse.ctrlKey } : {}),
      ...(event instanceof WheelEvent ? { wheelY: event.deltaY } : {}),
      ...(event instanceof KeyboardEvent ? { navigation: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key) ? event.key : 'other' } : {}),
    });
  };

  private scrolled = (event: Event): void => {
    if (!this.includes(event.target)) return;
    this.record('scroll', { target: elementKind(event.target),
      targetTop: event.target instanceof Element ? event.target.scrollTop : undefined });
  };

  private nativeSelection = (): void => {
    const selection = this.doc.getSelection();
    if (!selection?.anchorNode || !this.view.dom.contains(selection.anchorNode)) return;
    const geometry = this.selectionGeometry(selection);
    this.record('native-selection', { collapsed: selection.isCollapsed,
      anchorOffset: selection.anchorOffset, focusOffset: selection.focusOffset, geometry,
      anchorId: this.lifecycle.id(selection.anchorNode), focusId: this.lifecycle.id(selection.focusNode),
      lifecycle: this.lifecycle.snapshot() });
    if (!this.win) return;
    if (this.lifecycleFrame) this.win.cancelAnimationFrame(this.lifecycleFrame);
    const sampledState = this.view.state;
    this.lifecycleFrame = this.win.requestAnimationFrame(() => {
      this.lifecycleFrame = 0;
      if (this.view.state.doc !== sampledState.doc || !this.view.state.selection.eq(sampledState.selection)) return;
      this.record('lifecycle-frame', { lifecycle: this.lifecycle.snapshot() });
    });
    if (!geometry) return;
    // A native scroll may settle after selectionchange. Sample the next
    // frame only if the same logical and native selection still exists.
    if (this.geometryFrame) this.win.cancelAnimationFrame(this.geometryFrame);
    const state = this.view.state;
    const anchor = selection.anchorNode, focus = selection.focusNode;
    const anchorOffset = selection.anchorOffset, focusOffset = selection.focusOffset;
    this.geometryFrame = this.win.requestAnimationFrame(() => {
      this.geometryFrame = 0;
      const current = this.doc.getSelection();
      if (!current || !this.geometryEnabled() || this.view.state.doc !== state.doc ||
          !this.view.state.selection.eq(state.selection) ||
          current.anchorNode !== anchor || current.focusNode !== focus ||
          current.anchorOffset !== anchorOffset || current.focusOffset !== focusOffset) return;
      const settled = this.selectionGeometry(current);
      if (settled) this.record('native-geometry-frame', { geometry: settled });
    });
  };

  update(update: ViewUpdate): void {
    if (update.selectionSet || update.docChanged || update.focusChanged || update.geometryChanged ||
        update.transactions.some(tr => tr.scrollIntoView || tr.effects.length)) {
      this.record('update', {
        selectionSet: update.selectionSet, docChanged: update.docChanged,
        focusChanged: update.focusChanged, geometryChanged: update.geometryChanged,
        heightChanged: update.heightChanged,
        viewportChanged: update.viewportChanged,
        mediaUiChanged: update.startState.field(imageUiStateField, false) !== update.state.field(imageUiStateField, false),
        syntaxTreeChanged: syntaxTree(update.startState) !== syntaxTree(update.state),
        transactions: update.transactions.map(tr => ({
          userEvent: tr.annotation(Transaction.userEvent) ?? null,
          selection: tr.selection !== undefined, scrollIntoView: tr.scrollIntoView,
          docChanged: tr.docChanged, effects: tr.effects.length,
        })),
      });
    }
  }

  destroy(): void {
    this.abort.abort();
    for (const detach of this.detachProbes.splice(0)) {
      try { detach(); } catch { /* diagnostic teardown only */ }
    }
    this.resize?.disconnect();
    this.mutationObserver?.disconnect();
    if (this.lifecycleFrame) this.win?.cancelAnimationFrame(this.lifecycleFrame);
    if (this.frame) this.win?.cancelAnimationFrame(this.frame);
    if (this.geometryFrame) this.win?.cancelAnimationFrame(this.geometryFrame);
    this.record('destroyed');
  }
});

/** Observe CM6's real reveal path, including explicit scroll effects, and
 * always decline ownership so its normal scroll implementation still runs. */
export function editorScrollTrace(): Extension {
  return [
    observer,
    EditorView.scrollHandler.of((view, range, options) => {
      view.plugin(observer)?.record('cm-reveal', {
        range: [range.anchor, range.head],
        x: options.x, y: options.y, xMargin: options.xMargin, yMargin: options.yMargin,
      });
      return false;
    }),
  ];
}
