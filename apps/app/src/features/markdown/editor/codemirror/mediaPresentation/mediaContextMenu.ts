import type { EditorView } from '@codemirror/view';
import type { MenuPoint } from '@components/menu/MenuAnchor';
import { liveMediaActionSource } from './mediaPresentationCommit';
import { inSemanticBlockMode, selectAtomicBlock } from '../semanticBlockSelection/semanticBlockMode';
import { selectedSemanticBlocks, atomicBlockOwnsSource } from '../semanticBlockSelection/semanticBlockRanges';

/** Capture at the outer occurrence, before passive embedded document
 * children can claim a link or media context. Selection and source proof
 * remain with the existing semantic block owner. */
export function attachMediaContextMenu(container: HTMLElement, view: EditorView, trigger: HTMLElement,
  range: () => { from: number; to: number }, available: () => boolean, open: (point: MenuPoint) => void): void {
  container.addEventListener('contextmenu', event => {
    if (event.defaultPrevented || view.state.readOnly || view.composing || !available() ||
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
