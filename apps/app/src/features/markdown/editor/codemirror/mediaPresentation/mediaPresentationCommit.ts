import type { StateEffect } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { presentationOnlyEdit } from '../image/imageUiState';
import { commitInPlaceBlockEdit } from '../semanticBlockSelection/commitInPlaceBlockEdit';
import { findMediaNodeEndingAt, type MediaPresentationChange } from './mediaPresentationUpdate';

/** Live root widget provenance. An old menu anchor cannot authorize a
 * write to a different occurrence at the same stored document offset. */
export function liveMediaActionSource(view: EditorView, anchor: HTMLElement | null) {
  const widget = anchor?.closest<HTMLElement>('[data-block-range-from][data-block-range-to]');
  if (!widget || !view.contentDOM.contains(widget) || widget.closest('.cm-editor') !== view.dom) return null;
  const from = Number(widget.dataset.blockRangeFrom), to = Number(widget.dataset.blockRangeTo);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > view.state.doc.length) return null;
  const node = findMediaNodeEndingAt(view.state, to);
  return node?.from === from ? { ...node, source: view.state.sliceDoc(from, to), widget } : null;
}

export function commitMediaPresentation(view: EditorView, source: NonNullable<ReturnType<typeof liveMediaActionSource>>,
  changes: MediaPresentationChange, effects: readonly StateEffect<unknown>[] = []): boolean {
  const live = liveMediaActionSource(view, source.widget);
  if (!live || live.kind !== source.kind || live.from !== source.from || live.to !== source.to ||
      live.source !== source.source || (changes.from === changes.to && changes.insert === '')) return false;
  return commitInPlaceBlockEdit(view, {
    before: source, kind: source.kind, scope: 'atomic', targetPolicy: 'preserve-other-selection',
    changes, effects: [...effects, presentationOnlyEdit.of(null)], userEvent: 'input.media.presentation',
  });
}
