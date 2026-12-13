import { EditorSelection, type StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { getImageUiState, setImageUiState, presentationOnlyEdit } from '../image/imageUiState';
import { setSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { commitInPlaceBlockEdit } from '../semanticBlockSelection/commitInPlaceBlockEdit';
import { findMediaNodeEndingAt, type MediaPresentationChange } from './mediaPresentationUpdate';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { atomicBlockForSource } from '../semanticBlockSelection/semanticBlockRanges';
import { attachedBlockRangeElement, boundedBlockRange } from '../blockRangeSelection';
import { findVerticalScrollAncestor } from '../selectionDragScroll';
import { revealRootCaret } from '../caretReveal';
import { focusEditorIfNeeded } from '../editorFocus';

/** Live root widget provenance. An old menu anchor cannot authorize a
 * write to a different occurrence at the same stored document offset. */
export function liveMediaActionSource(view: EditorView, anchor: HTMLElement | null) {
  const widget = attachedBlockRangeElement(view, anchor);
  if (!widget) return null;
  const range = boundedBlockRange(view.state, widget);
  if (!range) return null;
  const { from, to } = range;
  const node = findMediaNodeEndingAt(view.state, to);
  return node?.from === from ? { ...node, source: view.state.sliceDoc(from, to), widget } : null;
}

/** Explicit reveal/hide of the attached occurrence, never a document write.
 * A reveal exits atomic selection and puts the caret at the raw source end. */
export function toggleMediaSource(view: EditorView, anchor: HTMLElement | null): boolean {
  if (view.state.readOnly || !view.state.facet(EditorView.editable) || view.composing) return false;
  const source = liveMediaActionSource(view, anchor);
  if (!source) return false;
  const ui = getImageUiState(view.state, source.from, source.to);
  const revealing = !ui.revealed;
  view.dispatch({
    effects: [
      setImageUiState.of({ pos: source.from, to: source.to, state: { ...ui, revealed: revealing } }),
      ...(revealing ? [setSemanticBlockMode.of(false)] : []),
    ],
    // At the source/widget boundary prefer the preceding text, not the
    // following preview's geometry. The page owner measures after reveal.
    selection: revealing ? EditorSelection.cursor(source.to, -1) : undefined,
    scrollIntoView: revealing && !findVerticalScrollAncestor(view.dom),
  });
  if (revealing && view.state.selection.ranges.length === 1 && view.state.selection.main.empty && view.state.selection.main.head === source.to &&
      getImageUiState(view.state, source.from, source.to).revealed) {
    focusEditorIfNeeded(view);
    revealRootCaret(view, () => !view.state.readOnly && view.state.facet(EditorView.editable) && !view.composing &&
      getImageUiState(view.state, source.from, source.to).revealed);
  }
  return true;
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

/** Convert only the live note embed occurrence, never the source note. */
export function commitNoteEmbedToWikiLink(view: EditorView, anchor: HTMLElement | null): boolean {
  const source = liveMediaActionSource(view, anchor);
  if (!source || source.kind !== 'Embed' || !source.widget.matches('.cm-note-embed, .cm-invalid-embed[data-invalid-note-embed="true"]') ||
      !source.source.startsWith('![[')) return false;
  const state = view.state;
  const changes = { from: source.from, to: source.from + 1, insert: '' };
  if (!inSemanticBlockMode(state)) return commitInPlaceBlockEdit(view, {
    before: source, kind: 'Embed', scope: 'atomic', targetPolicy: 'preserve-other-selection',
    changes, userEvent: 'input.embed.convert',
  });
  const block = atomicBlockForSource(state, source);
  if (!block || block.kind !== 'Embed') return false;
  return commitInPlaceBlockEdit(view, {
    before: { from: block.from, to: block.to, source: state.sliceDoc(block.from, block.to) },
    kind: 'Embed', scope: 'canonical', transition: 'embed-to-wikilink',
    targetPolicy: 'preserve-other-selection', changes, userEvent: 'input.embed.convert',
  });
}
