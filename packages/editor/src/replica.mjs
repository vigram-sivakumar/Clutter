import { tableBlockView, tableInteractions, tableAction } from './table-interactions.mjs';
import { tableEditing } from 'prosemirror-tables';
import { dateNodeView } from './date-node-view.mjs';
import { imageBlockView } from './image-block-view.mjs';
import { taskBlockView } from './task-block-view.mjs';
import { inlineTaskTitle, isTaskBlockTransaction } from './task-interactions.mjs';
import { bodyBlockInteractions } from './block-selection.mjs';
import { textFormatting, isFormattingTransaction } from './formatting.mjs';
import { createViewSelectionGuard } from './node-selection-bridge.mjs';
import { objectInteractions } from './object-interactions.mjs';
import { blockIndentation } from './block-indentation.mjs';
import { textBlockInteractions } from './text-block-interactions.mjs';
import { listMarkerPresentation } from './list-markers.mjs';
import {
  blockInsertion,
  isInsertionTransaction,
  insertionWantsFocus,
} from './block-insertion.mjs';
import { titleInteractions } from './title-interactions.mjs';
import { textPlaceholders } from './text-placeholders.mjs';
import { assertBodyRebase } from '../../core/src/editor-rebase.ts';
// Explicit composition adapter: actual PM/Y views over the new runtime port.
// One title/body document; no mirrored React value or second save path.
import * as Y from 'yjs';
import { EditorState, Selection, TextSelection, NodeSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap } from 'prosemirror-commands';
import { ySyncPlugin, ySyncPluginKey, initProseMirrorDoc } from 'y-prosemirror';
import { noteSchema, taskSchema } from './schema.mjs';
import { OriginHistoryContext } from './origin-history-context.mjs';
import { toBase64, Fault } from '../../core/src/contracts.ts';
export function createEditorReplica(
  checkout,
  onLocal,
  nextBlockId = () => crypto.randomUUID(),
  options = {}
) {
  if (options.attachTask && typeof options.renderTaskCheckbox !== 'function')
    throw new Error('TASK_CHECKBOX_RENDERER_REQUIRED');
  if (options.attachTask && typeof options.renderTaskControls !== 'function')
    throw new Error('TASK_CONTROLS_RENDERER_REQUIRED');
  const { read, projection } = options.codec;
  const kind = (k) => (k === 'note' ? 'notes' : 'tasks');
  const doc = read(checkout),
    sourceSchema = checkout.kind === 'note' ? noteSchema : taskSchema,
    schema = sourceSchema,
    fragment = doc.getMap('page').get('content'),
    history = new OriginHistoryContext(fragment, schema),
    views = new Set(),
    remote = Symbol('accepted-root'),
    selectionOwner = Symbol('view-selection-owner');
  const selectionGuard = createViewSelectionGuard(doc, views);
  let disposed = false,
    acceptedBody = projection(doc, kind(checkout.kind)).content;
  const changed = (_update, origin) => {
    if (origin === ySyncPluginKey || origin === history.manager) onLocal();
    options.onProjection?.(projection(doc, kind(checkout.kind)));
  };
  doc.on('update', changed);
  // Native selectionchange can lag a visible click. Before a toolbar bookmark,
  // reconcile only this focused view's text selection through public PM APIs.
  // Cell/node/all selections and another editor's DOM selection remain untouched.
  const adoptVisibleTextSelection = (view) => {
    if (!(view.state.selection instanceof TextSelection) || !view.hasFocus())
      return;
    const root = view.root;
    const selection =
      typeof root.getSelection === 'function'
        ? root.getSelection()
        : view.dom.ownerDocument.getSelection();
    if (
      !selection ||
      selection.rangeCount !== 1 ||
      !selection.anchorNode ||
      !selection.focusNode ||
      !view.dom.contains(selection.anchorNode) ||
      !view.dom.contains(selection.focusNode)
    )
      return;
    let next;
    try {
      const anchor = view.posAtDOM(
        selection.anchorNode,
        selection.anchorOffset
      );
      const head = view.posAtDOM(selection.focusNode, selection.focusOffset);
      next = TextSelection.between(
        view.state.doc.resolve(anchor),
        view.state.doc.resolve(head)
      );
    } catch {
      return;
    } // Unmapped/retired DOM cannot replace valid model state.
    if (!next.eq(view.state.selection))
      view.dispatch(
        view.state.tr.setSelection(next).setMeta('addToHistory', false)
      );
  };
  const runOwnHistory = (view, direction, historyOptions = {}) => {
    if ((options.canRunHistory ?? options.canEdit)?.() === false) return false;
    view = views.has(view) ? view : views.values().next().value;
    const state = view?.state ?? EditorState.create({
      schema,
      doc: initProseMirrorDoc(fragment, schema).doc,
    });
    if (view && historyOptions.preserveSelection) adoptVisibleTextSelection(view);
    // Toolbar commands retain this view's current caret/range, mapped through Y.
    // Keyboard undo keeps its established edit-bookmark restoration behavior.
    const bookmark = historyOptions.preserveSelection
      ? history.bookmark(view?.state ?? state)
      : undefined;
    const changed = selectionGuard.run(() =>
      history.run(direction, view?.state ?? state)
    );
    if (!changed && history.blocked) options.onHistoryRefused?.('Cannot undo this table change because its cells changed in another view.');
    if (changed && view)
      history.restore(view.state, (tr) => view.dispatch(tr), bookmark);
    return changed;
  };
  const historySource = { run: runOwnHistory, manager: history.manager, blocked: () => history.blocked };
  const recordHistory = ({ origin, type }) => {
    if (type === 'undo' && origin === ySyncPluginKey)
      options.orderedHistory?.record(historySource);
  };
  history.manager.on('stack-item-added', recordHistory);
  const runHistory = (view, direction, historyOptions) => {
    if (!views.has(view)) throw new Fault('WRONG_CONTEXT_VIEW');
    if ((options.canRunHistory ?? options.canEdit)?.() === false) return false;
    return options.orderedHistory
      ? options.orderedHistory.run(direction, view, historyOptions)
      : runOwnHistory(view, direction, historyOptions);
  };
  return {
    delta(base) {
      const accepted = read(base);
      try {
        return toBase64(
          Y.encodeStateAsUpdate(doc, Y.encodeStateVector(accepted))
        );
      } finally {
        accepted.destroy();
      }
    },
    applyRemote(root, { ownSave = false, accepted: acceptedRoot = false } = {}) {
      if (root.pageId !== checkout.pageId || root.kind !== checkout.kind)
        throw new Fault('WRONG_DESTINATION');
      const accepted = read(root);
      try {
        const acceptedProjection = projection(accepted, kind(checkout.kind));
        const next = acceptedProjection.content;
        assertBodyRebase(
          acceptedBody,
          projection(doc, kind(checkout.kind)).content,
          next,
          ownSave
        );
        selectionGuard.run(() =>
          Y.applyUpdate(doc, Y.encodeStateAsUpdate(accepted), remote)
        );
        acceptedBody = next;
        if (acceptedRoot) options.onAcceptedProjection?.(acceptedProjection, root);
      } finally {
        accepted.destroy();
      }
    },
    mount(target) {
      if (disposed) throw new Fault('CONTEXT_DISPOSED');
      let view;
      const blockViews = new WeakMap();
      const initialDocument = initProseMirrorDoc(fragment, schema).doc;
      const focusSelectedTask = () => {
        const selection = view.state.selection;
        if (selection instanceof NodeSelection && selection.node.type.name === 'task_block')
          blockViews.get(view.nodeDOM(selection.from))?.focus();
      };
      view = new EditorView(options.inlineTitle ? { mount: target } : target, {
        editable: options.canEdit,
        ...(options.inlineTitle ? {
          attributes: { class: 'inline-task-title inline-task-editor', role: 'textbox', 'aria-label': 'Task title' },
        } : {}),
        nodeViews: {
          ...(options.formatDateMention ? { date: (node, parent) => dateNodeView(node, parent, { format: options.formatDateMention, watch: options.watchCalendarDay }) } : {}),
          table: (node, parent, getPos) => tableBlockView(node, parent, getPos, {
            nextId: nextBlockId, canEdit: options.canEdit,
          }),
          ...(options.imageSource && schema.nodes.image_block ? {
            image_block: (node, parent) => imageBlockView(node, parent, {
              source: options.imageSource,
              watch: options.watchImages,
              renderControls: options.renderImageControls,
              canEdit: options.canEdit,
            }),
          } : {}),
          ...(options.attachTask && schema.nodes.task_block ? {
            task_block(node, parent, getPos) {
              const block = taskBlockView(node, parent, getPos, {
                attach: options.attachTask,
                open: options.openTask,
                nextId: nextBlockId,
                canEdit: options.canEdit,
                renderCheckbox: options.renderTaskCheckbox,
                renderControls: options.renderTaskControls,
              });
              blockViews.set(block.dom, block);
              return block;
            },
          } : {}),
        },
        handleScrollToSelection: options.handleScrollToSelection,
        state: EditorState.create({
          schema,
          doc: initialDocument,
          ...(options.hideTitle?.() ? { selection: Selection.near(initialDocument.resolve(initialDocument.firstChild.nodeSize), 1) } : {}),
          plugins: [
            ySyncPlugin(fragment),
            history.plugin(),
            textPlaceholders({ hideTitle: options.hideTitle, inlineTitle: !!options.inlineTitle }),
            ...(options.inlineTitle ? [
              inlineTaskTitle(options.canEdit, options.inlineTitle),
              keymap({
                'Mod-a': (state, dispatch) => {
                  dispatch?.(state.tr.setSelection(TextSelection.create(
                    state.doc, 1, state.doc.firstChild.nodeSize - 1
                  )));
                  return true;
                },
              }),
            ] : [
            listMarkerPresentation(),
            tableInteractions({ canEdit: options.canEdit }),
            bodyBlockInteractions({
              canEdit: options.canEdit,
              nextId: nextBlockId,
              stopCapturing: () => history.manager.stopCapturing(),
            }),
            textFormatting({
              canEdit: options.canEdit,
              renderToolbar: options.renderFormattingToolbar,
            }),
            blockInsertion({
              nextId: nextBlockId,
              canEdit: options.canEdit,
              renderMenu: options.renderSlashMenu,
              insertionPolicies: options.insertionPolicies,
              enableTask: !!options.attachTask,
              requestImage: options.requestImage,
              onInsertionError: options.onInsertionError,
              schema,
            }),
            objectInteractions({
              nextId: nextBlockId,
              canEdit: options.canEdit,
              stopCapturing: () => history.manager.stopCapturing(),
            }),
            blockIndentation({
              canEdit: options.canEdit,
              stopCapturing: () => history.manager.stopCapturing(),
            }),
            textBlockInteractions({
              nextId: nextBlockId,
              canEdit: options.canEdit,
              stopCapturing: () => history.manager.stopCapturing(),
            }),
            titleInteractions(nextBlockId, options.canEdit, options.hideTitle),
            tableEditing({ allowTableNodeSelection: true }),
            ]),
            keymap({
              'Mod-z': () => {
                runHistory(view, 'undo');
                return true;
              },
              'Mod-Shift-z': () => {
                runHistory(view, 'redo');
                return true;
              },
            }),
            keymap(baseKeymap),
          ],
        }),
        dispatchTransaction(tr) {
          selectionGuard.preservePresentation(this, tr);
          if (
            tr.docChanged &&
            !tr.getMeta(ySyncPluginKey)?.isChangeOrigin &&
            options.canEdit?.() === false
          )
            return;
          if (tr.docChanged && !tr.getMeta(ySyncPluginKey)?.isChangeOrigin)
            options.orderedHistory?.beforeEdit(historySource);
          // Assign block identities inside the original user transaction. An appended
          // doc-changing transaction would observe a PM state not yet written to Y.
          if (tr.docChanged && !tr.getMeta(ySyncPluginKey)?.isChangeOrigin) {
            const seen = new Set();
            tr.doc.descendants((node, pos) => {
              if (!node.isBlock) return;
              let id = node.attrs.blockId;
              if (!id || seen.has(id)) {
                id = nextBlockId();
                tr.setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  blockId: id,
                });
              }
              seen.add(id);
            });
          }
          const taskAction = isTaskBlockTransaction(tr);
          const localAction =
            (taskAction || tr.getMeta(tableAction) || isInsertionTransaction(tr) || isFormattingTransaction(tr)) &&
            !tr.getMeta(ySyncPluginKey)?.isChangeOrigin;
          if (localAction) history.manager.stopCapturing();
          if (tr.docChanged)
            selectionGuard.run(() => this.updateState(this.state.apply(tr)));
          else this.updateState(this.state.apply(tr));
          if (localAction) {
            history.manager.stopCapturing();
            if (taskAction || insertionWantsFocus(tr) || isFormattingTransaction(tr))
              this.focus();
            if (taskAction || isInsertionTransaction(tr)) focusSelectedTask();
          }
        },
      });
      views.add(view);
      const destroy = view.destroy.bind(view);
      view.destroy = () => {
        views.delete(view);
        destroy();
      };
      return view;
    },
    captureSelection(view) {
      if (!views.has(view)) throw new Fault('WRONG_CONTEXT_VIEW');
      adoptVisibleTextSelection(view);
      return Object.freeze({
        owner: selectionOwner,
        bookmark: history.bookmark(view.state),
      });
    },
    restoreSelection(view, value) {
      if (!views.has(view) || value?.owner !== selectionOwner)
        throw new Fault('WRONG_CONTEXT_VIEW');
      return history.restore(
        view.state,
        (tr) => view.dispatch(tr),
        value.bookmark
      );
    },
    history: runHistory,
    stopCapturing: () => history.manager.stopCapturing(),
    clearHistory() {
      options.orderedHistory?.clear(historySource);
      history.manager.clear();
    },
    destroy() {
      if (disposed) return;
      for (const view of [...views]) view.destroy();
      doc.off('update', changed);
      options.orderedHistory?.clear(historySource);
      history.manager.off('stack-item-added', recordHistory);
      history.destroy();
      selectionGuard.destroy();
      doc.destroy();
      disposed = true;
    },
    // Composition-only diagnostics, never a storage authority.
    projection: () => projection(doc, kind(checkout.kind)),
  };
}
