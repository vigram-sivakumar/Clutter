import { Fault, fromBase64, isProfileCommand, parseCommand, parseSpaceCreatedAt, toBase64 } from './contracts.ts';
import type { Reply, SpaceAvatar, SpaceAvatarFile, SpaceAvatarInput, SpaceCreation, SpaceDeletion, SpaceList } from './contracts.ts';
import type { Principal, ProfileSpaceStore } from './ports.ts';

/** Profile-level operations share one catalogue and admission path with every client. */
export class ProfileSpaces {
  private readonly store: ProfileSpaceStore;
  private readonly now: () => string;

  constructor(store: ProfileSpaceStore, now: () => string = () => new Date().toISOString()) {
    this.store = store;
    this.now = now;
  }

  private prepareAvatar(avatar: SpaceAvatarInput): SpaceAvatar | Promise<SpaceAvatar> {
    if ('payload' in avatar)
      return this.store.publishAvatarImage(avatar.mime, fromBase64(avatar.payload));
    return avatar;
  }

  async execute(value: unknown, principal: Pick<Principal, 'scopes' | 'peerId'>): Promise<Reply<SpaceCreation | SpaceDeletion | SpaceList | SpaceAvatarFile>> {
    try {
      const command = parseCommand(value);
      if (!isProfileCommand(command)) throw new Fault('INVALID_REQUEST');
      const write = 'operationId' in command;
      if (!principal.scopes.includes('read') || (write && !principal.scopes.includes('write')))
        throw new Fault('FORBIDDEN');
      if (command.method === 'space.list')
        return { ok: true, value: { spaces: this.store.listSpaces() } };
      if (command.method === 'space.avatar.read') {
        const image = this.store.readAvatarImage(command.spaceId, command.hash);
        return { ok: true, value: {
          spaceId: command.spaceId, hash: command.hash, mime: image.mime,
          bytes: image.bytes.length, payload: toBase64(image.bytes),
        } };
      }
      const operation = { id: command.operationId, actorId: principal.peerId ?? '' };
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
