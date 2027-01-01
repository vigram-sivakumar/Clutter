import { queryTasks } from './task-query.ts';
import { taskOwnerAllowsDiscovery } from './task-visibility.ts';
import { configureTaskRepeat, completeRepeatingTask } from './task-repeat.ts';
import { assertDailyNoteTitle, renamePageContent, projectPageSummary } from './page-fields.ts';
import { hasSubstantiveBodyContent } from './page-content.ts';
import { defaultTemplateForCreation, planPageCopies } from './resource-duplication.ts';
import { taskSlots, appendTaskBlock } from './task-placement.ts';
import { admitImport, validateAssociations } from './media-policy.mjs';
import {
  Fault,
  parseCommand,
  isProfileCommand,
  toBase64,
  fromBase64,
  stable,
  parseAssetLinks,
  isImageMime,
  parseSpaceCreatedAt,
  isCalendarDay,
  isNewUnsplashSelection,
  initialInboxTaskState,
} from './contracts.ts';
import type {
  SpaceCommand,
  Mutation,
  PageSnapshot,
  PageList,
  TaskList,
  Receipt,
  Reply,
  EditorCheckout,
  ProtectedDraft,
  MediaSnapshot,
  MediaFile,
  AssetLinks,
  AssetMeta,
  TaskState,
  PageSummary,
  UnsplashCover,
} from './contracts.ts';
import type {
  PageEngine,
  Principal,
  SpaceStore,
  Stored,
  Root,
  RootChange,
  CommitOptions,
  PageMetadataPatch,
} from './ports.ts';
import { reportCommandFailure, type CommandFailureObserver } from './command-diagnostics.ts';
export type ContextOptions = {
  now?: () => string;
  timeZone?: () => string;
  newGrant: () => string;
  onCoverSelected?: (cover: UnsplashCover) => Promise<void>;
  onCommandFailure?: CommandFailureObserver;
};
type ContextGrant = { pageId: string; peerId: string; grant: string };
/** Sole semantic page facade. Context commands are another ingress, not another owner. */
class PageOperations {
  private readonly vault: SpaceStore;
  private readonly engine: PageEngine;
  private readonly options?: ContextOptions;
  private readonly contexts = new Map<string, ContextGrant>();
  private readonly epoch?: string;
  constructor(vault: SpaceStore, engine: PageEngine, options?: ContextOptions) {
    this.vault = vault;
    this.engine = engine;
    this.options = options;
    this.epoch = options?.newGrant();
    vault.auditRoots((root, index) => {
      const links = this.links(root);
      if (stable(links) !== stable(index))
        throw new Fault('BROKEN_ASSET_INDEX');
      this.validateLinks(root, links);
    });
  }
  private timestamp(): string {
    return parseSpaceCreatedAt(this.options?.now?.() ?? new Date().toISOString())!;
  }
  private commit(command: Mutation, changes: readonly RootChange[], options: CommitOptions = {}): Promise<Receipt> {
    const timestamp = options.timestamp ?? this.timestamp();
    const writablePageIds = [...new Set(changes.flatMap(({ root }) => this.writeTargets(root))
      .concat(options.preparation ? this.writeTargets(options.preparation.root) : []))];
    return this.vault.commit(command, changes, { ...options, timestamp, writablePageIds });
  }
  private links(root: Root): AssetLinks {
    return parseAssetLinks(this.engine.assetLinks?.(root) ?? {});
  }
  private validateLinks(
    root: Root,
    links: AssetLinks,
    objects: Record<string, AssetMeta> = {}
  ): void {
    const assets = Object.fromEntries(
      Object.values(links).map((link) => [
        link.hash,
        objects[link.hash] ?? this.vault.assetMeta(link.hash),
      ])
    );
    try {
      validateAssociations({
        notes: root.kind === 'note' ? { [root.pageId]: {} } : {},
        tasks: root.kind === 'task' ? { [root.pageId]: {} } : {},
        assets,
        assetLinks: Object.fromEntries(
          Object.entries(links).map(([id, link]) => [
            id,
            { pageId: root.pageId, ...link },
          ])
        ),
      });
    } catch (e) {
      throw new Fault((e as Error).message);
    }
  }
  private change(
    root: Root,
    expectedHead: string | null,
    objects: Record<string, AssetMeta> = {}
  ): RootChange {
    const links = this.links(root);
    this.validateLinks(root, links, objects);
    for (const [id, link] of Object.entries(links)) {
      const owners = this.vault.imageAttachmentOwners(id);
      const active = this.vault.currentAttachment(id);
      if (link.role === 'image' && (
        owners.some((owner) => owner !== root.pageId) ||
        (active && (active.pageId !== root.pageId || active.role !== 'image'))
      )) throw new Fault('IMAGE_ATTACHMENT_CONFLICT');
      if (link.role !== 'image' && owners.length)
        throw new Fault('IMAGE_ATTACHMENT_CONFLICT');
    }
    return { root, expectedHead, links, hasContent: () => this.hasContent(root, links) };
  }
  /** Body content, a cover or a property. Icon and description are metadata, counted by storage. */
  private hasContent(root: Root, links: AssetLinks): boolean {
    const fields = this.engine.project(root);
    return hasSubstantiveBodyContent(fields.content.value) || fields.cover !== undefined ||
      Object.keys(fields.properties ?? {}).length > 0 ||
      Object.values(links).some(link => link.role === 'cover');
  }
  private pageChanges(root: Root, previous?: Stored, objects: Record<string, AssetMeta> = {}, newTask?: Root): RootChange[] {
    const changes = [this.change(root, previous?.head ?? null, objects)];
    if (root.kind !== 'note') return changes;
    const before = previous
      ? taskSlots(this.engine.project(previous).content.value)
      : new Map<string, string>();
    const after = taskSlots(this.engine.project(root).content.value);
    for (const taskId of new Set([...before.keys(), ...after.keys()])) {
      const oldSlot = before.get(taskId);
      const newSlot = after.get(taskId);
      if (oldSlot === newSlot) continue;
      if (taskId === root.pageId || (oldSlot && newSlot))
        throw new Fault('TASK_PLACEMENT_CONFLICT');
      if (!this.engine.createInlineTask || !this.engine.withTaskState)
        throw new Fault('TASKS_UNAVAILABLE');
      const task = this.vault.load(taskId);
      if (!task && newSlot) {
        const state = {
          ...(newTask?.pageId === taskId ? this.taskState(newTask) : {}),
          noteId: root.pageId,
          blockId: newSlot,
          active: true,
          completed: false,
          pageEnabled: newTask?.pageId === taskId,
        };
        const created = newTask?.pageId === taskId
          ? this.engine.withTaskState(newTask, state)
          : this.engine.createInlineTask(taskId, state);
        changes.push(this.change(created, null));
        continue;
      }
      const placement = task?.kind === 'task' && this.engine.project(task).task;
      if (
        !task ||
        !placement ||
        placement.noteId !== root.pageId ||
        placement.blockId !== (oldSlot ?? newSlot) ||
        placement.active !== (oldSlot !== undefined)
      )
        throw new Fault('TASK_PLACEMENT_CONFLICT');
      const updated = this.engine.withTaskState(task, {
        ...placement,
        active: newSlot !== undefined,
      });
      changes.push(this.change(updated, task.head));
    }
    return changes;
  }
  private taskState(page: Root): TaskState | undefined {
    return page.kind === 'task' ? this.engine.project(page).task : undefined;
  }
  private writeTargets(root: Root): string[] {
    const noteId = this.taskState(root)?.noteId;
    return noteId ? [root.pageId, noteId] : [root.pageId];
  }
  private page(id: string, includeInactive = false): Stored {
    const p = this.vault.load(id);
    if (!p || (!includeInactive && this.taskState(p)?.active === false))
      throw new Fault('NOT_FOUND');
    return p;
  }
  private granted(
    c: { pageId: string; contextId: string; grant: string },
    peerId: string
  ): void {
    const grant = this.contexts.get(c.contextId);
    if (
      !grant ||
      grant.pageId !== c.pageId ||
      grant.peerId !== peerId ||
      grant.grant !== c.grant
    )
      throw new Fault('CONTEXT_GRANT_REQUIRED');
  }
  async execute(
    c: SpaceCommand,
    peerId: string
  ): Promise<
    | PageSnapshot
    | PageList
    | TaskList
    | Receipt
    | EditorCheckout
    | ProtectedDraft
    | MediaSnapshot
    | MediaFile
  > {
    if (c.method === 'task.list') {
      return queryTasks(this.vault, this.engine, c, { now: c.now ?? this.timestamp(),
        timeZone: c.timeZone ?? this.options?.timeZone?.() ?? new Intl.DateTimeFormat().resolvedOptions().timeZone });
    }
    if (c.method === 'page.list') {
      const limit = c.limit ?? 50;
      const pages: PageSummary[] = [];
      let afterId = c.afterId ?? '';
      for (;;) {
        const roots = this.vault.list(afterId, limit + 1);
        for (const p of roots) {
          afterId = p.pageId;
          const fields = this.engine.project(p);
          if (fields.task && (!fields.task.active || !taskOwnerAllowsDiscovery(fields.task.noteId, this.vault))) continue;
          pages.push(projectPageSummary(p, fields));
          if (pages.length > limit)
            return {
              pages: pages.slice(0, limit),
              next: pages[limit - 1]!.pageId,
            };
        }
        if (roots.length <= limit) break;
      }
      return { pages };
    }
    if (c.method === 'page.read') {
      if (c.atHead !== undefined && c.atSequence !== undefined)
        throw new Fault('INVALID_REQUEST');
      const p = c.atHead === undefined
        ? this.vault.load(c.pageId, c.atSequence)
        : this.vault.findRoot(c.pageId, c.atHead);
      if (!p) throw new Fault('NOT_FOUND');
      const fields = this.engine.project(p);
      if (c.atSequence === undefined && c.atHead === undefined && fields.task?.active === false)
        throw new Fault('NOT_FOUND');
      return {
        ...fields,
        pageId: p.pageId,
        kind: p.kind,
        head: p.head,
        sequence: p.sequence,
      };
    }
    if (c.method === 'media.list' || c.method === 'media.read') {
      const root = this.vault.load(c.pageId, c.atSequence);
      if (
        !root ||
        (c.atSequence === undefined && this.taskState(root)?.active === false)
      )
        throw new Fault('NOT_FOUND');
      const links = this.links(root);
      this.validateLinks(root, links);
      if (c.method === 'media.list')
        return {
          pageId: c.pageId,
          head: root.head,
          sequence: root.sequence,
          assets: Object.fromEntries(
            Object.entries(links).map(([id, link]) => [
              id,
              { ...link, ...this.vault.assetMeta(link.hash) },
            ])
          ),
        };
      const link = Object.hasOwn(links, c.attachmentId)
        ? links[c.attachmentId]
        : undefined;
      if (!link) throw new Fault('ATTACHMENT_NOT_FOUND');
      return {
        pageId: c.pageId,
        head: root.head,
        sequence: root.sequence,
        attachmentId: c.attachmentId,
        ...link,
        ...this.vault.assetMeta(link.hash),
        ...(c.payload === false ? {} : { payload: toBase64(this.vault.readAsset(link.hash)) }),
      };
    }
    if (c.method === 'editor.open') {
      if (!this.options || !this.engine.applyUpdate)
        throw new Fault('EDITOR_UNAVAILABLE');
      const p = this.page(c.pageId),
        old = this.contexts.get(c.contextId);
      if (old && (old.pageId !== c.pageId || old.peerId !== peerId))
        throw new Fault('CONTEXT_ALREADY_BOUND');
      const grant = old ?? {
        pageId: c.pageId,
        peerId,
        grant: this.options.newGrant(),
      };
      this.contexts.set(c.contextId, grant);
      return {
        pageId: p.pageId,
        kind: p.kind,
        head: p.head,
        sequence: p.sequence,
        contextId: c.contextId,
        grant: grant.grant,
        epoch: this.epoch!,
        payload: toBase64(p.bytes),
        generationFloor:
          this.vault.recovery(c.pageId, c.contextId, peerId)?.generation ?? 0,
      };
    }
    if (c.method === 'editor.recovery') {
      const saved = this.vault.recovery(c.pageId, c.contextId, peerId);
      if (!saved) throw new Fault('NOT_FOUND');
      return {
        pageId: c.pageId,
        kind: saved.root.kind,
        head: saved.root.head,
        sequence: saved.root.sequence,
        contextId: c.contextId,
        generation: saved.generation,
        baseHead: saved.baseHead,
        payload: toBase64(saved.root.bytes),
        ...(saved.pending ? { pending: saved.pending } : {}),
      };
    }
    // Scope/peer identity is checked before this; exact durable replay survives grant epochs.
    const actorId = c.method.startsWith('editor.') ? peerId : undefined;
    const prior = this.vault.outcome(c, actorId);
    if (prior) return prior;
    if (c.method === 'page.create') {
      if ((c.inNote || c.due || c.repeat) && c.kind !== 'task') throw new Fault('INVALID_REQUEST');
      this.vault.assertPageCreationAvailable(c.pageId);
      if (this.vault.load(c.pageId)) throw new Fault('ALREADY_EXISTS');
      if (c.kind!=='note' && c.parentFolderId!=null) throw new Fault('INVALID_REQUEST');
      const role = c.role ?? 'note';
      if (c.kind !== 'note' && (c.role !== undefined || c.day !== undefined)) throw new Fault('INVALID_REQUEST');
      if ((role === 'daily-note') !== (c.day !== undefined)) throw new Fault('INVALID_REQUEST');
      if (c.day !== undefined && (!isCalendarDay(c.day) || c.parentFolderId != null)) throw new Fault('INVALID_REQUEST');
      const defaultTemplate = defaultTemplateForCreation(this.vault, c);
      if (defaultTemplate) {
        const { folder, template } = defaultTemplate;
        const { pages } = planPageCopies(this.vault, this.engine, [template], () => crypto.randomUUID(), new Map(),
          { pageId: template.pageId, copyId: c.pageId, destination: { parentFolderId: folder.folderId } });
        return this.commit(c, pages.map(page => this.change(page.root, null)),
          { creationFolderId: folder.folderId, creationRole: 'note', defaultTemplateCopy: { folder, pages } });
      }
      const blank = c.content === undefined ? this.engine.blankContent().content : c.content;
      let root = this.engine.create(c.pageId, c.kind, { content: blank, properties: c.properties ?? {} });
      if (c.kind === 'task') {
        if (!this.engine.withTaskState) throw new Fault('TASKS_UNAVAILABLE');
        root = this.engine.withTaskState(root, { ...initialInboxTaskState(), ...(c.due ? { due: c.due } : {}),
          ...(c.repeat ? { repeat: configureTaskRepeat(c.due, c.repeat) } : {}) });
        if (c.inNote) {
          const note = this.page(c.inNote.noteId);
          if (note.kind !== 'note') throw new Fault('NOTE_REQUIRED');
          this.vault.assertWritablePages([note.pageId]);
          if (note.head !== c.inNote.expectedHead) throw new Fault('CONFLICT');
          const updated = appendTaskBlock(this.engine, note, c.pageId, c.inNote.blockId);
          return this.commit(c, this.pageChanges(updated, note, {}, root));
        }
      }
      if (role === 'daily-note') assertDailyNoteTitle(this.engine.project(root).content.value);
      return this.commit(c, this.pageChanges(root),{creationFolderId:c.parentFolderId,creationDay:c.day,creationRole:role});
    }
    const previous = this.page(c.pageId, c.method === 'editor.protect');
    // Protection may preserve a draft that existed before Trash, but never
    // changes accepted content. Normal edits must respect current membership,
    // even when a view still holds a grant from before the containing folder
    // was trashed. Commit repeats the guard after asynchronous media work.
    if (c.method !== 'editor.protect')
      this.vault.assertWritablePages(this.writeTargets(previous));
    if (c.method === 'media.prepare') {
      const published = await this.vault.publishAsset(c, fromBase64(c.payload));
      return this.commit(c, [], {
        objects: { [published.hash]: published.meta },
        preparation: { root: previous, hash: published.hash },
      });
    }
    if (c.method === 'task.update') {
      if (previous.head !== c.expectedHead) throw new Fault('CONFLICT');
      if (c.completed === undefined && c.convert === undefined && c.restoreFrom === undefined && c.due === undefined && c.repeat === undefined && c.priority === undefined)
        throw new Fault('EMPTY_PATCH');
      if (c.restoreFrom && (c.convert || c.completed !== undefined || c.due !== undefined || c.repeat !== undefined || c.priority !== undefined))
        throw new Fault('INVALID_REQUEST');
      const task = this.taskState(previous);
      if (!task || !this.engine.withTaskState)
        throw new Fault('TASK_REQUIRED');
      if (c.restoreFrom) {
        if (task.noteId === null) throw new Fault('TASK_CONVERSION_CONFLICT');
        const converted = this.vault.findRoot(c.pageId, c.restoreFrom);
        if (!converted) throw new Fault('TASK_CONVERSION_CONFLICT');
        const settled = this.engine.project(converted);
        const current = this.engine.project(previous);
        if (
          !task.pageEnabled ||
          !settled.task?.pageEnabled ||
          stable(settled.content) !== stable(current.content) ||
          stable(settled.properties) !== stable(current.properties) ||
          stable(this.links(converted)) !== stable(this.links(previous))
        )
          throw new Fault('TASK_CONVERSION_CONFLICT');
      }
      const next = task.noteId === null
        ? { ...task, completed: c.completed ?? task.completed }
        : { ...task, completed: c.completed ?? task.completed,
            pageEnabled: !c.restoreFrom && (c.convert === 'page' || task.pageEnabled) };
      if (c.due === null) { delete next.due; delete next.repeat; }
      else if (c.due !== undefined) {
        next.due = c.due;
        if (next.repeat) next.repeat = configureTaskRepeat(c.due, next.repeat.rule);
      }
      if (c.repeat === null) delete next.repeat;
      else if (c.repeat !== undefined) next.repeat = configureTaskRepeat(next.repeat?.anchor ?? next.due, c.repeat);
      if (c.priority === null) delete next.priority;
      else if (c.priority !== undefined) next.priority = c.priority;
      let timestamp: string | undefined;
      if (c.completed === true && next.repeat && !task.completed) {
        if (c.due !== undefined || c.repeat !== undefined) throw new Fault('INVALID_REQUEST');
        timestamp = this.timestamp();
        Object.assign(next, completeRepeatingTask(next, { now: timestamp,
          timeZone: this.options?.timeZone?.() ?? new Intl.DateTimeFormat().resolvedOptions().timeZone }));
      }
      const root = this.engine.withTaskState(previous, next);
      return this.commit(c, [this.change(root, previous.head)], { timestamp });
    }
    if (
      c.method === 'media.import' ||
      c.method === 'media.replace' ||
      c.method === 'media.remove'
    ) {
      if (previous.head !== c.expectedHead) throw new Fault('CONFLICT');
      if (!this.engine.withAssetLinks) throw new Fault('MEDIA_UNAVAILABLE');
      const links = this.links(previous);
      this.validateLinks(previous, links);
      const existing = Object.hasOwn(links, c.attachmentId)
        ? links[c.attachmentId]
        : undefined;
      if (existing?.role === 'image') throw new Fault('IMAGE_BLOCK_OWNS_ATTACHMENT');
      if (c.method === 'media.remove') {
        if (!existing) throw new Fault('ATTACHMENT_NOT_FOUND');
        delete links[c.attachmentId];
        const root = this.engine.withAssetLinks(previous, links);
        return this.commit(c, [this.change(root, previous.head)]);
      }
      if (c.method === 'media.import') {
        try {
          admitImport(c, {
            hasPage: () => true,
            hasAttachment: (id) => !!this.vault.currentAttachment(id),
            pageLinks: Object.values(links),
          });
        } catch (e) {
          throw new Fault((e as Error).message);
        }
        if (Object.keys(links).length >= 100)
          throw new Fault('MEDIA_COUNT_LIMIT');
      } else if (!existing) throw new Fault('ATTACHMENT_NOT_FOUND');
      const role = c.method === 'media.import' ? c.role : existing!.role;
      if (role === 'cover' && !isImageMime(c.mime))
        throw new Fault('INVALID_COVER');
      const published = await this.vault.publishAsset(c, fromBase64(c.payload)),
        objects = { [published.hash]: published.meta };
      links[c.attachmentId] = { hash: published.hash, name: c.name, role };
      const base = role === 'cover'
        ? this.engine.update(previous, { ...this.engine.project(previous), cover: null })
        : previous;
      const root = this.engine.withAssetLinks(base, links);
      return this.commit(c, [this.change(root, previous.head, objects)], {
        objects,
      });
    }
    if (c.method === 'editor.apply' || c.method === 'editor.protect') {
      this.granted(c, peerId);
      const base = this.vault.findRoot(c.pageId, c.baseHead);
      if (!base) throw new Fault('UNKNOWN_BASE');
      if (!this.engine.applyUpdate) throw new Fault('EDITOR_UNAVAILABLE');
      const update = fromBase64(c.update);
      if (c.method === 'editor.apply') {
        const root = this.engine.applyUpdate(previous, base, update);
        if (this.vault.pageRole(c.pageId) === 'daily-note')
          assertDailyNoteTitle(this.engine.project(root).content.value, this.engine.project(previous).content.value);
        return this.commit(c, this.pageChanges(root, previous), { actorId });
      }
      if (
        c.pending &&
        (c.pending.pageId !== c.pageId ||
          c.pending.contextId !== c.contextId ||
          c.pending.spaceId !== c.spaceId ||
          c.pending.generation > c.generation)
      )
        throw new Fault('INVALID_PENDING_REQUEST');
      const root = this.engine.applyUpdate(base, base, update);
      if (c.pending) {
        const pendingBase = this.vault.findRoot(c.pageId, c.pending.baseHead);
        if (!pendingBase) throw new Fault('UNKNOWN_BASE');
        const withPending = this.engine.applyUpdate(
          root,
          pendingBase,
          fromBase64(c.pending.update)
        );
        if (withPending.head !== root.head)
          throw new Fault('PENDING_NOT_PROTECTED');
      }
      return this.commit(c, [], {
        actorId,
        protection: {
          contextId: c.contextId,
          generation: c.generation,
          baseHead: c.baseHead,
          root,
          links: this.change(root, base.head).links,
          ...(c.pending ? { pending: c.pending } : {}),
        },
      });
    }
    if (previous.head !== c.expectedHead) throw new Fault('CONFLICT');
    if (Object.keys(c.patch).length === 0) throw new Fault('EMPTY_PATCH');
    const fields = this.engine.project(previous);
    const { cover, title, ...patch } = c.patch;
    if (title !== undefined && patch.content !== undefined) throw new Fault('INVALID_REQUEST');
    const daily = this.vault.pageRole(c.pageId) === 'daily-note';
    if (daily && title !== undefined) throw new Fault('DAILY_NOTE_TITLE_READ_ONLY');
    if (c.metadata && previous.kind !== 'note') throw new Fault('NOTE_REQUIRED');
    if (title !== undefined) patch.content = { ...fields.content,
      value: renamePageContent(fields.content.value, title) };
    const objects: Record<string, AssetMeta> = {};
    const upload = cover?.provider === 'upload' ? cover : undefined;
    // Keep the local cover solely in the revision's attachment map. An explicit
    // cover change replaces either source in one guarded commit.
    let root = this.engine.update(previous, {
      content: fields.content, properties: fields.properties, ...patch,
      ...(cover !== undefined ? { cover: cover?.provider === 'upload' ? null : cover } : {}),
    });
    if (daily && patch.content !== undefined)
      assertDailyNoteTitle(this.engine.project(root).content.value, fields.content.value);
    let metadata: CommitOptions['metadata'];
    if (c.metadata) {
      const prepared: PageMetadataPatch = {};
      const input = c.metadata.patch;
      if (input.description !== undefined) prepared.description = input.description?.trim() || null;
      if (input.favorite !== undefined) prepared.favorite = input.favorite;
      if (input.icon !== undefined) {
        const icon = input.icon;
        if (icon && 'payload' in icon) {
          if (!this.vault.publishAvatarImage) throw new Fault('MEDIA_UNAVAILABLE');
          prepared.icon = await this.vault.publishAvatarImage(icon.mime, fromBase64(icon.payload));
        } else prepared.icon = icon;
      }
      metadata = { expectedRevision: c.metadata.expectedRevision, patch: prepared };
    }
    if (cover !== undefined) {
      const links = this.links(previous);
      const existing = Object.entries(links).find(([, link]) => link.role === 'cover');
      if (existing) delete links[existing[0]];
      if (upload) {
        const attachmentId = existing?.[0] ?? c.operationId;
        if (Object.keys(links).length >= 100) throw new Fault('MEDIA_COUNT_LIMIT');
        if (!existing && this.vault.currentAttachment(attachmentId))
          throw new Fault('DUPLICATE_ATTACHMENT');
        if (!this.engine.withAssetLinks) throw new Fault('MEDIA_UNAVAILABLE');
        const published = await this.vault.publishAsset({ ...c, mime: upload.mime }, fromBase64(upload.payload));
        objects[published.hash] = published.meta;
        links[attachmentId] = { hash: published.hash, name: upload.name, role: 'cover' };
      }
      if (existing || upload) {
        if (!this.engine.withAssetLinks) throw new Fault('MEDIA_UNAVAILABLE');
        root = this.engine.withAssetLinks(root, links);
      }
    }
    const receipt = await this.commit(c, this.pageChanges(root, previous, objects), { objects, metadata });
    if (c.patch.cover?.provider === 'unsplash' &&
        isNewUnsplashSelection(fields.cover, c.patch.cover)) {
      const cover = c.patch.cover;
      // Provider reporting follows an accepted selection, outside the save path.
      // Exact operation replay returns earlier and never reports again.
      void Promise.resolve().then(() => this.options?.onCoverSelected?.(cover)).catch(() => {});
    }
    return receipt;
  }
}
const boundVaults = new WeakSet<SpaceStore>();
/** One running Core instance composes the facade and SpaceStore. */
export class SpaceService {
  readonly spaceId: string;
  private readonly operations: PageOperations;
  private readonly onCommandFailure?: CommandFailureObserver;
  private tail: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<
    (hint: { pageIds: string[]; sequence: number }) => void
  >();
  constructor(vault: SpaceStore, engine: PageEngine, options?: ContextOptions) {
    if (boundVaults.has(vault)) throw new Fault('SERVICE_ALREADY_BOUND');
    this.spaceId = vault.spaceId;
    this.operations = new PageOperations(vault, engine, options);
    this.onCommandFailure = options?.onCommandFailure;
    boundVaults.add(vault);
  }
  subscribe(
    listener: (hint: { pageIds: string[]; sequence: number }) => void
  ): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  execute(value: unknown, principal: Principal): Promise<Reply> {
    let c: SpaceCommand, peerId: string;
    try {
      const command = parseCommand(value);
      if (isProfileCommand(command)) throw new Fault('INVALID_REQUEST');
      c = command;
      peerId = principal.peerId ?? '';
      const read =
        c.method === 'task.list' ||
        c.method === 'page.list' ||
        c.method === 'page.read' ||
        c.method === 'editor.recovery' ||
        c.method === 'media.list' ||
        c.method === 'media.read';
      if (
        c.spaceId !== this.spaceId ||
        principal.spaceId !== this.spaceId ||
        !principal.scopes.includes('read') ||
        (!read && !principal.scopes.includes('write')) ||
        (c.method.startsWith('editor.') &&
          !/^[a-zA-Z0-9_-]{1,128}$/.test(peerId))
      )
        throw new Fault('FORBIDDEN');
    } catch (e) {
      reportCommandFailure(this.onCommandFailure, value, e);
      return Promise.resolve({
        ok: false,
        error: { code: e instanceof Fault ? e.code : 'INVALID_REQUEST' },
      });
    }
    const run = async (): Promise<Reply> => {
      try {
        const value = await this.operations.execute(c, peerId);
        if ('changedHeads' in value && Object.keys(value.changedHeads).length)
          for (const listener of this.listeners) {
            try {
              listener({
                pageIds: Object.keys(value.changedHeads),
                sequence: value.sequence,
              });
            } catch {}
          }
        return { ok: true, value };
      } catch (e) {
        reportCommandFailure(this.onCommandFailure, c, e);
        return {
          ok: false,
          error: {
            code: e instanceof Fault ? e.code : 'INTERNAL_ERROR',
            ...('operationId' in c ? { operationId: c.operationId } : {}),
          },
        };
      }
    };
    const result = this.tail.then(run, run);
    this.tail = result;
    return result;
  }
}
