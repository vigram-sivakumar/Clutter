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
  | { kind: 'pdf'; resourceId: string };
export type LockedMediaAccess = (target: LockedMediaTarget) => boolean;
export const lockedMediaAccess = Facet.define<LockedMediaAccess, LockedMediaAccess>({
  combine: grants => grants[0] ?? (() => false),
});

/** Capture at the outer occurrence, before passive embedded document
 * children can claim a link or media context. Selection and source proof
 * remain with the existing semantic block owner. */
export function attachMediaContextMenu(container: HTMLElement, view: EditorView, trigger: HTMLElement,
  range: () => { from: number; to: number }, available: () => boolean, open: (point: MenuPoint) => void, lockedTarget?: LockedMediaTarget): void {
  container.addEventListener('contextmenu', event => {
    if (event.defaultPrevented || (view.state.readOnly && (!lockedTarget || !view.state.facet(lockedMediaAccess)(lockedTarget))) ||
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
