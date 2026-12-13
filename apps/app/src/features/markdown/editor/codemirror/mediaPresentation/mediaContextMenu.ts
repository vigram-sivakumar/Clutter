import { Facet } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { MenuPoint } from '@components/menu/MenuAnchor';
import { liveMediaActionSource } from './mediaPresentationCommit';
import { inSemanticBlockMode, selectAtomicBlock } from '../semanticBlockSelection/semanticBlockMode';
import { selectedSemanticBlocks, atomicBlockOwnsSource } from '../semanticBlockSelection/semanticBlockRanges';

/** Host-owned, live access to existing media in an explicitly locked note.
 * No grant is installed in a passive document or ordinary read-only root. */
export type LockedMediaTarget =
  | { kind: 'image'; url: string; copyUrl?: string }
  | { kind: 'pdf'; resourceId: string }
  | { kind: 'note'; pageId: string }
  | { kind: 'code' };
export type LockedMediaAccess = (target: LockedMediaTarget) => boolean;
export const lockedMediaAccess = Facet.define<LockedMediaAccess, LockedMediaAccess>({
  combine: grants => grants[0] ?? (() => false),
});

/** Presentation only. The mounted control holds its target and refresh
 * callback, never a cached permission or another resource lookup. Weak
 * ownership follows the DOM retained by CM6's equal/updateDOM widgets. */
const lockedControlRefresh = new WeakMap<HTMLElement, () => void>();

export function registerLockedMenuControl(view: EditorView, control: HTMLElement,
  target: LockedMediaTarget, available: () => boolean): void {
  const refresh = () => {
    control.dataset.lockedMediaMenu = String(view.state.readOnly &&
      view.state.facet(lockedMediaAccess)(target) && available());
  };
  lockedControlRefresh.set(control, refresh);
  refresh();
}

export function refreshLockedMediaControls(view: EditorView): void {
  for (const control of view.contentDOM.querySelectorAll<HTMLElement>('[data-locked-media-menu]')) {
    if (control.closest('.cm-editor') === view.dom) lockedControlRefresh.get(control)?.();
  }
}

/** Capture at the outer occurrence, before passive embedded document
 * children can claim a link or media context. Selection and source proof
 * remain with the existing semantic block owner. */
export function attachMediaContextMenu(container: HTMLElement, view: EditorView, trigger: HTMLElement,
  range: () => { from: number; to: number }, available: () => boolean, open: (point: MenuPoint) => void,
  lockedTarget?: LockedMediaTarget, lockedControl?: HTMLElement): void {
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  const allowedWhenLocked = () => !!lockedTarget && view.state.facet(lockedMediaAccess)(lockedTarget) && available();
  if (lockedControl && lockedTarget) registerLockedMenuControl(view, lockedControl, lockedTarget, available);
  container.addEventListener('contextmenu', event => {
    if (event.defaultPrevented || (view.state.readOnly && !allowedWhenLocked()) ||
        view.composing || !available() ||
        !view.contentDOM.contains(container) || container.closest('.cm-editor') !== view.dom) return;
    const live = liveMediaActionSource(view, trigger);
    const expected = range();
    if (!live || live.widget !== container || live.from !== expected.from || live.to !== expected.to) return;
    event.preventDefault();
    event.stopPropagation();
    // A right click is not modifier-toggle selection or a scroll request.
    selectAtomicBlock(view, live.from, live.to, { shiftKey: false, ctrlKey: false, metaKey: false });
    if (!inSemanticBlockMode(view.state) ||
        !selectedSemanticBlocks(view.state)?.some(block => atomicBlockOwnsSource(view.state, block, live)) ||
        !liveMediaActionSource(view, trigger)) return;
    open({ x: event.clientX, y: event.clientY });
  }, true);
}
