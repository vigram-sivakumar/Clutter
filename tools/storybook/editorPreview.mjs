import * as Y from 'yjs';
import React, { useState } from 'react';
import { prosemirrorToYXmlFragment } from 'y-prosemirror';
import { sha256, toBase64 } from '@clutter/core';
import { pageRootPrefix } from '../../packages/core/src/root-envelope.ts';
import {
  browserCodec, createEditorReplica, noteSchema, taskSchema, selectBodyBlocks, OrderedHistory,
} from '@clutter/editor/browser';
import { renderSlashMenu } from '../../packages/ui/src/slash-menu.mjs';
import { renderFormattingToolbar } from '../../packages/ui/src/formatting-toolbar.mjs';
import { renderTaskCheckbox } from '../../packages/ui/src/features/tasks/renderTaskCheckbox.mjs';
import { renderTaskControls } from '../../packages/ui/src/features/tasks/renderTaskControls.mjs';
import { renderImageControls } from '../../packages/ui/src/features/page/renderImageControls.mjs';
import { SchedulePill } from '../../packages/ui/src/components/schedule-picker/SchedulePill.jsx';

// Controlled presentation sample only; no due field is written to the task root.
function PreviewTaskSchedule({ initialValue, disabled }) {
  const [value, setValue] = useState(initialValue);
  return React.createElement(SchedulePill, { value, onChange: setValue, disabled });
}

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

// The real NodeView's host interface over controlled sample metadata. This adapter
// does not implement task commands, saving, recurrence or accepted-state history.
// Title text remains in real replicas, retained until the entire fixture is disposed.
function taskPreviewBindings(samples, readOnly, orderedHistory) {
  let disposed = false;
  const entries = new Map();
  const pending = new Set();
  const attempts = new Set();
  return {
    async attach({ taskId, target, render, action }) {
      const sample = samples[taskId];
      if (!sample || disposed) throw Error('Task is unavailable in this preview.');
      if (sample.mode === 'loading') {
        await new Promise((_resolve, reject) => pending.add(reject));
      }
      if (sample.mode === 'retry' && !attempts.has(taskId)) {
        attempts.add(taskId);
        throw Error('Preview attachment failure.');
      }
      let entry = entries.get(taskId);
      if (!entry) {
        entry = { state: { ...sample.state }, renderers: new Set(), views: new Map() };
        entries.set(taskId, entry);
        entry.editable = () => !disposed && !readOnly && entry.state.active && sample.mode !== 'busy';
        entry.publish = (projection) => {
          const snapshot = { ...projection, task: entry.state };
          for (const listener of entry.renderers) listener(snapshot);
        };
        entry.ready = editorSampleRoot(sample.content, { pageId: taskId, kind: 'task', task: sample.state })
          .then((root) => {
            if (disposed) return;
            entry.replica = createEditorReplica(root, () => {}, () => crypto.randomUUID(), {
              codec: browserCodec,
              orderedHistory,
              canEdit: entry.editable,
              canRunHistory: () => !disposed && !readOnly,
              inlineTitle: (view, next) => entry.views.get(view)?.(view, next),
              onProjection: entry.publish,
            });
          });
      }
      await entry.ready;
      if (disposed || !target.isConnected) throw Error('Preview was disposed.');
      const view = entry.replica.mount(target);
      view.dom.setAttribute('aria-readonly', String(!entry.editable()));
      entry.views.set(view, action);
      entry.renderers.add(render);
      render({ ...entry.replica.projection(), task: entry.state });
      let released = false;
      return {
        focus: () => view.focus(),
        busy: () => disposed || readOnly || sample.mode === 'busy',
        needsRetry: () => false,
        async update(patch) {
          if (disposed || released || readOnly || sample.mode === 'busy') return false;
          // Illustrative controlled inputs only; production uses Core task.update.
          if (patch?.completed !== undefined)
            entry.state = { ...entry.state, completed: patch.completed };
          if (patch?.convert === 'page') entry.state = { ...entry.state, pageEnabled: true };
          for (const current of entry.views.keys()) {
            current.setProps({});
            current.dom.setAttribute('aria-readonly', String(!entry.editable()));
          }
          entry.publish(entry.replica.projection());
          return true;
        },
        // No save takes place in a story; retain the real title/parent interaction.
        async afterTitleSaved(next) { if (!released && entry.editable() && !entry.state.pageEnabled) next(); },
        destroy() {
          if (released) return;
          released = true;
          entry.renderers.delete(render);
          entry.views.delete(view);
          view.destroy();
        },
      };
    },
    destroy() {
      disposed = true;
      for (const reject of pending) reject(Error('Preview was disposed.'));
      pending.clear();
      for (const entry of entries.values()) entry.replica?.destroy();
      entries.clear();
    },
  };
}

/** Mount the actual editable replica and shared controls into a story-owned host. */
export function mountEditorPreview(target, {
  sample, readOnly = false, selected = false, hasContent = false, onStatus = () => {}, onOpen = () => {},
}) {
  let disposed = false, replica, view;
  const orderedHistory = sample.tasks ? new OrderedHistory() : undefined;
  const tasks = sample.tasks ? taskPreviewBindings(sample.tasks, readOnly, orderedHistory) : undefined;
  const surface = target.ownerDocument.createElement('div');
  surface.className = 'editor-surface';
  surface.style.width = '100%';
  target.append(surface);
  const destroy = () => {
    disposed = true;
    replica?.destroy();
    tasks?.destroy();
    surface.remove();
  };
  const ready = editorSampleRoot(sample.content).then((root) => {
    if (disposed) return;
    replica = createEditorReplica(root, () => {}, () => crypto.randomUUID(), {
      codec: browserCodec,
      canEdit: () => !readOnly,
      canRunHistory: () => !readOnly,
      orderedHistory,
      hideTitle: () => true,
      renderSlashMenu,
      renderFormattingToolbar,
      onInsertionError: onStatus,
      ...(sample.images ? {
        imageSource: (attachmentId) => sample.images[attachmentId],
        ...(!readOnly ? { renderImageControls: (options) => renderImageControls({
          ...options,
          onReplace: () => onOpen('Replace image requested (preview only)'),
          onDownload: () => onOpen('Download image requested (preview only)'),
          onRemove: () => onOpen('Delete image requested (preview only)'),
        }) } : {}),
      } : {}),
      ...(tasks ? {
        attachTask: (options) => tasks.attach(options), openTask: onOpen, renderTaskCheckbox,
        renderTaskControls: (options) => {
          const presentation = sample.tasks[options.taskId]?.presentation;
          return renderTaskControls({
            ...options, progress: presentation?.progress, hasContent,
            renderDetails: presentation?.schedule !== undefined
              ? ({ disabled }) => React.createElement(PreviewTaskSchedule, {
                initialValue: presentation.schedule, disabled: disabled || readOnly,
              }) : undefined,
          });
        },
      } : {}),
    });
    view = replica.mount(surface);
    view.dom.setAttribute('role', tasks || sample.images ? 'group' : 'textbox');
    view.dom.setAttribute('aria-label', sample.editorLabel ?? (tasks ? 'Task block editor' : 'Paragraph editor'));
    if (!tasks && !sample.images) {
      view.dom.setAttribute('aria-multiline', 'true');
      view.dom.setAttribute('aria-readonly', String(readOnly));
    }
    if (selected) view.dispatch(selectBodyBlocks(view.state, sample.selectedBlockIds ?? [sample.blockId]));
    return view;
  }).catch((error) => {
    destroy();
    throw error;
  });
  return { ready, destroy };
}
