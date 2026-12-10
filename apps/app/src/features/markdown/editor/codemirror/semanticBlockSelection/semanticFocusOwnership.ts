import { ViewPlugin, type EditorView } from '@codemirror/view';
import { isPageMarqueeBackground } from '@shared/interaction';
import { hasOwnedOverlayFocusScope, subscribeOverlayFocusScopeClose, targetInOwnedOverlay } from
  '@components/overlay/overlayFocusScope';
import { inSemanticBlockMode, leaveSemanticBlockMode } from './semanticBlockMode';

/** Temporary controls own DOM focus, not a second document selection.
 * Only controls in this exact root or its registered portals may park
 * semantic focus. Nested content editing is a deliberate ownership exit.
 */
class SemanticFocusOwner {
  private disposed = false;
  private parked = false;
  private generation = 0;
  private readonly doc: Document;
  private readonly unsubscribe: () => void;

  constructor(private readonly view: EditorView) {
    this.doc = view.dom.ownerDocument;
    this.doc.addEventListener('mousedown', this.pointer, true);
    this.doc.addEventListener('focusin', this.focusIn, true);
    this.doc.addEventListener('focusout', this.focusOut, true);
    this.unsubscribe = subscribeOverlayFocusScopeClose(this.overlayClosed);
  }

  private ownsControl(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest('.cm-editor') === this.view.dom &&
      !!target.closest('button, a, [role="button"], [role="checkbox"], .cm-media-control, .cm-pdf-control, .cm-fold-toggle') &&
      !target.closest('input, textarea, select, [data-cell], td, th, [contenteditable="true"]:not(.cm-content)');
  }

  private owns(target: EventTarget | null): boolean {
    return target === this.view.contentDOM || this.ownsControl(target) ||
      targetInOwnedOverlay(target, this.view.dom);
  }

  private exit() {
    this.parked = false;
    this.generation++;
    if (!this.disposed && inSemanticBlockMode(this.view.state)) leaveSemanticBlockMode(this.view);
  }

  private focusIn = (event: FocusEvent) => {
    if (!inSemanticBlockMode(this.view.state)) { this.parked = false; this.generation++; return; }
    const target = event.target;
    if (target === this.view.contentDOM) {
      this.parked = false; this.generation++;
    } else if (this.owns(target)) {
      this.parked = true; this.generation++;
    } else this.deferExit();
  };

  private focusOut = (event: FocusEvent) => {
    if (!inSemanticBlockMode(this.view.state) || !this.owns(event.target)) return;
    if (this.owns(event.relatedTarget)) return;
    this.deferExit();
  };

  private deferExit() {
    const generation = ++this.generation;
    queueMicrotask(() => {
      if (this.disposed || generation !== this.generation || !this.view.dom.isConnected ||
          !inSemanticBlockMode(this.view.state)) return;
      const active = this.doc.activeElement;
      if (this.owns(active)) return;
      // Portals may temporarily lose focus to body while a submenu is
      // replaced or a selected widget's trigger is rebuilt. Never use
      // the existence of an unrelated overlay to suppress an exit.
      if ((active === this.doc.body || active === this.doc.documentElement || !active) &&
          this.parked && hasOwnedOverlayFocusScope(this.view.dom)) return;
      this.exit();
    });
  }

  private pointer = (event: MouseEvent) => {
    if (!inSemanticBlockMode(this.view.state) || !(event.target instanceof Element)) return;
    const target = event.target;
    if (targetInOwnedOverlay(target, this.view.dom)) {
      this.parked = true;
      return; // a backdrop dismisses the menu, not the selected blocks
    }
    if (target.closest('.cm-editor') === this.view.dom) return; // root/cell gesture owner
    const page = this.view.dom.closest<HTMLElement>('.page__content');
    // Let the established marquee/background owner distinguish a drag
    // from a click. Do not preempt its inert separator/spacing contract.
    if (target === this.view.dom.parentElement ||
        (page && isPageMarqueeBackground(page, target, event.clientX, event.clientY))) return;
    this.exit();
  };

  private overlayClosed = (owner: HTMLElement) => {
    if (owner !== this.view.dom || !this.parked) return;
    const generation = ++this.generation;
    queueMicrotask(() => {
      if (this.disposed || generation !== this.generation || !this.view.dom.isConnected ||
          !inSemanticBlockMode(this.view.state) || hasOwnedOverlayFocusScope(owner)) return;
      const active = this.doc.activeElement;
      if (active === this.view.contentDOM) { this.parked = false; return; }
      if (active === null || active === this.doc.body || active === this.doc.documentElement ||
          this.ownsControl(active)) {
        this.parked = false;
        // Only restore when focus was parked by this editor's control
        // and no newer real owner exists. Never reveal a hidden caret or
        // issue a selection transaction just to regain keyboard input.
        this.view.contentDOM.focus({ preventScroll: true });
      } else this.exit();
    });
  };

  destroy() {
    this.disposed = true;
    this.generation++;
    this.unsubscribe();
    this.doc.removeEventListener('mousedown', this.pointer, true);
    this.doc.removeEventListener('focusin', this.focusIn, true);
    this.doc.removeEventListener('focusout', this.focusOut, true);
  }
}
export const semanticFocusOwnership = ViewPlugin.fromClass(SemanticFocusOwner);
