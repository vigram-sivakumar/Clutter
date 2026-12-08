import { Transaction, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { observeInvocation } from './editorScrollTraceProbe';

const LIMIT = 1200;
type TraceWindow = Window & { __clutterEditorScrollTrace?: string[] };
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

const observer = ViewPlugin.fromClass(class {
  private readonly id = ++nextViewId;
  private readonly doc: Document;
  private readonly win: TraceWindow | null;
  private readonly abort = new AbortController();
  private lastTop: number | undefined;
  private frame = 0;
  private resize: ResizeObserver | undefined;
  private readonly detachProbes: (() => void)[] = [];

  constructor(private readonly view: EditorView) {
    this.doc = view.dom.ownerDocument;
    this.win = this.doc.defaultView;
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
    const selection = this.doc.getSelection();
    if (selection) {
      for (const key of ['collapse', 'extend', 'setBaseAndExtent', 'setPosition', 'addRange', 'removeAllRanges']) {
        attach(selection, key, 'selection.' + key, args => {
          const node = args[0] instanceof Node ? args[0] :
            args[0] instanceof Range ? args[0].startContainer : selection.focusNode;
          if (!node || !this.view.dom.contains(node)) return;
          this.recordInvocation('native-selection-call', {
            method: key,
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
        focused: elementKind(this.doc.activeElement),
        blockMode: this.view.dom.dataset.semanticBlockSelection,
        ranges: state.selection.ranges.map(range => [range.anchor, range.head]),
        ...details,
      });
    } catch {
      // Instrumentation must not interfere with editor handling.
    }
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
    this.record('native-selection', { collapsed: selection.isCollapsed,
      anchorOffset: selection.anchorOffset, focusOffset: selection.focusOffset });
  };

  update(update: ViewUpdate): void {
    if (update.selectionSet || update.docChanged || update.focusChanged || update.geometryChanged ||
        update.transactions.some(tr => tr.scrollIntoView || tr.effects.length)) {
      this.record('update', {
        selectionSet: update.selectionSet, docChanged: update.docChanged,
        focusChanged: update.focusChanged, geometryChanged: update.geometryChanged,
        heightChanged: update.heightChanged,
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
    if (this.frame) this.win?.cancelAnimationFrame(this.frame);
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
