import { Fault, parseCommand } from './contracts.ts';
import type { Reply, SpaceCreation, SpaceList } from './contracts.ts';
import type { Principal, ProfileSpaceStore } from './ports.ts';

/** Core operations whose target is the local profile rather than an existing Space. */
export class ProfileSpaces {
  private readonly store: ProfileSpaceStore;

  constructor(store: ProfileSpaceStore) {
    this.store = store;
  }

  execute(value: unknown, principal: Pick<Principal, 'scopes' | 'peerId'>): Reply<SpaceCreation | SpaceList> {
    try {
      const command = parseCommand(value);
      if ('spaceId' in command) throw new Fault('INVALID_REQUEST');
      if (!principal.scopes.includes('read') ||
          (command.method === 'space.create' && !principal.scopes.includes('write')))
        throw new Fault('FORBIDDEN');
      if (command.method === 'space.list')
        return { ok: true, value: { spaces: this.store.listSpaces() } };
      const created = this.store.createSpace(command.name.trim(), {
        id: command.operationId,
        actorId: principal.peerId ?? '',
      });
      return { ok: true, value: { ...created, operationId: command.operationId } };
    } catch (error) {
      return { ok: false, error: { code: error instanceof Fault ? error.code : 'INTERNAL_ERROR' } };
    }
  }
}
