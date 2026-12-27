import { nextRecurrence } from './recurrence.ts';
import { Fault, fromBase64, isProfileCommand, parseCommand, parseSpaceCreatedAt, parseResourceOpened, folderNameKey, toBase64, isActiveCollectionPage, isNewUnsplashSelection } from './contracts.ts';
import type { Reply, ResultFor, ProfileCommand, SpaceAvatar, SpaceAvatarInput, FolderCover, UnsplashCover, FolderArea, PageCreateCommand } from './contracts.ts';
import type { FolderPatch, PageMetadataPatch, Principal, ProfileSpaceStore, PageEngine, PageTransfer } from './ports.ts';
import { compactPropertyRequest } from './collection-properties.ts';
import { activeFolderCopySources, defaultTemplateForCreation, planResourceDuplication } from './resource-duplication.ts';
import { planTaskMove } from './task-placement.ts';
import { reportCommandFailure, type CommandFailureObserver } from './command-diagnostics.ts';

type CoverInput = NonNullable<Extract<ProfileCommand, { method: 'folder.update' }>['patch']['cover']>;

/** Profile-level operations share one catalogue and admission path with every client. */
export class ProfileSpaces {
  private readonly store: ProfileSpaceStore;
  private readonly now: () => string;
  private readonly engine?: PageEngine;
  private readonly onCommandFailure?: CommandFailureObserver;
  private readonly onCoverSelected?: (cover: UnsplashCover) => Promise<void>;
  private tail: Promise<unknown> = Promise.resolve();

  constructor(store: ProfileSpaceStore, now: () => string = () => new Date().toISOString(), engine?: PageEngine, onCommandFailure?: CommandFailureObserver,
    options?: { onCoverSelected?: (cover: UnsplashCover) => Promise<void> }) {
    this.onCoverSelected = options?.onCoverSelected;
    this.store = store;
    this.now = now;
    this.engine = engine;
    this.onCommandFailure = onCommandFailure;
  }

  /** Core owns semantic task placement; storage only sees the exact root
   * set and expected heads. No parsing of encoded content in the adapter. */
  private folderArea(spaceId: string, folderId: string): FolderArea | undefined {
    return (['notes', 'templates', 'assets'] as const).find(area =>
      this.store.listFolders(spaceId, area, undefined, 'all').some(folder => folder.folderId === folderId));
  }

  private folderTransferPages(spaceId: string, folderId: string): PageTransfer[] {
    // A folder's descendants are in its own area.
    const area = this.folderArea(spaceId, folderId) ?? 'notes';
    const folders = this.store.listFolders(spaceId, area, undefined, 'all');
    const ids = new Set([folderId]);
    // Include all descendants, including independently trashed folders.
    for (;;) {
      const before = ids.size;
      for (const folder of folders)
        if (folder.parentFolderId && ids.has(folder.parentFolderId)) ids.add(folder.folderId);
      if (ids.size === before) break;
    }
    const notes = new Set(this.store.listPageMetadata(spaceId)
      .filter(page => page.parentFolderId && ids.has(page.parentFolderId))
      .map(page => page.pageId));
    return this.noteTransferPages(spaceId,notes);
  }

  private noteTransferPages(spaceId:string,notes:Set<string>):PageTransfer[] {
    if (!notes.size) return [];
    if (!this.engine) throw new Fault('PAGE_TRANSFER_UNAVAILABLE');
    const pages: PageTransfer[] = [];
    const source = this.store.space(spaceId);
    let after = '';
    for (;;) {
      const roots = source.list(after, 100);
      for (const root of roots) {
        after = root.pageId;
        if (notes.has(root.pageId) || (root.kind === 'task' &&
          notes.has(this.engine.project(root).task?.noteId ?? '')))
          pages.push({ pageId: root.pageId, expectedHead: root.head, kind: root.kind });
      }
      if (roots.length < 100) break;
    }
    return pages;
  }

  private noteSortProjections(spaceId: string, area: FolderArea | undefined, parentFolderId: string | null) {
    if (!area) return [];
    return this.store.listPageMetadata(spaceId).filter(page =>
      isActiveCollectionPage(page, area, parentFolderId)).map(page => {
      if (!this.engine) throw new Fault('PAGE_TRANSFER_UNAVAILABLE');
      const root = this.store.space(spaceId).load(page.pageId);
      if (!root) throw new Fault('PAGE_TRANSFER_CONFLICT');
      return { pageId: page.pageId, expectedHead: root.head, title: this.engine.project(root).title || 'New note' };
    });
  }

  /** Sources affected by creation. Exact retries need no source hold. */
  creationPageIds(command: PageCreateCommand, principal: Pick<Principal, 'scopes' | 'peerId'>): string[] {
    if (!principal.scopes.includes('read') || !principal.scopes.includes('write')) throw new Fault('FORBIDDEN');
    const source = this.store.space(command.spaceId);
    if (source.outcome(command)) return [];
    if (command.inNote) {
      if (command.kind !== 'task') throw new Fault('INVALID_REQUEST');
      return [command.inNote.noteId];
    }
    const selected = defaultTemplateForCreation(source, command);
    return selected ? this.noteTransferPages(command.spaceId, new Set([selected.template.pageId])).map(page => page.pageId) : [];
  }

  affectedPageIds(command:ProfileCommand,principal:Pick<Principal,'scopes'|'peerId'>, spaceId = 'spaceId' in command ? command.spaceId : ''):string[] {
    if(!principal.scopes.includes('read') || !principal.scopes.includes('write'))throw new Fault('FORBIDDEN');
    if (command.method === 'task.move') {
      if (this.store.taskMoveOutcome(command, { id: command.operationId, actorId: principal.peerId ?? '' })) return [];
      const ids: string[] = [];
      if (spaceId === command.spaceId) {
        ids.push(command.pageId);
        const task = this.store.space(command.spaceId).load(command.pageId);
        const owner = task?.kind === 'task' && this.engine?.project(task).task?.noteId;
        if (owner) ids.push(owner);
      }
      if (spaceId === command.destinationSpaceId && command.inNote) ids.push(command.inNote.noteId);
      return [...new Set(ids)];
    }
    if (command.method === 'folder.duplicate' || command.method === 'page.duplicate') {
      if (this.store.duplicateOutcome(command, { id: command.operationId, actorId: principal.peerId ?? '' })) return [];
      const metadata = this.store.listPageMetadata(command.spaceId);
      const notes = command.method === 'page.duplicate'
        ? metadata.filter(page => page.pageId === command.pageId && page.status !== 'trashed')
        : activeFolderCopySources((['notes','assets','templates'] as const).flatMap(area =>
            this.store.listFolders(command.spaceId, area, undefined, 'all')), metadata, command.folderId).notes;
      return this.noteTransferPages(command.spaceId, new Set(notes.map(page => page.pageId))).map(page => page.pageId);
    }
    if(command.method==='folder.move' || command.method==='folder.trash' || command.method==='folder.delete')
      return this.folderTransferPages(command.spaceId,command.folderId).map(page=>page.pageId);
    if(command.method==='page.move' || command.method==='page.trash' || command.method==='page.delete')
      return this.noteTransferPages(command.spaceId,new Set([command.pageId])).map(page=>page.pageId);
    return [];
  }

  private prepareAvatar(avatar: SpaceAvatarInput): SpaceAvatar | Promise<SpaceAvatar> {
    if ('payload' in avatar)
      return this.store.publishAvatarImage(avatar.mime, fromBase64(avatar.payload));
    return avatar;
  }

  /** An uploaded cover is stored once by hash like a folder icon; a link or Unsplash photo is kept as given. */
  private async prepareCover(cover: CoverInput): Promise<FolderCover> {
    if (cover.provider !== 'upload') return cover;
    const image = await this.store.publishAvatarImage(cover.mime, fromBase64(cover.payload));
    return { provider: 'asset', hash: image.hash, mime: image.mime, bytes: image.bytes };
  }

  execute(value: unknown, principal: Pick<Principal, 'scopes' | 'peerId'>): Promise<Reply<ResultFor<ProfileCommand>>> {
    // Admit profile writes and their asynchronous image publication in order.
    // As in SpaceService, a rejected request does not stop subsequent requests.
    const run = () => this.executeAdmitted(value, principal);
    const result = this.tail.then(run, run);
    this.tail = result;
    return result;
  }

  private async executeAdmitted(value: unknown, principal: Pick<Principal, 'scopes' | 'peerId'>): Promise<Reply<ResultFor<ProfileCommand>>> {
    try {
      const command = parseCommand(value);
      if (!isProfileCommand(command)) throw new Fault('INVALID_REQUEST');
      const write = 'operationId' in command;
      if (!principal.scopes.includes('read') || (write && !principal.scopes.includes('write')))
        throw new Fault('FORBIDDEN');
      if (command.method === 'recurrence.next') {
        const { anchor, rule, after } = command;
        return { ok: true, value: { next: nextRecurrence({ anchor, rule, after }) } };
      }
      if (command.method === 'space.list')
        return { ok: true, value: { spaces: this.store.listSpaces() } };
      if (command.method === 'task.move') {
        const operation = { id: command.operationId, actorId: principal.peerId ?? '' };
        const prior = this.store.taskMoveOutcome(command, operation);
        if (prior) return { ok: true, value: prior };
        if (!this.engine) throw new Fault('TASKS_UNAVAILABLE');
        const plan = planTaskMove(this.store, this.engine, command);
        return { ok: true, value: this.store.moveTask(command, operation, plan, parseSpaceCreatedAt(this.now())!) };
      }
      if (command.method === 'page.duplicate' || command.method === 'folder.duplicate') {
        const operation = { id: command.operationId, actorId: principal.peerId ?? '' };
        const prior = this.store.duplicateOutcome(command, operation);
        if (prior) return { ok: true, value: prior };
        if (!this.engine) throw new Fault('PAGE_TRANSFER_UNAVAILABLE');
        const timestamp = parseSpaceCreatedAt(this.now())!;
        const plan = planResourceDuplication(this.store, this.engine, command, timestamp, () => crypto.randomUUID());
        return { ok: true, value: this.store.duplicateResources(command, operation, plan, timestamp) };
      }
      if (command.method==='page.trash' || command.method==='page.restore') {
        const saved=this.store.changePageLifecycle(command.spaceId,command.pageId,command.expectedRevision,command.method==='page.trash'?'trash':'restore',
          {id:command.operationId,actorId:principal.peerId??''},parseSpaceCreatedAt(this.now())!);
        return {ok:true,value:{...saved,operationId:command.operationId}};
      }
      if (command.method==='page.move' || command.method==='page.delete') {
        const operation={id:command.operationId,actorId:principal.peerId??''};
        const pages=this.noteTransferPages(command.spaceId,new Set([command.pageId]));
        if (command.method==='page.delete') return {ok:true,value:this.store.deletePage(command.spaceId,command.pageId,command.expectedRevision,command.expectedHead,operation,pages)};
        const saved=this.store.movePage(command.spaceId,command.pageId,command.expectedRevision,command.expectedHead,command.destinationSpaceId,command.parentFolderId,operation,parseSpaceCreatedAt(this.now())!,pages);
        return {ok:true,value:{...saved,operationId:command.operationId}};
      }
      if (command.method === 'page.metadata.list')
        return { ok: true, value: { metadata: this.store.listPageMetadata(command.spaceId) } };
      if (command.method === 'resource.metadata.list')
        return { ok: true, value: { resources: this.store.listResourceMetadata(command.spaceId) } };
      if (command.method === 'collection.view.list')
        return { ok: true, value: { views: this.store.listCollectionViews(command.spaceId, command.area) } };
      if (command.method === 'space.avatar.read') {
        const { spaceId, hash } = command;
        if (command.payload === false) return { ok: true, value: { spaceId, hash, ...this.store.avatarAsset(spaceId, hash) } };
        const image = this.store.readAvatarImage(spaceId, hash);
        return { ok: true, value: { spaceId, hash, mime: image.mime, bytes: image.bytes.length, payload: toBase64(image.bytes) } };
      }
      if (command.method === 'folder.list')
        return { ok: true, value: { folders: this.store.listFolders(command.spaceId, command.area, command.parentFolderId, command.status) } };
      if (command.method === 'folder.icon.read') {
        const { spaceId, folderId, hash } = command;
        if (command.payload === false) return { ok: true, value: { spaceId, folderId, hash, ...this.store.folderIconAsset(spaceId, folderId, hash) } };
        const image = this.store.readFolderIcon(spaceId, folderId, hash);
        return { ok: true, value: { spaceId, folderId, hash, mime: image.mime, bytes: image.bytes.length, payload: toBase64(image.bytes) } };
      }
      if (command.method === 'folder.cover.read') {
        const { spaceId, folderId, hash } = command;
        if (command.payload === false) return { ok: true, value: { spaceId, folderId, hash, ...this.store.folderCoverAsset(spaceId, folderId, hash) } };
        const image = this.store.readFolderCover(spaceId, folderId, hash);
        return { ok: true, value: { spaceId, folderId, hash, mime: image.mime, bytes: image.bytes.length, payload: toBase64(image.bytes) } };
      }
      if (command.method === 'page.icon.read') {
        const { spaceId, pageId, hash } = command;
        if (command.payload === false) return { ok: true, value: { spaceId, pageId, hash, ...this.store.pageIconAsset(spaceId, pageId, hash) } };
        const image = this.store.readPageIcon(spaceId, pageId, hash);
        return { ok: true, value: { spaceId, pageId, hash, mime: image.mime, bytes: image.bytes.length, payload: toBase64(image.bytes) } };
      }
      const operation = { id: command.operationId, actorId: principal.peerId ?? '' };
      if (command.method === 'page.metadata.update') {
        if (!this.store.findSpace(command.spaceId)) throw new Fault('SPACE_NOT_FOUND');
        const patch: PageMetadataPatch = {};
        if (command.patch.favorite !== undefined) patch.favorite = command.patch.favorite;
        if (command.patch.description !== undefined) patch.description = command.patch.description?.trim() || null;
        if (command.patch.icon !== undefined) patch.icon = command.patch.icon && await this.prepareAvatar(command.patch.icon);
        const saved = this.store.updatePageMetadata(command.spaceId, command.pageId,
          command.expectedRevision, patch,
          operation, parseSpaceCreatedAt(this.now())!);
        return { ok: true, value: { ...saved, operationId: operation.id } };
      }
      if (command.method === 'resource.opened') {
        const metadata = this.store.recordResourceOpened(command.spaceId,
          { resourceType: command.resourceType, resourceId: command.resourceId }, operation, parseSpaceCreatedAt(this.now())!);
        return { ok: true, value: parseResourceOpened({ ...metadata, operationId: operation.id }) };
      }
      if (command.method === 'collection.view.update') {
        if (command.sort?.key === 'manual' && command.sort.descending) throw new Fault('INVALID_REQUEST');
        const patch = command.propertiesPatch;
        if (patch && (command.properties !== undefined || (!Object.keys(patch.visibility ?? {}).length && patch.order === undefined)))
          throw new Fault('INVALID_REQUEST');
        if (!command.sort && command.manualOrder === undefined && command.properties === undefined && patch === undefined && command.layout === undefined) throw new Fault('INVALID_REQUEST');
        // Preserve the established full-replacement fingerprint and the exact partial intent.
        // Canonical accepted settings are resolved inside the store transaction.
        const properties = command.properties === undefined ? undefined : compactPropertyRequest(command.properties ?? undefined) ?? null;
        const view = this.store.updateCollectionView(command.spaceId, command.area, command.parentFolderId,
          command.expectedRevision, command.sort, command.manualOrder, properties, patch, command.layout, operation);
        return { ok: true, value: { ...view, operationId: operation.id } };
      }
      if (command.method === 'folder.delete')
        return { ok: true, value: this.store.deleteFolder(command.spaceId, command.folderId, command.expectedRevision, command.confirmationName, operation, this.folderTransferPages(command.spaceId, command.folderId)) };
      if (command.method === 'folder.trash' || command.method === 'folder.restore') {
        const action = command.method.slice('folder.'.length) as 'trash' | 'restore';
        const folder = this.store.changeFolderLifecycle(command.spaceId, command.folderId, command.expectedRevision, action, operation, parseSpaceCreatedAt(this.now())!);
        return { ok: true, value: { ...folder, operationId: operation.id } };
      }
      if (command.method === 'folder.create') {
        const name = command.name.trim();
        if (/[\u0000-\u001f\u007f]/u.test(name)) throw new Fault('INVALID_FOLDER_NAME');
        if (!this.store.findSpace(command.spaceId)) throw new Fault('SPACE_NOT_FOUND');
        this.store.assertFolderOperationAvailable(command.spaceId, operation);
        const description = command.description?.trim();
        const icon = command.icon && await this.prepareAvatar(command.icon);
        const folder = this.store.createFolder({
          spaceId: command.spaceId, area: command.area, parentFolderId: command.parentFolderId,
          name, nameKey: folderNameKey(name),
          ...(description ? { description } : {}), ...(icon ? { icon } : {}),
        }, operation, parseSpaceCreatedAt(this.now())!);
        return { ok: true, value: { ...folder, operationId: operation.id } };
      }
      if (command.method === 'folder.move') {
        const pages = command.spaceId === command.destinationSpaceId ? undefined
          : this.folderTransferPages(command.spaceId, command.folderId);
        const folder = this.store.moveFolder(command.spaceId, command.folderId, command.expectedRevision,
          command.destinationSpaceId, command.parentFolderId, operation, parseSpaceCreatedAt(this.now())!, command.position, pages, command.position ? this.noteSortProjections(command.destinationSpaceId, this.folderArea(command.spaceId, command.folderId), command.parentFolderId) : undefined);
        return { ok: true, value: { ...folder, operationId: operation.id } };
      }
      if (command.method === 'folder.rename' || command.method === 'folder.update') {
        if (!this.store.findSpace(command.spaceId)) throw new Fault('SPACE_NOT_FOUND');
        const input: { name?: string; description?: string | null; icon?: SpaceAvatarInput | null; cover?: CoverInput | null; favorite?: boolean; defaultTemplateId?: string | null } =
          command.method === 'folder.rename' ? { name: command.name } : command.patch;
        this.store.assertFolderOperationAvailable(command.spaceId, operation);
        const patch: FolderPatch = {};
        if (input.favorite !== undefined) patch.favorite = input.favorite;
        if (input.defaultTemplateId !== undefined) patch.defaultTemplateId = input.defaultTemplateId;
        if (input.name !== undefined) {
          const name = input.name.trim();
          if (/[\u0000-\u001f\u007f]/u.test(name)) throw new Fault('INVALID_FOLDER_NAME');
          patch.name = name;
          patch.nameKey = folderNameKey(name);
        }
        if (input.description !== undefined) patch.description = input.description?.trim() || null;
        if (input.icon !== undefined) patch.icon = input.icon && await this.prepareAvatar(input.icon);
        if (input.cover !== undefined) patch.cover = input.cover && await this.prepareCover(input.cover);
        const outcome = this.store.updateFolder(command.spaceId, command.folderId,
          command.expectedRevision, patch, operation, parseSpaceCreatedAt(this.now())!);
        // Report only after a fresh acknowledged transaction, never by inferring
        // freshness from the current cover. The note path has the same policy.
        const cover = patch.cover;
        if (!outcome.replayed && cover?.provider === 'unsplash' && isNewUnsplashSelection(outcome.previousCover, cover))
          void Promise.resolve().then(() => this.onCoverSelected?.(cover)).catch(() => {});
        return { ok: true, value: { ...outcome.folder, operationId: operation.id } };
      }
      if (command.method === 'space.delete')
        return { ok: true, value: this.store.deleteSpace(command.spaceId, command.confirmationName, operation) };
      if (command.method === 'space.rename') {
        const saved = this.store.renameSpace(command.spaceId, command.name.trim(), operation);
        return { ok: true, value: { ...saved, operationId: command.operationId } };
      }
      if (command.method === 'space.create') this.store.assertSpaceCreationAvailable(operation);
      else if (!this.store.findSpace(command.spaceId)) throw new Fault('SPACE_NOT_FOUND');
      const space = command.method === 'space.create'
        ? this.store.createSpace(command.name.trim(), operation,
            command.avatar && await this.prepareAvatar(command.avatar), parseSpaceCreatedAt(this.now()))
        : this.store.updateSpaceAvatar(command.spaceId,
            command.patch.avatar && await this.prepareAvatar(command.patch.avatar), operation);
      return { ok: true, value: { ...space, operationId: command.operationId } };
    } catch (error) {
      reportCommandFailure(this.onCommandFailure, value, error);
      return { ok: false, error: { code: error instanceof Fault ? error.code : 'INTERNAL_ERROR' } };
    }
  }
}
