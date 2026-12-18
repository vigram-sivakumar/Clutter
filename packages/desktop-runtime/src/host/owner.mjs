// Node composition: one existing SpaceService, no document/task/save reducers here.
import { createServer } from 'node:http';
import { lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Fault, ProfileSpaces, SpaceService, MAX_COMMAND_FRAME_BYTES } from '@clutter/core';
import { SqliteProfile, SqliteStore } from '@clutter/desktop-runtime/sqlite';
import { qualifiedEngine } from '@clutter/editor/backend';
import { MediaIngress } from '../media-ingress.mjs';
import { privateJSON, readJSON, readSession } from './session.mjs';
import { WindowStateStore } from './view-state.mjs';
import { createUnsplashService } from '../integrations/unsplash.mjs';
import { UnsplashRequestError } from '../integrations/UnsplashRequestError.ts';
import { syncDirectory } from '../media-files.mjs';
const [resources, directory] = process.argv.slice(2);
if (
  process.version !== 'v24.22.1' ||
  realpathSync(process.execPath) !==
    realpathSync(join(resources, 'runtime/node'))
)
  throw Error('BUNDLED_PINNED_RUNTIME_REQUIRED');
const m = readSession(directory, resources);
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
let core,
  vault,
  profile,
  profileSpaces,
  activeSpace,
  openingSpace,
  ingress,
  windowStates,
  ready = false,
  draining = false;
const pending = new Set();
const unsplash = createUnsplashService();
const storeHooks = {
  beforeCommit(c) {
    if (flags.failSaves && c.method === 'editor.apply') throw Error('INJECTED_SAVE_FAILURE');
    if (flags.failProtection && c.method === 'editor.protect') throw Error('INJECTED_PROTECTION_FAILURE');
  },
};
const principal = (peerId) => ({
  spaceId: activeSpace?.spaceId ?? m.spaceId,
  peerId,
  scopes: ['read', 'write'],
});
async function execute(c, peerId) {
  if (c?.method === 'space.list' || c?.method === 'space.create')
    return profileSpaces
      ? profileSpaces.execute(c, principal(peerId))
      : { ok: false, error: { code: 'PROFILE_REQUIRED' } };
  if (!core) return { ok: false, error: { code: 'SPACE_REQUIRED' } };
  return core.execute(c, principal(peerId));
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
async function attachSpace(store, space, stateDirectory) {
  const service = new SpaceService(store, qualifiedEngine, {
    newGrant: () => randomUUID(),
    onCoverSelected: (cover) => unsplash.reportSelection(cover),
  });
  const queue = new MediaIngress({
    directory: join(stateDirectory, 'pending'),
    spaceId: space.spaceId,
    peerId: 'ui',
    execute: (c) => service.execute(c, {
      spaceId: space.spaceId, peerId: 'ui', scopes: ['read', 'write'],
    }),
  });
  const state = new WindowStateStore(stateDirectory, () => {
    if (flags.failViewState) throw Error('WINDOW_STATE_WRITE_FAILED');
  });
  await queue.replay();
  ingress = queue;
  windowStates = state;
  activeSpace = space;
  core = service;
}
function useProfileSpace(space) {
  if (!openingSpace) {
    openingSpace = attachSpace(profile.space(space.spaceId), space, m.profileDir)
      .finally(() => { openingSpace = undefined; });
  }
  return openingSpace;
}
async function workspace(request) {
  if (request?.action === 'read' && Object.keys(request).length === 1) {
    const space = profile.startupSpace();
    if (!activeSpace && space) await useProfileSpace(space);
    return { ok: true, value: activeSpace ?? null };
  }
  if (request?.action !== 'create' || Object.keys(request).length !== 2 ||
      typeof request.name !== 'string' || !request.name.trim())
    throw new Fault('INVALID_SPACE_REQUEST');
  // A lost result or an interrupted attach can retry the first Space without
  // creating a duplicate. This entry point is only for first-run setup.
  let space = activeSpace ?? profile.startupSpace();
  if (!space) {
    const created = profileSpaces.execute({
      apiVersion: 1, method: 'space.create', operationId: 'first-space', name: request.name,
    }, principal('ui'));
    if (!created.ok) throw new Fault(created.error.code);
    space = profile.startupSpace();
  }
  if (!activeSpace) await useProfileSpace(space);
  return { ok: true, value: activeSpace };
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
            "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src blob: data: https://images.unsplash.com https://plus.unsplash.com; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'",
        });
        res.end(readFileSync(join(resources, 'web', name)));
        return;
      }
      const token = Object.entries(m.tokens).find(
        ([, t]) => req.headers.authorization === 'Bearer ' + t
      )?.[0];
      if (!token) return reply({ error: 'FORBIDDEN' }, 403);
      if (req.method === 'GET' && url.pathname === '/status')
        return reply({
          spaceId: activeSpace?.spaceId ?? m.spaceId,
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
      const request = (async () => {
        const c = await body(req, url.pathname === '/workspace' ? 4096 : MAX_COMMAND_FRAME_BYTES);
        if (draining) throw Error('OWNER_STOPPING');
        if (url.pathname === '/workspace' && token === 'ui' && profile)
          return workspace(c);
        if (url.pathname === '/api')
          return execute(c, token === 'ui' ? 'ui' : 'automation');
        if (url.pathname === '/view-state' && token === 'ui')
          return windowStates
            ? { ok: true, value: windowStates.execute(c) }
            : { ok: false, error: 'SPACE_REQUIRED' };
        if (url.pathname === '/media' && token === 'ui')
          return ingress ? ingress.submit(c) : { ok: false, error: { code: 'SPACE_REQUIRED' } };
        throw Error('NOT_FOUND');
      })();
      pending.add(request);
      try {
        return reply(await request);
      } finally {
        pending.delete(request);
      }
    } catch (e) {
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
      if (m.profileDir) {
        profile = openProfile(m.profileDir);
        profileSpaces = new ProfileSpaces(profile);
        try {
          mkdirSync(join(m.profileDir, 'pending'), { mode: 0o700 });
          syncDirectory(m.profileDir);
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
        }
        const space = profile.startupSpace();
        if (space) await useProfileSpace(space);
        ready = true;
        return;
      }
      vault = SqliteStore.reopenDisposable(m.vaultDir, storeHooks);
      if (vault.spaceId !== m.spaceId) throw Error('WRONG_SPACE');
      await attachSpace(vault, { spaceId: m.spaceId }, directory);
      ready = true;
    } catch {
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
