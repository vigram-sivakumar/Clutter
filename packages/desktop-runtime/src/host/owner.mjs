import { createDiagnostics, parseClientDiagnostic } from './diagnostics.mjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { WindowLifecycle } from './window-lifecycle.mjs';
import { SpaceAdmission } from './space-admission.mjs';
// Node composition: route each command to its SpaceService.
import { createServer } from 'node:http';
import { lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Fault, commandIdentity, parseCommand, isProfileCommand, usesFolderDefault, ProfileSpaces, SpaceService, MAX_COMMAND_FRAME_BYTES,
  MEDIA_PATH_PREFIX, parseMediaReferencePath, mediaReadCommand, mediaReplyMatches } from '@clutter/core';
import { SqliteProfile, SqliteStore } from '@clutter/desktop-runtime/sqlite';
import { qualifiedEngine } from '@clutter/editor/backend';
import { MediaIngress } from '../media-ingress.mjs';
import { privateJSON, readJSON, readSession, readAccess } from './session.mjs';
import { isWindowId, WindowStateStore } from './view-state.mjs';
import { createUnsplashService } from '../integrations/unsplash.mjs';
import { UnsplashRequestError } from '../integrations/UnsplashRequestError.ts';
import { syncDirectory } from '../media-files.mjs';
import lock from './runtime-lock.json' with { type: 'json' };
const [resources, directory] = process.argv.slice(2);
if (
  process.version !== lock.version ||
  realpathSync(process.execPath) !==
    realpathSync(join(resources, 'runtime/node'))
)
  throw Error('BUNDLED_PINNED_RUNTIME_REQUIRED');
const m = readSession(directory, resources);
const diagnostics = createDiagnostics(directory);
const requestContext = new AsyncLocalStorage();
const reportCoreFailure = ({ command, error }) => diagnostics('core.failure', { ...requestContext.getStore(), ...command }, error);
const developmentUrl = process.env.CLUTTER_DEVELOPMENT_URL
  ? new URL(process.env.CLUTTER_DEVELOPMENT_URL) : null;
if (developmentUrl && (
  developmentUrl.protocol !== 'http:' ||
  developmentUrl.hostname !== '127.0.0.1' ||
  developmentUrl.pathname !== '/' || developmentUrl.search ||
  developmentUrl.hash || developmentUrl.username || developmentUrl.password
)) throw Error('INVALID_DEVELOPMENT_URL');
const origin = `http://127.0.0.1:${m.port}`,
  flags = { failSaves: false, failProtection: false, failViewState: false };
let vault, profile, profileSpaces, windowStates, ready = false, draining = false;
const windows = new WindowLifecycle({
  report: (event, details, error) => diagnostics(event, { ...requestContext.getStore(), ...details }, error),
  exists: spaceId => Boolean(profile?.findSpace(spaceId)),
  fallback: windowId => {
    const spaces = profile.listSpaces();
    return windowStates.recentSpaces(windowId).find(id => spaces.some(space => space.spaceId === id))
      ?? spaces[0]?.spaceId ?? null;
  },
});
const routes = new Map();
const pending = new Set();
const admission = new SpaceAdmission();
const nativeClaims = new Set();

const unsplash = createUnsplashService();
const storeHooks = {
  beforeCommit(c) {
    if (flags.failSaves && c.method === 'editor.apply') throw Error('INJECTED_SAVE_FAILURE');
    if (flags.failProtection && c.method === 'editor.protect') throw Error('INJECTED_PROTECTION_FAILURE');
  },
};
const principal = (peerId, spaceId, scopes = ['read', 'write']) => ({
  spaceId, peerId, scopes,
});
async function execute(input, peerId, initiatingWindowId, scopes) {
  try {
    const command = parseCommand(input);
    if (isProfileCommand(command)) {
      if (!profileSpaces) return { ok: false, error: { code: 'PROFILE_REQUIRED' } };
      if (command.method === 'space.delete') {
        return await admission.delete(command.spaceId, async () => {
          const result = await profileSpaces.execute(command, principal(peerId, undefined, scopes));
          if (result.ok) {
            routes.delete(command.spaceId);
            try {
              windows.deleted(command.spaceId, initiatingWindowId);
            } catch {
              return { ok: false, error: { code: 'OUTCOME_UNKNOWN', operationId: command.operationId } };
            }
          }
          return result;
        });
      }
      const guarded=command.method==='task.move'||command.method==='page.duplicate'||command.method==='folder.duplicate'||command.method==='page.trash'||command.method==='page.delete'||command.method==='page.move'||
        command.method==='folder.trash'||command.method==='folder.delete'||(command.method==='folder.move'&&command.spaceId!==command.destinationSpaceId);
      if(guarded) {
        const ids='destinationSpaceId' in command?[command.spaceId,command.destinationSpaceId]:[command.spaceId];
        return await admission.mutate(ids,async()=>{
          const actor = principal(peerId, undefined, scopes);
          const groups = [];
          try {
            // Task moves can edit an existing note in each Space. Other resource transfers keep their existing source group.
            const spaces = command.method === 'task.move' ? [...new Set(ids)] : [command.spaceId];
            for (const spaceId of spaces) {
              const affected = () => profileSpaces.affectedPageIds(command, actor, spaceId);
              if (command.method === 'task.move' && !affected().length) continue;
              groups.push({ spaceId, group: await windows.prepareResourceGroup(spaceId, affected, randomUUID) });
            }
            const result = await profileSpaces.execute(command, actor);
            for (const { spaceId, group } of groups) {
              const unavailable = !result.ok ? [] : command.method === 'task.move'
                ? (spaceId === command.spaceId && command.spaceId !== command.destinationSpaceId ? [command.pageId] : [])
                : command.method.endsWith('.delete') || ('destinationSpaceId' in command && command.destinationSpaceId !== command.spaceId) ? group.pageIds : [];
              group.finish(unavailable, result.ok);
            }
            return result;
          } catch (error) { for (const { group } of groups) group.finish(); throw error; }
        });
      }
      return await ('spaceId' in command
        ? admission.run(command.method === 'folder.move' ? [command.spaceId, command.destinationSpaceId] : [command.spaceId],
            () => profileSpaces.execute(command, principal(peerId, undefined, scopes)),
            command.method !== 'page.metadata.update' && !command.method.endsWith('.list') && !command.method.endsWith('.read') && command.method !== 'resource.opened')
        : profileSpaces.execute(command, principal(peerId, undefined, scopes)));
    }
    const spaceId = profile ? command.spaceId : m.spaceId;
    if (profile && command.method === 'page.create' && (usesFolderDefault(command) || command.inNote)) {
      return await admission.mutate([spaceId], async () => {
        const actor = principal(peerId, spaceId, scopes);
        const { service } = await routeProfileSpace(spaceId);
        const affected = () => profileSpaces.creationPageIds(command, actor);
        if (!affected().length) return service.execute(command, actor);
        // A creating window can settle its source without waiting for its own result.
        const group = await windows.prepareResourceGroup(spaceId, affected, randomUUID, undefined, command.operationId);
        try {
          const result = await service.execute(command, actor);
          group.finish([], result.ok);
          return result;
        } catch (error) { group.finish(); throw error; }
      });
    }
    return await admission.run([spaceId], async () => {
      const { service } = await (profile ? routeProfileSpace(spaceId) : routes.get(spaceId));
      return service.execute(command, principal(peerId, spaceId, scopes));
    }, command.method==='page.create');
  } catch (error) {
    diagnostics('owner.command.failure', { ...requestContext.getStore(), ...commandIdentity(input) }, error);
    return { ok: false, error: { code: error instanceof Fault ? error.code : 'INTERNAL_ERROR' } };
  }
}
function openProfile(directory) {
  const marker = join(dirname(directory), basename(directory) + '.json');
  let registered = false;
  try {
    if (readJSON(marker)?.format !== 'clutter-local-profile-v1')
      throw Error('INVALID_PROFILE_MARKER');
    registered = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  let exists;
  try {
    lstatSync(directory);
    exists = true;
  } catch (error) {
    if (error.code !== 'ENOENT' || registered) throw error;
  }
  const local = exists
    ? SqliteProfile.reopen(directory, storeHooks)
    : SqliteProfile.create(directory, storeHooks);
  try {
    if (!registered) privateJSON(marker, { format: 'clutter-local-profile-v1' });
    return local;
  } catch (error) {
    local.close();
    throw error;
  }
}
function ensureDirectory(directory) {
  try {
    mkdirSync(directory, { mode: 0o700 });
    syncDirectory(dirname(directory));
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}
async function attachSpace(store, spaceId, pendingDirectory) {
  const service = new SpaceService(store, qualifiedEngine, {
    newGrant: () => randomUUID(),
    onCommandFailure: reportCoreFailure,
    onCoverSelected: (cover) => unsplash.reportSelection(cover),
  });
  const ingress = new MediaIngress({
    directory: pendingDirectory,
    spaceId,
    peerId: 'ui',
    execute: (command) => service.execute(command, principal('ui', spaceId)),
  });
  await ingress.replay();
  return { service, ingress };
}
function routeProfileSpace(spaceId) {
  if (!profile.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
  const attached = routes.get(spaceId);
  if (attached) return attached;
  const store = profile.space(spaceId);
  // Keep the first Space's existing journal and replay it under the same ID.
  const suffix = spaceId === profile.journalSpaceId() ? '' : '-' + spaceId;
  const directory = join(m.profileDir, 'pending' + suffix);
  ensureDirectory(directory);
  const route = attachSpace(store, spaceId, directory).catch((error) => {
    routes.delete(spaceId);
    throw error;
  });
  routes.set(spaceId, route);
  return route;
}
async function workspace(request) {
  if (!isWindowId(request?.windowId)) throw new Fault('INVALID_WINDOW_ID');
  const { action, windowId } = request;
  if (action === 'read' && Object.keys(request).length === 3 &&
      (request.initialSpaceId === null || isWindowId(request.initialSpaceId))) {
    const candidates = [windowStates.selectedSpace(windowId), request.initialSpaceId,
      ...windowStates.recentSpaces(windowId)];
    const spaceId = candidates.find(id => id && profile.isSpaceListed(id));
    const space = spaceId ? profile.findSpace(spaceId) : profile.startupSpace();
    if(windows.busy(space?.spaceId??null,windowId))throw new Fault('RESOURCES_CHANGING');
    if (space) windowStates.selectSpace(windowId, space.spaceId);
    windows.select(windowId, space?.spaceId ?? null);
    return { ok: true, value: space ?? null };
  }
  if (action === 'select' && Object.keys(request).length === 3 &&
      isWindowId(request.spaceId)) {
    const space = profile.findSpace(request.spaceId);
    if (!space || !profile.isSpaceListed(request.spaceId)) throw new Fault('SPACE_NOT_FOUND');
    if(windows.busy(space.spaceId,windowId))throw new Fault('RESOURCES_CHANGING');
    windowStates.selectSpace(windowId, space.spaceId);
    windows.select(windowId, space.spaceId);
    return { ok: true, value: space };
  }
  if (action !== 'create' || Object.keys(request).some(
        (key) => !['action', 'windowId', 'name', 'avatar', 'operationId'].includes(key)
      ) || typeof request.name !== 'string' || !request.name.trim())
    throw new Fault('INVALID_SPACE_REQUEST');
  // This entry point is for first-run setup. Creation and its receipt are
  // durable if the window loses the response before it can open the Space.
  let space = profile.startupSpace();
  if (!space) {
    const created = await profileSpaces.execute({
      apiVersion: 1, method: 'space.create', operationId: request.operationId ?? 'first-space', name: request.name,
      avatar: request.avatar,
    }, principal('ui'));
    space = profile.startupSpace();
    if (!created.ok && !(created.error.code === 'OPERATION_ID_REUSED' && space))
      throw new Fault(created.error.code);
  }
  if (space) windowStates.selectSpace(windowId, space.spaceId);
  windows.select(windowId, space?.spaceId ?? null);
  return { ok: true, value: space };
}
// Images cannot send the bearer token. Every UI-authenticated response carries
// this owner-session cookie, so a window holds it before it learns any media
// reference; image URLs carry no secret and keep stable cache keys.
const MEDIA_COOKIE = 'clutter_media';
const mediaSession = randomUUID();
const mediaCookie = `${MEDIA_COOKIE}=${mediaSession}; Path=${MEDIA_PATH_PREFIX}; HttpOnly; SameSite=Strict`;
function hasMediaSession(req) {
  return String(req.headers.cookie ?? '').split(';')
    .some(part => part.trim() === `${MEDIA_COOKIE}=${mediaSession}`);
}
/** Delivery only: Core authorizes every request, including revalidation. The
 * content hash is the ETag, so unchanged bytes are reused from the WebView cache. */
async function serveMedia(req, res, url) {
  const refuse = (status) => {
    res.writeHead(status, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end();
  };
  if (url.search) return refuse(404);
  if (!hasMediaSession(req)) return refuse(403);
  if (draining) return refuse(503);
  const reference = parseMediaReferencePath(url.pathname);
  if (!reference) return refuse(404);
  const etag = `"${reference.hash}"`;
  const revalidating = String(req.headers['if-none-match'] ?? '').split(',')
    .some(tag => tag.trim() === etag);
  const command = mediaReadCommand(reference, { payload: !revalidating });
  const request = requestContext.run({ requestId: randomUUID(), ...commandIdentity(command) },
    () => execute(command, 'ui', undefined, ['read']));
  pending.add(request);
  let result;
  try {
    result = await request;
  } finally {
    pending.delete(request);
  }
  if (res.destroyed) return;
  if (!result.ok || !mediaReplyMatches(reference, result.value)) return refuse(404);
  const headers = {
    etag,
    'cache-control': 'private, no-cache',
    'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin',
    'content-security-policy': "default-src 'none'; sandbox",
  };
  if (revalidating) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  const bytes = Buffer.from(result.value.payload, 'base64');
  res.writeHead(200, { ...headers, 'content-type': result.value.mime, 'content-length': bytes.length });
  res.end(bytes);
}
async function body(req, limit = MAX_COMMAND_FRAME_BYTES) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Error('FRAME_LIMIT');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function stop() {
  if (draining) return;
  draining = true;
  ready = false;
  windows.stop();
  await Promise.allSettled([...pending]);
  if (profile) profile.close();
  else vault?.close();
  server.close(() => process.exit(0));
  server.closeIdleConnections();
}
const server = createServer(
  { requestTimeout: 10000, headersTimeout: 10000 },
  async (req, res) => {
    const reply = (value, status = 200) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(JSON.stringify(value));
    };
    try {
      if (
        req.headers.host !== `127.0.0.1:${m.port}` ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return reply({ error: 'FORBIDDEN_ORIGIN' }, 403);
      if (!ready) return reply({ error: 'OWNER_NOT_READY' }, 503);
      const url = new URL(req.url, origin);
      if (url.origin !== origin)
        return reply({ error: 'FORBIDDEN_ORIGIN' }, 403);
      const developmentPaths = {
        '/app.js': '/app.js',
        '/style.css': '/style.css',
        '/__dev/events': '/esbuild',
        '/__dev/command': '/command.json',
      };
      if (developmentUrl && req.method === 'GET' &&
          Object.hasOwn(developmentPaths, url.pathname) && !url.search) {
        const abort = new AbortController();
        res.once('close', () => abort.abort());
        const response = await fetch(
          new URL(developmentPaths[url.pathname], developmentUrl),
          {
            signal: abort.signal,
            headers: {
              accept: url.pathname === '/__dev/events'
                ? 'text/event-stream' : '*/*',
            },
          }
        );
        res.writeHead(response.status, {
          'content-type': response.headers.get('content-type') ?? 'text/plain',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        });
        await pipeline(Readable.fromWeb(response.body), res);
        return;
      }
      if (
        req.method === 'GET' &&
        ['/', '/app.js', '/style.css'].includes(url.pathname) &&
        !url.search
      ) {
        const name =
          url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        res.writeHead(200, {
          'content-type': name.endsWith('.js')
            ? 'text/javascript'
            : name.endsWith('.css')
              ? 'text/css'
              : 'text/html',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-security-policy':
            "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' ipc://localhost http://ipc.localhost; img-src 'self' blob: data: https: http:; font-src data:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'",
        });
        res.end(readFileSync(join(resources, 'web', name)));
        return;
      }
      if (req.method === 'GET' && url.pathname.startsWith(MEDIA_PATH_PREFIX))
        return await serveMedia(req, res, url);
      const access = m.format === 'clutter-profile-connection-v1' ? readAccess(directory) : null;
      const tokens = access ? { ...m.tokens, automation: access.token } : m.tokens;
      const token = Object.entries(tokens).find(
        ([, t]) => t && req.headers.authorization === 'Bearer ' + t
      )?.[0];
      if (!token) return reply({ error: 'FORBIDDEN' }, 403);
      if (token === 'ui') res.setHeader('set-cookie', mediaCookie);
      if (req.method === 'GET' && url.pathname === '/status')
        return reply({
          spaceId: profile?.startupSpace()?.spaceId ?? m.spaceId,
          ...(profile ? { sessionId: m.id } : {}),
          bundleId: m.bundleId,
          instanceId,
          ready: true,
          runtimeBundled: true,
        });
      if (
        req.method !== 'POST' ||
        req.headers['content-type'] !== 'application/json' ||
        Number(req.headers['content-length'] ?? 0) > MAX_COMMAND_FRAME_BYTES
      )
        return reply({ error: 'INVALID_FRAME' }, 400);
      if (url.pathname === '/control' && token === 'admin') {
        const c = await body(req);
        if (c.action === 'stop') {
          reply({ ok: true });
          void stop();
          return;
        }
        if (c.action === 'stop-if-idle') {
          if (windows.windows.size || nativeClaims.size || pending.size)
            return reply({ error: 'OWNER_HAS_ACTIVE_WINDOWS_OR_REQUESTS' }, 409);
          reply({ ok: true });
          void stop();
          return;
        }
        if (
          c.action === 'flags' &&
          c.flags &&
          Object.entries(c.flags).every(
            ([k, v]) => Object.hasOwn(flags, k) && typeof v === 'boolean'
          )
        ) {
          Object.assign(flags, c.flags);
          return reply({ ok: true });
        }
        return reply({ error: 'INVALID_CONTROL' }, 400);
      }
      if (token === 'admin') return reply({ error: 'FORBIDDEN' }, 403);
      if (url.pathname === '/native-window' && token === 'ui' && profile) {
        const value = await body(req, 4096);
        if (!value || Object.keys(value).join() !== 'preferredWindowId' ||
            (value.preferredWindowId !== null && !isWindowId(value.preferredWindowId)))
          return reply({ error: 'INVALID_WINDOW_REQUEST' }, 400);
        const preferred = value.preferredWindowId;
        const windowId = preferred && !nativeClaims.has(preferred) && !windows.windows.has(preferred)
          ? preferred : randomUUID();
        nativeClaims.add(windowId);
        return reply({ windowId });
      }
      if (url.pathname === '/unsplash' && !url.search && token === 'ui') {
        if (draining) return reply({ error: 'OWNER_STOPPING' }, 503);
        const disconnect = new AbortController();
        res.once('close', () => disconnect.abort());
        try {
          const input = await body(req, 4096);
          const value = await unsplash.browse(input, disconnect.signal);
          if (!res.destroyed) reply({ ok: true, value });
        } catch (error) {
          if (!res.destroyed) {
            if (error instanceof Fault) reply({ error: error.code }, 400);
            else reply({ error: error instanceof UnsplashRequestError ? error.kind : 'failed' }, 502);
          }
        }
        return;
      }
      if (url.pathname === '/diagnostics') {
        if (token !== 'ui') return reply({ error: 'FORBIDDEN' }, 403);
        const value = parseClientDiagnostic(await body(req, 4096));
        diagnostics('client.failure', value);
        return reply({ ok: true });
      }
      if(url.pathname==='/window-lifecycle' && token==='ui' && profile) {
        const value=await body(req,4096);
        if(!value || Object.keys(value).sort().join()!=='safe,token,windowId' || !isWindowId(value.windowId) || !isWindowId(value.token) || typeof value.safe!=='boolean')
          return reply({error:'INVALID_SETTLEMENT'},400);
        windows.acknowledgeResources(value.windowId,value.token,value.safe);
        return reply({ok:true});
      }
      if (url.pathname === '/window-events' && token === 'ui' && profile) {
        const value = await body(req, 4096);
        if (!value || Object.keys(value).sort().join() !== 'spaceId,windowId' ||
            !isWindowId(value.windowId) || (value.spaceId !== null && !isWindowId(value.spaceId)))
          return reply({ error: 'INVALID_WINDOW_REQUEST' }, 400);
        if(windows.busy(value.spaceId,value.windowId))return reply({error:'RESOURCES_CHANGING'},409);
        res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
        const release = windows.connect(value.windowId, value.spaceId,
          event => res.write(JSON.stringify(event) + '\n'), () => res.end());
        res.once('close', () => { release(); nativeClaims.delete(value.windowId); });
        return;
      }
      const request = (async () => {
        const c = await body(req);
        if (draining) throw Error('OWNER_STOPPING');
        if (url.pathname === '/workspace' && token === 'ui' && profile)
          return workspace(c);
        if (url.pathname === '/api') {
          const identity = { requestId: randomUUID(), ...commandIdentity(c),
            ...(token === 'ui' ? { windowId: req.headers['x-clutter-window-id'] } : {}) };
          return requestContext.run(identity, async () => {
            const trace = identity.method && !identity.method.endsWith('.list') && !identity.method.endsWith('.read') ||
              /^(media|page.icon|folder.icon|space.avatar)\.read$/.test(identity.method ?? '');
            if (trace) diagnostics('command.start', identity);
            const result = await execute(c, token === 'ui' ? 'ui' : 'automation', identity.windowId,
              token === 'automation' ? access?.scopes : undefined);
            if (trace || !result.ok) diagnostics('command.result', { ...identity, ok: result.ok, code: result.error?.code });
            return result;
          });
        }
        if (url.pathname === '/view-state' && token === 'ui') {
          const { spaceId, ...state } = c;
          if (spaceId !== undefined && (!profile || typeof spaceId !== 'string' ||
              !profile.findSpace(spaceId))) throw new Fault('SPACE_NOT_FOUND');
          const namespace = spaceId === profile?.journalSpaceId() ? undefined : spaceId;
          return { ok: true, value: windowStates.execute(state, namespace) };
        }
        if (url.pathname === '/media' && token === 'ui') {
          try {
            const command = parseCommand(c);
            if (!('spaceId' in command)) throw new Fault('INVALID_MEDIA_INGRESS');
            return await admission.run([command.spaceId], async () => {
              const route = profile ? routeProfileSpace(command.spaceId) : routes.get(m.spaceId);
              const { ingress } = await route;
              return ingress.submit(command);
            });
          } catch (error) {
            return { ok: false, error: { code: error instanceof Fault ? error.code : 'INTERNAL_ERROR' } };
          }
        }
        throw Error('NOT_FOUND');
      })();
      pending.add(request);
      try {
        return reply(await request);
      } finally {
        pending.delete(request);
      }
    } catch (e) {
      diagnostics('owner.request.failure', { requestId: randomUUID() }, e);
      if (!res.headersSent && !res.destroyed)
        reply({ error: e.message }, 400);
    }
  }
);
const instanceId = randomUUID();
// Bind BEFORE opening SQLite. Parallel launchers can spawn, but only the kernel
// listener winner may create an owner. Never unlink a lock or elect by PID/time.
server.once('error', (e) => {
  process.stderr.write(
    e.code === 'EADDRINUSE' ? 'OWNER_PORT_BUSY\n' : 'OWNER_BIND_FAILED\n'
  );
  process.exitCode = 2;
});
server.listen(
  { host: '127.0.0.1', port: m.port, exclusive: true },
  async () => {
    try {
      if (m.profileDir) profile = openProfile(m.profileDir);
      windowStates = new WindowStateStore(m.profileDir ?? directory, () => {
        if (flags.failViewState) throw Error('WINDOW_STATE_WRITE_FAILED');
      });
      if (profile) {
        profileSpaces = new ProfileSpaces(profile, undefined, qualifiedEngine, reportCoreFailure,
          { onCoverSelected: (cover) => unsplash.reportSelection(cover) });
        await Promise.all(profile.listSpaces().map(({ spaceId }) => routeProfileSpace(spaceId)));
      } else {
        vault = SqliteStore.reopenDisposable(m.vaultDir, storeHooks);
        if (vault.spaceId !== m.spaceId) throw Error('WRONG_SPACE');
        const route = attachSpace(vault, m.spaceId, join(directory, 'pending'));
        routes.set(m.spaceId, route);
        await route;
      }
      ready = true;
      diagnostics('owner.ready', { bundleId: m.bundleId });
    } catch (error) {
      diagnostics('owner.start.failure', {}, error);
      if (profile) profile.close();
      else vault?.close();
      server.close();
      process.exitCode = 2;
      process.stderr.write('OWNER_START_FAILED\n');
    }
  }
);
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
