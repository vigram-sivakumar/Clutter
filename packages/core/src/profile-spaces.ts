import { Fault, fromBase64, isProfileCommand, parseCommand, parseSpaceCreatedAt, parseResourceOpened, folderNameKey, toBase64 } from './contracts.ts';
import type { Reply, ResultFor, ProfileCommand, SpaceAvatar, SpaceAvatarInput } from './contracts.ts';
import type { FolderPatch, PageMetadataPatch, Principal, ProfileSpaceStore } from './ports.ts';

/** Profile-level operations share one catalogue and admission path with every client. */
export class ProfileSpaces {
  private readonly store: ProfileSpaceStore;
  private readonly now: () => string;
  private tail: Promise<unknown> = Promise.resolve();

  constructor(store: ProfileSpaceStore, now: () => string = () => new Date().toISOString()) {
    this.store = store;
    this.now = now;
  }

  private prepareAvatar(avatar: SpaceAvatarInput): SpaceAvatar | Promise<SpaceAvatar> {
    if ('payload' in avatar)
      return this.store.publishAvatarImage(avatar.mime, fromBase64(avatar.payload));
    return avatar;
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
      if (command.method === 'space.list')
        return { ok: true, value: { spaces: this.store.listSpaces() } };
      if (command.method === 'page.metadata.list')
        return { ok: true, value: { metadata: this.store.listPageMetadata(command.spaceId) } };
      if (command.method === 'resource.metadata.list')
        return { ok: true, value: { resources: this.store.listResourceMetadata(command.spaceId) } };
      if (command.method === 'collection.view.list')
        return { ok: true, value: { views: this.store.listCollectionViews(command.spaceId, command.area) } };
      if (command.method === 'space.avatar.read') {
        const image = this.store.readAvatarImage(command.spaceId, command.hash);
        return { ok: true, value: {
          spaceId: command.spaceId, hash: command.hash, mime: image.mime,
          bytes: image.bytes.length, payload: toBase64(image.bytes),
        } };
      }
      if (command.method === 'folder.list')
        return { ok: true, value: { folders: this.store.listFolders(command.spaceId, command.area, command.parentFolderId, command.status) } };
      if (command.method === 'folder.icon.read') {
        const { spaceId, folderId, hash } = command;
        const image = this.store.readFolderIcon(spaceId, folderId, hash);
        return { ok: true, value: { spaceId, folderId, hash, mime: image.mime, bytes: image.bytes.length, payload: toBase64(image.bytes) } };
      }
      if (command.method === 'page.icon.read') {
        const { spaceId, pageId, hash } = command;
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
        if (command.sort.key === 'manual' && command.sort.descending) throw new Fault('INVALID_REQUEST');
        const view = this.store.updateCollectionView(command.spaceId, command.area, command.parentFolderId,
          command.expectedRevision, command.sort, command.manualOrder, operation);
        return { ok: true, value: { ...view, operationId: operation.id } };
      }
      if (command.method === 'folder.delete')
        return { ok: true, value: this.store.deleteFolder(command.spaceId, command.folderId, command.expectedRevision, command.confirmationName, operation) };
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
        const folder = this.store.moveFolder(command.spaceId, command.folderId, command.expectedRevision,
          command.destinationSpaceId, command.parentFolderId, operation, parseSpaceCreatedAt(this.now())!, command.position);
        return { ok: true, value: { ...folder, operationId: operation.id } };
      }
      if (command.method === 'folder.rename' || command.method === 'folder.update') {
        if (!this.store.findSpace(command.spaceId)) throw new Fault('SPACE_NOT_FOUND');
        const input: { name?: string; description?: string | null; icon?: SpaceAvatarInput | null; favorite?: boolean } =
          command.method === 'folder.rename' ? { name: command.name } : command.patch;
        this.store.assertFolderOperationAvailable(command.spaceId, operation);
        const patch: FolderPatch = {};
        if (input.favorite !== undefined) patch.favorite = input.favorite;
        if (input.name !== undefined) {
          const name = input.name.trim();
          if (/[\u0000-\u001f\u007f]/u.test(name)) throw new Fault('INVALID_FOLDER_NAME');
          patch.name = name;
          patch.nameKey = folderNameKey(name);
        }
        if (input.description !== undefined) patch.description = input.description?.trim() || null;
        if (input.icon !== undefined) patch.icon = input.icon && await this.prepareAvatar(input.icon);
        const folder = this.store.updateFolder(command.spaceId, command.folderId,
          command.expectedRevision, patch, operation, parseSpaceCreatedAt(this.now())!);
        return { ok: true, value: { ...folder, operationId: operation.id } };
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
      return { ok: false, error: { code: error instanceof Fault ? error.code : 'INTERNAL_ERROR' } };
    }
  }
}
