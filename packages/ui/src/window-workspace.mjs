import { changeFeedback } from './features/resource-actions/changeFeedback.mjs';
import { parseWindowState } from './windowState.mjs';
import { initialSidebarState, parseSidebarState } from './features/sidebar/sidebarState.mjs';
import { FOLDER_COLLECTION, applyPropertyPatch, defaultCollectionSort, pickCollectionSort, resolveLayout, toBase64, MAX_ASSET_BYTES, parseCommand, stable, usesFolderDefault, projectPageSummary } from '@clutter/core';
import { pageContent } from '@clutter/editor/browser';
import { imageFileMime } from './components/image-picker/imageFileMime.mjs';
import { formatDailyTitle } from './components/calendar/dates/dateDisplay.mjs';
import { EditorWorkspace } from './editor-workspace.mjs';
import { WindowNavigation, folderEntry, viewEntry } from './navigation.mjs';
/** Window-local navigation/lifecycle. Core owns accepted page content. */
/** The cover a picker choice stands for: the chosen cover, or the upload shape for a local image file. */
async function coverInput(cover, file) {
  if (!file) return cover;
  if (!file.size || file.size > MAX_ASSET_BYTES) throw Error('Choose an image up to 20 MiB.');
  return { provider: 'upload', name: file.name.slice(0, 256) || 'cover',
    mime: imageFileMime(file), payload: toBase64(new Uint8Array(await file.arrayBuffer())) };
}

export class WindowWorkspace {
  constructor({
    client,
    spaceId,
    windowId,
    changed = () => {},
    nextId = () => crypto.randomUUID(),
    stateStore = null,
    allowDuplicateNoteInTab = false,
    initialPageId = null,
    deferInitialEditor = false,
    spaceName,
    openWindow = null,
    insertionPolicies,
    browseUnsplash,
    openUnsplashLink,
    reportDiagnostic,
    mediaUrl,
  }) {
    Object.assign(this, {
      client,
      spaceId,
      windowId,
      changed,
      nextId,
      stateStore,
      initialPageId,
      deferInitialEditor,
      spaceName,
      openWindow,
      insertionPolicies,
      browseUnsplash,
      openUnsplashLink,
      reportDiagnostic,
      mediaUrl,
    });
    this.navigationOptions = Object.freeze({ allowDuplicateNoteInTab });
    this.navigation = new WindowNavigation(
      nextId,
      undefined,
      this.navigationOptions
    );
    this.windowRequests = new Map();
    this.editors = new Map();
    this.pages = [];
    this.pageListVersion = 0;
    this.draftTitles = new Map();
    this.folders = [];
    // Trashed folders are not in the sidebar tree, but their own page still needs the record (banner, Restore).
    this.trashedFolders = [];
    this.folderRecords = [];
    // The Templates area: its own folders (active, and trashed for a page's banner) and saved views. Template folders are
    // never in `folders` (the Notes tree reads that); `folderRecords` has both so a page can find any folder.
    this.templateFolders = [];
    this.trashedTemplateFolders = [];
    this.templateViews = [];
    this.unsortedViews = [];
    this.sidebarState = initialSidebarState();
    this.autoHideTabs = true;
    this.resourceMetadata = [];
    this.collectionViews = [];
    this.resourceStateVersion = 0;
    this.resourceWrites = new Map();
    this.resourceSettlements = new Map();
    this.resourceSettlementTail = Promise.resolve();
    this.pageMetadata = [];
    this.pageMetadataVersion = 0;
    this.pageMetadataLatest = null;
    this.descriptionEdits = new Map();
    this.pageMetadataTasks = new Map();
    this.descriptionRevision = 0;
    this.folderListVersion = 0;
    this.folderCreate = null;
    this.pendingFolderCreate = null;
    this.spaces = [];
    this.coverWrites = new Map();
    this.next = undefined;
    this.status = 'Connecting…';
    this.ready = !stateStore;
    this.startupError = null;
    this.navigationBusy = false;
    this.navigationError = false;
    this.focusTarget = 'editor';
    this.focusRevision = 0;
    this.recoveryEpoch = 0;
    this.frozen = false;
    this.pendingCreate = null;
    this.creating = null;
    this.loading = null;
    this.initialEditorPending = false;
    this.initialEditor = null;
    this.explicitInitialOpen = false;
    this.closing = null;
    this.closeEpoch = 0;
    this.navigationTask = null;
    this.pendingNavigation = null;
    this.registeredViews = new Set();
    this.layoutRevision = 0;
    this.pendingLayout = null;
    this.layoutTail = Promise.resolve();
    this.layoutTimer = null;
    this.layoutWriteToken = 0;
    this.navigationTail = Promise.resolve();
    this.intents = new Map();
    this.routeOperations = new Map();
    this.preparing = new Set();
    this.intentSequence = 0;
    this.focusEpoch = 0;
    this.failedIntent = null;
    this.creationState = 'idle';
    this.prepareViews = null;
  }
  get pageId() {
    return this.navigation.page();
  }
  get canSelectView() {
    return this.ready && !this.frozen && !this.initialEditorPending;
  }
  get canNavigate() {
    return this.canSelectView;
  }
  references(value) {
    return value.tabs.flatMap((tab) =>
      tab.panes.flatMap((pane) =>
        pane.visited.map((pageId) => JSON.stringify([tab.id, pane.id, pageId]))
      )
    );
  }
  get layoutRegistered() {
    return this.isRegistered(this.navigation);
  }
  isRegistered(navigation) {
    if (!this.stateStore) return true;
    const tab = navigation.activeTab;
    return (
      !tab ||
      tab.panes.every((pane) =>
        navigation.page(pane) === null || this.registeredViews.has(
          JSON.stringify([tab.id, pane.id, navigation.page(pane)])
        )
      )
    );
  }
  notify(status) {
    if (
      status === 'Saved' &&
      (this.hasPendingDescriptions() || [...this.editors.values()].some((e) =>
        [...e.contexts.values()].some((s) => s.dirty)
      ))
    )
      status = 'Work remains pending';
    if (this.navigationError && status === 'Saved')
      status = 'Content saved; navigation needs retry';
    if (status !== undefined) this.status = status;
    this.changed();
  }
  /** Accepted summaries are revision-tagged. Read-side membership comes from
   * Core; a late list must not roll back an accepted editor or cover projection. */
  async list(more = false) {
    const version = ++this.pageListVersion;
    const before = new Set(this.pages.map(page => page.pageId));
    let afterId = more ? this.next : undefined;
    const pages = more ? [...this.pages] : [];
    // A sort applies to the whole container, not just its first loaded page.
    do {
      const r = await this.client.execute({ apiVersion: 1, method: 'page.list', spaceId: this.spaceId,
        limit: 100, ...(afterId ? { afterId } : {}) });
      if (!r.ok) throw Error(r.error.code);
      pages.push(...r.value.pages); afterId = r.value.next;
    } while (afterId);
    if (version !== this.pageListVersion) return;
    const current = new Map(this.pages.map(page => [page.pageId, page]));
    const next = new Map(pages.map(page => {
      const previous = current.get(page.pageId);
      return [page.pageId, previous && previous.sequence >= page.sequence ? previous : page];
    }));
    // An accepted creation can arrive while a complete index read is in flight.
    for (const [id, page] of current) if (!before.has(id) && !next.has(id)) next.set(id, page);
    for (const id of before) if (!current.has(id)) next.delete(id);
    this.next = undefined;
    this.setAcceptedPages([...next.values()]);
  }
  setAcceptedPages(pages) {
    if (pages.length === this.pages.length && pages.every((page, index) => page === this.pages[index])) return;
    this.pages = pages;
    if (this.draftTitles.size) {
      const revisions = new Map(pages.map(page => [page.pageId, page.sequence]));
      const retained = [...this.draftTitles].filter(([id, draft]) => revisions.has(id) &&
        (draft.sequence >= revisions.get(id) || this.hasRetainedTitle(id)));
      if (retained.length !== this.draftTitles.size) this.draftTitles = new Map(retained);
    }
    this.changed();
  }
  hasRetainedTitle(pageId) {
    for (const editor of this.editors.values()) {
      if (editor.pageId === pageId && editor.contexts.size) return true;
      for (const inline of editor.inlineTasks.values()) if (inline.taskId === pageId) return true;
    }
    return false;
  }
  acceptPageSummary(summary, active = true, title) {
    const previous = this.pages.find(page => page.pageId === summary.pageId);
    if (previous && (previous.sequence > summary.sequence ||
        (previous.sequence === summary.sequence && previous.head !== summary.head))) return;
    // Publish the accepted base and the retained replica's current title in one
    // window notification. A save may acknowledge an older prefix while typing
    // has already continued, or reach the index before the editor rebases.
    let titleChanged = false;
    if (title !== undefined) {
      const base = summary.kind === 'task' ? previous : summary;
      const draft = this.draftTitles.get(summary.pageId);
      if (!draft || draft.sequence <= summary.sequence) {
        const next = base?.sequence === summary.sequence && base.title === title
          ? undefined : { title, sequence: summary.sequence };
        if (stable(draft) !== stable(next)) {
          this.draftTitles = new Map(this.draftTitles);
          if (next) this.draftTitles.set(summary.pageId, next);
          else this.draftTitles.delete(summary.pageId);
          titleChanged = true;
        }
      }
    }
    // Task discovery membership belongs to Core, including template ownership.
    // Retained editing can still read a blueprint task, but cannot publish it
    // straight into the index consumed by other views.
    if (summary.kind === 'task' && active) {
      if (titleChanged) this.changed();
      void this.list().catch(() => this.notify('Could not refresh tasks. Try again.'));
      return;
    }
    if (!active) {
      if (!previous) return;
      this.setAcceptedPages(this.pages.filter(page => page.pageId !== summary.pageId));
    } else {
      if (previous && stable(previous) === stable(summary)) {
        if (titleChanged) this.changed();
        return;
      }
      this.setAcceptedPages(previous ? this.pages.map(page => page === previous ? summary : page) : [...this.pages, summary]);
    }
  }
  /** Live titles decorate presentation, never saved heads or command guards.
   * A retained context stays authoritative until its accepted rebase publishes. */
  setDraftTitle(pageId, title, sequence) {
    const page = this.pages.find(page => page.pageId === pageId);
    if (!page || page.sequence > sequence) return;
    const previous = this.draftTitles.get(pageId);
    if (previous && previous.sequence > sequence) return;
    if (title === page.title && page.sequence === sequence) {
      if (!previous) return;
      this.draftTitles = new Map(this.draftTitles);
      this.draftTitles.delete(pageId);
    } else {
      if (previous?.title === title && previous.sequence === sequence) return;
      this.draftTitles = new Map(this.draftTitles).set(pageId, { title, sequence });
    }
    this.changed();
  }
  presentPageSummary(page) {
    const draft = this.draftTitles.get(page.pageId);
    return draft && (draft.sequence >= page.sequence || this.hasRetainedTitle(page.pageId)) && draft.title !== page.title
      ? { ...page, title: draft.title } : page;
  }
  get presentedPages() {
    const cached = this.pagePresentation;
    if (cached?.pages === this.pages && cached.drafts === this.draftTitles) return cached.value;
    const value = this.draftTitles.size ? this.pages.map(page => this.presentPageSummary(page)) : this.pages;
    this.pagePresentation = { pages: this.pages, drafts: this.draftTitles, value };
    return value;
  }
  setSidebarState(update) {
    if (this.frozen || !this.ready) return;
    const next = parseSidebarState(typeof update === 'function' ? update(this.sidebarState) : update);
    if (stable(next) === stable(this.sidebarState)) return;
    this.sidebarState = next;
    this.changed();
    this.scheduleLayoutWrite();
  }
  setAutoHideTabs(next) {
    if (this.frozen || !this.ready) return;
    const value = Boolean(next);
    if (value === this.autoHideTabs) return;
    this.autoHideTabs = value;
    this.changed();
    this.scheduleLayoutWrite();
  }
  async refreshResourceState() {
    const version = ++this.resourceStateVersion;
    const [metadata, views, templateViews, unsortedViews] = await Promise.all([
      this.client.execute({ apiVersion: 1, method: 'resource.metadata.list', spaceId: this.spaceId }),
      this.client.execute({ apiVersion: 1, method: 'collection.view.list', spaceId: this.spaceId, area: 'notes' }),
      this.client.execute({ apiVersion: 1, method: 'collection.view.list', spaceId: this.spaceId, area: 'templates' }),
      this.client.execute({ apiVersion: 1, method: 'collection.view.list', spaceId: this.spaceId, area: 'unsorted' }),
    ]);
    if (!metadata.ok || !views.ok || version !== this.resourceStateVersion) return;
    // The Templates and Inbox views are their own reads: if only one of them failed, the Notes views and metadata still update,
    // and that one stays as it was until the next refresh.
    const nextTemplateViews = templateViews.ok ? templateViews.value.views : this.templateViews;
    const nextUnsortedViews = unsortedViews.ok ? unsortedViews.value.views : this.unsortedViews;
    if (stable(metadata.value.resources) === stable(this.resourceMetadata) && stable(views.value.views) === stable(this.collectionViews)
      && stable(nextTemplateViews) === stable(this.templateViews) && stable(nextUnsortedViews) === stable(this.unsortedViews)) return;
    this.resourceMetadata = metadata.value.resources;
    this.collectionViews = views.value.views;
    this.templateViews = nextTemplateViews;
    this.unsortedViews = nextUnsortedViews;
    this.changed();
  }
  // Reads every note's status. A read overtaken by a newer one (a move is followed by several refreshes) answers with the newer
  // read's result instead of failing; a read discarded on purpose (`++pageMetadataVersion`, with no newer read) still reports false.
  refreshPageMetadata() {
    const version = ++this.pageMetadataVersion;
    const task = (async () => {
      const reply = await this.client.execute({ apiVersion: 1, method: 'page.metadata.list', spaceId: this.spaceId });
      if (!reply.ok) return false;
      if (version !== this.pageMetadataVersion) {
        const newer = this.pageMetadataLatest;
        return newer && newer !== task ? newer : false;
      }
      if(stable(reply.value.metadata)===stable(this.pageMetadata))return true;
      this.pageMetadata = reply.value.metadata;
      for(const [pageId,editor] of this.editors)editor.setReadOnly(this.metadataFor(editor.ownerNoteId ?? pageId)?.status==='trashed');
      this.descriptionChanged();return true;
    })();
    this.pageMetadataLatest = task;
    return task;
  }
  /** The note that owns a task page, from the task placement Core projects into its open editor; undefined for a note. */
  ownerNoteId(pageId) {
    return this.editors.get(pageId)?.ownerNoteId;
  }
  isPageReadOnly(pageId) {
    const ownerId=this.ownerNoteId(pageId) ?? pageId;
    return this.metadataFor(ownerId)?.status==='trashed' || [...this.resourceSettlements.values()].some(item=>item.pageIds.includes(pageId)||item.pageIds.includes(ownerId));
  }
  async prepareResourceMutation(token,pageIds,creationOperationId) {
    const settlingOwnCreation = Boolean(creationOperationId && this.creating && this.pendingCreate &&
      this.pendingCreate.operationId === creationOperationId &&
      (usesFolderDefault(this.pendingCreate) || (this.pendingCreate.kind === 'task' && this.pendingCreate.inNote &&
        pageIds.length === 1 && pageIds[0] === this.pendingCreate.inNote.noteId)) &&
      !pageIds.includes(this.pendingCreate.pageId));
    if(!this.ready || this.initialEditorPending || this.frozen || this.closing || ((this.creating || this.pendingCreate) && !settlingOwnCreation)){
      this.recordResourceFailure('resource.prepare',pageIds[0],'window.not-ready',Error('WINDOW_NOT_READY'),undefined,token);return false;}
    if(this.resourceSettlements.has(token))return this.resourceSettlements.get(token).safe;
    const item={pageIds:[...new Set(pageIds)],editors:new Map(),safe:false};
    this.resourceSettlements.set(token,item);
    for(const id of item.pageIds){
      const editor=this.editors.get(id);if(!editor)continue;
      const existing=[...this.resourceSettlements.values()].map(hold=>hold.editors.get(id)).find(Boolean);
      item.editors.set(id,{editor,wasFrozen:existing?.wasFrozen??editor.frozen});editor.freeze();
    }
    this.descriptionChanged();
    try {
      for(const id of item.pageIds) {
        await this.pageMetadataTasks.get(id)?.task;
        const metadata=this.metadataFor(id);
        if(metadata)await this.preparePageMetadataAction(id,metadata.revision);
        await Promise.all([...this.coverWrites.values()].filter(entry=>entry.pageId===id).map(entry=>this.submitCover(entry)));
        const editor=this.editors.get(id);if(editor)await editor.flush();
      }
      item.safe=!this.frozen;
      return item.safe;
    } catch(error) {this.recordResourceFailure('resource.prepare',pageIds[0],'window.flush',error,undefined,token);this.notify('Could not save affected notes. The change was refused; your work is retained.');return false;}
  }
  finishResourceMutation(token, unavailablePageIds = []) {
    const finish = () => this.finishSettledResources(token, unavailablePageIds);
    const task = this.resourceSettlementTail.then(finish, finish);
    this.resourceSettlementTail = task.catch(() => {});
    return task;
  }
  async finishSettledResources(token,unavailablePageIds=[]) {
    const item=this.resourceSettlements.get(token);if(!item)return;
    // One more read before giving up: the first can fail or be discarded while the move itself is already saved.
    if(!await this.refreshPageMetadata() && !await this.refreshPageMetadata())throw Error('NOTE_STATUS_UNAVAILABLE');
    if(unavailablePageIds.length) {
      if(!await this.reconcileUnavailablePages(unavailablePageIds)) {
        const remaining=this.navigation.snapshot().tabs.some(tab=>tab.panes.some(pane=>pane.visited.some(id=>unavailablePageIds.includes(id))));
        if(remaining)throw Error('NAVIGATION_CHECKPOINT_REQUIRED');
      }
      for(const id of unavailablePageIds){
        const editor=this.editors.get(id);if(!editor)continue;
        if(!item.safe || !await editor.retireAfterSavedMutation())throw Error('UNSAVED_CONTEXT');
        this.surfaces?.retirePages([id]);this.editors.delete(id);
        if (this.draftTitles.has(id)) { this.draftTitles = new Map(this.draftTitles); this.draftTitles.delete(id); }
      }
    }
    this.resourceSettlements.delete(token);
    for(const [id,{editor,wasFrozen}] of item.editors){
      const stillHeld=[...this.resourceSettlements.values()].some(hold=>hold.pageIds.includes(id));
      if(!stillHeld&&!wasFrozen&&!this.frozen)editor.resumeAfterRefusedClose();
    }
    await Promise.all([this.list(),this.refreshFolders(),this.refreshResourceState()]);
    this.descriptionChanged();
  }
  async recoverResourceMutations() {
    for(const [token,item] of this.resourceSettlements){
      const missing=[];
      for(const pageId of item.pageIds){
        const reply=await this.client.execute({apiVersion:1,method:'page.read',spaceId:this.spaceId,pageId});
        if(!reply.ok){if(reply.error.code==='NOT_FOUND')missing.push(pageId);else throw Error('RESOURCE_OUTCOME_UNAVAILABLE');}
      }
      await this.finishResourceMutation(token,missing);
    }
  }
  recordResourceFailure(method, pageId, stage, error, operationId, settlementId) {
    const raw = error?.code ?? error?.message;
    const code = typeof raw === 'string' && /^[A-Z][A-Z0-9_]{1,79}$/.test(raw) ? raw : error?.name ?? 'Error';
    try { this.reportDiagnostic?.({ method, spaceId: this.spaceId, pageId, stage, code, operationId, settlementId }); } catch {}
  }
  changeNote(pageId,method,revision,extra={}) {
    if(this.frozen)return Promise.reject(Error('Wait until the window is ready.'));
    const key='note:'+pageId;
    const task=(async()=>{
      const pending=this.resourceWrites.get(key);
      if(pending && (pending.input.method!==method || Object.entries(extra).some(([field,value])=>stable(pending.input[field])!==stable(value)))) {
        const previous = pending.input;
        const retryExtra = previous.method === 'page.move' ? { destinationSpaceId: previous.destinationSpaceId, parentFolderId: previous.parentFolderId }
          : previous.method === 'page.delete' ? { expectedHead: previous.expectedHead, confirm: true } : {};
        throw Object.assign(Error('Retry the previous note change before starting another.'), {
          uncertain: Boolean(pending.uncertain),
          retryChange: () => this.changeNote(pageId, previous.method, previous.expectedRevision, retryExtra),
        });
      }
      const token=pending?.localToken??this.nextId();
      let stage='metadata.prepare', operationId=pending?.command?.operationId, saved;
      try {
        let input=pending?.input;
        if(!pending?.uncertain){
          const captured=await this.preparePageMetadataAction(pageId,revision);
          if(this.metadataFor(pageId)?.revision!==captured.revision)throw Error('This note changed elsewhere. Reopen the action.');
          stage='window.save';
          if(!await this.prepareResourceMutation(token,[pageId]))throw Error('The note could not be saved.');
          stage='head.guard';
          const read=await this.client.execute({apiVersion:1,method:'page.read',spaceId:this.spaceId,pageId});
          if(!read.ok)throw Error('This note is no longer available.');
          if(extra.expectedHead && extra.expectedHead!==read.value.head)throw Error('The note changed. Confirm deletion again.');
          input={apiVersion:1,method,spaceId:this.spaceId,pageId,expectedRevision:captured.revision,...extra,
            ...(['page.move','page.delete'].includes(method)?{expectedHead:read.value.head}:{})};
        }
        stage='command.submit';
        const promise=this.submitResourceChange(key,input);
        const entry=this.resourceWrites.get(key);if(entry){entry.localToken=token;operationId=entry.command?.operationId;}
        saved=await promise;
        const unavailable=method==='page.delete'?(saved.pageIds??[pageId]):method==='page.move'&&saved.spaceId!==this.spaceId?[pageId]:[];
        stage='window.reconcile';
        await this.finishResourceMutation(token,unavailable);
        return saved;
      } catch(error){
        this.recordResourceFailure(method,pageId,stage,error,operationId,token);
        if(!this.resourceWrites.get(key)?.uncertain)await this.finishResourceMutation(token,[]).catch(()=>{});
        // The change was saved and only the window's follow-up failed: callers can still report it as done.
        if(saved&&stage==='window.reconcile'&&error&&typeof error==='object')error.saved=saved;
        throw error;
      }
    })().finally(()=>this.preparing.delete(task));
    this.preparing.add(task);return task;
  }
  async noteSnapshot(pageId, atHead) {
    const result=await this.client.execute({apiVersion:1,method:'page.read',spaceId:this.spaceId,pageId,...(atHead === undefined ? {} : { atHead })});
    if(!result.ok)throw Error('This note is no longer available.');
    return result.value;
  }
  async prepareNoteEdit(pageId, displayedTitle) {
    if (this.frozen || this.isPageReadOnly(pageId)) throw Error('This note is read-only.');
    const captured = await this.preparePageMetadataAction(pageId);
    await this.editors.get(pageId)?.flush();
    const page = await this.noteSnapshot(pageId);
    if (displayedTitle !== undefined && page.title !== displayedTitle)
      throw Error('The title changed elsewhere. Reopen Rename using the latest title.');
    return { ...captured, page, metadata: this.metadataFor(pageId) };
  }
  stageNoteDetails(pageId, captured, prepare) {
    if (this.frozen || this.isPageReadOnly(pageId)) return;
    const current = this.pageMetadataTasks.get(pageId);
    if (current && !current.draft) return;
    const entry = current ?? { draft: true, writing: false, task: Promise.resolve() };
    entry.captured = captured; entry.prepare = prepare;
    entry.flush = () => this.editNote(pageId, entry.captured, entry.prepare);
    this.pageMetadataTasks.set(pageId, entry);
  }
  cancelNoteDetails(pageId) {
    if (this.pageMetadataTasks.get(pageId)?.draft) this.pageMetadataTasks.delete(pageId);
  }
  editNote(pageId, captured, prepare) {
    const staged = this.pageMetadataTasks.get(pageId);
    if ((this.frozen || this.isPageReadOnly(pageId)) && !staged?.draft) throw Error('This note is read-only.');
    if (staged && !staged.draft) throw Error('Wait for the previous note change.');
    const target = this.pageMetadataActionTarget(pageId), admission = { writing: true };
    let completed = false;
    const task = Promise.resolve(captured).then(async base => {
      const changes = await prepare();
      const details = changes.metadata ?? {};
      const titleChanged = changes.title !== undefined && changes.title !== base.page.title;
      const pending = this.resourceWrites.get(target);
      if (!pending && !titleChanged && !Object.keys(details).length) return;
      await this.editors.get(pageId)?.flush();
      const input = pending?.input ?? (titleChanged ? {
        apiVersion: 1, method: 'page.update', spaceId: this.spaceId, pageId,
        expectedHead: base.page.head, patch: { title: changes.title },
        ...(Object.keys(details).length ? { metadata: { expectedRevision: base.revision, patch: details } } : {}),
      } : { apiVersion: 1, method: 'page.metadata.update', spaceId: this.spaceId, pageId,
        expectedRevision: base.revision, patch: details });
      if (pending && stable(pending.editDetails) !== stable(changes))
        throw Error('Retry the previous note change with the same details.');
      const result = this.submitResourceChange(target, input);
      const entry = this.resourceWrites.get(target);
      if (entry) { entry.retryOnClose = true; entry.editDetails = changes; }
      return result;
    }).then(result => { completed = true; return result; }).finally(() => {
      if (staged?.draft && !completed) this.pageMetadataTasks.set(pageId, staged);
      else this.pageMetadataTasks.delete(pageId);
    });
    admission.task = task;
    this.pageMetadataTasks.set(pageId, admission);
    return task;
  }
  trashNote(pageId,revision){return this.changeNote(pageId,'page.trash',revision);}
  restoreNote(pageId,revision){
    const metadata=this.metadataFor(pageId);
    if(metadata?.restoreFolderId&&!metadata.trashedAt)return (async()=>{
      const all=await this.client.execute({apiVersion:1,method:'folder.list',spaceId:this.spaceId,area:metadata.role==='template'?'templates':'notes',status:'all'});
      if(!all.ok)throw Error('Could not load the containing folder.');
      const folder=all.value.folders.find(item=>item.folderId===metadata.restoreFolderId);
      if(!folder)throw Error('The containing folder is no longer available.');
      const result=await this.submitResourceChange('folder:'+folder.folderId,{apiVersion:1,method:'folder.restore',spaceId:this.spaceId,folderId:folder.folderId,expectedRevision:folder.revision});
      await this.refreshPageMetadata();return result;
    })();
    return this.changeNote(pageId,'page.restore',revision);
  }
  moveNote(pageId,revision,destinationSpaceId,parentFolderId){return this.changeNote(pageId,'page.move',revision,{destinationSpaceId,parentFolderId});}
  deleteNote(pageId,revision,expectedHead){return this.changeNote(pageId,'page.delete',revision,{expectedHead,confirm:true});}
  prepareNoteMoveUndo(moved,original){
    let input;const operationId=this.nextId();
    return async()=>{
      if(this.frozen)throw Error('This window is no longer available.');
      if(!input){
        const read=await this.client.execute({apiVersion:1,method:'page.read',spaceId:moved.spaceId,pageId:moved.pageId});
        if(!read.ok)throw Error('The moved note is no longer available.');
        input={apiVersion:1,method:'page.move',spaceId:moved.spaceId,pageId:moved.pageId,expectedRevision:moved.revision,expectedHead:read.value.head,destinationSpaceId:original.spaceId,parentFolderId:original.parentFolderId};
      }
      return this.submitResourceChange('note:'+moved.pageId,input,operationId);
    };
  }
  prepareNoteTrashUndo(trashed){
    const operationId=this.nextId(),input={apiVersion:1,method:'page.restore',spaceId:trashed.spaceId,pageId:trashed.pageId,expectedRevision:trashed.revision};
    return ()=>{if(this.frozen)throw Error('This window is no longer available.');return this.submitResourceChange('note:'+trashed.pageId,input,operationId);};
  }
  metadataFor(pageId) {
    return this.pageMetadata.find(item => item.pageId === pageId);
  }
  descriptionChanged() {
    ++this.descriptionRevision;
    this.changed();
  }
  descriptionFor(pageId) {
    const saved = this.metadataFor(pageId);
    const edit = this.descriptionEdits.get(pageId);
    return {
      available: Boolean(saved),
      visible: Boolean(saved?.description || edit),
      value: edit?.value ?? saved?.description ?? '',
      revision: edit?.revision ?? saved?.revision,
      focusRequest: edit?.focusRequest,
      owner: edit?.owner,
      error: edit?.error,
    };
  }
  descriptionTarget(pageId) {
    return 'description:' + pageId;
  }
  descriptionDirty(edit) {
    return (edit.value.trim() || null) !== edit.base;
  }
  hasPendingDescriptions() {
    return [...this.descriptionEdits.values()].some(edit =>
      this.descriptionDirty(edit) || edit.inflight || this.resourceWrites.has(this.descriptionTarget(edit.pageId)));
  }
  beginDescription(pageId, viewKey, displayed = this.descriptionFor(pageId)) {
    if (this.frozen || !this.ready || this.isPageReadOnly(pageId)) return;
    const saved = this.metadataFor(pageId);
    if (!saved) return;
    let edit = this.descriptionEdits.get(pageId);
    if (!edit) {
      // Start from what this pane actually rendered, not a newer peer
      // projection that may have arrived before its focus event.
      if (displayed.revision === undefined) return;
      edit = { pageId, owner: viewKey, value: displayed.value, base: displayed.value.trim() || null, revision: displayed.revision };
      this.descriptionEdits.set(pageId, edit);
    }
    // A note can be shown in several panes; capture the focus owner explicitly.
    edit.owner = viewKey;
    edit.focused = true;
    edit.focusRequest = undefined;
    this.descriptionChanged();
    return edit;
  }
  openDescription(pageId) {
    if (!this.canSelectView || pageId !== this.pageId || this.descriptionFor(pageId).visible) return false;
    const viewKey = this.navigation.viewKey(this.navigation.activeTab, this.navigation.activePane);
    const edit = this.beginDescription(pageId, viewKey);
    if (!edit) return false;
    edit.focused = false;
    edit.focusRequest = viewKey;
    this.focusTarget = null;
    // Invalidate outstanding navigation focus, including same-pane work.
    this.focusEpoch++;
    this.descriptionChanged();
    return true;
  }
  editDescription(pageId, viewKey, value) {
    if (this.frozen || this.isPageReadOnly(pageId)) return;
    const edit = this.descriptionEdits.get(pageId);
    if (!edit || edit.owner !== viewKey || !edit.focused) return;
    edit.value = value;
    edit.cancelled = false;
    if (!edit.blocked && !this.resourceWrites.has(this.descriptionTarget(pageId))) edit.error = undefined;
    clearTimeout(edit.timer);
    edit.timer = undefined;
    if (this.descriptionDirty(edit) && !edit.blocked) {
      // Use the existing editor's debounce interval; never wait for an unmount.
      edit.timer = setTimeout(() => {
        edit.timer = undefined;
        void this.flushDescription(edit);
      }, 180);
    }
    this.descriptionChanged();
  }
  endDescription(pageId, viewKey) {
    const edit = this.descriptionEdits.get(pageId);
    if (!edit || edit.owner !== viewKey) return;
    edit.focused = false;
    edit.focusRequest = undefined;
    return this.flushDescription(edit);
  }
  cancelDescription(pageId, viewKey) {
    const edit = this.descriptionEdits.get(pageId);
    if (!edit || edit.owner !== viewKey) return;
    clearTimeout(edit.timer);
    edit.timer = undefined;
    edit.focused = false;
    edit.focusRequest = undefined;
    if (edit.inflight || this.resourceWrites.has(this.descriptionTarget(pageId))) {
      // Escape can discard subsequent input, never a write already admitted.
      edit.cancelled = true;
      edit.value = edit.base ?? '';
      this.descriptionChanged();
      void this.flushDescription(edit);
    } else {
      this.descriptionEdits.delete(pageId);
      this.descriptionChanged();
    }
  }
  flushDescription(edit) {
    clearTimeout(edit.timer);
    edit.timer = undefined;
    if (edit.inflight) return edit.inflight;
    if (this.descriptionEdits.get(edit.pageId) !== edit) return Promise.resolve(true);
    const target = this.descriptionTarget(edit.pageId);
    const prior = this.resourceWrites.get(target);
    const metadataTask = this.pageMetadataTasks.get(edit.pageId);
    if (metadataTask?.writing) return metadataTask.task.catch(() => {}).then(() => this.flushDescription(edit));
    if (!prior && !this.descriptionDirty(edit)) {
      if (!edit.focused && !edit.focusRequest) this.descriptionEdits.delete(edit.pageId);
      this.descriptionChanged();
      return Promise.resolve(true);
    }
    if (edit.blocked) return Promise.resolve(false);
    if (this.resourceWrites.has(this.pageMetadataActionTarget(edit.pageId))) {
      edit.error = 'Retry the previous note metadata change before saving the description.';
      this.descriptionChanged();
      return Promise.resolve(false);
    }
    if (!prior && edit.value.length > 4096) {
      edit.error = 'Description must be 4096 characters or fewer.';
      this.descriptionChanged();
      this.notify(edit.error);
      return Promise.resolve(false);
    }
    const input = prior?.input ?? {
      apiVersion: 1, method: 'page.metadata.update', spaceId: this.spaceId, pageId: edit.pageId,
      expectedRevision: edit.revision, patch: { description: edit.value.trim() || null },
    };
    // One admitted write at a time. New keystrokes stay in the same window
    // draft until the exact receipt resolves. Only our receipt advances base.
    let success = false;
    edit.inflight = Promise.resolve().then(async () => {
      try {
        const saved = await this.submitResourceChange(target, input);
        edit.base = saved.description;
        edit.revision = saved.revision;
        edit.error = undefined;
        if (edit.cancelled) {
          edit.value = saved.description ?? '';
          edit.cancelled = false;
        }
        success = true;
      } catch (error) {
        if (error.code === 'CONFLICT') edit.blocked = true;
        edit.error = error.message || 'Could not save the description. Try again.';
        this.notify(edit.error);
      }
    }).then(() => {
      edit.inflight = undefined;
      if (this.descriptionEdits.get(edit.pageId) !== edit) return success;
      if (success && this.descriptionDirty(edit)) return this.flushDescription(edit);
      if ((success && !edit.focused && !edit.focusRequest) ||
          (edit.cancelled && !this.resourceWrites.has(target))) this.descriptionEdits.delete(edit.pageId);
      this.descriptionChanged();
      return success;
    });
    return edit.inflight;
  }
  async flushDescriptions() {
    const results = await Promise.all([...this.descriptionEdits.values()].map(edit => this.flushDescription(edit)));
    return results.every(Boolean) && !this.hasPendingDescriptions();
  }
  pageMetadataActionTarget(pageId) {
    return 'page-metadata-action:' + pageId;
  }
  preparePageIcon(pageId, displayedRevision) {
    return this.preparePageMetadataAction(pageId, displayedRevision);
  }
  async preparePageMetadataAction(pageId, displayedRevision = this.metadataFor(pageId)?.revision) {
    // Settle our own staged/in-flight action before capturing the next guard.
    // Read the pending operation again afterward: the first action may have
    // confirmed and removed it, so replaying a captured entry could invent an ID.
    let revision = displayedRevision;
    const active = this.pageMetadataTasks.get(pageId);
    if (active) {
      const receipt = await (active.draft ? active.flush() : active.task);
      const savedRevision = receipt?.metadata?.revision ?? receipt?.revision;
      if (savedRevision !== undefined && revision === savedRevision - 1) revision = savedRevision;
    }
    const pending = this.resourceWrites.get(this.pageMetadataActionTarget(pageId));
    if (pending) {
      const receipt = await this.submitResourceChange(this.pageMetadataActionTarget(pageId), pending.input);
      const expected = pending.input.metadata?.expectedRevision ?? pending.input.expectedRevision;
      if (revision === expected) revision = receipt.metadata?.revision ?? receipt.revision;
    }
    const edit = this.descriptionEdits.get(pageId);
    if (edit) {
      const before = edit.revision;
      if (!await this.flushDescription(edit)) throw Error('Finish the pending description edit before changing note metadata.');
      if (revision === before) revision = edit.revision;
    }
    if (!this.metadataFor(pageId) || revision === undefined) throw Error('This note is no longer available.');
    return { revision };
  }
  setPageIcon(pageId, captured, prepare) {
    return this.setPageMetadataAction(pageId, captured, async () => ({ icon: await prepare() }));
  }
  setPageFavorite(pageId, displayedRevision, favorite) {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const target = this.pageMetadataActionTarget(pageId);
    const pending = this.resourceWrites.get(target);
    if (pending && 'favorite' in pending.input.patch) {
      if (pending.input.patch.favorite !== favorite)
        throw Error('Retry the previous note metadata change first.');
      return this.submitResourceChange(target, pending.input);
    }
    if (this.pageMetadataTasks.has(pageId)) throw Error('Wait for the previous note metadata change.');
    return this.setPageMetadataAction(pageId, this.preparePageMetadataAction(pageId, displayedRevision), async () => ({ favorite }));
  }
  setPageMetadataAction(pageId, captured, prepare) {
    if(this.isPageReadOnly(pageId))return Promise.reject(Error('This note is read-only.'));
    if (this.frozen) throw Error('Wait until the window is ready.');
    const target = this.pageMetadataActionTarget(pageId);
    if (this.pageMetadataTasks.has(pageId)) throw Error('Wait for the previous note metadata change.');
    // Track the selection synchronously, including asynchronous picker
    // preparation and file reading. The close guard must see it before the
    // actual Core command is sent.
    const admission = { writing: false };
    const task = Promise.resolve(captured).then(async saved => {
      const description = this.descriptionEdits.get(pageId);
      if (description && (this.descriptionDirty(description) || description.inflight ||
          this.resourceWrites.has(this.descriptionTarget(pageId))))
        throw Error('Finish the pending description edit before changing note metadata.');
      admission.writing = true;
      const patch = await prepare();
      const pending = this.resourceWrites.get(target);
      if (pending && stable(pending.input.patch) !== stable(patch))
        throw Error('Retry the previous note metadata change first.');
      const submitted = this.submitResourceChange(target, pending?.input ?? {
        apiVersion: 1, method: 'page.metadata.update', spaceId: this.spaceId,
        pageId, expectedRevision: saved.revision, patch,
      });
      const entry = this.resourceWrites.get(target);
      if (entry) entry.retryOnClose = true;
      return submitted;
    }).finally(() => { this.pageMetadataTasks.delete(pageId); });
    admission.task = task;
    this.pageMetadataTasks.set(pageId, admission);
    return task;
  }
  async flushPageMetadataActions() {
    await Promise.allSettled([...this.pageMetadataTasks.values()].map(entry => entry.draft ? entry.flush() : entry.task));
    await Promise.allSettled([...this.resourceWrites.entries()]
      .filter(([key]) => key.startsWith('page-metadata-action:'))
      .map(([key, entry]) => this.submitResourceChange(key, entry.input)));
    return !this.pageMetadataTasks.size && ![...this.resourceWrites.keys()].some(key => key.startsWith('page-metadata-action:'));
  }
  /** The saved views of an area ('notes' by default), and the key a write of one is tracked under. */
  viewsFor(area = 'notes') { return area === 'templates' ? this.templateViews : area === 'unsorted' ? this.unsortedViews : this.collectionViews; }
  viewTarget(parentFolderId, area = 'notes') { return 'view:' + (area === 'notes' ? '' : area + ':') + (parentFolderId ?? 'root'); }
  setCollectionSort(parentFolderId, key, area = 'notes') {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const target = this.viewTarget(parentFolderId, area);
    const pending = this.resourceWrites.get(target);
    if (pending) {
      if (pending.command.sort?.key !== key || pending.command.manualOrder !== undefined ||
          pending.command.properties !== undefined || pending.command.propertiesPatch !== undefined ||
          pending.command.layout !== undefined) throw Error(changeFeedback.pending);
      return this.submitResourceChange(target, pending.input);
    }
    const view = this.viewsFor(area).find(view => view.parentFolderId === parentFolderId);
    return this.submitResourceChange(target, { apiVersion: 1, method: 'collection.view.update', spaceId: this.spaceId,
      area, parentFolderId, expectedRevision: view?.revision ?? 0, sort: pickCollectionSort(view?.sort, key) });
  }
  /** One stable intent for a saved view. Await an admitted write first; if its outcome is still
   * uncertain, reuse its revision and compare the entire input in submitResourceChange before any no-op check. */
  async changeCollectionView(parentFolderId, change, shouldChange, area = 'notes') {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const target = this.viewTarget(parentFolderId, area);
    const pending = this.resourceWrites.get(target);
    if (pending?.promise && !pending.uncertain) await pending.promise.catch(() => {});
    const retained = this.resourceWrites.get(target);
    const view = this.viewsFor(area).find(view => view.parentFolderId === parentFolderId);
    if (!retained && !shouldChange(view)) return view;
    return this.submitResourceChange(target, { apiVersion: 1, method: 'collection.view.update', spaceId: this.spaceId,
      area, parentFolderId, expectedRevision: retained?.input.expectedRevision ?? view?.revision ?? 0, ...change });
  }
  /** Explicit visibility intent is applied by Core; unchanged controls still avoid unnecessary writes. */
  setCollectionProperty(parentFolderId, id, visible, area = 'notes') {
    const propertiesPatch = { visibility: { [id]: visible } };
    return this.changeCollectionView(parentFolderId, { propertiesPatch },
      view => stable(applyPropertyPatch(view?.properties, propertiesPatch) ?? null) !== stable(view?.properties ?? null), area);
  }
  /** The same partial update owns order; visibility choices remain untouched. */
  setCollectionPropertyOrder(parentFolderId, ids, area = 'notes') {
    const propertiesPatch = { order: ids };
    return this.changeCollectionView(parentFolderId, { propertiesPatch },
      view => stable(applyPropertyPatch(view?.properties, propertiesPatch) ?? null) !== stable(view?.properties ?? null), area);
  }
  /** Choose a folder's layout. The default layout is stored as no choice, so a changed default reaches everyone who has
   * not chosen. */
  setCollectionLayout(parentFolderId, layout, area = 'notes') {
    if (!FOLDER_COLLECTION.layouts.includes(layout)) return Promise.resolve(undefined);
    return this.changeCollectionView(parentFolderId, { layout: layout === FOLDER_COLLECTION.defaultLayout ? null : layout },
      view => resolveLayout(FOLDER_COLLECTION, view?.layout) !== layout, area);
  }
  /** Reset view: the default sort and every property (and their order) at its default, in one write. The chosen layout and the
   * manual order are kept: the layout is where the user is looking, not a setting of how it is shown. */
  resetCollectionView(parentFolderId, area = 'notes') {
    return this.changeCollectionView(parentFolderId, { sort: defaultCollectionSort, properties: null },
      view => Boolean(view && (view.properties || stable(view.sort) !== stable(defaultCollectionSort))), area);
  }
  recordPageOpened(pageId) {
    if (this.spaceName === undefined || this.frozen) return Promise.resolve();
    return this.submitResourceChange('opened:' + pageId, { apiVersion: 1, method: 'resource.opened', spaceId: this.spaceId,
      resourceType: 'page', resourceId: pageId });
  }
  async refreshFolders() {
    const version = ++this.folderListVersion;
    const [result, templates] = await Promise.all(['notes', 'templates'].map(area => this.client.execute({
      apiVersion: 1, method: 'folder.list', spaceId: this.spaceId, area, status: 'all',
    })));
    if (!result.ok || !templates.ok || version !== this.folderListVersion) return;
    // Each list holds the folders of its own area (a folder's area is part of the record).
    const current = new Map(this.folderRecords.map(folder => [folder.folderId, folder]));
    const records = [...result.value.folders, ...templates.value.folders].map(folder => {
      const previous = current.get(folder.folderId);
      return previous && previous.revision > folder.revision ? previous : folder;
    });
    const notesList = records.filter(folder => folder.area === 'notes');
    const templatesList = records.filter(folder => folder.area === 'templates');
    const active = notesList.filter(folder => folder.status !== 'trashed');
    const trashed = notesList.filter(folder => folder.status === 'trashed');
    const templateActive = templatesList.filter(folder => folder.status !== 'trashed');
    const templateTrashed = templatesList.filter(folder => folder.status === 'trashed');
    if (stable(active) === stable(this.folders) && stable(trashed) === stable(this.trashedFolders)
      && stable(templateActive) === stable(this.templateFolders) && stable(templateTrashed) === stable(this.trashedTemplateFolders)) return;
    this.templateFolders = templateActive;
    this.trashedTemplateFolders = templateTrashed;
    this.setFolders(active, trashed);
    this.changed();
  }
  /** Keep the active list, the trashed records and their union in step. */
  setFolders(active, trashed = this.trashedFolders) {
    this.folders = active;
    this.trashedFolders = trashed;
    this.folderRecords = [...active, ...trashed, ...this.templateFolders, ...this.trashedTemplateFolders];
  }
  /** Reuse the admitted rename's pending value for display until its receipt
   * settles. Raw folders/revisions remain the command and persistence inputs. */
  get folderTitlePresentation() {
    const renames = [...this.resourceWrites.values()].filter(entry =>
      entry.input.method === 'folder.update' && entry.input.patch.name !== undefined);
    const cached = this.folderPresentation;
    if (cached?.records === this.folderRecords && cached.renames.length === renames.length &&
        cached.renames.every((entry, index) => entry === renames[index])) return cached.value;
    const pending = new Map(renames.map(entry => [entry.input.folderId, entry.input]));
    const project = records => {
      let changed = false;
      const rows = records.map(folder => {
        const edit = pending.get(folder.folderId);
        if (!edit || edit.expectedRevision !== folder.revision || edit.patch.name.trim() === folder.name) return folder;
        changed = true;
        return { ...folder, name: edit.patch.name.trim() };
      });
      return changed ? rows : records;
    };
    const value = { records: project(this.folderRecords), notes: project(this.folders), templates: project(this.templateFolders) };
    this.folderPresentation = { records: this.folderRecords, renames, value };
    return value;
  }
  get presentedFolderRecords() { return this.folderTitlePresentation.records; }
  get presentedFolders() { return this.folderTitlePresentation.notes; }
  get presentedTemplateFolders() { return this.folderTitlePresentation.templates; }
  duplicateFolder(folderId, expectedRevision) {
    return this.duplicateResource('folder', folderId, expectedRevision);
  }
  duplicateNote(pageId) {
    return this.duplicateResource('page', pageId);
  }
  /** Apply a template in the chosen area and open the copy, without changing its source. The same page.duplicate command as CLI/MCP. */
  createFromTemplate(templateId, parentFolderId = null, role = 'note') {
    const fromTemplate = { parentFolderId, ...(role === 'template' ? { role } : {}) };
    return this.duplicateThenOpen(() => this.duplicateResource('page', templateId, undefined, { fromTemplate }), saved => saved.resourceId);
  }
  duplicateAndOpenNote(pageId) {
    return this.duplicateThenOpen(() => this.duplicateNote(pageId), saved => saved.resourceId);
  }
  /** The page top bar's Duplicate: copy the folder, then open the copy in the invoking pane. */
  duplicateAndOpenFolder(folderId, expectedRevision) {
    return this.duplicateThenOpen(() => this.duplicateFolder(folderId, expectedRevision),
      saved => { const copy = saved.folders?.find(item => item.sourceId === folderId)?.resourceId; return copy && folderEntry(copy); });
  }
  duplicateThenOpen(makeCopy, entryOf) {
    const location = this.navigation.location(), epoch = ++this.focusEpoch;
    let saved, copy = makeCopy;
    const attempt = async () => {
      try {
        saved ??= await copy();
        const entry = entryOf(saved);
        if (entry && epoch === this.focusEpoch)
          await this.navigate(nav => nav.open(entry, location), { route: JSON.stringify(location), epoch });
        return saved;
      } catch (error) {
        if (typeof error.retryChange === 'function') copy = error.retryChange;
        if (error.uncertain) error.retryChange = attempt;
        throw error;
      }
    };
    return attempt();
  }
  duplicateResource(kind, resourceId, expectedRevision, { fromTemplate } = {}) {
    if (this.frozen) return Promise.reject(Error('Wait until the window is ready.'));
    const target = (fromTemplate ? 'from-template:' : 'duplicate:') + kind + ':' + resourceId;
    const task = (async () => {
      let input = this.resourceWrites.get(target)?.input;
      if (!input) {
        if (kind === 'page') {
          const captured = await this.prepareNoteEdit(resourceId);
          input = { apiVersion: 1, method: 'page.duplicate', spaceId: this.spaceId,
            pageId: resourceId, expectedHead: captured.page.head, expectedRevision: captured.revision,
            ...(fromTemplate ? { fromTemplate } : {}) };
        } else input = { apiVersion: 1, method: 'folder.duplicate', spaceId: this.spaceId, folderId: resourceId, expectedRevision };
      }
      const prior = this.resourceWrites.get(target);
      // The pending request is retryable only for its original destination.
      // A new folder selection is not permission to silently create there instead.
      if (prior && fromTemplate && (prior.input.fromTemplate?.parentFolderId !== fromTemplate.parentFolderId ||
        (prior.input.fromTemplate?.role ?? 'note') !== (fromTemplate.role ?? 'note')))
        throw Error('Retry the previous template creation before choosing another folder.');
      if (prior) input = prior.input;
      const operationId = prior?.command.operationId ?? this.nextId();
      const attempt = async () => {
        try {
          const result = this.submitResourceChange(target, input, operationId);
          const pending = this.resourceWrites.get(target);
          if (pending) pending.retryOnClose = true;
          return await result;
        } catch (error) {
          if (error.uncertain) error.retryChange = attempt;
          throw error;
        }
      };
      return attempt();
    })().finally(() => this.preparing.delete(task));
    this.preparing.add(task);
    return task;
  }
  createFolder(parentFolderId, name, icon, description, spaceId = this.spaceId, area = 'notes') {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const task = Promise.resolve().then(() => typeof icon === 'function' ? icon() : icon)
      .then(prepared => this.submitFolderCreate(parentFolderId, name, prepared, description, spaceId, area))
      .finally(() => this.preparing.delete(task));
    this.preparing.add(task);
    return task;
  }
  submitFolderCreate(parentFolderId, name, icon, description, spaceId, area = 'notes') {
    if (this.frozen || this.folderCreate) throw Error('Wait for the current folder action to finish.');
    const input = { apiVersion: 1, method: 'folder.create', spaceId, area,
      parentFolderId, name, ...(icon ? { icon } : {}), ...(description ? { description } : {}) };
    if (this.pendingFolderCreate && stable(this.pendingFolderCreate.input) !== stable(input))
      throw Object.assign(Error('Retry the original folder creation before changing its details.'), { uncertain: true });
    const retrying = Boolean(this.pendingFolderCreate);
    const operationId = this.pendingFolderCreate?.operationId ?? this.nextId();
    let command;
    try {
      command = parseCommand({ ...input, operationId });
    } catch {
      throw Error('Check the folder name, description or icon and try again.');
    }
    this.pendingFolderCreate = { input, operationId };
    const task = (async () => {
      const result = await this.client.execute(command);
      if (!result.ok) {
        if (result.error.code !== 'OUTCOME_UNKNOWN' && !(retrying && result.error.code === 'STORE_UNAVAILABLE'))
          this.pendingFolderCreate = null;
        throw Object.assign(Error({
          PAGE_TRASHED: 'This note is in Trash. Restore it before editing or moving it.',
          PAGE_PARENT_TRASHED: 'Restore the containing folder first.',
          PAGE_NOT_FOUND: 'This note is no longer available.',
          PAGE_ID_CONFLICT: 'A note or task with this identity already exists at the destination.',
          RESOURCES_CHANGING: 'Wait until the current note change finishes, then try again.',
          FOLDER_PARENT_NOT_FOUND: 'The parent folder is no longer available.',
          OUTCOME_UNKNOWN: 'Could not confirm creation. Try again with the same details.',
          INVALID_REQUEST: 'Check the folder name, description or icon and try again.',
        }[result.error.code] ?? 'Could not create the folder. Try again.'), { uncertain: Boolean(this.pendingFolderCreate) });
      }
      this.pendingFolderCreate = null;
      const { operationId: _, ...folder } = result.value;
      ++this.folderListVersion;
      if (spaceId === this.spaceId && area === 'templates') {
        if (!this.templateFolders.some(value => value.folderId === folder.folderId)) {
          this.templateFolders = [...this.templateFolders, folder];
          this.setFolders(this.folders);
        }
      } else if (spaceId === this.spaceId && !this.folders.some(value => value.folderId === folder.folderId))
        this.setFolders([...this.folders, folder]);
      this.changed();
      void Promise.all([this.refreshFolders().catch(() => {}), this.refreshResourceState().catch(() => {})]);
      return folder;
    })().finally(() => { this.folderCreate = null; });
    this.folderCreate = task;
    return task;
  }
  updateFolder(folderId, expectedRevision, patch) {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const task = Promise.resolve().then(() => typeof patch === 'function' ? patch() : patch)
      .then(prepared => this.submitFolderChange({ apiVersion: 1, method: 'folder.update', spaceId: this.spaceId,
        folderId, expectedRevision, patch: prepared }))
      .finally(() => this.preparing.delete(task));
    this.preparing.add(task);
    return task;
  }
  moveFolder(folderId, expectedRevision, destinationSpaceId, parentFolderId, position) {
    if (this.frozen) throw Error('Wait until the window is ready.');
    return this.submitFolderChange({ apiVersion: 1, method: 'folder.move', spaceId: this.spaceId,
      folderId, expectedRevision, destinationSpaceId, parentFolderId, ...(position ? { position } : {}) });
  }
  /** Make a template the default for new notes in a Notes folder; null clears it. */
  setFolderDefaultTemplate(folderId, expectedRevision, defaultTemplateId) {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const task = this.submitFolderChange({ apiVersion: 1, method: 'folder.update', spaceId: this.spaceId,
      folderId, expectedRevision, patch: { defaultTemplateId } });
    const entry = this.resourceWrites.get('folder:' + folderId);
    if (entry) entry.retryOnClose = true;
    return task;
  }
  setFolderFavorite(folderId, expectedRevision, favorite) {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const task = this.submitFolderChange({ apiVersion: 1, method: 'folder.update', spaceId: this.spaceId,
      folderId, expectedRevision, patch: { favorite } });
    // A menu action has no form to retain an unresolved write after dismissal.
    const entry = this.resourceWrites.get('folder:' + folderId);
    if (entry) entry.retryOnClose = true;
    return task;
  }
  trashFolder(folderId, expectedRevision) {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const task = this.submitFolderChange({ apiVersion: 1, method: 'folder.trash',
      spaceId: this.spaceId, folderId, expectedRevision });
    const entry = this.resourceWrites.get('folder:' + folderId);
    if (entry) entry.retryOnClose = true;
    return task;
  }
  restoreFolder(folderId, expectedRevision) {
    if (this.frozen) throw Error('Wait until the window is ready.');
    const task = this.submitFolderChange({ apiVersion: 1, method: 'folder.restore',
      spaceId: this.spaceId, folderId, expectedRevision });
    const entry = this.resourceWrites.get('folder:' + folderId);
    if (entry) entry.retryOnClose = true;
    return task;
  }
  dropFolder(folderId, expectedRevision, parentFolderId, position) {
    const task = this.moveFolder(folderId, expectedRevision, this.spaceId, parentFolderId, position);
    const entry = this.resourceWrites.get('folder:' + folderId);
    if (entry) entry.retryOnClose = true;
    return task;
  }
  prepareFolderMoveUndo(moved, original) {
    return this.prepareFolderUndo({ apiVersion: 1, method: 'folder.move', spaceId: moved.spaceId,
      folderId: moved.folderId, expectedRevision: moved.revision,
      destinationSpaceId: original.spaceId, parentFolderId: original.parentFolderId });
  }
  prepareFolderTrashUndo(trashed) {
    return this.prepareFolderUndo({ apiVersion: 1, method: 'folder.restore', spaceId: trashed.spaceId,
      folderId: trashed.folderId, expectedRevision: trashed.revision });
  }
  prepareFolderUndo(input) {
    const operationId = this.nextId();
    const target = 'folder:' + input.folderId;
    return () => {
      if (this.frozen) throw Error('Wait until the window is ready.');
      const task = this.submitResourceChange(target, input, operationId);
      const entry = this.resourceWrites.get(target);
      // Retain/replay an admitted Undo even if its transient notification leaves.
      if (entry) entry.retryOnClose = true;
      return task;
    };
  }
  submitFolderChange(input) {
    return this.submitResourceChange('folder:' + input.folderId, input);
  }
  submitResourceChange(target, input, operationId) {
    const { folderId } = input;
    let entry = this.resourceWrites.get(target);
    if (entry && (stable(entry.input) !== stable(input) ||
        (operationId !== undefined && entry.command.operationId !== operationId)))
      throw Object.assign(Error('Retry the previous change before making another change.'), { uncertain: Boolean(entry.uncertain) });
    if (entry?.promise) return entry.promise;
    if (!entry) {
      const command = parseCommand({ ...input, operationId: operationId ?? this.nextId() });
      entry = { input, command };
      this.resourceWrites.set(target, entry);
      if (input.method === 'folder.update' && input.patch.name !== undefined) this.changed();
    }
    const pending = entry;
    pending.promise = (async () => {
      const result = await this.client.execute(pending.command);
      if (!result.ok) {
        if (result.error.code === 'OUTCOME_UNKNOWN') pending.uncertain = true;
        if (!pending.uncertain) {
          this.resourceWrites.delete(target);
          if (input.method === 'folder.update' && input.patch.name !== undefined) this.changed();
        }
        if (result.error.code === 'CONFLICT') {
          if (input.method === 'page.metadata.update' || input.method === 'page.update') await this.refreshPageMetadata().catch(() => {});
          else await Promise.all([this.refreshFolders(), this.refreshResourceState()]);
        }
        throw Object.assign(Error({
          CONFLICT: input.method === 'page.metadata.update' ? ('favorite' in input.patch ? changeFeedback.conflict : 'icon' in input.patch ? 'Note metadata changed elsewhere. Close and reopen the icon picker to use the latest version.' : 'Description changed elsewhere. Press Escape in the description to use the latest value, then edit again.') : input.method === 'collection.view.update' ? changeFeedback.conflict : input.method.startsWith('page.') ? 'This note changed elsewhere. Reopen the action using its latest version.' : 'This folder changed elsewhere. Close and reopen this control to use its latest version.',
          RICH_TITLE: 'This title contains links, dates or references. Edit its title directly in the note.',
          PAGE_TRASHED: 'This note is in Trash. Restore it before editing or moving it.',
          PAGE_PARENT_TRASHED: 'Restore the containing folder first.',
          PAGE_NOT_FOUND: 'This note is no longer available.',
          PAGE_ID_CONFLICT: 'A note or task with this identity already exists at the destination.',
          RESOURCES_CHANGING: 'Wait until the current note change finishes, then try again.',
          SAVE_REQUIRED: 'Finish saving changes in your other Clutter windows, then try again.',
          SAVE_SETTLEMENT_TIMEOUT: 'Another Clutter window didn’t respond. Check your open windows, then try again.',
          WINDOW_DISCONNECTED: 'A Clutter window disconnected before the change. Try again.',
          FOLDER_NOT_FOUND: 'This folder is no longer available.',
          FOLDER_INACTIVE: 'This folder is in Trash.',
          FOLDER_PARENT_INACTIVE: 'Restore the parent folder first.',
          FOLDER_PARENT_NOT_FOUND: 'This destination is no longer available.',
          INVALID_ORDER: 'This destination changed. Try again.',
          FOLDER_CYCLE: 'Choose a destination outside this folder and its subfolders.',
          SPACE_NOT_FOUND: 'This Space is no longer available.',
          NOT_A_TEMPLATE: 'This note is no longer a template.',
          INVALID_FOLDER_NAME: 'Enter a folder name without control characters.',
          OUTCOME_UNKNOWN: input.method === 'collection.view.update' ? changeFeedback.unconfirmed : 'Could not confirm the change. Retry with the same details.',
        }[result.error.code] ?? 'Could not save the change. Try again.'), { uncertain: Boolean(pending.uncertain), code: result.error.code });
      }
      this.resourceWrites.delete(target);
      const { operationId: _, ...saved } = result.value;
      if (input.method === 'page.duplicate' || input.method === 'folder.duplicate') {
        await Promise.all([this.list(), this.refreshFolders(), this.refreshPageMetadata(), this.refreshResourceState()]);
        return saved;
      }
      if(['page.trash','page.restore','page.move','page.delete'].includes(input.method)){await this.refreshPageMetadata();return saved;}
      if (input.method === 'page.update') {
        await Promise.all([this.list(), this.refreshPageMetadata(), this.refreshResourceState()]);
        return saved;
      }
      if (input.method === 'page.metadata.update') {
        ++this.pageMetadataVersion;
        // Advance a locally focused description only from our own confirmed
        // non-description metadata receipt, never from a peer projection.
        const draft = this.descriptionEdits.get(saved.pageId);
        if (!('description' in input.patch) && draft &&
            draft.revision === input.expectedRevision && draft.base === saved.description)
          draft.revision = saved.revision;
        const existing = this.metadataFor(saved.pageId);
        if (!existing || existing.revision <= saved.revision) {
          this.pageMetadata = [...this.pageMetadata.filter(item => item.pageId !== saved.pageId), saved];
          this.descriptionChanged();
        }
        await Promise.all([this.refreshPageMetadata().catch(() => {}), this.refreshResourceState().catch(() => {})]);
        return saved;
      }
      ++this.folderListVersion;
      if (input.method === 'folder.update') {
        // Exact operation replay can return an older receipt after a newer
        // peer edit. Never roll a displayed title/metadata revision backwards.
        const replace = current => current.folderId === folderId && current.revision < saved.revision ? saved : current;
        this.templateFolders = this.templateFolders.map(replace);
        this.trashedTemplateFolders = this.trashedTemplateFolders.map(replace);
        this.setFolders(this.folders.map(replace), this.trashedFolders.map(replace));
        this.changed();
      }
      await Promise.all([this.refreshFolders().catch(() => {}), this.refreshResourceState().catch(() => {})]);
      return saved;
    })().finally(() => { pending.promise = null; });
    return pending.promise;
  }
  listFolders = async (spaceId, area = 'notes') => {
    const result = await this.client.execute({ apiVersion: 1, method: 'folder.list', spaceId, area });
    if (!result.ok) throw Error('Could not load folders.');
    return result.value.folders;
  };
  async refreshSpaces() {
    const result = await this.client.execute({ apiVersion: 1, method: 'space.list' });
    if (!result.ok || JSON.stringify(result.value.spaces) === JSON.stringify(this.spaces)) return;
    this.spaces = result.value.spaces;
    const current = this.spaces.find(space => space.spaceId === this.spaceId);
    if (current) this.spaceName = current.displayName;
    this.changed();
  }
  start() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      let value = null;
      if (this.stateStore) {
        const record = await this.stateStore.load();
        if (
          !record ||
          !Number.isSafeInteger(record.revision) ||
          record.revision < 0 ||
          !(
            (record.value === null && record.revision === 0) ||
            (typeof record.value === 'string' && record.revision > 0)
          )
        )
          throw Error('INVALID_WINDOW_STATE');
        this.layoutRevision = record.revision;
        value = record.value;
        if (value !== null) {
          const saved = parseWindowState(JSON.parse(value));
          this.sidebarState = saved.sidebar;
          this.autoHideTabs = saved.autoHideTabs;
          this.navigation = new WindowNavigation(this.nextId, saved.navigation, this.navigationOptions);
        }
      }
      if (value !== null)
        this.registeredViews = new Set(
          this.references(this.navigation.snapshot())
        );
      await Promise.all([
        this.list(),
        ...(this.spaceName !== undefined ? [this.refreshFolders().catch(() => {}), this.refreshResourceState().catch(() => {}), this.refreshPageMetadata().catch(() => {})] : []),
      ]);
      if (value === null) {
        if (this.initialPageId) {
          this.navigation.open(this.initialPageId);
          this.explicitInitialOpen = true;
        }
        else if (this.pages.length) this.navigation.open(this.pages[0].pageId);
        await this.checkpoint();
      }
      this.initialEditorPending = this.deferInitialEditor && Boolean(this.navigation.activeTab?.panes.some(pane => this.navigation.page(pane) !== null));
      const release = this.initialEditorPending
        ? undefined : await this.primeNavigation(this.navigation);
      this.ready = true;
      this.notify('Ready');
      release?.();
      if (!this.initialEditorPending) this.recordExplicitInitialOpen();
      if (this.spaceName !== undefined) void this.refreshSpaces();
    })().catch((error) => {
      this.startupError = 'Could not connect. Your Space was not replaced.';
      this.notify(this.startupError);
      throw error;
    });
    return this.loading;
  }
  prepareInitialEditor() {
    if (!this.initialEditorPending || this.initialEditor || this.frozen) return;
    const task = this.primeNavigation(this.navigation)
      .then((release) => {
        this.initialEditorPending = false;
        this.changed();
        release?.();
        this.recordExplicitInitialOpen();
      })
      .catch(() => {
        this.startupError = 'Could not open the saved note. Your changes are retained.';
        this.changed();
      })
      .finally(() => this.preparing.delete(task));
    this.initialEditor = task;
    this.preparing.add(task);
  }
  recordExplicitInitialOpen() {
    if (!this.explicitInitialOpen || this.frozen || this.pageId !== this.initialPageId) return;
    this.explicitInitialOpen = false;
    void this.recordPageOpened(this.pageId).catch(() => {});
  }
  checkpoint(navigation = this.pendingNavigation ?? this.navigation) {
    if (!this.stateStore) return Promise.resolve();
    const value = JSON.stringify({
      version: 2,
      navigation: navigation.snapshot(),
      sidebar: this.sidebarState,
      autoHideTabs: this.autoHideTabs,
    });
    const record =
      this.pendingLayout?.value === value
        ? this.pendingLayout
        : { revision: ++this.layoutRevision, value };
    this.pendingLayout = record;
    const task = this.layoutTail.then(async () => {
      const r = await this.stateStore.save(record);
      if (r?.revision !== record.revision)
        throw Error('WINDOW_STATE_NOT_CONFIRMED');
      this.registeredViews = new Set(this.references(parseWindowState(JSON.parse(record.value)).navigation));
      if (this.pendingLayout === record) this.pendingLayout = null;
    });
    this.layoutTail = task.catch(() => {});
    return task;
  }
  navigate(
    change,
    { route = null, focus = true, requireCheckpoint = false, epoch = ++this.focusEpoch } = {}
  ) {
    if (!this.canNavigate) return Promise.resolve(false);
    const intent = {
      change,
      route,
      focus,
      requireCheckpoint,
      epoch,
      sequence: ++this.intentSequence,
      ids: [],
    };
    intent.superseded = new Promise((resolve) => {
      intent.supersede = () => {
        intent.cancelled = true;
        resolve();
      };
    });
    if (route) {
      this.routeOperations.get(route)?.supersede();
      this.routeOperations.set(route, intent);
      this.intents.set(route, intent.sequence);
    }
    return this.commitNavigation(intent);
  }
  candidate(intent) {
    let index = 0;
    const next = new WindowNavigation(
      () => intent.ids[index++] ?? (intent.ids[index - 1] = this.nextId()),
      this.navigation.snapshot(),
      this.navigationOptions
    );
    const changed = intent.change(next);
    if (intent.epoch !== this.focusEpoch) {
      const current = this.navigation.activeTab;
      const tab = next.tabs.find((t) => t.id === current?.id);
      if (tab) {
        next.value.activeTabId = tab.id;
        if (tab.panes.some((p) => p.id === current.activePaneId))
          tab.activePaneId = current.activePaneId;
      }
    }
    return { next, changed };
  }
  currentIntent(intent) {
    return !intent.route || this.intents.get(intent.route) === intent.sequence;
  }
  async waitForIntent(intent, work) {
    const task = Promise.resolve(work);
    this.preparing.add(task);
    task.then(
      (value) => {
        this.preparing.delete(task);
        if (intent.cancelled && typeof value === 'function') value();
      },
      () => this.preparing.delete(task)
    );
    return Promise.race([
      task.then((value) => ({ value })),
      intent.superseded.then(() => null),
    ]);
  }
  async primeNavigation(navigation) {
    if (this.prepareViews) return this.prepareViews(navigation);
    const tab = navigation.activeTab;
    if (!tab) return;
    await Promise.all(
      tab.panes.filter(pane => navigation.page(pane) !== null).map((pane) =>
        this.editor(navigation.page(pane)).prime(navigation.viewKey(tab, pane))
      )
    );
  }
  cancelLayoutWrite() {
    clearTimeout(this.layoutTimer);
    this.layoutTimer = null;
    this.layoutWriteToken++;
  }
  scheduleLayoutWrite() {
    this.cancelLayoutWrite();
    const token = this.layoutWriteToken;
    this.layoutTimer = setTimeout(async () => {
      this.layoutTimer = null;
      await this.layoutTail;
      if (token !== this.layoutWriteToken || this.frozen) return;
      try {
        await this.checkpoint(this.navigation);
      } catch {
        if (token === this.layoutWriteToken && !this.frozen) {
          this.navigationError = true;
          this.notify(
            'Could not save navigation. Retry navigation before closing.'
          );
        }
      }
    }, 120);
  }
  commitNavigation(intent = this.failedIntent) {
    if (!intent)
      return this.checkpoint(this.navigation)
        .then(() => {
          this.navigationError = false;
          this.changed();
          return true;
        })
        .catch(() => false);
    this.cancelLayoutWrite();
    this.navigationBusy = true;
    const preparations = [];
    const task = this.navigationTail
      .then(async () => {
        if (!this.currentIntent(intent)) return false;
        let { next, changed } = this.candidate(intent);
        if (!changed) {
          this.failedIntent = null;
          this.navigationError = false;
          this.pendingNavigation = null;
          this.scheduleLayoutWrite();
          if (intent.epoch === this.focusEpoch) {
            this.focusTarget = intent.focus ? 'editor' : 'tabs';
            this.focusRevision++;
            this.changed();
          }
          return true;
        }
        this.pendingNavigation = next;
        const registered = this.isRegistered(next);
        if (
          (intent.requireCheckpoint || !registered) &&
          !(await this.waitForIntent(intent, this.checkpoint(next)))
        )
          return false;
        if (!this.currentIntent(intent)) return false;
        const prepared = await this.waitForIntent(
          intent,
          this.primeNavigation(next)
        );
        if (!prepared) return false;
        preparations.push(prepared.value);
        if (!this.currentIntent(intent)) return false;
        // A pane/tab may have been activated while preparation was pending. Rebase
        // the intent over current topology without allocating different view IDs.
        const rebased = this.candidate(intent).next;
        if (
          JSON.stringify(rebased.snapshot()) !== JSON.stringify(next.snapshot())
        ) {
          next = rebased;
          this.pendingNavigation = next;
          if (
            (intent.requireCheckpoint || !this.isRegistered(next)) &&
            !(await this.waitForIntent(intent, this.checkpoint(next)))
          )
            return false;
          if (!this.currentIntent(intent)) return false;
          const rebasedPreparation = await this.waitForIntent(
            intent,
            this.primeNavigation(next)
          );
          if (!rebasedPreparation) return false;
          preparations.push(rebasedPreparation.value);
        }
        if (!this.currentIntent(intent)) return false;
        // No awaits between the final selection rebase and publication.
        const final = this.candidate(intent).next;
        const beforePage = this.pageId;
        const beforeLocation = this.navigation.location();
        this.navigation = final;
        this.pendingNavigation = null;
        this.failedIntent = null;
        this.navigationError = false;
        if (intent.epoch === this.focusEpoch) {
          this.focusTarget = intent.focus ? 'editor' : 'tabs';
          this.focusRevision++;
        }
        this.scheduleLayoutWrite();
        this.changed();
        if (this.pageId && (this.pageId !== beforePage || stable(this.navigation.location()) !== stable(beforeLocation)))
          void this.recordPageOpened(this.pageId).catch(() => {});
        return true;
      })
      .catch(() => {
        if (this.currentIntent(intent)) {
          this.failedIntent = intent;
          this.navigationError = true;
          this.notify(
            'Could not complete this navigation. Existing notes remain available.'
          );
        }
        return false;
      });
    const settled = task.finally(() => {
      if (this.navigationTask === settled) {
        this.navigationBusy = false;
        this.navigationTask = null;
      }
      if (!this.failedIntent && this.navigationTask === null)
        this.pendingNavigation = null;
      for (const release of preparations) release?.();
      this.changed();
    });
    this.navigationTail = settled.then(() => {});
    this.navigationTask = settled;
    return settled;
  }
  retryNavigation() {
    if (!this.canNavigate) return Promise.resolve(false);
    return this.commitNavigation();
  }
  reconcileUnavailablePages(pageIds) {
    // Called after a confirmed lifecycle result and settlement of affected
    // contexts. Do not treat a missing item from a list fetch as a deletion.
    const unavailable = [...new Set(pageIds)];
    return this.navigate(nav => nav.removeUnavailablePages(unavailable), { focus: false, requireCheckpoint: true });
  }
  /** The folder counterpart of reconcileUnavailablePages: call it only after a confirmed folder deletion.
   * Folder entries have no editor context, so there is nothing to settle or retire first. */
  reconcileUnavailableFolders(folderIds) {
    const unavailable = [...new Set(folderIds)];
    return this.navigate(nav => nav.removeUnavailableFolders(unavailable), { focus: false, requireCheckpoint: true });
  }
  open(pageId) {
    const location = this.navigation.location();
    return this.navigate((nav) => nav.open(pageId, location), {
      route: JSON.stringify(location),
    });
  }
  /** Open a folder's page in the active pane, like opening a note. */
  openFolder(folderId) {
    const location = this.navigation.location();
    return this.navigate((nav) => nav.openFolder(folderId, location), {
      route: JSON.stringify(location),
    });
  }
  /** Open a system view (Inbox ...) in the active pane. Views read the same Core projections as the CLI. */
  openView(viewId) {
    const location = this.navigation.location();
    return this.navigate((nav) => nav.openView(viewId, location), {
      route: JSON.stringify(location),
    });
  }
  /** Open a note (its ID) or a folder/view entry (`folder:<id>`, `view:<id>`) in a new tab. */
  openInNewTab(entry) {
    return this.navigate((nav) => nav.newTab(entry));
  }
  openFolderInNewTab(folderId) {
    return this.openInNewTab(folderEntry(folderId));
  }
  openViewInNewTab(viewId) {
    return this.openInNewTab(viewEntry(viewId));
  }
  canSplit(pageId) {
    return this.canNavigate && this.navigation.canSplit(pageId);
  }
  get canOpenWindow() {
    return this.canSelectView && typeof this.openWindow === 'function';
  }
  openInNewWindow(pageId) {
    if (!this.canOpenWindow) return Promise.resolve(false);
    if (this.windowRequests.has(pageId)) return this.windowRequests.get(pageId);
    const requestId = this.nextId();
    const task = Promise.resolve()
      .then(() => this.openWindow({ pageId, requestId }))
      .then(() => true)
      .catch(() => {
        this.notify(
          'Could not confirm the new window. Existing notes remain available.'
        );
        return false;
      })
      .finally(() => {
        this.windowRequests.delete(pageId);
      });
    this.windowRequests.set(pageId, task);
    return task;
  }
  openInSplit(pageId) {
    if (!this.canSplit(pageId)) return Promise.resolve(false);
    const location = this.navigation.location();
    return this.navigate((nav) => nav.split(pageId, location));
  }
  back() {
    return this.travel(-1);
  }
  forward() {
    return this.travel(1);
  }
  travel(offset) {
    const location = this.navigation.location();
    return this.navigate((nav) => nav.travel(offset, location), {
      route: JSON.stringify(location),
    });
  }
  closeTab(id) {
    return this.navigate((nav) => nav.closeTab(id), { focus: false });
  }
  /** Close several tabs in one navigation change. */
  closeTabs(ids) {
    return this.navigate((nav) => nav.closeTabs(ids), { focus: false });
  }
  /** Close one half of a split tab; the other stays open. */
  closePane(tabId, paneId) {
    return this.navigate((nav) => nav.closePane(tabId, paneId), { focus: false });
  }
  /** Reopen a recently closed tab, the newest by default. */
  reopenClosedTab(index = 0) {
    return this.navigate((nav) => nav.reopenClosedTab(index));
  }
  selectTab(id, focusEditor = true, paneId) {
    return this.navigate((nav) => nav.selectTab(id, paneId), {
      route: 'tab-selection',
      focus: focusEditor,
    });
  }
  selectPane(tabId, paneId, editorFocus = false, userIntent = false) {
    if (!this.canSelectView) return;
    if (this.navigation.activeTab?.id !== tabId) return;
    // Explicit user activity invalidates late focus requests, even in the same pane.
    if (userIntent || this.navigation.activePane?.id !== paneId)
      this.focusEpoch++;
    this.focusTarget = editorFocus ? 'editor' : null;
    if (this.navigation.selectPane(tabId, paneId)) this.changed();
  }
  editor(pageId) {
    if (!this.editors.has(pageId)) {
      const e = new EditorWorkspace({
        client: this.client,
        spaceId: this.spaceId,
        pageId,
        windowId: this.windowId,
        nextId: this.nextId,
        isReadOnly: () => this.isPageReadOnly(pageId),
        lockedTitle: () => { const meta = this.metadataFor(pageId); return meta?.role === 'daily-note' && meta.day ? formatDailyTitle(meta.day) : null; },
        viewOptions: { insertionPolicies: this.insertionPolicies },
        mediaUrl: this.mediaUrl,
        openTask: async (taskId, source) => {
          if (!this.canNavigate || this.pageId !== pageId ||
            source.closest('[data-pane]')?.dataset.pane !== this.navigation.activePane?.id)
            return false;
          const opened = await this.open(taskId);
          await this.list().catch(() => {});
          return opened;
        },
        onTaskChanged: (taskId, { title }, sequence) => this.setDraftTitle(taskId, title, sequence),
        onStatus: (status) => this.notify(status),
        onAccepted: (summary, active, ownerChanged, title) => {
          this.acceptPageSummary(summary, active, title);
          // The list may already contain this head before the retained editor rebases its task ownership.
          if (ownerChanged) {
            this.editors.get(pageId)?.setReadOnly(this.metadataFor(this.ownerNoteId(pageId) ?? pageId)?.status === 'trashed');
            this.descriptionChanged();
          }
        },
        onChanged: ({ title }, sequence) => this.setDraftTitle(pageId, title, sequence),
      });
      if (this.frozen) e.freeze();
      for(const item of this.resourceSettlements.values())if(item.pageIds.includes(pageId)){item.editors.set(pageId,{editor:e,wasFrozen:this.frozen});e.freeze();}
      e.setReadOnly(this.metadataFor(pageId)?.status==='trashed');
      this.editors.set(pageId, e);
    }
    return this.editors.get(pageId);
  }
  /** Sidebar actions use the retained editor's existing command/retry/close owner, even without a mounted task page. */
  changeSidebarTask(row, patch) {
    this.sidebarTaskActions ??= new Map();
    const active = this.sidebarTaskActions.get(row.pageId);
    if (active) return stable(active.patch) === stable(patch) ? active.promise
      : Promise.reject(Error('Wait until the pending task change finishes.'));
    if (!this.canNavigate || this.closing || this.isPageReadOnly(row.task.noteId ?? row.pageId))
      return Promise.reject(Error('Wait until the task is editable.'));
    const editor = this.editor(row.task.noteId ?? row.pageId);
    const work = Promise.resolve().then(async () => {
      // An uncertain request already has its immutable guard and operation ID.
      // Otherwise save affected retained content before submitting the displayed guard.
      const pending = editor.taskCommands.get(row.pageId);
      if (pending && Object.entries(patch).some(([key, value]) => stable(pending.command[key]) !== stable(value))) {
        const { apiVersion, method, spaceId, pageId, operationId, expectedHead, ...originalPatch } = pending.command;
        throw Object.assign(Error('Confirm the previous task change before starting another.'), {
          retryChange: () => this.changeSidebarTask(row, originalPatch),
        });
      }
      let expectedHead = row.head;
      if (!pending) {
        for (const id of new Set([row.task.noteId, row.pageId].filter(Boolean)))
          await this.editors.get(id)?.flush();
        const read = await this.client.execute({ apiVersion: 1, method: 'page.read', spaceId: this.spaceId, pageId: row.pageId });
        if (!read.ok || stable(read.value.task) !== stable(row.task))
          throw Error('This task changed. Refresh and try again.');
        expectedHead = read.value.head;
      }
      const saved = await editor.updateInlineTask(row.pageId, patch, { expectedHead });
      // A confirmed completion must never become a retryable new completion merely
      // because a presentation refresh failed (especially for repeating tasks).
      await Promise.allSettled([
        ...[...new Set([row.task.noteId, row.pageId].filter(Boolean))].map(id => this.editors.get(id)?.sync()), this.list(),
      ]);
      if (!saved) throw Object.assign(Error(editor.taskCommands.has(row.pageId)
        ? 'Could not confirm the task change. Retry to confirm it.'
        : 'Could not update the task. Refresh and try again.'), { uncertain: editor.taskCommands.has(row.pageId) });
      return true;
    }).finally(() => {
      this.sidebarTaskActions.delete(row.pageId);
      this.preparing.delete(work);
      this.changed();
    });
    this.sidebarTaskActions.set(row.pageId, { promise: work, patch });
    this.preparing.add(work);
    this.changed();
    return work;
  }
  async openSidebarTask(row) {
    const epoch = this.focusEpoch;
    if (!row.task.pageEnabled) await this.changeSidebarTask(row, { convert: 'page' });
    if (epoch !== this.focusEpoch || !this.canNavigate) return false;
    return this.open(row.pageId);
  }
  /** The active Daily Note for a local YYYY-MM-DD day, from the current metadata projection. */
  dailyNoteFor(day) {
    return this.pageMetadata.find(item => item.role === 'daily-note' && item.day === day && item.status !== 'trashed');
  }
  /** Open the day's Daily Note, making it first when it does not exist. The day is chosen by the caller, never by Core. */
  openDailyNote(day) {
    const existing = this.dailyNoteFor(day);
    return existing ? this.open(existing.pageId) : this.create(null, day);
  }
  /** `title` names a note made with a name already chosen (a template made from the From template picker). `kind: 'task'` makes an
   * independent task page; Core gives a task no folder, day or role, so those stay empty for one. */
  create(parentFolderId=null, day, role, title='', { newTab = false, kind = 'note', blank = false } = {}) {
    const ordinary = kind === 'note' && !day && role !== 'template' && !title && !blank;
    const explicitContent = !ordinary;
    if(this.resourceSettlements.size){this.notify('Wait until the current note change finishes.');return Promise.resolve();}
    if(this.pendingCreate&&((this.pendingCreate.parentFolderId??null)!==parentFolderId||(this.pendingCreate.day??null)!==(day??null)||(this.pendingCreate.role==='template')!==(role==='template')||this.pendingCreate.kind!==kind||Boolean(this.pendingCreate.content)!==explicitContent))return Promise.reject(Error('Retry the original note creation first.'));
    if (!this.canSelectView) return Promise.resolve();
    if (this.creating) return this.creating;
    if (!this.pendingCreate) {
      this.createTarget = this.navigation.location();
      // A note made from the tab strip's plus opens in a new tab; a retry keeps where the first attempt meant to open it.
      this.createInNewTab = newTab;
      this.pendingCreate = {
        apiVersion: 1,
        method: 'page.create',
        spaceId: this.spaceId,
        pageId: this.nextId(),
        operationId: this.nextId(),
        kind,
        ...(parentFolderId?{parentFolderId}:{}),
        ...(day?{role:'daily-note',day}:{}),
        ...(role==='template'?{role:'template'}:{}),
        ...(explicitContent ? { content: pageContent(title, '', {
          title: this.nextId(),
          body: this.nextId(),
        }), properties: {} } : {}),
      };
    }
    const command = this.pendingCreate,
      location = this.createTarget,
      epoch = ++this.focusEpoch;
    this.creationState = 'pending';
    this.changed();
    this.creating = (async () => {
      const result = await this.client.execute(command);
      if (!result.ok && result.error.code === 'DAILY_NOTE_EXISTS') {
        // Another window or client made the day first: open that note instead.
        this.pendingCreate = null;
        this.creationState = 'idle';
        await this.refreshPageMetadata().catch(() => {});
        const existing = this.dailyNoteFor(command.day);
        if (existing && epoch === this.focusEpoch) await this.open(existing.pageId);
        return;
      }
      if (!result.ok) {
        if (result.error.code !== 'OUTCOME_UNKNOWN') this.pendingCreate = null;
        this.creationState = this.pendingCreate ? 'uncertain' : 'failed';
        this.notify(
          this.pendingCreate
            ? 'Creation not confirmed. Retry creation.'
            : 'Could not create page: ' + result.error.code
        );
        return;
      }
      this.pendingCreate = null;
      this.creationState = 'idle';
      // Project the accepted command result, not a speculative React body copy.
      const read = await this.client.execute({
        apiVersion: 1,
        method: 'page.read',
        spaceId: this.spaceId,
        pageId: command.pageId,
      });
      if (!read.ok) throw Error(read.error.code);
      const { pageId } = read.value;
      this.acceptPageSummary(projectPageSummary(read.value, read.value), read.value.task?.active !== false);
      if (this.spaceName !== undefined) await this.refreshPageMetadata().catch(() => {});
      // Accepted creations remain in the index even if newer navigation supersedes
      // their reveal. Do not restore an obsolete destination or steal focus.
      if (epoch === this.focusEpoch)
        await (this.createInNewTab
          ? this.navigate((nav) => nav.newTab(pageId), { epoch })
          : this.navigate((nav) => nav.open(pageId, location), {
              route: JSON.stringify(location),
              epoch,
            }));
    })()
      .catch((error) => {
        this.creationState = this.pendingCreate ? 'uncertain' : 'failed';
        this.notify(
          'Could not confirm creation details: ' +
            error.message +
            '. Refresh pages; accepted work is retained.'
        );
      })
      .finally(() => {
        this.creating = null;
        this.changed();
      });
    return this.creating;
  }
  /** A folder cover goes through the same folder.update path as its name, icon and description (the CLI and
   * MCP use it too). Like a note cover it is an Unsplash photo, an HTTP(S) link or an uploaded image file;
   * null with no file removes it. */
  setFolderCover(folderId, expectedRevision, cover, file) {
    return this.updateFolder(folderId, expectedRevision, async () => ({ cover: await coverInput(cover, file) }));
  }
  async setCover(pageId, cover, file) {
    if(this.isPageReadOnly(pageId))throw Error('This note is read-only.');
    if (!this.canSelectView || pageId !== this.pageId) throw Error('PAGE_CHANGED');
    const prepare = () => coverInput(cover, file);
    const existing = this.coverWrites.get(pageId);
    if (existing) {
      if (existing.inflight) throw Error('COVER_PENDING');
      if (stable(existing.cover) !== stable(await prepare())) throw Error('COVER_PENDING');
      return this.submitCover(existing);
    }
    // Track file preparation before any asynchronous read so close/move guards
    // see the same pending cover operation as for URL selections.
    const entry = { pageId, prepare };
    this.coverWrites.set(pageId, entry);
    return this.submitCover(entry);
  }

  submitCover(entry) {
    if (entry.inflight) return entry.inflight;
    entry.inflight = (async () => {
      try {
        if (!entry.command) {
          entry.cover = await entry.prepare();
          const snapshot = await this.client.execute({
            apiVersion: 1, spaceId: this.spaceId, pageId: entry.pageId, method: 'page.read',
          });
          if (!snapshot.ok) throw Error(snapshot.error.code);
          if (this.frozen || entry.pageId !== this.pageId) throw Error('PAGE_CHANGED');
          entry.command = {
            apiVersion: 1, spaceId: this.spaceId, pageId: entry.pageId, method: 'page.update',
            operationId: this.nextId(), expectedHead: snapshot.value.head, patch: { cover: entry.cover },
          };
        }
        const result = await this.client.execute(entry.command);
        const uncertain = !result.ok &&
          ['OUTCOME_UNKNOWN', 'UNRESOLVED_OPERATION'].includes(result.error.code);
        if (!result.ok) {
          if (!uncertain) this.coverWrites.delete(entry.pageId);
          throw Error(result.error.code);
        }
        // The receipt identifies the committed head, not a display cover.
        // An editor may already have projected this or a newer accepted root.
        // Otherwise read current state once (including link/removal, not just upload).
        const current = this.pages.find(page => page.pageId === entry.pageId);
        if (!current || current.sequence < result.value.sequence) {
          const read = await this.client.execute({
            apiVersion: 1, spaceId: this.spaceId, pageId: entry.pageId, method: 'page.read',
          });
          if (!read.ok) throw Error(read.error.code);
          if (read.value.sequence < result.value.sequence) throw Error('OUTCOME_UNKNOWN');
          this.acceptPageSummary(projectPageSummary(read.value, read.value), read.value.task?.active !== false);
        }
        this.coverWrites.delete(entry.pageId);
      } catch (error) {
        if (!entry.command) this.coverWrites.delete(entry.pageId);
        throw error;
      }
    })().finally(() => { entry.inflight = undefined; });
    return entry.inflight;
  }
  async sync() {
    if (this.frozen) return;
    for (const e of this.editors.values()) await e.sync();
    if (this.spaceName !== undefined && !this.frozen)
      await Promise.all([
        ...[...this.resourceWrites.entries()].filter(([key]) => key.startsWith('opened:')).map(([key, entry]) =>
          this.submitResourceChange(key, entry.input).catch(() => {})),
        this.list(), this.refreshSpaces(), this.refreshFolders(), this.refreshResourceState(), this.refreshPageMetadata(),
      ]);
  }
  async save() {
    if (this.frozen || !this.ready) return;
    this.cancelLayoutWrite();
    this.notify('Saving…');
    try {
      await this.navigationTail;
      const metadataActionsSaved = await this.flushPageMetadataActions();
      const descriptionsSaved = await this.flushDescriptions();
      await Promise.all([...this.coverWrites.values()].map((entry) => this.submitCover(entry)));
      await this.checkpoint(this.navigation);
      this.navigationError = false;
      for (const e of this.editors.values()) await e.flush();
      if (!descriptionsSaved || !metadataActionsSaved) throw Error('METADATA_PENDING');
      this.notify('Saved');
    } catch {
      this.notify('Could not save. Work remains pending in this window.');
    }
  }
  prepareClose() {
    if(this.resourceSettlements.size)return Promise.resolve({safe:false});
    if (this.closing) return this.closing;
    const epoch = ++this.closeEpoch;
    this.cancelLayoutWrite();
    this.frozen = true;
    for (const e of this.editors.values()) e.freeze();
    this.changed();
    this.closing = (async () => {
      await this.loading?.catch(() => {});
      await this.creating;
      await this.folderCreate?.catch(() => {});
      await this.flushPageMetadataActions();
      await this.flushDescriptions();
      await Promise.allSettled([...this.resourceWrites.values()].map(entry => entry.promise));
      await this.navigationTail;
      await Promise.allSettled([...this.resourceWrites.entries()].map(([key, entry]) =>
        key.startsWith('opened:') || (entry.retryOnClose && !key.startsWith('page-metadata-action:')) ? this.submitResourceChange(key, entry.input) : entry.promise));
      await Promise.allSettled([...this.windowRequests.values()]);
      await Promise.allSettled([...this.preparing]);
      if (epoch !== this.closeEpoch) return { safe: false };
      await Promise.allSettled([...this.coverWrites.values()].map((entry) => this.submitCover(entry)));
      if (epoch !== this.closeEpoch) return { safe: false };
      let safe = !this.pendingCreate && !this.pendingFolderCreate && this.resourceWrites.size === 0 && this.coverWrites.size === 0 && this.pageMetadataTasks.size === 0 && !this.hasPendingDescriptions();
      if (this.ready) {
        try {
          await this.checkpoint(this.navigation);
          this.navigationError = false;
        } catch {
          safe = false;
          this.navigationError = true;
        }
      }
      if (epoch !== this.closeEpoch) return { safe: false };
      // Includes every context on hidden tabs and previously visited notes.
      const results = await Promise.all(
        [...this.editors.values()].map((e) => e.prepareClose())
      );
      if (epoch !== this.closeEpoch) return { safe: false };
      safe = safe && results.every((r) => r.safe);
      if (!safe) this.refuseClose();
      return { safe };
    })()
      .catch(() => {
        if (epoch === this.closeEpoch) this.refuseClose();
        return { safe: false };
      })
      .finally(() => {
        this.closing = null;
      });
    return this.closing;
  }
  async discardAfterSpaceDeletion() {
    this.frozen = true;
    this.cancelLayoutWrite();
    for (const edit of this.descriptionEdits.values()) clearTimeout(edit.timer);
    this.descriptionEdits.clear();
    for (const editor of this.editors.values()) editor.freeze();
    await this.loading?.catch(() => {});
    await this.creating?.catch(() => {});
    await Promise.allSettled([...this.pageMetadataTasks.values()].map(entry => entry.task));
    await Promise.allSettled([...this.preparing]);
    await this.navigationTail;
    await Promise.all([...this.editors.values()].map(editor => editor.discardAfterSpaceDeletion()));
    this.coverWrites.clear();
    this.editors.clear();
    this.draftTitles = new Map();
  }
  async resumeAfterRefusedClose() {
    // Another window can refuse quit while this window is still preparing.
    // Invalidate its safe reply synchronously, then drain before thawing so an
    // old continuation cannot refreeze editors or authorize a retry's close.
    const epoch = ++this.closeEpoch;
    await this.closing;
    if (epoch !== this.closeEpoch) return false;
    this.refuseClose();
    return true;
  }
  refuseClose() {
    this.focusTarget = 'editor';
    this.frozen = false;
    for (const e of this.editors.values()) e.resumeAfterRefusedClose();
    this.focusRevision++;
    this.notify(
      'Cannot close: work or navigation could not be saved or protected.'
    );
  }
}
