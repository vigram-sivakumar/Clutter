import { Plugin, PluginKey, TextSelection, NodeSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { ySyncPluginKey } from 'y-prosemirror';

// The mounted task editor uses its normal document and Y history. Only its title
// is editable in this surface. Its body remains available through the task page.
export function inlineTaskTitle(canEdit, onAction) {
  return new Plugin({
    filterTransaction(tr, state) {
      if (!tr.docChanged || tr.getMeta(ySyncPluginKey)?.isChangeOrigin) return true;
      return canEdit() && tr.doc.childCount === state.doc.childCount &&
        state.doc.content.cut(state.doc.firstChild.nodeSize).eq(
          tr.doc.content.cut(tr.doc.firstChild.nodeSize)
        );
    },
    props: {
      decorations(state) {
        const title = state.doc.firstChild;
        return DecorationSet.create(state.doc, [
          Decoration.node(0, title.nodeSize, {
            class: 'editor-block__text',
            ...(!title.content.size ? { 'data-placeholder': 'Task title' } : {}),
          }),
        ]);
      },
      handleKeyDown(view, event) {
        const { $from, empty } = view.state.selection;
        if (!canEdit() || view.composing || event.isComposing ||
          event.altKey || event.metaKey || event.ctrlKey ||
          $from.parent.type.name !== 'title') return false;
        if (event.key === 'Enter') {
          if (!event.shiftKey) onAction(view, $from.parent.content.size ? 'next' : 'paragraph');
          return true;
        }
        if (event.key === 'Backspace' && !event.shiftKey && empty && !$from.parentOffset) {
          onAction(view, 'paragraph');
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        const text = event.clipboardData?.getData('text/plain');
        if (!canEdit() || text === undefined) return false;
        view.dispatch(view.state.tr.insertText(text.replace(/[\r\n]+/g, ' ')));
        return true;
      },
    },
  });
}

const taskAction = new PluginKey('task-block-action');
export const isTaskBlockTransaction = (tr) => tr.getMeta(taskAction) === true;

export function changeTaskBlock(view, position, action, title, nextId) {
  const { state } = view;
  const source = state.doc.nodeAt(position);
  if (source?.type.name !== 'task_block') return null;
  const { blockId, indent, parentId } = source.attrs;
  const tr = state.tr.setMeta(taskAction, true);
  if (action === 'next') {
    const at = position + source.nodeSize;
    tr.insert(at, source.type.create({ blockId: nextId(), taskId: nextId(), indent, parentId }));
    return tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView();
  }
  const inline = (title?.toJSON().content ?? []).map((item) =>
    state.schema.nodeFromJSON(item)
  );
  tr.replaceWith(position, position + source.nodeSize,
    state.schema.nodes.paragraph.create({ blockId, indent, parentId }, inline)
  );
  return tr.setSelection(TextSelection.create(tr.doc, position + 1)).scrollIntoView();
}
