import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { liveMediaActionSource } from './mediaPresentationCommit';

type MediaSource = NonNullable<ReturnType<typeof liveMediaActionSource>>;
interface ResizePreview {
  move(event: PointerEvent): void;
  commit(source: MediaSource): boolean;
  rollback(): void;
  finish?(): void;
}
interface ActiveGesture {
  readonly view: EditorView;
  readonly container: HTMLElement;
  cancel(): void;
}

// A document has exactly one live resize owner, even across widgets or
// editors. No competing cursor classes or PDF suppression lifetimes.
const active = new WeakMap<Document, ActiveGesture>();

/** Quality promotion must not replace media during a live pointer gesture. */
export function isMediaResizeActive(container: HTMLElement): boolean {
  return active.get(container.ownerDocument)?.container === container;
}

export function cancelMediaResize(container: HTMLElement): void {
  const gesture = active.get(container.ownerDocument);
  if (gesture?.container === container) gesture.cancel();
}

function cancelViewResize(view: EditorView): void {
  const gesture = active.get(view.dom.ownerDocument);
  if (gesture?.view === view) gesture.cancel();
}

/** Same extension instance is installed by native-image and embed
 * rendering; CM6 deduplicates it. Cancel before a source revision can
 * reuse the widget with different coordinates or presentation. */
export const mediaResizeLifetime = ViewPlugin.fromClass(class {
  constructor(private readonly view: EditorView) {}
  update(update: ViewUpdate) {
    if (update.docChanged || update.state.readOnly) cancelViewResize(this.view);
  }
  destroy() { cancelViewResize(this.view); }
});

/** Pure live preview, one matched pointer, one possible source commit.
 * Cancellation is never a write. Tear down before dispatch so our own
 * successful commit cannot cancel the gesture or roll back new layout. */
export function attachMediaResizeGesture(handle: HTMLElement, container: HTMLElement,
  view: EditorView, getTo: () => number, cursorClass: string,
  prepare: (event: PointerEvent) => ResizePreview): void {
  handle.contentEditable = 'false';
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || view.state.readOnly || view.composing ||
        !container.contains(handle)) return;
    const resolved = liveMediaActionSource(view, container);
    if (!resolved || resolved.to !== getTo()) return;
    // Preserve the narrowed snapshot in the hoisted gesture callbacks.
    const source: MediaSource = resolved;
    event.preventDefault();
    event.stopPropagation();
    const doc = container.ownerDocument;
    // Supersede the old gesture before measuring the next one.
    active.get(doc)?.cancel();
    const revision = view.state.doc;
    const pointerId = event.pointerId;
    const preview = prepare(event);
    let moved = false, finished = false;
    const current = () => {
      if (view.state.doc !== revision || view.state.readOnly || !container.contains(handle)) return false;
      const live = liveMediaActionSource(view, container);
      return !!live && live.from === source.from && live.to === source.to &&
        live.kind === source.kind && live.source === source.source && live.to === getTo();
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId || finished) return;
      if (!current()) { end(false); return; }
      moved = true;
      preview.move(next);
    };
    const up = (next: PointerEvent) => { if (next.pointerId === pointerId) end(true); };
    const cancel = (next: PointerEvent) => { if (next.pointerId === pointerId) end(false); };
    const blur = () => end(false);
    const key = (next: KeyboardEvent) => {
      if (next.key !== 'Escape') return;
      next.preventDefault();
      next.stopImmediatePropagation();
      end(false);
    };
    const gesture: ActiveGesture = { view, container, cancel: () => end(false) };
    function end(commit: boolean) {
      if (finished) return;
      finished = true;
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', cancel);
      handle.removeEventListener('lostpointercapture', cancel);
      doc.defaultView?.removeEventListener('blur', blur);
      doc.removeEventListener('keydown', key, true);
      if (active.get(doc) === gesture) {
        active.delete(doc);
        doc.body.classList.remove(cursorClass);
      }
      // lostpointercapture can mean capture already ended. Do not let a
      // capture exception interrupt rollback or resume PDF rendering.
      try {
        if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture?.(pointerId);
      } catch { /* detached or cancelled pointer */ }
      let accepted = false;
      try {
        if (commit && moved && current()) accepted = preview.commit(source);
      } finally {
        try { if (!accepted) preview.rollback(); }
        finally { preview.finish?.(); }
      }
    }
    active.set(doc, gesture);
    doc.body.classList.add(cursorClass);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', cancel);
    handle.addEventListener('lostpointercapture', cancel);
    doc.defaultView?.addEventListener('blur', blur);
    doc.addEventListener('keydown', key, true);
    try { handle.setPointerCapture?.(pointerId); }
    catch { end(false); }
  });
}
