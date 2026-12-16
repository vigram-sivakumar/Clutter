import { EditorView } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { Facet, type EditorState, type Extension } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { isTokenEngaged } from './semantic-token/tokenEngagement';
import type { ImageUiState } from './image/imageUiState';
import './blockRangeSelection.css';

const SELECTED_CLASS = 'cm-block-range-selected';
export const BLOCK_RANGE_SELECTOR = '[data-block-range-from][data-block-range-to]';
export const MEDIA_BLOCK_RANGE_SELECTOR = '.cm-media-block' + BLOCK_RANGE_SELECTOR;

/** Nearest editor ownership, independent of source validation. */
export function ownsBlockRangeElement(view: EditorView, element: Element): boolean {
  return element.closest('.cm-editor') === view.dom;
}

/** Marked widgets owned by this editor, never nested editors. */
export function rootBlockRangeElements(view: EditorView): HTMLElement[] {
  return Array.from(view.contentDOM.querySelectorAll<HTMLElement>(BLOCK_RANGE_SELECTOR))
    .filter(element => ownsBlockRangeElement(view, element));
}

/** Lightweight numeric read for presentation. It is not source admission. */
export function readBlockRange(element: HTMLElement): { from: number; to: number } {
  return { from: Number(element.dataset.blockRangeFrom), to: Number(element.dataset.blockRangeTo) };
}

/** Bounded nonempty source span; callers still prove parser identity. */
export function boundedBlockRange(state: EditorState, element: HTMLElement): { from: number; to: number } | null {
  const { from, to } = readBlockRange(element);
  return Number.isInteger(from) && Number.isInteger(to) && from >= 0 &&
    to > from && to <= state.doc.length ? { from, to } : null;
}

/** Resolve an action's nearest marked ancestor, attached to this editor. */
export function attachedBlockRangeElement(view: EditorView, anchor: HTMLElement | null): HTMLElement | null {
  const widget = anchor?.closest<HTMLElement>(BLOCK_RANGE_SELECTOR);
  return widget && view.contentDOM.contains(widget) && ownsBlockRangeElement(view, widget) ? widget : null;
}

/** Renderers contribute source admission, not a second range store.
 * Query the same projection policy even outside the current viewport. */
export const concealedMediaProjection = Facet.define<(state: EditorState, node: SyntaxNode) => boolean>();

export function pendingMediaSource(state: EditorState, node: { from: number; to: number }, ui: ImageUiState): boolean {
  return ui.pendingFirstLeave && !ui.revealed && isTokenEngaged(state, node);
}

/** Renderer-owned, source-backed admission. Query only the requested
 * interval; no viewport DOM or additional selection state is required.
 * A hit includes either boundary because a caret there must not appear
 * inside a replacement. Consumers decide whether a whole canonical unit
 * or only the precise occurrence is required. */
export function concealedMediaSources(state: EditorState, from: number, to: number): readonly { from: number; to: number }[] {
  const predicates = state.facet(concealedMediaProjection);
  if (!predicates.length) return [];
  const matches: { from: number; to: number }[] = [];
  syntaxTree(state).iterate({
    from: Math.max(0, from - 1), to: Math.min(state.doc.length, to + 1),
    enter(node) {
      if ((node.name !== 'Image' && node.name !== 'Embed') || node.to < from || node.from > to) return;
      if (predicates.some(projects => projects(state, node.node))) {
        matches.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  return matches;
}

/** Exact live provenance of a concealed media occurrence, shared by
 * pointer and keyboard entry. A revealed source, nested widget or stale
 * marker cannot masquerade as an atomic root object. */
export function concealedMediaSource(view: EditorView, element: HTMLElement): { from: number; to: number } | null {
  if (!ownsBlockRangeElement(view, element) ||
      !element.matches(MEDIA_BLOCK_RANGE_SELECTOR) ||
      (element.dataset.embedFrom === undefined && element.dataset.imageSourceRevealed !== 'false') ||
      element.dataset.sourceRevealed === 'true' ||
      element.dataset.imageSourceRevealed === 'true') return null;
  return boundedBlockRange(view.state, element);
}

export function intersectsBlockRange(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some(range =>
    !range.empty && from < range.to && to > range.from
  );
}

/** The widget owns its exact source span; no DOM-coordinate inference or
 * independent selection state is needed. Called on creation and reuse. */
export function markBlockRange(element: HTMLElement, view: EditorView, from: number, to: number): void {
  element.dataset.blockRangeFrom = String(from);
  element.dataset.blockRangeTo = String(to);
  element.classList.toggle(SELECTED_CLASS, intersectsBlockRange(view.state, from, to));
}

/** Selection-only updates need not recreate images, PDFs or nested editors.
 * Limit the paint to widgets owned by this editor, not nested note views. */
export function syncBlockRangeSelection(view: EditorView): void {
  for (const element of rootBlockRangeElements(view)) {
    const { from, to } = readBlockRange(element);
    element.classList.toggle(SELECTED_CLASS, intersectsBlockRange(view.state, from, to));
  }
}

export function blockRangeSelection(): Extension {
  return EditorView.updateListener.of(update => {
    if (update.selectionSet || update.docChanged || update.viewportChanged || update.transactions.length) {
      syncBlockRangeSelection(update.view);
    }
  });
}
