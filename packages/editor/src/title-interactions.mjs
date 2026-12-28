import { Plugin, Selection, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { ySyncPluginKey } from 'y-prosemirror';
import { BodyBlockSelection } from './body-selection.mjs';

function isEmptyParagraph(node) {
  return node?.type.name === 'paragraph' && node.content.size === 0;
}

/** Daily Notes retain the schema's immutable empty title, but render their
 * date in the surrounding UI. The editor's visible/editable surface is body only. */
export function titleInteractions(nextId, canEdit, hideTitle) {
  return new Plugin({
    // A locked title never changes through a local edit; accepted remote updates still apply.
    filterTransaction(tr, state) {
      if (!tr.docChanged || tr.getMeta(ySyncPluginKey)?.isChangeOrigin || !hideTitle?.()) return true;
      return state.doc.firstChild.eq(tr.doc.firstChild);
    },
    appendTransaction(_transactions, _previous, state) {
      if (!hideTitle?.() || !(state.selection instanceof TextSelection)) return null;
      const boundary = state.doc.firstChild.nodeSize;
      const { anchor, head } = state.selection;
      if (anchor >= boundary && head >= boundary) return null;
      const body = Selection.near(state.doc.resolve(boundary), 1);
      const selection = body instanceof TextSelection
        ? TextSelection.between(state.doc.resolve(anchor < boundary ? body.from : anchor),
          state.doc.resolve(head < boundary ? body.from : head)) : body;
      return state.tr.setSelection(selection).setMeta('addToHistory', false);
    },
    props: {
      decorations(state) {
        const title = state.doc.firstChild;
        if (hideTitle?.())
          return DecorationSet.create(state.doc, [
            Decoration.node(0, title.nodeSize, {
              contenteditable: 'false',
              'data-title-hidden': 'true',
              'aria-hidden': 'true',
              hidden: 'hidden',
            }),
          ]);
        if (title.content.size) return null;
        return DecorationSet.create(state.doc, [
          Decoration.node(0, title.nodeSize, {
            'data-placeholder': 'New note',
          }),
        ]);
      },
      handleKeyDown(view, event) {
        if (canEdit?.() === false || event.isComposing || view.composing)
          return false;
        const { state } = view,
          { $from, empty } = state.selection;
        if ($from.parent.type.name === 'title' && event.key === 'Enter') {
          if (event.shiftKey) return true;
          if (event.altKey || event.metaKey || event.ctrlKey) return false;
          const start = state.doc.firstChild.nodeSize;
          let tr = state.tr;
          if (
            state.doc.childCount !== 2 ||
            !isEmptyParagraph(state.doc.lastChild)
          )
            tr = tr.insert(
              start,
              state.schema.nodes.paragraph.create({ blockId: nextId() })
            );
          view.dispatch(
            tr
              .setSelection(TextSelection.create(tr.doc, start + 1))
              .scrollIntoView()
          );
          return true;
        }
        if (
          event.key === 'Backspace' &&
          empty &&
          $from.parent.type.name === 'paragraph' &&
          $from.parentOffset === 0 &&
          $from.index(0) === 1
        ) {
          if (hideTitle?.()) return true;
          view.dispatch(
            state.tr
              .setSelection(
                TextSelection.create(
                  state.doc,
                  state.doc.firstChild.nodeSize - 1
                )
              )
              .setMeta('addToHistory', false)
          );
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        if (
          canEdit?.() === false ||
          view.state.selection.$from.parent.type.name !== 'title'
        )
          return false;
        const text = event.clipboardData?.getData('text/plain');
        if (typeof text !== 'string' || !/[\r\n]/.test(text)) return false;
        const lines = text.replace(/\r\n?/g, '\n').split('\n');
        const { state } = view;
        const last = state.doc.lastChild;
        const trailingParagraph = isEmptyParagraph(last) ? last : null;
        const blocks = lines.map((line, index) =>
          state.schema.nodes.paragraph.create(
            index === 0 && trailingParagraph
              ? trailingParagraph.attrs
              : { blockId: nextId() },
            line ? state.schema.text(line) : null
          )
        );
        const end = state.doc.content.size;
        const start = trailingParagraph
          ? end - trailingParagraph.nodeSize
          : end;
        const tr = state.tr.replaceWith(start, end, blocks);
        view.dispatch(
          tr.setSelection(
            new BodyBlockSelection(
              tr.doc,
              blocks.map((block) => block.attrs.blockId)
            )
          )
        );
        // Scroll the first pasted block in its existing pane, without a remount.
        view.dom
          .querySelector(`[data-block-id="${blocks[0].attrs.blockId}"]`)
          ?.scrollIntoView?.({ block: 'nearest' });
        return true;
      },
    },
  });
}
