// Installed desktop composition. No page rules or independent storage writer.
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { profileConnection, readSession, privateJSON, profileRoot, readJSON } from '../../../packages/desktop-runtime/src/host/session.mjs';
import { ensureOwner } from '../../../packages/desktop-runtime/src/host/launcher.mjs';
import { bootstrap } from './bootstrap.mjs';
import { windowDirectory } from './window-records.mjs';

export async function installedHostConfig(resources) {
  const directory = await profileConnection(resources);
  const m = readSession(directory, resources);
  const endpoint = await ensureOwner(resources, directory);
  const primaryPath = join(directory, 'native-window.json');
  let preferredWindowId = null;
  try {
    const saved = readJSON(primaryPath);
    if (!saved || Object.keys(saved).join() !== 'windowId' ||
        typeof saved.windowId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(saved.windowId))
      throw Error('INVALID_NATIVE_WINDOW_RECORD');
    preferredWindowId = saved.windowId;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const response = await fetch(endpoint.url + '/native-window', {
    method: 'POST', headers: { authorization: 'Bearer ' + m.tokens.ui, 'content-type': 'application/json' },
    body: JSON.stringify({ preferredWindowId }), signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('NATIVE_WINDOW_UNAVAILABLE');
  const { windowId } = await response.json();
  if (!preferredWindowId) privateJSON(primaryPath, { windowId });
  const config = { url: endpoint.url + '/', token: m.tokens.ui, spaceId: null,
    windowId, bootNonce: randomUUID(),
    windowsDirectory: windowDirectory(profileRoot(), directory) };
  config.script = bootstrap(config);
  const path = join(directory, 'host-' + config.windowId + '.json');
  privateJSON(path, config);
  return path;
}
if (import.meta.main) installedHostConfig(process.argv[2]).then(path => {
  process.stdout.write(path + '\n');
}).catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });
