import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { semanticBlockSpan } from './semanticBlockRanges';

/**
 * Isolated experiment for the native CM6 mouse selection seam. The
 * caller must explicitly identify a dedicated root selection lane.
 * No new gutter, handle, pointer capture, drag-to-reorder or layout
 * change is installed here.
 *
 * The normal click/drag path and triple-click extension remain untouched.
 * Do not register in production until native lane geometry, gesture
 * cancellation and semantic paint mode have been verified.
 */
export function semanticBlockMouseSelection(
  isSelectionLane: (view: EditorView, event: MouseEvent) => boolean,
): Extension {
  return EditorView.mouseSelectionStyle.of((view, event) => {
    if (view.state.readOnly || view.composing || event.button !== 0 ||
        event.detail !== 1 || event.shiftKey || event.metaKey ||
        event.ctrlKey || event.altKey || !isSelectionLane(view, event)) {
      return null;
    }

    const target = event.target;
    if (!(target instanceof Element) || target.closest('.cm-editor') !== view.dom) return null;

    const positionAt = (current: MouseEvent) => view.posAndSideAtCoords({
      x: view.contentDOM.getBoundingClientRect().left + 1,
      y: current.clientY,
    }, false).pos;

    const anchor = positionAt(event);
    const initial = semanticBlockSpan(view.state, anchor, anchor);
    if (!initial) return null;
    let invalidated = false;

    return {
      update(update) {
        // An external revision during a drag may split/merge its original
        // block. Do not guess a new anchor or select stale source.
        if (update.docChanged || update.state.readOnly || update.view.composing) {
          invalidated = true;
        }
      },
      get(current, extend, multiple) {
        if (invalidated || extend || multiple) return view.state.selection;
        return semanticBlockSpan(view.state, anchor, positionAt(current)) ?? view.state.selection;
      },
    };
  });
}
