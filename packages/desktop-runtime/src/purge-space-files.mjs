import { privateJSON } from './host/session.mjs';
import { lstatSync, readdirSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { hash } from './media-formats.mjs';
import { directories, syncDirectory } from './media-files.mjs';

// Inputs come from committed deletion records. Paths stay inside the profile.
export function purgeSpaceFiles(directory, spaceId, legacyJournal, assets, isShared) {
  const { objects } = directories({ dir: directory });
  for (const digest of assets) {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('INVALID_ASSET_HASH');
    if (isShared(digest)) continue;
    try {
      unlinkSync(join(objects, digest));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  syncDirectory(objects);
  const journal = join(directory, legacyJournal ? 'pending' : 'pending-' + spaceId);
  try {
    const stat = lstatSync(journal);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('UNSAFE_INGRESS_DIRECTORY');
    rmSync(journal, { recursive: true });
    syncDirectory(directory);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const stateDirectory = join(directory, 'window-state');
  try {
    const stat = lstatSync(stateDirectory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('INVALID_WINDOW_STATE_DIRECTORY');
    for (const file of readdirSync(stateDirectory)) {
      if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
      const path = join(stateDirectory, file);
      const stat = lstatSync(path);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1048576)
        throw Error('WINDOW_STATE_UNREADABLE');
      const state = JSON.parse(readFileSync(path, 'utf8'));
      if (typeof state.windowId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(state.windowId))
        throw Error('WINDOW_STATE_UNREADABLE');
      const viewKey = legacyJournal ? state.windowId : 'view:' + spaceId + ':' + state.windowId;
      if (file === hash('space:' + state.windowId) + '.json' &&
          (state.spaceId === spaceId || state.history?.includes(spaceId))) {
        const history = (state.history ?? []).filter(id => id !== spaceId);
        if (history.length)
          privateJSON(path, { ...state, spaceId: state.spaceId === spaceId ? null : state.spaceId, history });
        else unlinkSync(path);
      } else if (file === hash(viewKey) + '.json') {
        unlinkSync(path);
      }
    }
    syncDirectory(stateDirectory);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
