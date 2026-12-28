import { renderFormattingToolbar } from './formatting-toolbar.mjs';
import { renderSlashMenu } from './slash-menu.mjs';
import { renderTaskCheckbox } from './features/tasks/renderTaskCheckbox.mjs';
import { renderTaskControls } from './features/tasks/renderTaskControls.mjs';
import { EditorSession, EditingContextRegistry, sha256, toBase64, MAX_ASSET_BYTES, projectPageSummary } from '@clutter/core';
import { createEditorReplica, browserCodec, OrderedHistory } from '@clutter/editor/browser';
import { formatDateMention } from './components/calendar/dates/dateDisplay.mjs';
import { watchCalendarDay } from './components/calendar/dates/dateClock.mjs';
import { imageFileMime } from './components/image-picker/imageFileMime.mjs';
function chooseImageFile(document) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = false;
    input.hidden = true;
    const finish = (file) => { input.remove(); resolve(file); };
    input.addEventListener('change', () => finish(input.files?.[0]), { once: true });
    input.addEventListener('cancel', () => finish(), { once: true });
    document.body.append(input);
    input.click();
  });
}
export class EditorWorkspace {
  constructor({
    client,
    spaceId,
    pageId,
    windowId,
    onStatus = () => {},
    onChanged = () => {},
    onAccepted = () => {},
    onTaskChanged = () => {},
    nextId = () => crypto.randomUUID(),
    viewOptions = {},
    openTask,
    pickImage = chooseImageFile,
    isReadOnly = () => false,
    mediaUrl,
    hideTitle = () => false,
  }) {
    Object.assign(this, {
      client,
      spaceId,
      pageId,
      windowId,
      onStatus,
      onChanged,
      onAccepted,
      onTaskChanged,
      nextId,
      viewOptions,
      openTask,
      pickImage,
      isReadOnly,
      mediaUrl,
      hideTitle,
    });
    this.views = new Map();
    this.mountTasks = new Set();
    this.mountTickets = new Map();
    this.bookmarks = new Map();
    this.viewports = new Map();
    this.contexts = new Map();
    this.scopes = new Map();
    this.timers = new Map();
    this.frozen = false;
    this.closing = null;
    this.safeToRelease = false;
    this.inlineTasks = new Map();
    this.histories = new Map();
    this.taskCommands = new Map();
    this.taskActions = new Map();
    this.imagePreparations = new Map();
    this.imageRefreshers = new Set();
    this.registry = new EditingContextRegistry(async (scope) => {
      const inline = this.inlineTasks.get(scope.contextId);
      const orderedHistory = inline
        ? this.histories.get(inline.parent)
        : new OrderedHistory();
      if (!inline) this.histories.set(scope.contextId, orderedHistory);
      const session = await EditorSession.open({
        client,
        ...scope,
        nextId,
        createReplica: (root, onLocal) => {
          let acceptedSequence = root.sequence;
          const publishAccepted = (projection, checkout, title) => {
            acceptedSequence = checkout.sequence;
            const ownerChanged = !inline && this.ownerNoteId !== projection.task?.noteId;
            if (!inline) this.ownerNoteId = projection.task?.noteId;
            this.onAccepted(projectPageSummary(checkout, projection), projection.task?.active !== false,
              ownerChanged, title);
          };
          const publish = (projection) => {
            if (inline) {
              inline.projection = projection;
              this.onTaskChanged(inline.taskId, projection, acceptedSequence);
              for (const render of inline.renderers) render(projection);
            } else this.onChanged(projection, acceptedSequence);
          };
          const replica = createEditorReplica(root, () => {
            onLocal();
            this.schedule(scope.contextId);
          }, nextId, {
            ...viewOptions,
            formatDateMention, watchCalendarDay,
            codec: browserCodec,
            orderedHistory,
            onHistoryRefused: this.onStatus,
            renderSlashMenu,
            renderFormattingToolbar,
            onProjection: publish,
            onAcceptedProjection: (projection, checkout) => {
              const current = replica.projection();
              publishAccepted(projection, checkout, current.title);
              // Rebase may leave unsaved local title content. It is presentation,
              // never a replacement for the accepted summary.
              publish(current);
            },
            ...(!inline ? {
              requestImage: (document) => this.requestImage(document),
              onInsertionError: this.onStatus,
              imageSource: (attachmentId, hash) => {
                try {
                  return this.mediaUrl?.({ kind: 'page-attachment', spaceId, pageId: scope.pageId, attachmentId, hash });
                } catch {
                  return undefined;
                }
              },
              watchImages: (reload) => {
                this.imageRefreshers.add(reload);
                const unsubscribe = client.subscribe((hint) => {
                  if (hint.pageIds.includes(scope.pageId)) reload();
                });
                return () => {
                  this.imageRefreshers.delete(reload);
                  unsubscribe();
                };
              },
            } : {}),
            ...(!inline ? { hideTitle: () => this.hideTitle() } : {}),
            canRunHistory: () => this.isEditable(),
            canEdit: () => this.isEditable() && (!inline ||
              !!inline.projection?.task?.active && !inline.projection.task.pageEnabled &&
              !inline.exiting),
            ...(inline ? {
              inlineTitle: (view, action) => inline.handlers.get(view)?.(view, action),
            } : openTask ? {
              attachTask: (options) => this.attachInlineTask(scope, options),
              renderTaskCheckbox,
              renderTaskControls,
              openTask,
            } : {}),
          });
          // Initial checkout and subsequent accepted rebases share one summary
          // projection; local/recovered drafts never advance its head.
          const initial = replica.projection();
          publishAccepted(initial, root, initial.title);
          publish(initial);
          return replica;
        },
      });
      this.contexts.set(scope.contextId, session);
      return session;
    });
  }
  async requestImage(document) {
    const file = await this.pickImage(document);
    if (!file || !this.isEditable()) return;
    if (!file.size || file.size > MAX_ASSET_BYTES)
      throw Error('Choose an image up to 20 MiB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!this.isEditable()) return;
    const name = file.name;
    if (!name || name.length > 256 || /[\r\n]/.test(name))
      throw Error('Choose an image with a shorter file name.');
    const command = {
      apiVersion: 1, spaceId: this.spaceId, pageId: this.pageId,
      method: 'media.prepare', operationId: this.nextId(),
      mime: imageFileMime(file), payload: toBase64(bytes),
    };
    const entry = { command };
    this.imagePreparations.set(command.operationId, entry);
    const saved = await this.trackMount(this.submitImagePreparation(entry));
    if (!saved) throw Error(this.imagePreparations.has(command.operationId)
      ? 'Could not confirm the image import. Save to retry, then choose the image again.'
      : 'Could not import the image. Try again.');
    return { attachmentId: this.nextId(), hash: saved.preparedAsset, name };
  }
  submitImagePreparation(entry) {
    if (entry.active) return entry.active;
    entry.active = (async () => {
      let reply = await this.client.execute(entry.command);
      const unknown = (r) => !r.ok && ['OUTCOME_UNKNOWN', 'UNRESOLVED_OPERATION'].includes(r.error.code);
      if (unknown(reply)) reply = await this.client.execute(entry.command);
      if (!unknown(reply)) this.imagePreparations.delete(entry.command.operationId);
      return reply.ok ? reply.value : undefined;
    })().finally(() => { entry.active = undefined; });
    return entry.active;
  }
  async retryImagePreparations() {
    await Promise.all([...this.imagePreparations.values()].map((entry) => this.submitImagePreparation(entry)));
    return !this.imagePreparations.size;
  }
  scope(id, pageId = this.pageId) {
    const identity = JSON.stringify([this.spaceId, this.windowId, pageId, id]);
    let pending = this.scopes.get(identity);
    if (!pending) {
      pending = sha256(new TextEncoder().encode(identity)).then((digest) =>
        Object.freeze({
          spaceId: this.spaceId,
          pageId,
          contextId: 'editor_' + digest,
        })
      );
      this.scopes.set(identity, pending);
      pending.catch(() => {
        if (this.scopes.get(identity) === pending) this.scopes.delete(identity);
      });
    }
    return pending;
  }
  attachInlineTask(parent, options) {
    return this.trackMount(this.mountInlineTask(parent, options));
  }
  async mountInlineTask(parent, { taskId, target, render, action }) {
    const scope = await this.scope(['inline-task', parent.contextId], taskId);
    let inline = this.inlineTasks.get(scope.contextId);
    if (!inline) {
      inline = {
        parent: parent.contextId,
        taskId,
        handlers: new WeakMap(),
        renderers: new Set(),
      };
      this.inlineTasks.set(scope.contextId, inline);
    }
    let lease;
    try {
      const retained = this.contexts.has(scope.contextId);
      lease = await this.registry.acquire(scope);
      if (retained) {
        const current = await lease.session.sync();
        if (!current.ok) throw Error(current.error.code);
      }
    } catch (error) {
      lease?.release();
      if (error.message !== 'NOT_FOUND' || this.frozen) throw error;
      await this.flushContent();
      lease = await this.registry.acquire(scope);
      const current = await lease.session.sync();
      if (!current.ok) {
        lease.release();
        throw Error(current.error.code);
      }
    }
    if (this.frozen || !target.parentNode) {
      lease.release();
      throw Error('VIEW_NOT_AVAILABLE');
    }
    const { session } = lease;
    let view;
    try {
      view = session.mount(target);
    } catch (error) {
      lease.release();
      throw error;
    }
    inline.handlers.set(view, action);
    inline.renderers.add(render);
    render(inline.projection);
    return {
      destroy: () => {
        inline.renderers.delete(render);
        inline.handlers.delete(view);
        view.destroy();
        lease.release();
      },
      focus: () => view.focus(),
      busy: () => !this.isEditable() || inline.exiting ||
        this.taskActions.has(taskId) || this.taskCommands.has(taskId),
      needsRetry: () => this.taskCommands.has(taskId),
      update: (patch) => this.updateInlineTask(taskId, patch, { session, inline }),
      afterTitleSaved: async (next) => {
        if (this.frozen || inline.exiting || inline.projection?.task?.pageEnabled) return;
        inline.exiting = true;
        render();
        try {
          const result = await session.flush();
          if (result && !result.ok) throw Error(result.error.code);
          if (!this.frozen && !inline.projection?.task?.pageEnabled) next();
        } catch {
          this.onStatus('Could not save the task title. Your edits are still pending.');
        } finally {
          inline.exiting = false;
          render();
        }
      },
    };
  }
  redrawTask(taskId) {
    for (const inline of this.inlineTasks.values())
      if (inline.taskId === taskId)
        for (const render of inline.renderers) render();
  }
  async runTaskHistory(taskId, change, direction, finish) {
    try {
      await this.taskActions.get(taskId);
      if (!this.isEditable() || this.taskCommands.has(taskId))
        throw Error('TASK_ACTION_PENDING');
      await this.flushContent();
      const reply = await this.client.execute({
        apiVersion: 1,
        method: 'page.read',
        spaceId: this.spaceId,
        pageId: taskId,
      });
      if (!reply.ok) throw Error(reply.error.code);
      const { head, task } = reply.value;
      const undo = direction === 'undo';
      if (!task?.active || (!change.convertedHead && task.repeat) || (change.convertedHead
        ? task.pageEnabled !== undo
        : task.completed !== (undo ? change.after : change.before)))
        throw Error('TASK_HISTORY_CONFLICT');
      const patch = change.convertedHead
        ? undo ? { restoreFrom: change.convertedHead } : { convert: 'page' }
        : { completed: undo ? change.before : change.after };
      await this.updateInlineTask(taskId, patch, {
        expectedHead: head,
        settled: (receipt) => {
          if (receipt && !undo && change.convertedHead) change.convertedHead = receipt.head;
          finish(!!receipt);
        },
      });
    } catch {
      this.onStatus('Could not apply task history. Refresh the task and try again.');
      finish(false);
    }
  }
  updateInlineTask(taskId, patch, { session, inline, expectedHead, settled } = {}) {
    const active = this.taskActions.get(taskId);
    if (active || (settled && this.taskCommands.has(taskId))) {
      settled?.();
      return active ?? Promise.resolve(false);
    }
    if (!patch && !this.taskCommands.has(taskId)) return Promise.resolve(false);
    const work = Promise.resolve().then(async () => {
      let entry = this.taskCommands.get(taskId);
      if (!entry) {
        if (!this.isEditable()) {
          settled?.();
          return false;
        }
        const result = await session?.flush();
        if (result && !result.ok) throw Error(result.error.code);
        const before = inline?.projection?.task;
        entry = {
          command: {
            apiVersion: 1,
            method: 'task.update',
            spaceId: this.spaceId,
            pageId: taskId,
            operationId: this.nextId(),
            expectedHead: expectedHead ?? session.acceptedHead,
            ...patch,
          },
          settled: settled ?? ((receipt) => {
            if (!receipt || !before) return;
            const change = patch.convert && !before.pageEnabled
              ? { convertedHead: receipt.head }
              : !before.repeat && patch.completed !== undefined && patch.completed !== before.completed
                ? { before: before.completed, after: patch.completed }
                : null;
            if (change) this.histories.get(inline.parent).recordAction((direction, finish) => {
              void this.runTaskHistory(taskId, change, direction, finish);
            });
          }),
        };
        this.taskCommands.set(taskId, entry);
      }
      const reply = await this.client.execute(entry.command);
      const uncertain = !reply.ok &&
        ['OUTCOME_UNKNOWN', 'UNRESOLVED_OPERATION'].includes(reply.error.code);
      if (!uncertain) {
        this.taskCommands.delete(taskId);
        entry.settled(reply.ok ? reply.value : undefined);
      }
      if (reply.ok || reply.error.code === 'CONFLICT')
        await Promise.all([...this.inlineTasks]
          .filter(([, config]) => config.taskId === taskId)
          .map(([id]) => this.contexts.get(id)?.sync().catch(() => {})));
      if (reply.ok) return true;
      if (reply.error.code === 'TASK_CONVERSION_CONFLICT')
        this.onStatus('The task page changed. Its conversion could not be undone.');
      else this.taskUpdateStatus(taskId);
      return false;
    }).catch(() => {
      if (!this.taskCommands.has(taskId)) settled?.();
      this.taskUpdateStatus(taskId);
      return false;
    }).finally(() => {
      this.taskActions.delete(taskId);
      this.redrawTask(taskId);
    });
    this.taskActions.set(taskId, work);
    this.redrawTask(taskId);
    return work;
  }
  taskUpdateStatus(taskId) {
    this.onStatus(this.taskCommands.has(taskId)
      ? 'Could not confirm the task change. Retry the task or save again.'
      : 'Could not update the task. Try again.');
  }
  async retryTaskCommands() {
    await Promise.all([...this.taskActions.values()]);
    await Promise.all([...this.taskCommands.keys()].map((id) => this.updateInlineTask(id)));
    return !this.taskCommands.size;
  }
  trackMount(task) {
    this.mountTasks.add(task);
    task.finally(() => this.mountTasks.delete(task)).catch(() => {});
    return task;
  }
  prime(id) {
    // Resolve the context/identity without a DOM view. A later mount borrows it.
    const task = (async () => {
      const lease = await this.registry.acquire(await this.scope(id));
      lease.release();
    })();
    return this.trackMount(task);
  }
  mount(id, target) {
    return this.trackMount(this.mountView(id, target));
  }
  async mountView(id, target) {
    if (this.frozen || this.views.has(id)) throw Error('VIEW_NOT_AVAILABLE');
    const ticket = {};
    this.mountTickets.set(id, ticket);
    const lease = await this.registry.acquire(await this.scope(id));
    if (
      this.frozen ||
      this.views.has(id) ||
      this.mountTickets.get(id) !== ticket
    ) {
      lease.release();
      throw Error('VIEW_NOT_AVAILABLE');
    }
    try {
      const view = lease.session.mount(target);
      this.views.set(id, { view, lease });
      if (this.bookmarks.has(id))
        lease.session.restoreSelection(view, this.bookmarks.get(id));
      return view;
    } catch (e) {
      lease.release();
      throw e;
    }
  }
  captureView(id) {
    const entry = this.views.get(id);
    if (entry)
      this.bookmarks.set(id, entry.lease.session.captureSelection(entry.view));
  }
  restoreView(id) {
    const entry = this.views.get(id);
    if (entry && this.bookmarks.has(id))
      entry.lease.session.restoreSelection(entry.view, this.bookmarks.get(id));
  }
  unmount(id) {
    this.mountTickets.delete(id);
    const entry = this.views.get(id);
    if (!entry) return;
    this.captureView(id);
    entry.view.destroy();
    entry.lease.release();
    this.views.delete(id);
  }
  async remount(id, target) {
    if (this.frozen) return;
    const old = this.views.get(id);
    if (!old) return;
    const selection = old.lease.session.captureSelection(old.view);
    this.unmount(id);
    const view = await this.mount(id, target);
    this.views.get(id).lease.session.restoreSelection(view, selection);
    view.focus();
    return view;
  }
  history(id, direction) {
    if (!this.isEditable()) return false;
    const e = this.views.get(id);
    if (!e) return false;
    const changed = e.lease.session.history(e.view, direction, {
      preserveSelection: true,
    });
    const { activeElement } = e.view.dom.ownerDocument;
    if (!e.view.dom.contains(activeElement) || !activeElement?.closest('.inline-task-editor'))
      e.view.focus();
    return changed;
  }
  schedule(contextId) {
    if (!this.isEditable()) return;
    this.onStatus('Unsaved changes');
    clearTimeout(this.timers.get(contextId));
    this.timers.set(
      contextId,
      setTimeout(() => {
        this.timers.delete(contextId);
        this.flush().catch(() => this.onStatus('Work remains pending'));
      }, 180)
    );
  }
  async sync() {
    for (const s of this.contexts.values()) await s.sync();
    // Desktop synchronizes by polling as well as optional client notifications.
    // Retry newly placed references after their accepted association is available.
    for (const reload of this.imageRefreshers) reload();
  }
  *saveOrder() {
    for (const [id, s] of this.contexts)
      if (this.inlineTasks.has(id)) yield s;
    for (const [id, s] of this.contexts)
      if (!this.inlineTasks.has(id)) yield s;
  }
  async flushContent() {
    for (const s of this.saveOrder()) {
      const r = await s.flush();
      if (r && !r.ok) throw Error(r.error.code);
    }
  }
  async flush() {
    if (!(await this.retryImagePreparations())) throw Error('OUTCOME_UNKNOWN');
    if (!(await this.retryTaskCommands())) throw Error('OUTCOME_UNKNOWN');
    await this.flushContent();
    await this.sync();
    this.onStatus('Saved');
  }
  async recover(id) {
    const parent = (await this.scope(id)).contextId;
    const context = this.contexts.get(parent);
    if (!context) throw Error('NO_CONTEXT');
    await Promise.allSettled([...this.mountTasks]);
    const sessions = [context];
    for (const [key, inline] of this.inlineTasks) {
      const session = this.contexts.get(key);
      if (inline.parent === parent && session) sessions.push(session);
    }
    for (const session of sessions) {
      if (session.dirty) continue;
      const reply = await session.recover();
      if (reply.ok) {
        this.onStatus('Recovered work is ready to save');
        return;
      }
      if (reply.error.code !== 'NOT_FOUND') throw Error(reply.error.code);
    }
    throw Error('NOT_FOUND');
  }
  isEditable() {
    return !this.frozen && !this.readOnly && !this.isReadOnly();
  }
  setReadOnly(value) {
    this.readOnly=Boolean(value);
    if(this.readOnly){for(const timer of this.timers.values())clearTimeout(timer);this.timers.clear();}
    for(const {view} of this.views.values())view.setProps({editable:()=>this.isEditable()});
    for(const taskId of new Set([...this.inlineTasks.values()].map(task=>task.taskId)))this.redrawTask(taskId);
  }
  async retireAfterSavedMutation() {
    if([...this.contexts.values()].some(session=>session.dirty))return false;
    if(!(await this.prepareClose()).safe)return false;
    await this.releaseAfterClose();
    for(const contextId of this.contexts.keys()){
      const pageId=this.inlineTasks.get(contextId)?.taskId??this.pageId;
      if(!await this.registry.close({spaceId:this.spaceId,pageId,contextId}))return false;
    }
    this.contexts.clear();return true;
  }
  freeze() {
    this.frozen = true;
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    for (const { view } of this.views.values())
      view.setProps({ editable: () => false });
  }
  prepareClose() {
    if (this.closing) return this.closing;
    const focused = [...this.views.values()].find((e) =>
      e.view.hasFocus()
    )?.view;
    this.freeze();
    this.closing = (async () => {
      let safe = true;
      try {
        await Promise.allSettled([...this.mountTasks]);
        safe = await this.retryImagePreparations();
        if (!(await this.retryTaskCommands())) safe = false;
        for (const s of this.saveOrder()) {
          await s.settle();
          if (!(await s.prepareClose())) safe = false;
        }
      } catch {
        safe = false;
      }
      if (!safe) {
        this.frozen = false;
        for (const { view } of this.views.values())
          view.setProps({ editable: () => this.isEditable() });
        focused?.focus();
        this.onStatus('Cannot close: work could not be saved or protected');
      }
      this.safeToRelease = safe;
      return { safe };
    })().finally(() => {
      this.closing = null;
    });
    return this.closing;
  }
  resumeAfterRefusedClose() {
    this.frozen = false;
    this.safeToRelease = false;
    for (const { view } of this.views.values())
      view.setProps({ editable: () => this.isEditable() });
  }
  async discardAfterSpaceDeletion() {
    this.freeze();
    await Promise.allSettled([...this.mountTasks]);
    for (const id of [...this.views.keys()]) this.unmount(id);
    await Promise.all([...this.contexts.values()].map(session =>
      session.discardAfterSpaceDeletion(this.spaceId)));
    this.contexts.clear();
    this.imagePreparations.clear();
    this.taskCommands.clear();
    this.taskActions.clear();
    this.histories.clear();
    this.bookmarks.clear();
    this.viewports.clear();
  }
  // Called only after prepareClose succeeds. Unsafe sessions are never auto-disposed.
  async releaseAfterClose() {
    if (!this.frozen || !this.safeToRelease)
      throw Error('PREPARE_CLOSE_REQUIRED');
    for (const id of [...this.views.keys()]) this.unmount(id);
  }
}
