import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { Decoration, WidgetType, type ViewUpdate } from '@codemirror/view';

/** Structural projections must observe the published tree, not only source edits. */
export function publishedSyntaxTreeChanged(before: EditorState, after: EditorState): boolean {
  return syntaxTree(before) !== syntaxTree(after);
}

export function structuralMarkerPresentationChanged(update: ViewUpdate): boolean {
  return update.docChanged || update.viewportChanged ||
    publishedSyntaxTreeChanged(update.startState, update.state);
}

/**
 * Source-backed fixed-width marks need a real DOM boundary at their trailing edge
 * when the line has no following content node. Otherwise CM6 can resolve the
 * caret against the natural glyph width rather than the reserved marker box.
 *
 * This is the existing list-marker caret anchor, shared with quote markers.
 * It neither owns source text nor changes the document, selection or history.
 */
class SourceMarkerCaretAnchorWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  override toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.setAttribute('aria-hidden', 'true');
    span.setAttribute('data-source-marker-caret-anchor', '');
    return span;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

const SOURCE_MARKER_CARET_ANCHOR = Decoration.widget({
  widget: new SourceMarkerCaretAnchorWidget(),
  side: 1,
});

export function sourceMarkerCaretAnchor(pos: number) {
  return SOURCE_MARKER_CARET_ANCHOR.range(pos);
}
