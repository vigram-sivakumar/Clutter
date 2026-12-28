import * as Y from 'yjs';
import { prosemirrorToYXmlFragment } from 'y-prosemirror';
import { sha256, toBase64 } from '@clutter/core';
import { pageRootPrefix } from '../../packages/core/src/root-envelope.ts';
import {
  browserCodec, createEditorReplica, noteSchema, taskSchema, selectBodyBlocks,
} from '@clutter/editor/browser';
import { renderSlashMenu } from '../../packages/ui/src/slash-menu.mjs';
import { renderFormattingToolbar } from '../../packages/ui/src/formatting-toolbar.mjs';

// Initial synthetic import only. Use the real schema, shared envelope prefix and
// library conversion, then hand the root to the unmodified production browser codec.
// Never recreate this document from JSON as the user types. Nothing reaches a Space.
export async function editorSampleRoot(content, { pageId = 'preview-note', kind = 'note', task } = {}) {
  const doc = new Y.Doc();
  try {
    const node = (kind === 'note' ? noteSchema : taskSchema).nodeFromJSON(content);
    node.check();
    const record = doc.getMap('page');
    const fragment = new Y.XmlFragment();
    record.set('content', fragment);
    record.set('properties', new Y.Map());
    doc.getMap('links');
    if (task) record.set('task', task);
    prosemirrorToYXmlFragment(node, fragment);
    const prefix = pageRootPrefix(pageId, kind === 'note' ? 'notes' : 'tasks');
    const update = Y.encodeStateAsUpdate(doc);
    const bytes = new Uint8Array(prefix.length + update.length);
    bytes.set(prefix);
    bytes.set(update, prefix.length);
    return { pageId, kind, head: await sha256(bytes), payload: toBase64(bytes), sequence: 0 };
  } finally {
    doc.destroy();
  }
}

/** Mount the actual editable replica and shared controls into a story-owned host. */
export function mountEditorPreview(target, { sample, readOnly = false, selected = false, onStatus = () => {} }) {
  let disposed = false, replica, view;
  const surface = target.ownerDocument.createElement('div');
  surface.className = 'editor-surface';
  surface.style.width = '100%';
  target.append(surface);
  const destroy = () => {
    disposed = true;
    replica?.destroy();
    surface.remove();
  };
  const ready = editorSampleRoot(sample.content).then((root) => {
    if (disposed) return;
    replica = createEditorReplica(root, () => {}, () => crypto.randomUUID(), {
      codec: browserCodec,
      canEdit: () => !readOnly,
      canRunHistory: () => !readOnly,
      hideTitle: () => true,
      renderSlashMenu,
      renderFormattingToolbar,
      onInsertionError: onStatus,
    });
    view = replica.mount(surface);
    view.dom.setAttribute('role', 'textbox');
    view.dom.setAttribute('aria-label', 'Paragraph editor');
    view.dom.setAttribute('aria-multiline', 'true');
    view.dom.setAttribute('aria-readonly', String(readOnly));
    if (selected) view.dispatch(selectBodyBlocks(view.state, [sample.blockId]));
    return view;
  }).catch((error) => {
    destroy();
    throw error;
  });
  return { ready, destroy };
}
