import type { SpaceStore } from './ports.ts';

/** Template tasks are blueprint content, excluded from every discovery projection. */
export function taskOwnerAllowsDiscovery(noteId: string | null, store: Pick<SpaceStore, 'pageRole'>): boolean {
  return noteId === null || store.pageRole(noteId) !== 'template';
}
