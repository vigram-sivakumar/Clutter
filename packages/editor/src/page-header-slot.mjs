import { Selection, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

/** A non-document UI host at the canonical title boundary. PM owns both
 * editable document nodes; the caller owns the slot's contents and lifetime. */
export function mountPageHeaderSlot(view, host, focusAtEdge) {
  const previous = { decorations: view.props.decorations, handleKeyDown: view.props.handleKeyDown };
  host.dataset.editorUi = '';
  host.setAttribute('contenteditable', 'false');
  const widget = {
    side: -1,
    stopEvent: () => true,
    ignoreSelection: true,
  };
  view.setProps({
    decorations(state) {
      // Derive the boundary from the live document, not a cached title length.
      const position = state.doc.firstChild.nodeSize;
      return DecorationSet.create(state.doc, [
        Decoration.widget(position, host, widget),
      ]);
    },
    handleKeyDown(current, event) {
      if (current === view && host.isConnected && !host.closest('[inert]') &&
          !event.isComposing && !view.composing && !event.shiftKey && !event.altKey &&
          !event.metaKey && !event.ctrlKey) {
        const { selection } = view.state;
        if (selection instanceof TextSelection && selection.empty && selection.$head.depth === 1) {
          const index = selection.$head.index(0);
          const direction = index === 0 && event.key === 'ArrowDown' ? 'down'
            : index === 1 && event.key === 'ArrowUp' ? 'up' : undefined;
          if (direction && view.endOfTextblock(direction)) {
            const x = view.coordsAtPos(selection.head).left;
            if (focusAtEdge(direction === 'down' ? 'top' : 'bottom', x)) return true;
          }
        }
      }
      return previous.handleKeyDown?.(current, event) ?? false;
    },
  });
  return {
    focusAdjacent(direction, clientX) {
      if (view.isDestroyed || !view.dom.isConnected || view.dom.closest('[inert]')) return false;
      const { state } = view;
      const titleEnd = state.doc.firstChild.nodeSize;
      const edge = direction === 'up'
        ? TextSelection.create(state.doc, titleEnd - 1)
        : Selection.near(state.doc.resolve(titleEnd), 1);
      let selection = edge;
      if (edge instanceof TextSelection) {
        // Use PM's public position mapping for the adjacent visual line, not
        // a DOM caret/selection algorithm for the document.
        const coords = view.coordsAtPos(edge.head);
        const hit = view.posAtCoords({ left: clientX, top: (coords.top + coords.bottom) / 2 });
        if (hit && state.doc.resolve(hit.pos).parent === edge.$head.parent)
          selection = TextSelection.create(state.doc, hit.pos);
      }
      view.dispatch(state.tr.setSelection(selection).setMeta('addToHistory', false).scrollIntoView());
      view.focus();
      return true;
    },
    destroy() {
      if (!view.isDestroyed) view.setProps(previous);
    },
  };
}
