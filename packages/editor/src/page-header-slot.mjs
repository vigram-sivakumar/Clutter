import { Selection, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

/** Non-document UI hosts at the canonical title boundary. PM owns both
 * editable document nodes; the caller owns each host's contents and lifetime.
 * `description` (optional) sits first, then `divider` (optional) after it; `actions` (optional) sits at the right of
 * the title. One
 * owner mounts both so they cannot overwrite each other's decorations. */
export function mountPageHeaderSlot(view, { description, divider, actions, titleHidden = false } = {}, focusAtEdge = () => false) {
  const previous = { decorations: view.props.decorations, handleKeyDown: view.props.handleKeyDown };
  const host = description;
  for (const node of [description, divider, actions]) {
    if (!node) continue;
    node.dataset.editorUi = '';
    node.setAttribute('contenteditable', 'false');
  }
  const widget = (side) => ({ side, stopEvent: () => true, ignoreSelection: true });
  view.setProps({
    decorations(state) {
      // Derive the boundary from the live document, not a cached title length.
      const position = state.doc.firstChild.nodeSize;
      const widgets = [];
      // Before the title: the host floats to the right of it, so the title text wraps around it.
      if (actions) widgets.push(Decoration.widget(0, actions, widget(-1)));
      if (description) widgets.push(Decoration.widget(position, description, widget(-1)));
      if (divider) widgets.push(Decoration.widget(position, divider, widget(1)));
      return DecorationSet.create(state.doc, widgets);
    },
    handleKeyDown(current, event) {
      if (host && current === view && host.isConnected && !host.closest('[inert]') &&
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
      if (titleHidden && direction === 'up') return false;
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
