import { WidgetType } from '@codemirror/view';

/**
 * Zero-content boundary after a source-backed block marker at physical EOL.
 * CM6 coordsAtPos can resolve the trailing boundary of a mark via a DOM Range
 * over its natural glyph width rather than the mark's reserved CSS footprint.
 * The existing list solution supplies the real, empty boundary that a
 * non-empty item gets from its following content. Quotes use the identical
 * primitive. It is not a replacement widget, gutter, source character,
 * transaction filter, or alternative selection owner.
 */
class MarkerContentCaretAnchorWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  override toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.setAttribute('aria-hidden', 'true');
    return span;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

export const MARKER_CONTENT_CARET_ANCHOR = new MarkerContentCaretAnchorWidget();
