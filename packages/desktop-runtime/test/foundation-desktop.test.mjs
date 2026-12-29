import { parseWindowState } from '../../ui/src/windowState.mjs';
import { screenshotPng } from './fixtures/image-data.mjs';
import { SpaceService, mediaReferencePath } from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { SqliteStore } from '@clutter/desktop-runtime/sqlite';
import { build } from 'esbuild';
import { MAX_COMMAND_FRAME_BYTES } from '../../core/src/contracts.ts';
import { pageContent } from '../../editor/src/schema.mjs';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  realpathSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  symlinkSync,
  renameSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { JSDOM, VirtualConsole } from 'jsdom';
import { pack, manifest, checkBrowserGraph } from '../../../apps/desktop/pack.mjs';
import {
  createSession,
  readSession,
  readJSON,
  hash,
  privateJSON,
} from '../src/host/session.mjs';
import { verifyArchive, lock } from '../../../apps/desktop/tools/runtime.mjs';
import { bootstrap } from '../../../apps/desktop/host/bootstrap.mjs';
import { setLoopbackPolicy } from '../../../apps/desktop/tools/plist.mjs';
import { WindowStateStore } from '../src/host/view-state.mjs';
import { ensureOwner } from '../src/host/launcher.mjs';
import { watchFrontend } from '../../../apps/desktop/tools/development.mjs';
const base = mkdtempSync(join(tmpdir(), 'clutter-desktop48-test-')),
  resources = join(base, 'Resources'),
  sessions = [];
let graph, appWithTestControls;
before(async () => {
  graph = await pack(resources, process.execPath);
  manifest(resources);
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL('../../../', import.meta.url)),
    entryPoints: ['apps/desktop/web/main.mjs'],
    alias: {
      '@clutter/ui/app': fileURLToPath(
        new URL('./fixtures/development-controls.jsx', import.meta.url)
      ),
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'safari17',
    define: { 'process.env.NODE_ENV': '"production"' },
    write: false,
  });
  appWithTestControls = outputFiles[0].text;
});
after(async () => {
  for (const dir of sessions) {
    try {
      await control(dir, 'stop');
    } catch {}
    const m = readJSON(join(dir, 'session.json'));
    if (m.vaultDir) rmSync(m.vaultDir, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
  rmSync(base, { recursive: true, force: true });
});
async function run(dir, args = ['--ensure'], input = '') {
  const child = spawn(
    process.execPath,
    [join(resources, 'launcher.mjs'), '--session', dir, ...args],
    { stdio: ['pipe', 'pipe', 'pipe'] }
  );
  let out = '',
    err = '';
  child.stdout.on('data', (b) => (out += b));
  child.stderr.on('data', (b) => (err += b));
  const done = once(child, 'exit');
  child.stdin.end(input);
  const [code] = await done;
  return { out, err, code };
}
async function session() {
  const d = await createSession(resources);
  sessions.push(d);
  return d;
}
async function control(dir, flags) {
  const m = readSession(dir, resources);
  return fetch(`http://127.0.0.1:${m.port}/control`, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + m.tokens.admin,
      'content-type': 'application/json',
    },
    body: JSON.stringify(
      flags === 'stop' ? { action: 'stop' } : { action: 'flags', flags }
    ),
    signal: AbortSignal.timeout(10000),
  });
}
const command = (m, extra = {}) => ({
  apiVersion: 1,
  spaceId: m.spaceId,
  pageId: 'page',
  method: 'page.read',
  ...extra,
});
test('selected app bundles one shared UI/Core graph without experiment or legacy product imports', () => {
  for (const input of [...graph.browserInputs, ...graph.nodeInputs])
    assert.doesNotMatch(input, /docs\/foundation|apps\/app\//);
  assert(
    graph.browserInputs.some((n) => n.includes('ui/src/editor-workspace.mjs'))
  );
  assert.ok(
    !graph.browserInputs.some((input) => input.endsWith('development-controls.jsx'))
  );
  assert.ok(graph.browserInputs.some(input => input.endsWith('apps/desktop/web/traffic-lights.mjs')), 'native presentation adapter reaches the emitted app');
  assert(graph.nodeInputs.some((n) => n.includes('core/src/core.ts')));
  assert.equal(
    graph.browserInputs.filter((n) => /yjs\/dist\/yjs\.mjs$/.test(n)).length,
    1
  );
});
test('development owner serves the watched frontend through its existing origin and keeps peer writes shared', async () => {
  const dir = await session();
  const watcher = await watchFrontend(join(base, 'live-frontend'));
  let stream;
  try {
    const endpoint = await ensureOwner(resources, dir, { developmentUrl: watcher.url });
    const m = readSession(dir, resources);
    const script = await (await fetch(endpoint.url + '/app.js')).text();
    assert.match(script, /__dev\/events/);
    const styles = await (await fetch(endpoint.url + '/style.css')).text();
    assert.match(styles, /data-theme=dark/);
    watcher.requestQuit(1);
    assert.deepEqual(await (await fetch(endpoint.url + '/__dev/command')).json(), {
      quit: 1,
    });
    const denied = await fetch(endpoint.url + '/__dev/command', {
      headers: { origin: 'https://example.invalid' },
    });
    assert.equal(denied.status, 403);
    stream = new AbortController();
    const events = await fetch(endpoint.url + '/__dev/events', { signal: stream.signal });
    assert.match(events.headers.get('content-type'), /text\/event-stream/);
    stream.abort();
    const created = await run(dir, [], JSON.stringify({
      apiVersion: 1, method: 'page.create', spaceId: m.spaceId,
      pageId: 'development-note', operationId: 'create-development-note',
      kind: 'note', content: pageContent('Development', 'One Core'), properties: {},
    }));
    // Use the same real transport as the packaged UI for command admission.
    const response = await fetch(endpoint.url + '/api', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + m.tokens.ui, 'content-type': 'application/json' },
      body: JSON.stringify({
        apiVersion: 1, method: 'page.create', spaceId: m.spaceId,
        pageId: 'ui-development-note', operationId: 'create-ui-development-note',
        kind: 'note', content: pageContent('Development', 'One Core'), properties: {},
      }),
    });
    assert.equal((await response.json()).ok, true);
    const read = await run(dir, [], JSON.stringify({
      apiVersion: 1, method: 'page.read', spaceId: m.spaceId, pageId: 'ui-development-note',
    }));
    assert.equal(read.code, 0, read.err);
    assert.match(read.out, /One Core/);
    assert.equal(created.code, 0, created.err);
  } finally {
    stream?.abort();
    try { await control(dir, 'stop'); } finally { await watcher.dispose(); }
  }
});
test('parallel app-closed launchers attach to one reserved owner; CLI, MCP and UI read the same accepted page', async () => {
  const dir = await session(),
    m = readSession(dir, resources),
    results = await Promise.all(Array.from({ length: 4 }, () => run(dir)));
  for (const r of results) assert.equal(r.code, 0, r.err);
  for (const r of results) assert.equal(JSON.parse(r.out).runtimeBundled, true);
  assert.equal(
    new Set(results.map((r) => JSON.parse(r.out).instanceId)).size,
    1
  );
  const created = await run(
    dir,
    [],
    JSON.stringify(
      command(m, {
        method: 'page.create',
        operationId: 'test-seed',
        kind: 'note',
        content: pageContent('Test page', ''),
        properties: {},
      })
    )
  );
  assert.equal(JSON.parse(created.out).ok, true);
  const cli = await run(dir, [], JSON.stringify(command(m)));
  assert.equal(cli.code, 0, cli.err);
  const expected = JSON.parse(cli.out);
  assert.equal(expected.ok, true);
  const messages = [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'clutter_command', arguments: command(m) },
    },
  ];
  const mcp = await run(
    dir,
    ['--mcp'],
    messages.map(JSON.stringify).join('\n') + '\n'
  );
  assert.equal(mcp.code, 0, mcp.err);
  const replies = mcp.out.trim().split('\n').map(JSON.parse);
  assert.deepEqual(JSON.parse(replies[1].result.content[0].text), expected);
  const ui = await fetch(`http://127.0.0.1:${m.port}/api`, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + m.tokens.ui,
      'content-type': 'application/json',
    },
    body: JSON.stringify(command(m)),
  });
  assert.deepEqual(await ui.json(), expected);
  const stopped = await control(dir, 'stop');
  await stopped.json();
  const restarted = await run(dir);
  assert.equal(restarted.code, 0, restarted.err);
  assert.notEqual(
    JSON.parse(restarted.out).instanceId,
    JSON.parse(results[0].out).instanceId
  );
  assert.deepEqual(
    JSON.parse((await run(dir, [], JSON.stringify(command(m)))).out),
    expected
  );
});
test('owner media URLs need the UI media session cookie and revalidate every display through Core', async () => {
  const dir = await session(),
    m = readSession(dir, resources);
  assert.equal((await run(dir)).code, 0);
  const url = `http://127.0.0.1:${m.port}`;
  const rpc = async (c) => {
    const response = await fetch(url + '/api', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + m.tokens.ui, 'content-type': 'application/json' },
      body: JSON.stringify(c),
    });
    const reply = await response.json();
    assert.equal(reply.ok, true, JSON.stringify(reply));
    return reply.value;
  };
  const content = pageContent('Media URL');
  const created = await rpc(command(m, {
    method: 'page.create', operationId: 'create-media-url-page', kind: 'note', content, properties: {},
  }));
  const original = screenshotPng();
  const prepared = await rpc(command(m, {
    method: 'media.prepare', operationId: 'media-url-image', mime: 'image/png', payload: original.toString('base64'),
  }));
  content.value.content.push({
    type: 'image_block',
    attrs: { blockId: 'media-url-image', attachmentId: 'media-url-image', hash: prepared.preparedAsset,
      name: 'screenshot.png', indent: 0, parentId: null },
  });
  const placed = await rpc(command(m, {
    method: 'page.update', operationId: 'place-media-url-image', expectedHead: created.head, patch: { content },
  }));
  const path = mediaReferencePath({ kind: 'page-attachment', spaceId: m.spaceId, pageId: created.pageId,
    attachmentId: 'media-url-image', hash: prepared.preparedAsset });
  const get = (address, headers = {}) => fetch(url + address, { headers });

  // No session: refused without revealing whether the reference exists.
  const anonymous = await get(path);
  assert.equal(anonymous.status, 403);
  assert.equal(anonymous.headers.get('cache-control'), 'no-store');
  // Only UI-authenticated replies carry the media session; the window therefore
  // holds it before any reply tells it about a media reference.
  const status = (token) => fetch(url + '/status', { headers: { authorization: 'Bearer ' + token } });
  for (const token of [m.tokens.admin, m.tokens.automation, 'wrong'].filter(Boolean))
    assert.equal((await status(token)).headers.get('set-cookie'), null);
  const started = await status(m.tokens.ui);
  assert.equal(started.status, 200);
  const setCookie = started.headers.get('set-cookie');
  assert.match(setCookie, /^clutter_media=[0-9a-f-]{36}; Path=\/media\/v1\/; HttpOnly; SameSite=Strict$/);
  const cookie = setCookie.split(';')[0];
  assert.equal((await get(path, { cookie: 'clutter_media=forged' })).status, 403);

  // Full read: exact bytes, validated MIME, content-hash ETag, revalidation required.
  const full = await get(path, { cookie });
  assert.equal(full.status, 200);
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), original);
  assert.equal(full.headers.get('content-type'), 'image/png');
  assert.equal(full.headers.get('etag'), `"${prepared.preparedAsset}"`);
  assert.equal(full.headers.get('cache-control'), 'private, no-cache');
  assert.equal(full.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(full.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.equal(full.headers.get('content-security-policy'), "default-src 'none'; sandbox");

  // Revalidation authorizes through Core and transfers no bytes.
  const revalidated = await get(path, { cookie, 'if-none-match': `"${prepared.preparedAsset}"` });
  assert.equal(revalidated.status, 304);
  assert.equal((await revalidated.arrayBuffer()).byteLength, 0);

  // A reference that does not name this content, or is malformed, is not served.
  const otherHash = 'f'.repeat(64);
  for (const address of [
    path.replace(prepared.preparedAsset, otherHash),
    path + '?refresh=1',
    path.replace('/page-attachment/', '/page-icon/'),
    '/media/v1/page-attachment/../secret/' + prepared.preparedAsset,
  ]) assert.equal((await get(address, { cookie })).status, 404, address);

  // Removing the image from the page revokes the URL, including revalidation.
  content.value.content.pop();
  await rpc(command(m, {
    method: 'page.update', operationId: 'remove-media-url-image', expectedHead: placed.head, patch: { content },
  }));
  assert.equal((await get(path, { cookie })).status, 404);
  const stale = await get(path, { cookie, 'if-none-match': `"${prepared.preparedAsset}"` });
  assert.equal(stale.status, 404);
  assert.equal(stale.headers.get('cache-control'), 'no-store');
});
test('an unrelated listener cannot cause a fallback owner or writes through another endpoint', async () => {
  const dir = await session(),
    m = readSession(dir, resources);
  const blocker = createServer();
  await new Promise((ok, no) => {
    blocker.once('error', no);
    blocker.listen({ host: '127.0.0.1', port: m.port, exclusive: true }, ok);
  });
  try {
    const child = spawn(
      join(resources, 'runtime/node'),
      [join(resources, 'owner.mjs'), resources, dir],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let err = '';
    child.stderr.on('data', (b) => (err += b));
    const [code] = await once(child, 'exit');
    assert.equal(code, 2);
    assert.match(err, /OWNER_PORT_BUSY/);
  } finally {
    await new Promise((ok) => blocker.close(ok));
  }
  const first = await run(dir);
  assert.equal(first.code, 0, first.err);
});
test('local transport denies foreign origins, bad tokens, admin mutations and oversized frames', async () => {
  const dir = await session(),
    m = readSession(dir, resources);
  assert.equal((await run(dir)).code, 0);
  const url = `http://127.0.0.1:${m.port}`;
  for (const headers of [
    { authorization: 'Bearer wrong' },
    {
      authorization: 'Bearer ' + m.tokens.ui,
      origin: 'https://hostile.invalid',
    },
  ]) {
    const r = await fetch(url + '/api', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(command(m)),
    });
    assert.equal(r.status, 403);
  }
  const admin = await fetch(url + '/api', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + m.tokens.admin,
      'content-type': 'application/json',
    },
    body: JSON.stringify(command(m)),
  });
  assert.equal(admin.status, 403);
  // The production HTTP transport must admit the same large original as CLI/MCP.
  const rpc = async (c) => {
    const response = await fetch(url + '/api', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + m.tokens.ui,
        'content-type': 'application/json',
      },
      body: JSON.stringify(c),
    });
    assert.equal(response.status, 200);
    const reply = await response.json();
    assert.equal(reply.ok, true, JSON.stringify(reply));
    return reply.value;
  };
  const content = pageContent('Large image');
  const created = await rpc(command(m, {
    method: 'page.create', operationId: 'create-image-page',
    kind: 'note', content, properties: {},
  }));
  const original = screenshotPng();
  const prepared = await rpc(command(m, {
    method: 'media.prepare', operationId: 'http-image',
    mime: 'image/png', payload: original.toString('base64'),
  }));
  content.value.content.push({
    type: 'image_block',
    attrs: {
      blockId: 'http-image', attachmentId: 'http-image',
      hash: prepared.preparedAsset, name: 'screenshot.png', indent: 0, parentId: null,
    },
  });
  await rpc(command(m, {
    method: 'page.update', operationId: 'place-http-image',
    expectedHead: created.head, patch: { content },
  }));
  const readImage = await rpc(command(m, {
    method: 'media.read', attachmentId: 'http-image',
  }));
  assert.deepEqual(Buffer.from(readImage.payload, 'base64'), original);
  const huge = await fetch(url + '/api', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + m.tokens.ui,
      'content-type': 'application/json',
    },
    body: 'x'.repeat(MAX_COMMAND_FRAME_BYTES + 1),
  });
  assert.equal(huge.status, 400);
});
function renderBundledBrowser(
  config,
  { onOpenWindow, request = fetch, systemTheme, withControls = false, fontsReady } = {}
) {
  const { url } = config;
  const errors = [],
    events = [],
    console = new VirtualConsole();
  console.on('jsdomError', (e) => errors.push(e.message));
  const dom = new JSDOM(
    readFileSync(join(resources, 'web/index.html'), 'utf8'),
    {
      url,
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      virtualConsole: console,
    }
  );
  Object.defineProperty(dom.window, 'crypto', { value: globalThis.crypto });
  if (fontsReady) Object.defineProperty(dom.window.document, 'fonts', {
    value: { ready: fontsReady },
  });
  Object.assign(dom.window, {
    structuredClone,
    AbortSignal,
    AbortController,
    TextEncoder,
    TextDecoder,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  if (systemTheme) {
    dom.window.matchMedia = (query) => {
      if (query === '(prefers-color-scheme: dark)') return systemTheme;
      assert.match(query, /^\(max-width: (720|920)px\)$/);
      return new dom.window.EventTarget();
    };
  }
  dom.window.Range.prototype.getClientRects = () => [];
  dom.window.Range.prototype.getBoundingClientRect = () => ({
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    width: 0,
    height: 0,
  });
  // Browser Response.json produces objects in the browser realm. Node fetch's
  // objects would fail the Core JSON plain-object guard across jsdom realms.
  dom.window.fetch = async (address, options = {}) => {
    const response = await request(address, {
      ...options,
      headers: { ...options.headers, origin: url },
    });
    return {
      ok: response.ok,
      status: response.status,
      body: response.body,
      json: async () => dom.window.JSON.parse(await response.text()),
    };
  };
  let closeRequested = false;
  dom.window.__clutterCloseWindow = () => {
    void (async () => {
      const result = await dom.window.clutterWindow.prepareClose();
      if (result.safe) {
        closeRequested = true;
        dom.window.dispatchEvent(new dom.window.Event('pagehide'));
      } else errors.push('Deletion window close was refused');
    })();
  };
  dom.window.__clutterHost = config;
  if (onOpenWindow) dom.window.__clutterOpenWindow = onOpenWindow;
  dom.window.__clutterHostEvent = (e) => events.push(e);
  dom.window.eval(
    withControls
      ? appWithTestControls
      : readFileSync(join(resources, 'web/app.js'), 'utf8')
  );
  const nativeClose = dom.window.close.bind(dom.window);
  dom.window.close = () => {
    dom.window.dispatchEvent(new dom.window.Event('pagehide'));
    nativeClose();
  };
  const doc = dom.window.document;
  const wait = async (check) => {
    for (let n = 0; n < 250; n++) {
      if (check()) return;
      await new Promise((ok) => setTimeout(ok, 15));
    }
    assert(
      check(),
      JSON.stringify({ body: doc.body.textContent, errors, events })
    );
  };
  const button = (text) =>
    [...doc.querySelectorAll('button')].find(
      (b) => b.textContent === text && !b.closest('[hidden]')
    );
  const active = () =>
    doc.querySelector('[data-pane][data-active=true] .ProseMirror');
  const type = async (text, element = active()) => {
    element.focus();
    const content = element.querySelector('p > .editor-block__content > .editor-block__text');
    content.textContent = text;
    const selection = dom.window.getSelection();
    selection.selectAllChildren(content);
    selection.collapseToEnd();
    await new Promise((ok) => setTimeout(ok, 30));
  };
  const saved = async () => {
    button('Save').click();
    await wait(() => doc.querySelector('.workspace-status').textContent === 'Saved');
  };
  return { dom, doc, wait, button, active, type, saved, events, errors,
    get closeRequested() { return closeRequested; } };
}

test('bundled Notes sidebar creates and edits folders atomically and refreshes other windows', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'folders-profile') });
  sessions.push(dir);
  const m = readSession(dir, resources);
  const startup = await run(dir);
  assert.equal(startup.code, 0, startup.err);
  const owner = JSON.parse(startup.out);
  const create = await run(dir, [], JSON.stringify({
    apiVersion: 1, method: 'space.create', operationId: 'create-folder-space', name: 'Folders',
  }));
  assert.equal(create.code, 0, create.err);
  const { spaceId } = JSON.parse(create.out).value;
  const config = { url: owner.url, spaceId: m.spaceId, initialSpaceId: spaceId, token: m.tokens.ui, bootNonce: 'folder-test' };
  let createRequests = 0;
  let loseEditReply = false;
  const editRequests = [];
  const folderUpdates = [];
  const ui = renderBundledBrowser({ ...config, windowId: 'folder-window' }, {
    async request(address, options) {
      const command = JSON.parse(options.body);
      if (address.endsWith('/api') && command.method === 'folder.create') createRequests++;
      if (address.endsWith('/api') && command.method === 'folder.update' && command.patch.name !== undefined) {
        editRequests.push(command);
        if (loseEditReply) {
          loseEditReply = false;
          const response = await fetch(address, options);
          assert.equal((await response.json()).ok, true);
          throw Error('Lost folder edit response');
        }
      }
      if (command.method === 'folder.update') {
        const response = await fetch(address, options);
        folderUpdates.push({ command, result: await response.clone().json() });
        return response;
      }
      return fetch(address, options);
    },
  });
  const other = renderBundledBrowser({ ...config, windowId: 'folder-other-window' });
  t.after(() => { ui.dom.window.close(); other.dom.window.close(); });
  const add = () => ui.doc.querySelector('button[aria-label="New folder"]');
  const dialog = () => ui.doc.querySelector('[role="dialog"][aria-label="New folder"]');
  const row = name => [...ui.doc.querySelectorAll('.folder__title')].find(node => node.textContent === name)?.closest('.entry');
  await ui.wait(() => add() && ui.doc.body.textContent.includes('Create a folder to keep your notes organized'));
  await other.wait(() => other.doc.body.textContent.includes('Create a folder to keep your notes organized'));

  function fill(input, value) {
    Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  }
  async function submit(name) {
    await ui.wait(dialog);
    fill(dialog().querySelector('input[aria-label="Folder name"]'), name);
    dialog().querySelector('button[type="submit"]').click();
    await ui.wait(() => !dialog() && row(name));
  }

  add().click();
  await ui.wait(dialog);
  const description = dialog().querySelector('textarea[aria-label="Description"]');
  assert.ok(description.closest('.input.input--multiline.input--background'));
  assert.equal(description.rows, 3);
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLTextAreaElement.prototype, 'value').set.call(description, 'Client work');
  description.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  fill(dialog().querySelector('input[aria-label="Folder name"]'), 'Projects');
  dialog().querySelector('button[aria-label="Choose icon"]').click();
  const imageTab = () => [...ui.doc.querySelectorAll('[role="tab"]')].find(tab => tab.textContent === 'Image');
  await ui.wait(imageTab);
  imageTab().click();
  const imageForm = ui.doc.querySelector('.icon-picker__image');
  fill(imageForm.querySelector('input[type="url"]'), 'invalid');
  imageForm.dispatchEvent(new ui.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await ui.wait(() => imageForm.textContent.includes('Enter a valid image URL.'));
  assert.equal(createRequests, 0);
  [...imageForm.querySelectorAll('button')].find(button => button.textContent === 'Cancel').click();
  await submit('Projects');
  assert.equal(row('Projects').querySelector('button[aria-label="Expand folder"]').disabled, true);
  await other.wait(() => other.doc.querySelector('.folder__title')?.textContent === 'Projects');
  assert.equal(row('Projects').querySelector('button[aria-label="New note"]').disabled, false);
  await chooseFolderAction('Projects', 'New subfolder');
  await submit('Research');
  const list = await run(dir, [], JSON.stringify({ apiVersion: 1, method: 'folder.list', spaceId, area: 'notes' }));
  assert.equal(list.code, 0, list.err);
  const { folders } = JSON.parse(list.out).value;
  assert.equal(folders.find(folder => folder.name === 'Projects').description, 'Client work');
  assert.equal(folders.find(folder => folder.name === 'Research').parentFolderId,
    folders.find(folder => folder.name === 'Projects').folderId);

  ui.doc.querySelector('button[aria-label="Create"]').click();
  const fromMenu = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.trim() === 'Folder');
  await ui.wait(fromMenu);
  fromMenu().click();
  await submit('Notes');
  async function chooseFolderAction(name, action) {
    row(name).querySelector('button[aria-label="More actions"]').click();
    const option = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.trim() === action);
    await ui.wait(option);
    assert.equal(option().getAttribute('aria-disabled'), null);
    option().click();
  }
  await chooseFolderAction('Projects', 'Edit');
  const rename = () => ui.doc.querySelector('[role="dialog"][aria-label="Edit folder"]');
  await ui.wait(rename);
  assert.equal(rename().querySelector('input').value, 'Projects');
  assert.equal(rename().querySelector('textarea').value, 'Client work');
  assert.ok(rename().querySelector('button[aria-label="Choose icon"]'));
  fill(rename().querySelector('input'), 'Notes');
  assert.equal(rename().querySelector('[role="alert"]'), null, 'identical folder names are allowed');
  fill(rename().querySelector('input'), 'Client projects');
  const editDescription = rename().querySelector('textarea');
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLTextAreaElement.prototype, 'value').set.call(editDescription, 'Updated client work');
  editDescription.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  rename().querySelector('button[aria-label="Choose icon"]').click();
  await ui.wait(() => ui.doc.querySelector('.emoji-tray__grid button'));
  const editEmoji = ui.doc.querySelector('.emoji-tray__grid button').textContent;
  ui.doc.querySelector('.emoji-tray__grid button').click();
  await ui.wait(() => !ui.doc.querySelector('[role="dialog"][aria-label="Choose icon"]'));
  loseEditReply = true;
  rename().querySelector('button[type="submit"]').click();
  await ui.wait(() => rename()?.textContent.includes('Retry with the same details'));
  rename().querySelector('button[type="submit"]').click();
  await ui.wait(() => !rename() && row('Client projects'));
  assert.equal(editRequests.length, 2);
  assert.deepEqual(editRequests[0], editRequests[1]);
  assert.deepEqual(editRequests[0].patch, { name: 'Client projects', description: 'Updated client work', icon: { type: 'emoji', emoji: editEmoji } });
  await other.wait(() => other.doc.querySelector('.folder__title')?.textContent === 'Client projects');
  other.doc.querySelector('.folder__title').closest('.entry').querySelector('button[aria-label="More actions"]').click();
  await other.wait(() => [...other.doc.querySelectorAll('[role="menuitem"]')].some(item => item.textContent.trim() === 'Edit'));
  [...other.doc.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.trim() === 'Edit').click();
  const peerEdit = () => other.doc.querySelector('[role="dialog"][aria-label="Edit folder"]');
  await other.wait(peerEdit);
  assert.equal(peerEdit().querySelector('textarea').value, 'Updated client work');
  assert.equal(peerEdit().querySelector('.new-folder__emoji').textContent, editEmoji);
  peerEdit().querySelector('button[aria-label="Close"]').click();
  await other.wait(() => !peerEdit());
  assert.ok(row('Research'));

  await chooseFolderAction('Client projects', 'Change icon');
  const picker = () => ui.doc.querySelector('[role="dialog"][aria-label="Choose icon"]');
  await ui.wait(picker);
  const emoji = picker().querySelector('.emoji-tray__grid button');
  const glyph = emoji.textContent;
  emoji.click();
  await ui.wait(() => !picker() && row('Client projects').querySelector('.emoji-icon')?.textContent === glyph);
  await other.wait(() => other.doc.querySelector('.folder__title')?.closest('.entry').querySelector('.emoji-icon')?.textContent === glyph);
  await chooseFolderAction('Client projects', 'Change icon');
  await ui.wait(picker);
  picker().querySelector('button[aria-label="Remove icon"]').click();
  await ui.wait(() => !picker() || picker().textContent.includes('changed elsewhere'));
  assert.ok(!picker(), JSON.stringify(folderUpdates));
  assert.ok(!row('Client projects').querySelector('.emoji-icon'));
  const updatedList = JSON.parse((await run(dir, [], JSON.stringify({ apiVersion: 1, method: 'folder.list', spaceId, area: 'notes' }))).out).value.folders;
  const updatedFolder = updatedList.find(folder => folder.name === 'Client projects');
  assert.equal(updatedFolder.folderId, folders.find(folder => folder.name === 'Projects').folderId);
  assert.equal(updatedFolder.revision, 4);
  assert.equal(updatedFolder.description, 'Updated client work');
  assert.equal(updatedFolder.createdAt, folders.find(folder => folder.name === 'Projects').createdAt);

  await chooseFolderAction('Client projects', 'Change icon');
  await ui.wait(picker);
  const imageTabForFolder = [...picker().querySelectorAll('[role="tab"]')].find(tab => tab.textContent === 'Image');
  imageTabForFolder.click();
  const originalImage = ui.dom.window.Image;
  let validationImage;
  ui.dom.window.Image = function () { validationImage = ui.doc.createElement('img'); return validationImage; };
  ui.dom.window.URL.createObjectURL = () => 'blob:folder-icon';
  ui.dom.window.URL.revokeObjectURL = () => {};
  other.dom.window.URL.createObjectURL = () => 'blob:peer-folder-icon';
  other.dom.window.URL.revokeObjectURL = () => {};
  const fileInput = picker().querySelector('input[type=file]');
  const imageBytes = screenshotPng(3, 2);
  const file = new ui.dom.window.File([imageBytes], 'folder.png', { type: 'image/png' });
  file.arrayBuffer = async () => imageBytes.buffer.slice(imageBytes.byteOffset, imageBytes.byteOffset + imageBytes.byteLength);
  Object.defineProperty(fileInput, 'files', { value: [file] });
  fileInput.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }));
  validationImage.dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => !picker() && !!row('Client projects').querySelector('img'));
  ui.dom.window.Image = originalImage;
  const imageList = JSON.parse((await run(dir, [], JSON.stringify({ apiVersion: 1, method: 'folder.list', spaceId, area: 'notes' }))).out).value.folders;
  const imageFolder = imageList.find(folder => folder.folderId === updatedFolder.folderId);
  assert.equal(imageFolder.revision, 5);
  assert.equal(imageFolder.icon.type, 'image');
  const readIcon = JSON.parse((await run(dir, [], JSON.stringify({ apiVersion: 1, method: 'folder.icon.read',
    spaceId, folderId: imageFolder.folderId, hash: imageFolder.icon.hash }))).out);
  assert.equal(readIcon.value.payload, imageBytes.toString('base64'));

  await chooseFolderAction('Client projects', 'Edit');
  await ui.wait(rename);
  await ui.wait(() => rename().querySelector('.new-folder__emoji-button img'));
  assert.equal(rename().querySelector('textarea').value, 'Updated client work');
  const clearedDescription = rename().querySelector('textarea');
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLTextAreaElement.prototype, 'value').set.call(clearedDescription, '');
  clearedDescription.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  rename().querySelector('button[type="submit"]').click();
  await ui.wait(() => !rename());
  const finalList = JSON.parse((await run(dir, [], JSON.stringify({ apiVersion: 1, method: 'folder.list', spaceId, area: 'notes' }))).out).value.folders;
  const finalFolder = finalList.find(folder => folder.folderId === updatedFolder.folderId);
  assert.equal(finalFolder.revision, 6);
  assert.equal(finalFolder.description, undefined);
  assert.deepEqual(finalFolder.icon, imageFolder.icon, 'description-only Save preserves the uploaded image');
  await other.wait(() => other.doc.querySelector('.folder__title')?.closest('.entry').querySelector('img'));
  await chooseFolderAction('Client projects', 'Edit');
  await ui.wait(rename);
  fill(rename().querySelector('input'), 'Unsaved name');
  [...rename().querySelectorAll('button')].find(button => button.textContent === 'Cancel').click();
  await ui.wait(() => !rename());
  assert.ok(row('Client projects'));
  const requestsBeforeUnchangedSave = folderUpdates.length;
  await chooseFolderAction('Client projects', 'Edit');
  await ui.wait(rename);
  rename().querySelector('button[type="submit"]').click();
  await ui.wait(() => !rename());
  assert.equal(folderUpdates.length, requestsBeforeUnchangedSave, 'unchanged Save closes without an empty mutation');
  assert.equal(other.errors.length, 0, other.errors.join('\n'));
  assert.equal(ui.errors.length, 0, ui.errors.join('\n'));
});

test('bundled folder Move transfers across Spaces, retries uncertain results and creates real destinations', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'move-preview-profile') });
  sessions.push(dir);
  const m = readSession(dir, resources);
  const owner = JSON.parse((await run(dir)).out);
  const command = async input => {
    const response = await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }));
    assert.equal(response.code, 0, response.err);
    return JSON.parse(response.out).value;
  };
  const studio = await command({ method: 'space.create', name: 'Studio', operationId: 'studio-preview' });
  const personal = await command({ method: 'space.create', name: 'Personal', operationId: 'personal-preview' });
  const empty = await command({ method: 'space.create', name: 'Empty', operationId: 'empty-preview' });
  const createFolder = (spaceId, name, parentFolderId = null) => command({ method: 'folder.create', spaceId,
    name, parentFolderId, area: 'notes', operationId: 'preview-' + name.replaceAll(' ', '-') });
  const source = await createFolder(studio.spaceId, 'Projects');
  await createFolder(studio.spaceId, 'Source child', source.folderId);
  const clients = await createFolder(studio.spaceId, 'Clients');
  const writing = await createFolder(studio.spaceId, 'Writing');
  await createFolder(studio.spaceId, 'Design', clients.folderId);
  const recipes = await createFolder(personal.spaceId, 'Recipes');
  await createFolder(personal.spaceId, 'Dinners', recipes.folderId);
  const snapshot = async () => Promise.all([studio, personal, empty].map(space => command({
    method: 'folder.list', spaceId: space.spaceId, area: 'notes',
  })));
  const before = await snapshot();
  const requests = [];
  const admitted = Promise.withResolvers();
  const release = Promise.withResolvers();
  let loseMoveReply = true;
  let loseUndoReply = true;
  let refusePersonal = true;
  const ui = renderBundledBrowser({ url: owner.url, spaceId: m.spaceId, initialSpaceId: studio.spaceId,
    token: m.tokens.ui, windowId: 'move-preview-window', bootNonce: 'move-preview-test' }, {
    async request(address, options) {
      if (address.endsWith('/api')) {
        const input = JSON.parse(options.body); requests.push(input);
        if (input.method === 'folder.move' && input.spaceId === personal.spaceId &&
            input.destinationSpaceId === studio.spaceId && loseUndoReply) {
          loseUndoReply = false;
          const response = await fetch(address, options);
          assert.equal((await response.json()).ok, true);
          throw Error('Lost durable Undo response');
        }
        if (input.method === 'folder.move' && loseMoveReply) {
          loseMoveReply = false;
          const response = await fetch(address, options);
          assert.equal((await response.json()).ok, true);
          admitted.resolve(); await release.promise;
          throw Error('Lost accepted move response');
        }
        if (refusePersonal && input.method === 'folder.list' && input.spaceId === personal.spaceId) {
          refusePersonal = false;
          return new Response(JSON.stringify({ ok: false, error: { code: 'UNAVAILABLE' } }), { status: 200 });
        }
      }
      return fetch(address, options);
    },
  });
  const sourcePeer = renderBundledBrowser({ url: owner.url, spaceId: m.spaceId, initialSpaceId: studio.spaceId,
    token: m.tokens.ui, windowId: 'move-source-peer', bootNonce: 'move-source-peer' });
  const destinationPeer = renderBundledBrowser({ url: owner.url, spaceId: m.spaceId, initialSpaceId: personal.spaceId,
    token: m.tokens.ui, windowId: 'move-destination-peer', bootNonce: 'move-destination-peer' });
  t.after(() => { release.resolve(); ui.dom.window.close(); sourcePeer.dom.window.close(); destinationPeer.dom.window.close(); });
  const row = name => [...ui.doc.querySelectorAll('.folder__title')].find(node => node.textContent === name)?.closest('.entry');
  const picker = () => ui.doc.querySelector('[role="dialog"][aria-label="Move to"]');
  const titles = () => [...ui.doc.querySelectorAll('.picker-list__title')].map(node => node.textContent);
  const open = async (name = 'Projects') => {
    row(name).querySelector('button[aria-label="More actions"]').click();
    const move = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === 'Move to…');
    await ui.wait(move); assert.notEqual(move().getAttribute('aria-disabled'), 'true'); move().click();
    await ui.wait(() => picker() && titles().length > 0);
  };
  const fill = (input, text) => {
    Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  };
  await ui.wait(() => row('Projects'));
  await open();
  assert.ok(!picker().textContent.includes('Preview only'));
  assert.deepEqual(titles(), ['Clients', 'Writing']);
  assert.equal(ui.doc.getElementById('__space-root__'), null, 'same-Space root destination hidden for a root folder');
  assert.equal(ui.doc.querySelector('.picker-list__secondary'), null);
  assert.equal(ui.doc.querySelector('.picker-card__header [aria-label="Destination Space"]').textContent.trim(), 'SStudio');
  assert.equal(ui.doc.querySelector('.menu__group-title'), null);
  assert.equal(ui.doc.querySelector('.picker-list__path'), null);
  ui.doc.getElementById(clients.folderId).querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => titles().includes('Design'));
  assert.equal(ui.doc.querySelector('.picker-list__path'), null);
  fill(picker().querySelector('input[type="search"]'), 'Design');
  await ui.wait(() => titles().length === 1 && titles()[0] === 'Design');
  picker().querySelector('[aria-label="Destination Space"]').click();
  const spaceMenu = () => ui.doc.querySelector('[role="menu"][aria-label="Destination Spaces"]');
  await ui.wait(spaceMenu);
  [...spaceMenu().querySelectorAll('[role="menuitem"]')].find(node => node.querySelector('.menu__item-label')?.textContent === 'Personal').click();
  await ui.wait(() => picker()?.textContent.includes('Could not load folders'));
  assert.deepEqual(titles(), [], 'old Space results are unavailable while loading or failed');
  assert.equal(picker().querySelector('input[type="search"]').value, '', 'changing the destination Space resets search');
  [...picker().querySelectorAll('button')].find(node => node.textContent === 'Retry').click();
  await ui.wait(() => titles().includes('Recipes'));
  assert.deepEqual(titles(), ['Move to Personal', 'Recipes']);
  assert.equal(ui.doc.getElementById('__space-root__').querySelector('[data-icon]').dataset.icon, 'arrowDownRight');
  assert.equal(ui.doc.querySelector('.picker-list__path'), null);
  assert.ok(ui.doc.querySelector('.sidebar__space').textContent.includes('Studio'), 'destination choice never switches the workspace');
  const search = picker().querySelector('input[type="search"]');
  fill(search, 'dinners');
  await ui.wait(() => titles().length === 1 && titles()[0] === 'Dinners');
  ui.doc.getElementById(before[1].folders.find(folder => folder.name === 'Dinners').folderId).click();
  await admitted.promise;
  const closing = await ui.dom.window.clutterWindow.prepareClose();
  assert.equal(closing.safe, false, 'an active resource settlement immediately refuses close');
  release.resolve();
  await ui.wait(() => picker()?.textContent.includes('Could not confirm the change'));
  const movesBefore = requests.filter(input => input.method === 'folder.move');
  assert.equal(movesBefore.length, 1);
  picker().querySelector('button[aria-label="Dismiss"]').click();
  assert.ok(picker(), 'unknown outcome keeps its retry control open');
  [...picker().querySelectorAll('button')].find(node => node.textContent === 'Retry move').click();
  await ui.wait(() => !picker() && ui.doc.querySelector('.toast')?.textContent.includes('Moved “Projects”'));
  assert.equal(row('Projects'), undefined);
  const moves = requests.filter(input => input.method === 'folder.move');
  assert.equal(moves.length, 2); assert.deepEqual(moves[0], moves[1], 'retry uses original revision, operation and destination');
  await sourcePeer.wait(() => ![...sourcePeer.doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Projects'));
  const peerRow = name => [...destinationPeer.doc.querySelectorAll('.folder__title')].find(node => node.textContent === name)?.closest('.entry');
  await destinationPeer.wait(() => peerRow('Recipes'));
  peerRow('Recipes').querySelector('[aria-label="Expand folder"]').click();
  await destinationPeer.wait(() => peerRow('Dinners'));
  await destinationPeer.wait(() => peerRow('Dinners')?.querySelector('[aria-label="Expand folder"]')?.disabled === false);
  peerRow('Dinners').querySelector('[aria-label="Expand folder"]').click();
  await destinationPeer.wait(() => peerRow('Projects'));
  const moved = (await snapshot())[1].folders.find(folder => folder.folderId === source.folderId);
  assert.equal(moved.parentFolderId, before[1].folders.find(folder => folder.name === 'Dinners').folderId);
  assert.equal(moved.revision, 2);
  assert.ok(ui.doc.querySelector('.sidebar__space').textContent.includes('Studio'), 'moving never switches the current window');
  const toast = () => ui.doc.querySelector('.toast');
  const undo = () => [...(toast()?.querySelectorAll('.toast__actions button') ?? [])].find(button => button.textContent === 'Undo');
  assert.equal(toast().querySelector('.toast__leading [data-icon]')?.dataset.icon, 'arrowDownRight');
  assert.ok(undo().classList.contains('button--ghost'));
  undo().click();
  await ui.wait(() => toast()?.textContent.includes('Couldn’t confirm the change. Try again.'));
  assert.equal(toast().getAttribute('role'), 'alert');
  [...toast().querySelectorAll('button')].find(button => button.textContent === 'Retry').click();
  await ui.wait(() => toast()?.textContent === 'Move undone' && row('Projects'));
  const undoRequests = requests.filter(input => input.method === 'folder.move' && input.spaceId === personal.spaceId);
  assert.equal(undoRequests.length, 2); assert.deepEqual(undoRequests[0], undoRequests[1]);
  assert.equal(undoRequests[0].expectedRevision, moved.revision);
  assert.equal(undoRequests[0].destinationSpaceId, studio.spaceId);
  assert.equal(undoRequests[0].parentFolderId, null);
  const restored = (await snapshot())[0].folders.find(folder => folder.folderId === source.folderId);
  assert.equal(restored.revision, 3); assert.equal(restored.createdAt, source.createdAt);
  assert.equal((await snapshot())[0].folders.find(folder => folder.name === 'Source child').parentFolderId, source.folderId);
  await destinationPeer.wait(() => !peerRow('Projects'));
  await sourcePeer.wait(() => [...sourcePeer.doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Projects'));

  // Destination creation uses the same imported overlay and real Core create.
  await open('Clients');
  fill(picker().querySelector('input[type="search"]'), 'New destination');
  await ui.wait(() => ui.doc.getElementById('picker-list-create'));
  ui.doc.getElementById('picker-list-create').click();
  const create = () => ui.doc.querySelector('[role="dialog"][aria-label="New folder"]');
  await ui.wait(create);
  assert.equal(create().querySelector('input[aria-label="Folder name"]').value, 'New destination');
  create().querySelector('button[type="submit"]').click();
  await ui.wait(() => !create() && !picker());
  const destination = (await snapshot())[0].folders.find(folder => folder.name === 'New destination');
  assert.ok(destination);
  assert.equal((await snapshot())[0].folders.find(folder => folder.folderId === clients.folderId).parentFolderId, destination.folderId);
  assert.equal((await snapshot())[0].folders.find(folder => folder.name === 'Design').parentFolderId, clients.folderId);
  const sibling = await createFolder(studio.spaceId, 'Sibling destination', destination.folderId);
  const siblingChild = await createFolder(studio.spaceId, 'Sibling child', sibling.folderId);
  await command({ method: 'folder.move', spaceId: studio.spaceId, folderId: destination.folderId,
    destinationSpaceId: studio.spaceId, parentFolderId: writing.folderId,
    expectedRevision: 1, operationId: 'nest-current-parent' });
  await ui.wait(() => !row('New destination'));
  row('Writing').querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => row('New destination'));
  row('New destination').querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => row('Clients'));
  await open('Clients');
  assert.equal(ui.doc.getElementById(destination.folderId), null, 'current parent is not a move destination');
  ui.doc.getElementById(writing.folderId).querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => titles().includes('Sibling destination') || titles().includes('New destination'));
  assert.equal(ui.doc.getElementById(destination.folderId), null, 'expansion does not offer the current parent');
  await ui.wait(() => titles().includes('Sibling destination'));
  ui.doc.getElementById(sibling.folderId).querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => titles().includes('Sibling child'));
  fill(picker().querySelector('input[type="search"]'), 'New destination');
  await ui.wait(() => picker().querySelector('.picker-list__create-row'));
  assert.equal(picker().querySelectorAll('.picker-list__item').length, 0, 'no existing destination matches the excluded parent');
  assert.equal(ui.doc.getElementById(destination.folderId), null, 'search also excludes the current parent');
  fill(picker().querySelector('input[type="search"]'), 'Sibling child');
  await ui.wait(() => titles().length === 1 && titles()[0] === 'Sibling child');
  assert.equal(ui.doc.getElementById(siblingChild.folderId).querySelector('.picker-list__path').textContent,
    'Writing / New destination / Sibling destination', 'search preserves the actual path through the hidden parent');
  fill(picker().querySelector('input[type="search"]'), '');
  await ui.wait(() => titles()[0] === 'Move to Studio');
  assert.equal(titles()[0], 'Move to Studio');
  assert.equal(ui.doc.getElementById('__space-root__').querySelector('[data-icon]').dataset.icon, 'arrowDownRight');
  ui.doc.getElementById('__space-root__').click();
  await ui.wait(() => !picker());
  assert.equal((await snapshot())[0].folders.find(folder => folder.folderId === clients.folderId).parentFolderId, null);
  await ui.wait(() => undo());
  undo().click();
  await ui.wait(() => toast()?.textContent === 'Move undone');
  assert.equal((await snapshot())[0].folders.find(folder => folder.folderId === clients.folderId).parentFolderId, destination.folderId,
    'same-Space Undo restores the original nested parent');
  await open('Clients');
  ui.doc.getElementById('__space-root__').click();
  await ui.wait(() => !picker() && undo());
  const beforeConflict = (await snapshot())[0].folders.find(folder => folder.folderId === clients.folderId);
  await command({ method: 'folder.rename', spaceId: studio.spaceId, folderId: clients.folderId,
    expectedRevision: beforeConflict.revision, name: 'Clients edited elsewhere', operationId: 'edit-before-undo' });
  undo().click();
  await ui.wait(() => toast()?.textContent === 'Changed elsewhere. Try again.');
  const preserved = (await snapshot())[0].folders.find(folder => folder.folderId === clients.folderId);
  assert.equal(preserved.name, 'Clients edited elsewhere'); assert.equal(preserved.parentFolderId, null);
  assert.equal(preserved.revision, beforeConflict.revision + 1, 'stale Undo never overwrites a later edit');
  // Keep the shared provider's priority rule: a failed action remains visible
  // ahead of routine/new action feedback until its existing timer finishes.
  await new Promise(resolve => setTimeout(resolve, 5100));
  await ui.wait(() => !toast());
  // A retained inverse is replayed through the ordinary close guard even if its
  // notification can no longer be used during window termination.
  await ui.wait(() => row('Clients edited elsewhere'));
  await open('Clients edited elsewhere');
  picker().querySelector('[aria-label="Destination Space"]').click();
  await ui.wait(spaceMenu);
  [...spaceMenu().querySelectorAll('[role="menuitem"]')].find(node => node.querySelector('.menu__item-label')?.textContent === 'Personal').click();
  await ui.wait(() => titles().includes('Move to Personal'));
  ui.doc.getElementById('__space-root__').click();
  await ui.wait(() => !picker() && undo());
  loseUndoReply = true;
  undo().click();
  await ui.wait(() => toast()?.textContent.includes('Couldn’t confirm the change. Try again.'));
  assert.equal(ui.doc.querySelector('[aria-label="Preview Move picker"]'), null, 'fake preview launcher removed');
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  const allUndoRequests = requests.filter(input => input.method === 'folder.move' && input.spaceId === personal.spaceId);
  assert.deepEqual(allUndoRequests.at(-1), allUndoRequests.at(-2), 'close replays the identical admitted inverse');
  assert.equal((await snapshot())[0].folders.find(folder => folder.folderId === clients.folderId).parentFolderId, null);
  assert.deepEqual(ui.errors, []); assert.deepEqual(sourcePeer.errors, []); assert.deepEqual(destinationPeer.errors, []);
});

test('bundled welcome, in-app Space creation, peer commands and guarded per-window switching share the profile', async (t) => {
  const profileDir = join(realpathSync(base), 'welcome-profile');
  const dir = await createSession(resources, { profileDir });
  sessions.push(dir);
  const m = readSession(dir, resources);
  const startup = await run(dir);
  assert.equal(startup.code, 0, startup.err);
  const owner = JSON.parse(startup.out);
  const config = {
    url: owner.url,
    spaceId: m.spaceId,
    token: m.tokens.ui,
    windowId: 'welcome-window',
    bootNonce: 'welcome-test',
  };
  assert.doesNotThrow(() => bootstrap(config));
  assert.equal(owner.spaceId, null);
  const rejected = await fetch(owner.url + '/workspace', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + m.tokens.automation,
    },
    body: JSON.stringify({ action: 'create', name: 'Wrong client' }),
  });
  assert.equal(rejected.ok, false);
  let selectionFailure;
  let firstCreatedAt;
  const firstCreateReply = Promise.withResolvers();
  const createRequests = [];
  const transport = {
    async request(address, options) {
      const command = JSON.parse(options.body);
      if (address.endsWith('/workspace') && command.action === 'create') {
        const response = await fetch(address, options);
        const created = await response.clone().json();
        assert.equal(created.ok, true);
        firstCreatedAt = created.value.createdAt;
        return response;
      }
      if (address.endsWith('/api') && command.method === 'space.create') {
        createRequests.push(command);
        if (createRequests.length === 1) {
          const response = await fetch(address, options);
          assert.equal((await response.json()).ok, true);
          await firstCreateReply.promise;
          throw Error('Lost response after durable Space creation');
        }
      }
      if (selectionFailure && address.endsWith('/workspace') &&
          command.action === 'select') {
        if (selectionFailure === 'lost-reply') {
          const response = await fetch(address, options);
          assert.equal(response.ok, true);
          await response.json();
        }
        return Response.json({ error: 'INJECTED_SELECTION_FAILURE' }, { status: 400 });
      }
      return fetch(address, options);
    },
  };
  let ui = renderBundledBrowser(config, transport);
  t.after(() => {
    firstCreateReply.resolve();
    ui?.dom.window.close();
  });
  const welcomeAction = () => ui.doc.querySelector('button[aria-label="Create a new space"]');
  await ui.wait(welcomeAction);
  assert.ok(ui.doc.querySelector('.gradient-grainy'));
  assert.ok(ui.doc.querySelector('[role="dialog"][aria-label="Welcome"]'));
  assert.equal(ui.doc.querySelector('.workspace'), null);
  assert.equal(ui.doc.querySelector('.ProseMirror'), null);
  welcomeAction().click();
  await ui.wait(() => ui.doc.activeElement?.id === 'space-details-name');
  ui.button('Go back').click();
  await ui.wait(welcomeAction);
  welcomeAction().click();
  await ui.wait(() => ui.doc.activeElement?.id === 'space-details-name');
  ui.button('Create').click();
  await ui.wait(() => ui.doc.querySelector('.space-details__name--shake'));
  const avatarButton = () => ui.doc.querySelector('button[aria-label="Change avatar"]');
  const avatarPicker = () => ui.doc.querySelector('[role="dialog"][aria-label="Choose icon"]');
  async function previewAvatar(initial, label) {
    await ui.wait(() => avatarButton()?.textContent === initial &&
      !avatarButton().disabled && avatarButton().getAttribute('aria-disabled') !== 'true');
    avatarButton().click();
    await ui.wait(avatarPicker);
    const emoji = label
      ? avatarPicker().querySelector('button[aria-label="' + label + '"]')
      : avatarPicker().querySelector('.emoji-tray__grid button');
    const glyph = emoji.textContent;
    emoji.click();
    await ui.wait(() => !avatarPicker() && avatarButton()?.querySelector('.emoji-icon')?.textContent === glyph);
    return glyph;
  }
  const name = ui.doc.querySelector('#space-details-name');
  assert.equal(avatarButton(), null);
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(name, 'Studio');
  name.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  const studioEmoji = await previewAvatar('S');
  ui.button('Create').click();
  await ui.wait(() => ui.doc.querySelector('.workspace:not([inert])'));
  assert.equal(ui.doc.querySelector('.welcome-screen'), null);
  assert.equal(ui.doc.querySelector('.ProseMirror'), null);
  assert.equal(ui.errors.length, 0, ui.errors.join('\n'));

  const status = JSON.parse((await run(dir)).out);
  assert.match(status.spaceId, /^[a-f0-9-]{36}$/);
  const spaceId = status.spaceId;
  const createSpace = {
    apiVersion: 1, method: 'space.create', operationId: 'welcome-second-space', name: 'CLI Test Space',
  };
  const listSpaces = { apiVersion: 1, method: 'space.list' };
  const menu = ui.doc.querySelector('.sidebar__space');
  menu.click();
  const spaceRow = (name) => [...ui.doc.querySelectorAll('[role=menuitem]')]
    .find((row) => row.querySelector('.sidebar__space-title')?.textContent === name);
  await ui.wait(() => spaceRow('Studio'));
  assert.equal(spaceRow('CLI Test Space'), undefined);
  const cli = await run(dir, [], JSON.stringify(createSpace));
  assert.equal(cli.code, 0, cli.out);
  const secondSpace = JSON.parse(cli.out);
  assert.equal(secondSpace.ok, true);
  assert.notEqual(secondSpace.value.spaceId, spaceId);
  await ui.wait(() => spaceRow('CLI Test Space'));
  assert.equal(spaceRow('Studio').getAttribute('aria-current'), 'true');
  assert.equal(spaceRow('CLI Test Space').getAttribute('aria-current'), null);
  menu.click();
  const initialize = {
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {}, clientInfo: { name: 'welcome-test', version: '1' },
    },
  };
  const callTool = (id, command) => ({
    jsonrpc: '2.0', id, method: 'tools/call',
    params: { name: 'clutter_command', arguments: command },
  });
  const mcp = await run(dir, ['--mcp'], [
    initialize,
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    callTool(2, createSpace),
    callTool(3, listSpaces),
  ].map(JSON.stringify).join('\n') + '\n');
  assert.equal(mcp.code, 0, mcp.err);
  const replies = mcp.out.trim().split('\n').map(JSON.parse);
  const resultFor = (id) => JSON.parse(replies.find((frame) => frame.id === id).result.content[0].text);
  assert.deepEqual(resultFor(2), secondSpace);
  const listed = resultFor(3);
  assert.deepEqual(listed.value.spaces, [
    { spaceId: secondSpace.value.spaceId, displayName: 'CLI Test Space', createdAt: secondSpace.value.createdAt },
    { spaceId, displayName: 'Studio', createdAt: firstCreatedAt, avatar: { type: 'emoji', emoji: studioEmoji } },
  ]);
  assert.deepEqual(JSON.parse((await run(dir, [], JSON.stringify(listSpaces))).out), listed);
  const conflicting = await run(dir, [], JSON.stringify({ ...createSpace, name: 'Different Space' }));
  assert.equal(conflicting.code, 1);
  assert.equal(JSON.parse(conflicting.out).error.code, 'OPERATION_ID_REUSED');

  const created = await run(dir, [], JSON.stringify(command({ spaceId }, {
    method: 'page.create', operationId: 'welcome-first-note', pageId: 'studio-note',
    kind: 'note', content: pageContent('First note', 'Saved in Studio'), properties: {},
  })));
  assert.equal(created.code, 0, created.out);
  assert.equal(JSON.parse(created.out).ok, true);
  const section = name => [...ui.doc.querySelectorAll('.section-header__title')]
    .find(node => node.textContent === name)?.closest('.section');
  const firstNote = (root = ui.doc) => [...root.querySelectorAll('.sidebar__note-title')]
    .find(title => title.textContent === 'First note')?.closest('.entry');
  // Open through the real host route; a whole-Space index is not a folder list.
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  ui.dom.window.close();
  config.windowId = 'welcome-open-note';
  ui = renderBundledBrowser({ ...config, initialSpaceId: spaceId, initialPageId: 'studio-note' }, transport);
  await ui.wait(() => ui.active()?.textContent.includes('Saved in Studio'));
  assert.ok(section('Folders'));
  assert.ok(!firstNote(section('Folders')), 'unfiled notes do not become top-level folders');
  assert.ok(section('Recents') && firstNote(section('Recents')), 'the unfiled note remains visible in Recents');
  const studioPane = ui.active().closest('[data-pane]').dataset.pane;
  const secondId = secondSpace.value.spaceId;
  const otherNote = {
    apiVersion: 1, spaceId: secondId, method: 'page.create', operationId: 'welcome-second-note',
    pageId: 'second-note', kind: 'note', content: pageContent('Second note', 'Saved in CLI Test Space'),
    properties: {},
  };
  const secondNote = await run(dir, [], JSON.stringify(otherNote));
  assert.equal(secondNote.code, 0, secondNote.out);

  const routing = await run(dir, ['--mcp'], [
    initialize,
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    callTool(2, { apiVersion: 1, method: 'page.read', pageId: 'second-note', spaceId: secondId }),
    callTool(3, { apiVersion: 1, method: 'page.read', pageId: 'second-note', spaceId }),
  ].map(JSON.stringify).join('\n') + '\n');
  assert.equal(routing.code, 0, routing.err);
  const routed = routing.out.trim().split('\n').map(JSON.parse);
  const routeResult = (id) => JSON.parse(routed.find((frame) => frame.id === id).result.content[0].text);
  assert.equal(routeResult(2).value.title, 'Second note');
  assert.equal(routeResult(3).error.code, 'NOT_FOUND');

  const peer = renderBundledBrowser({ ...config, windowId: 'other-window' });
  t.after(() => peer.dom.window.close());
  const selected = (browser) => browser.doc.querySelector('.sidebar__space-title')?.textContent;
  const choose = async (name) => {
    ui.doc.querySelector('.sidebar__space').click();
    await ui.wait(() => spaceRow(name)?.getAttribute('aria-disabled') === null);
    spaceRow(name).click();
  };
  await peer.wait(() => selected(peer) === 'Studio' && !!peer.active());
  await control(dir, { failSaves: true, failProtection: true });
  await ui.type('Studio pending edit');
  await choose('CLI Test Space');
  await ui.wait(() => ui.doc.querySelector('.sidebar__space-error')?.textContent.includes('Pending work'));
  assert.equal(selected(ui), 'Studio');
  assert.equal(ui.active().querySelector('p').textContent, 'Studio pending edit');
  assert.equal(ui.active().getAttribute('contenteditable'), 'true');

  await control(dir, { failSaves: false, failProtection: false });
  selectionFailure = 'write-failed';
  await choose('CLI Test Space');
  await ui.wait(() => ui.doc.querySelector('.sidebar__space-error')?.textContent.includes('Could not open that Space'));
  assert.equal(selected(ui), 'Studio');
  assert.equal(ui.active().getAttribute('contenteditable'), 'true');
  selectionFailure = 'lost-reply';

  await choose('CLI Test Space');
  await ui.wait(() => selected(ui) === 'CLI Test Space' &&
    ui.active()?.textContent.includes('Saved in CLI Test Space'));
  selectionFailure = undefined;
  const secondPane = ui.active().closest('[data-pane]').dataset.pane;
  assert.notEqual(secondPane, studioPane);
  assert.ok(!firstNote(), 'the previous Space note is absent from the entire new Space sidebar');
  assert.equal(selected(peer), 'Studio');

  const child = renderBundledBrowser({
    ...config, windowId: 'child-window', initialPageId: 'second-note', initialSpaceId: secondId,
  });
  t.after(() => child.dom.window.close());
  await child.wait(() => selected(child) === 'CLI Test Space' &&
    child.active()?.textContent.includes('Saved in CLI Test Space'));

  await choose('Studio');
  await ui.wait(() => selected(ui) === 'Studio' && ui.active()?.querySelector('p')?.textContent === 'Studio pending edit');
  assert.equal(ui.active().closest('[data-pane]').dataset.pane, studioPane);
  await choose('CLI Test Space');
  await ui.wait(() => selected(ui) === 'CLI Test Space' &&
    ui.active()?.closest('[data-pane]').dataset.pane === secondPane);

  const dialog = () => ui.doc.querySelector('[role="dialog"][aria-label="New space"]');
  const closeButton = () => dialog()?.querySelector('button[aria-label="Close"]');
  const createError = () => dialog()?.querySelector('[role="alert"]')?.textContent;
  async function openNewSpace() {
    ui.doc.querySelector('.sidebar__space').click();
    const newSpace = () => [...ui.doc.querySelectorAll('[role=menuitem]')]
      .find((row) => row.textContent === 'New space');
    await ui.wait(() => newSpace()?.getAttribute('aria-disabled') === null);
    newSpace().click();
    await ui.wait(() => dialog()?.contains(ui.doc.activeElement) &&
      ui.doc.activeElement.id === 'space-details-name');
  }
  await openNewSpace();
  assert.equal(dialog().querySelector('h2').textContent, 'New space');
  assert.equal(welcomeAction(), null);
  assert.equal(ui.button('Go back'), undefined);
  ui.doc.activeElement.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(dialog());
  closeButton().click();
  await ui.wait(() => !dialog());
  assert.equal(createRequests.length, 0);
  assert.equal(selected(ui), 'CLI Test Space');

  await control(dir, { failSaves: true, failProtection: true });
  await ui.type('Pending before new Space');
  await openNewSpace();
  ui.button('Create').click();
  await ui.wait(() => dialog()?.querySelector('.space-details__name--shake'));
  assert.equal(createRequests.length, 0);
  const newName = ui.doc.activeElement;
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(newName, '  Design  ');
  newName.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  await previewAvatar('D');
  avatarButton().click();
  await ui.wait(avatarPicker);
  avatarPicker().querySelector('button[aria-label="Remove avatar"]').click();
  await ui.wait(() => !avatarPicker() && avatarButton()?.textContent === 'D');
  const designEmoji = await previewAvatar('D');
  assert.equal(createRequests.length, 0);
  ui.button('Create').click();
  await ui.wait(() => ui.button('Creating…')?.disabled && createRequests.length === 1);
  assert.ok(closeButton().disabled);
  dialog().querySelector('form').dispatchEvent(new ui.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(createRequests.length, 1);
  const closingDuringCreate = ui.dom.window.clutterWindow.prepareClose();
  await ui.dom.window.clutterWindow.resume();
  firstCreateReply.resolve();
  assert.equal((await closingDuringCreate).safe, false);
  await ui.wait(() => createError()?.includes('confirm creation'));
  assert.equal(selected(ui), 'CLI Test Space');

  ui.button('Create').click();
  await ui.wait(() => createError()?.includes('Space created.') && createError().includes('Pending work'));
  assert.equal(selected(ui), 'CLI Test Space');
  assert.equal(ui.active()?.querySelector('p')?.textContent, 'Pending before new Space');
  await control(dir, { failSaves: false, failProtection: false });
  ui.button('Create').click();
  await ui.wait(() => selected(ui) === 'Design' && !dialog());
  assert.equal(selected(peer), 'Studio');
  assert.equal(selected(child), 'CLI Test Space');
  assert.equal(createRequests.length, 3);
  assert.deepEqual(createRequests[0], {
    apiVersion: 1, method: 'space.create', name: 'Design', operationId: createRequests[0].operationId,
    avatar: { type: 'emoji', emoji: designEmoji },
  });
  assert.deepEqual(createRequests, Array(3).fill(createRequests[0]));

  const cliSpaces = JSON.parse((await run(dir, [], JSON.stringify(listSpaces))).out);
  assert.equal(cliSpaces.value.spaces.filter((space) => space.displayName === 'Design').length, 1);
  const design = cliSpaces.value.spaces.find((space) => space.displayName === 'Design');
  assert.deepEqual(design.avatar, { type: 'emoji', emoji: designEmoji });

  const settings = () => ui.doc.querySelector('[role="dialog"][aria-label="Settings"]');
  const openSettings = async () => {
    ui.doc.querySelector('.sidebar__space').click();
    const item = () => [...ui.doc.querySelectorAll('[role=menuitem]')].find((row) => row.textContent === 'Settings');
    await ui.wait(() => item()?.getAttribute('aria-disabled') === null);
    item().click();
    await ui.wait(settings);
  };
  await openSettings();
  const settingsTab = (name) => [...settings().querySelectorAll('[role=tab]')]
    .find((tab) => tab.querySelector('.settings-sidebar__name')?.textContent === name);
  assert.deepEqual([...settings().querySelectorAll('.section-header__title')].map((header) => header.textContent),
    ['Spaces']);
  assert.equal(settings().querySelectorAll('[role=tab]').length, 3);
  assert.equal(settingsTab('Design').querySelector('.pill').textContent, 'Current');
  assert.equal(settingsTab('Design').getAttribute('aria-selected'), 'true');
  assert.equal(settings().querySelector('[role=tabpanel] input').value, 'Design');
  assert.ok(settings().querySelector('[role=tabpanel] input').readOnly);
  assert.doesNotMatch(settings().textContent, /Location/);
  assert.ok(settings().querySelector('button[aria-label="Edit space name"]'));
  assert.equal(settingsTab('Studio').hasAttribute('title'), false);
  settingsTab('Studio').click();
  await ui.wait(() => settings().querySelector('[role=tabpanel] input')?.value === 'Studio');
  assert.equal(settingsTab('Studio').getAttribute('aria-selected'), 'true');
  assert.equal(settingsTab('Design').getAttribute('aria-current'), 'true');
  assert.equal(selected(ui), 'Design');
  settingsTab('Design').click();
  await ui.wait(() => settings().querySelector('[role=tabpanel] input')?.value === 'Design');
  avatarButton().click();
  await ui.wait(avatarPicker);
  avatarPicker().querySelector('button[aria-label="Remove avatar"]').click();
  await ui.wait(() => !avatarPicker() && avatarButton()?.textContent === 'D');
  const savedEmoji = await previewAvatar('D', 'rocket');
  await ui.wait(() => ui.doc.querySelector('.sidebar__space .emoji-icon')?.textContent === savedEmoji);
  settings().querySelector('button[aria-label="Close settings"]').click();
  await ui.wait(() => !settings() && ui.doc.activeElement === ui.doc.querySelector('.sidebar__space'));

  const avatarPayload = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=';
  const updateAvatar = {
    apiVersion: 1, method: 'space.update', spaceId: secondId, operationId: 'test-avatar-image',
    patch: { avatar: { type: 'image', mime: 'image/png', payload: avatarPayload } },
  };
  const uploaded = JSON.parse((await run(dir, [], JSON.stringify(updateAvatar))).out);
  assert.equal(uploaded.ok, true);
  const readAvatar = { apiVersion: 1, method: 'space.avatar.read', spaceId: secondId, hash: uploaded.value.avatar.hash };
  assert.equal(JSON.parse((await run(dir, [], JSON.stringify(readAvatar))).out).value.payload, avatarPayload);
  assert.equal(JSON.parse((await run(dir, [], JSON.stringify({ ...readAvatar, spaceId }))).out).error.code, 'AVATAR_NOT_FOUND');
  const finalSpaces = JSON.parse((await run(dir, [], JSON.stringify(listSpaces))).out);
  assert.deepEqual(finalSpaces.value.spaces.find((space) => space.spaceId === design.spaceId).avatar,
    { type: 'emoji', emoji: savedEmoji });
  const mcpSpaces = await run(dir, ['--mcp'], [
    initialize,
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    callTool(4, listSpaces),
    callTool(5, updateAvatar),
    callTool(6, readAvatar),
  ].map(JSON.stringify).join('\n') + '\n');
  assert.equal(mcpSpaces.code, 0, mcpSpaces.err);
  const responses = mcpSpaces.out.trim().split('\n').map(JSON.parse);
  const mcpResult = (id) => JSON.parse(responses.find((item) => item.id === id).result.content[0].text);
  assert.deepEqual(mcpResult(4), finalSpaces);
  assert.deepEqual(mcpResult(5), uploaded);
  assert.equal(mcpResult(6).value.payload, avatarPayload);

  await choose('CLI Test Space');
  await ui.wait(() => selected(ui) === 'CLI Test Space' &&
    ui.active()?.querySelector('p')?.textContent === 'Pending before new Space');
  assert.equal(ui.active().closest('[data-pane]').dataset.pane, secondPane);

  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.equal((await peer.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.equal((await child.dom.window.clutterWindow.prepareClose()).safe, true);
  child.dom.window.close();
  peer.dom.window.close();
  ui.dom.window.close();
  ui = null;
  const stopped = await control(dir, 'stop');
  assert.equal(stopped.ok, true);
  await stopped.json();

  const reopenedDir = await createSession(resources, { profileDir });
  sessions.push(reopenedDir);
  const reopened = JSON.parse((await run(reopenedDir)).out);
  assert.equal(reopened.spaceId, spaceId);
  assert.deepEqual(JSON.parse((await run(reopenedDir, [], JSON.stringify(createSpace))).out), secondSpace);
  assert.equal(JSON.parse((await run(reopenedDir, [], JSON.stringify(readAvatar))).out).value.payload, avatarPayload);
  const reopenedSession = readSession(reopenedDir, resources);
  const initialEditor = Promise.withResolvers();
  let workspaceWasVisible;
  ui = renderBundledBrowser({ ...config, url: reopened.url, token: reopenedSession.tokens.ui }, {
    // An unresolved font must not hide a ready profile indefinitely.
    fontsReady: new Promise(() => {}),
    async request(address, options) {
      if (JSON.parse(options.body).method === 'editor.open') {
        workspaceWasVisible = Boolean(ui.doc.querySelector('.workspace:not([inert])'));
        await initialEditor.promise;
      }
      return fetch(address, options);
    },
  });
  await ui.wait(() => workspaceWasVisible !== undefined);
  assert.equal(workspaceWasVisible, true);
  assert.equal(ui.doc.querySelector('.welcome-screen'), null);
  assert.equal(ui.doc.querySelector('.ProseMirror'), null);
  initialEditor.resolve();
  await ui.wait(() => selected(ui) === 'CLI Test Space' &&
    ui.active()?.querySelector('p')?.textContent === 'Pending before new Space');
  assert.equal(ui.active().closest('[data-pane]').dataset.pane, secondPane);
  assert.equal(ui.errors.length, 0, ui.errors.join('\n'));
});

test('bundled startup reveals the static sidebar and restored editor together in the system theme', async (t) => {
  const store = SqliteStore.createDisposable();
  t.after(() => {
    store.close();
    rmSync(store.directory, { recursive: true, force: true });
  });
  const service = new SpaceService(store, qualifiedEngine, {
    newGrant: () => crypto.randomUUID(),
  });
  const layout = new WindowStateStore(store.directory);
  const config = {
    url: 'http://127.0.0.1:12345',
    spaceId: store.spaceId,
    token: 'test-ui',
    windowId: 'first-shell-window',
    titlebarOverlay: true,
  };
  const firstLayout = Promise.withResolvers();
  const unsplashPhoto = {
    provider: 'unsplash',
    photoId: 'test-photo1',
    src: 'https://images.unsplash.com/photo-cover?w=1080&ixid=abc',
    thumbnail: 'https://images.unsplash.com/photo-cover?w=200&ixid=abc',
    photographer: 'Test Photographer',
    profile: 'https://unsplash.com/@test',
    downloadLocation: 'https://api.unsplash.com/photos/test-photo1/download?ixid=abc',
  };
  const principal = {
    spaceId: store.spaceId, peerId: 'ui', scopes: ['read', 'write'],
  };
  // Exercise the emitted UI with real Core, SQLite, and layout storage in process.
  // The fetch transport is the only stand-in in this test.
  const request = async (address, options) => {
    const command = JSON.parse(options.body);
    if (new URL(address).pathname === '/view-state') {
      if (command.action === 'read') await firstLayout.promise;
      return Response.json({ ok: true, value: layout.execute(command) });
    }
    assert.equal(new URL(address).pathname, '/api');
    return Response.json(await service.execute(command, principal));
  };
  const appearance = (matches) => Object.assign(new EventTarget(), { matches });
  let systemTheme = appearance(false);
  let ui = renderBundledBrowser(config, { request, systemTheme });
  try {
    await ui.wait(() => ui.events[0]?.event === 'loading');
    assert.equal(
      ui.doc.querySelector('[role=progressbar]').getAttribute('aria-label'),
      'Opening Clutter…'
    );
    assert.equal(ui.doc.querySelector('.sidebar'), null);
    const dragRegion = ui.doc.querySelector('[data-tauri-drag-region]');
    assert.ok(dragRegion);
    assert.equal(dragRegion.childElementCount, 0);
    assert.equal(ui.doc.documentElement.dataset.theme, 'light');
    assert.equal(typeof ui.dom.window.clutterWindow.prepareClose, 'function');
    firstLayout.resolve();
    await ui.wait(() => ui.events.some((event) => event.event === 'ready'));
    assert.equal(ui.doc.querySelector('[role=progressbar]'), null);
    const workspace = ui.doc.querySelector('.workspace');
    assert.ok(workspace);
    assert.equal(workspace.parentElement.previousElementSibling, dragRegion);
    assert.equal(ui.doc.querySelector('[data-tauri-drag-region]'), dragRegion);
    const sidebar = workspace.querySelector('aside[aria-label=Sidebar]');
    assert.ok(sidebar);
    const toggle = workspace.querySelector('button[aria-label="Toggle sidebar"]');
    assert.equal(toggle.disabled, false);
    const sidebarSlot = ui.doc.getElementById(toggle.getAttribute('aria-controls'));
    assert.equal(sidebar.parentElement, sidebarSlot);
    const resizeHandle = workspace.querySelector('.sidebar-resize-handle');
    assert.ok(resizeHandle, 'the workspace mounts a sidebar resize handle');
    assert.equal(sidebarSlot.nextElementSibling, resizeHandle);
    assert.equal(resizeHandle.nextElementSibling, workspace.querySelector('.page-area'));
    const emptyPage = workspace.querySelector('.page-area > .page');
    assert.ok(emptyPage, 'the empty Page frame is mounted in the live workspace');
    const emptyContent = emptyPage.querySelector('.page__content');
    const topBar = emptyPage.querySelector('.page-topbar');
    assert.ok(topBar, 'the Page topbar is mounted in a fresh workspace');
    assert.equal(topBar.nextElementSibling, emptyContent);
    const historyButtons = [...sidebar.querySelectorAll('.sidebar__controls .sidebar__history button')];
    assert.deepEqual(historyButtons.map((button) => button.getAttribute('aria-label')), ['Back', 'Forward']);
    assert.deepEqual(historyButtons.map((button) => button.querySelector('[data-icon]')?.dataset.icon), [
      'arrowLeft', 'arrowRight',
    ]);
    for (const button of historyButtons) {
      assert.ok(button.disabled);
      assert.ok(button.classList.contains('button--medium'));
      assert.ok(button.classList.contains('button--ghost'));
    }
    const breadcrumb = topBar.querySelector('.page-topbar__leading [aria-current="page"]');
    assert.ok(breadcrumb, 'the sample crumb appears beside the history buttons');
    assert.equal(breadcrumb.querySelector('.page-breadcrumb__title').textContent, 'Project kickoff');
    assert.equal(breadcrumb.querySelector('.emoji-icon').textContent, '🍊');
    assert.deepEqual([...topBar.querySelectorAll('nav[aria-label="Breadcrumb"] .page-breadcrumb__title')].map((node) => node.textContent), [
      'Space', 'Projects', 'Project kickoff',
    ], 'the whole path is inline');
    const pageMore = topBar.querySelector('.page-topbar__trailing button[aria-label="More actions"]');
    assert.ok(pageMore, 'the Page topbar has a trailing More actions button');
    assert.equal(pageMore.getAttribute('aria-haspopup'), 'menu');
    assert.equal(pageMore.getAttribute('aria-expanded'), 'false');
    assert.ok(pageMore.classList.contains('button--medium'));
    assert.ok(pageMore.querySelector('[data-icon=moreVertical] svg'));
    const headerPreview = emptyContent.firstElementChild;
    assert.ok(headerPreview?.matches('header.page-title-section'));
    assert.equal(headerPreview.nextElementSibling, null);
    assert.ok(emptyContent.hasAttribute('data-scroll-viewport'));
    assert.equal(headerPreview.querySelector('h1').textContent, 'Project kickoff');
    assert.equal(headerPreview.querySelector('[aria-hidden=true] .emoji-icon').textContent, '🍊');
    const headerMore = headerPreview.querySelector('button[aria-label="Title section actions"]');
    assert.ok(headerMore, 'the title section has its own More actions button');
    assert.ok(headerMore.previousElementSibling.matches('button.page-header-controls__identity'));
    assert.ok(headerMore.matches('.button--large.button--outline-fill'));
    const headerMenuIcon = headerMore.querySelector('[data-icon=moreHorizontal] svg');
    assert.equal(headerMenuIcon.getAttribute('width'), '16');
    assert.equal(headerMenuIcon.getAttribute('height'), '16');
    assert.equal(headerMore.getAttribute('aria-expanded'), 'false');
    const headerMenu = () => ui.doc.querySelector('[role=menu][aria-label="Title section actions"]');
    headerMore.focus();
    headerMore.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true,
    }));
    headerMore.click();
    await ui.wait(() => !!headerMenu() && ui.doc.activeElement === headerMenu());
    assert.equal(headerMore.getAttribute('aria-expanded'), 'true');
    assert.equal(pageMore.getAttribute('aria-expanded'), 'false');
    const headerChoices = [...headerMenu().querySelectorAll('[role=menuitem]')];
    assert.deepEqual(headerChoices.map((item) => item.querySelector('.menu__item-label').textContent), [
      'Cover image', 'Description', 'Properties',
    ]);
    assert.deepEqual(headerChoices.map((item) => item.querySelector('[data-icon]').dataset.icon), [
      'image', 'description', 'info',
    ]);
    assert.notEqual(headerChoices[0].getAttribute('aria-disabled'), 'true');
    assert.ok(headerChoices.slice(1).every((item) => item.getAttribute('aria-disabled') === 'true'));
    const coverPicker = () => ui.doc.querySelector('[role=dialog][aria-label="Cover image"]');
    const inCoverPicker = (label) => [...coverPicker().querySelectorAll('button')].find(
      (button) => button.textContent.trim() === label
    );
    headerChoices[0].click();
    await ui.wait(() => !headerMenu() && !!coverPicker());
    const sourceChoices = coverPicker().querySelector('[role=group][aria-label="Image source"]');
    assert.deepEqual([...sourceChoices.querySelectorAll('button')].map((button) => button.textContent.trim()), [
      'Images', 'Link', 'Unsplash',
    ]);
    assert.equal(inCoverPicker('Images').getAttribute('aria-pressed'), 'true');
    const originalFetchForCover = ui.dom.window.fetch;
    const requests = [];
    const photoList = Promise.withResolvers();
    const slowPhoto = {
      ...unsplashPhoto,
      photoId: 'slow-photo',
      thumbnail: unsplashPhoto.thumbnail.replace('photo-cover', 'photo-slow'),
      downloadLocation: 'https://api.unsplash.com/photos/slow-photo/download?ixid=abc',
    };
    ui.dom.window.fetch = async (address, options) => {
      if (!String(address).endsWith('/unsplash')) return originalFetchForCover(address, options);
      requests.push(JSON.parse(options.body));
      await photoList.promise;
      const firstPhoto = { ...unsplashPhoto, thumbnail: unsplashPhoto.thumbnail.replace('w=200', 'w=400') };
      return { ok: true, json: async () => ({ ok: true, value: [firstPhoto, slowPhoto] }) };
    };
    inCoverPicker('Unsplash').click();
    await ui.wait(() => !!coverPicker().querySelector('[aria-label="Loading images"]'));
    const search = coverPicker().querySelector('input[aria-label="Search Unsplash"]');
    assert.equal(search.disabled, false);
    assert.equal(search.getAttribute('autocorrect'), 'off');
    assert.equal(search.getAttribute('spellcheck'), 'false');
    photoList.resolve();
    await ui.wait(() => coverPicker().querySelectorAll('.unsplash-picker__card img').length === 2);
    const [firstThumbnail, secondThumbnail] = coverPicker().querySelectorAll('.unsplash-picker__card img');
    assert.equal(firstThumbnail.src, unsplashPhoto.thumbnail);
    const card = (image) => image.closest('.unsplash-picker__card');
    const firstDecode = Promise.withResolvers();
    firstThumbnail.decode = () => firstDecode.promise;
    firstThumbnail.dispatchEvent(new ui.dom.window.Event('load'));
    assert.equal(card(firstThumbnail).getAttribute('aria-hidden'), 'true');
    assert.equal(card(firstThumbnail).querySelector('button').disabled, true);
    firstDecode.resolve();
    await ui.wait(() => card(firstThumbnail).getAttribute('aria-hidden') !== 'true');
    assert.equal(card(firstThumbnail).querySelector('button').disabled, false);
    assert.equal(card(secondThumbnail).getAttribute('aria-hidden'), 'true');
    assert.equal(card(secondThumbnail).querySelector('button').disabled, true);
    assert.equal(!!coverPicker().querySelector('[aria-label="Loading images"]'), false);
    secondThumbnail.dispatchEvent(new ui.dom.window.Event('load'));
    await ui.wait(() => card(secondThumbnail).getAttribute('aria-hidden') !== 'true');
    assert.equal(requests[0].action, 'editorial');
    assert.equal(coverPicker().querySelector('input[type=file]'), null);
    ui.dom.window.fetch = originalFetchForCover;
    coverPicker().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    }));
    // The picker was handed off from the title section menu: Escape steps back to that menu, then closes it.
    await ui.wait(() => !coverPicker() && ui.doc.querySelector('[role="menu"]') && headerMore.getAttribute('aria-expanded') === 'true');
    ui.doc.querySelector('[role="menu"]').dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    }));
    await ui.wait(() => !ui.doc.querySelector('[role="menu"]') && ui.doc.activeElement === headerMore);
    const picker = () => ui.doc.querySelector('[role=dialog][aria-label="Choose icon"]');
    const iconButton = () => headerPreview.querySelector('button[aria-label="Change icon"]');
    iconButton().click();
    await ui.wait(() => !!picker());
    assert.deepEqual([...picker().querySelectorAll('[role=tab]')].map((tab) => tab.textContent), ['Emoji', 'Image']);
    assert.ok(picker().querySelector('[role=tablist].tabs--small'));
    assert.ok(picker().querySelector('.icon-picker__tabs .button--small[aria-label="Remove icon"]'));
    const searchEmoji = picker().querySelector('input[aria-label="Search emoji"]');
    await ui.wait(() => ui.doc.activeElement === searchEmoji);
    const setInputValue = (input, value) => {
      Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    };
    setInputValue(searchEmoji, 'mango');
    await ui.wait(() => picker().querySelectorAll('.emoji-tray__item').length === 1);
    picker().querySelector('button[aria-label="mango"]').click();
    await ui.wait(() => !picker() && iconButton().textContent === '🥭');
    assert.equal(breadcrumb.querySelector('.emoji-icon').textContent, '🥭');

    const openImageTab = async () => {
      await ui.wait(() => !!picker());
      picker().querySelector('button[role=tab][aria-controls$="-image-panel"]').click();
      await ui.wait(() => !picker().querySelector('[id$="-image-panel"]').hidden);
    };
    iconButton().click();
    await openImageTab();
    const originalImage = ui.dom.window.Image;
    let validationImage;
    ui.dom.window.Image = function TestImage() {
      validationImage = new originalImage();
      return validationImage;
    };
    const urlInput = picker().querySelector('input[aria-label="Image URL"]');
    assert.ok(urlInput.closest('.input--no-icon.input--border'));
    const imageForm = urlInput.closest('form');
    const imageDivider = imageForm.querySelector('.icon-picker__footer-divider');
    assert.ok(imageDivider?.nextElementSibling.matches('.icon-picker__image-footer'));
    assert.ok(picker().querySelector('.icon-picker__panels > .icon-picker__panel[hidden]'));
    const submitLink = (value) => {
      setInputValue(urlInput, value);
      urlInput.closest('form').dispatchEvent(new ui.dom.window.Event('submit', {
        bubbles: true, cancelable: true,
      }));
    };
    submitLink('file:///not-an-icon.png');
    await ui.wait(() => !!picker().querySelector('[role=alert]'));
    assert.equal(validationImage, undefined);
    submitLink('https://example.test/preview.png');
    assert.equal(validationImage.src, 'https://example.test/preview.png');
    validationImage.dispatchEvent(new ui.dom.window.Event('load'));
    await ui.wait(() => !picker() && !!iconButton().querySelector('img'));
    assert.equal(breadcrumb.querySelector('img').src, 'https://example.test/preview.png');

    iconButton().click();
    await ui.wait(() => !!picker());
    picker().querySelector('button[aria-label="Remove icon"]').click();
    await ui.wait(() => !picker() && !iconButton());
    assert.ok(breadcrumb.querySelector('[data-icon=note]'));
    headerMore.click();
    await ui.wait(() => !!headerMenu());
    [...headerMenu().querySelectorAll('[role=menuitem]')].find(
      (item) => item.textContent.trim() === 'Change icon'
    ).click();
    await openImageTab();
    assert.equal(headerMenu(), null);
    const fileInput = picker().querySelector('input[type=file]');
    const localSrc = 'blob:http://127.0.0.1:12345/test-icon';
    const revoked = [];
    ui.dom.window.URL.createObjectURL = () => localSrc;
    ui.dom.window.URL.revokeObjectURL = (src) => revoked.push(src);
    Object.defineProperty(fileInput, 'files', {
      value: [new ui.dom.window.File(['test image'], 'icon.png', { type: 'image/png' })],
    });
    fileInput.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }));
    assert.equal(validationImage.src, localSrc);
    validationImage.dispatchEvent(new ui.dom.window.Event('load'));
    ui.dom.window.Image = originalImage;
    await ui.wait(() => !picker() && iconButton()?.querySelector('img')?.src === localSrc);
    assert.equal(breadcrumb.querySelector('img').src, localSrc);
    iconButton().click();
    await ui.wait(() => !!picker());
    picker().querySelector('button[aria-label="Remove icon"]').click();
    await ui.wait(() => !picker() && revoked.includes(localSrc));
    const menuChoice = (menu, label) => [...menu.querySelectorAll('[role=menuitem]')].find(
      (item) => item.querySelector('.menu__item-label')?.textContent === label
    );
    headerMore.click();
    await ui.wait(() => !!headerMenu());
    menuChoice(headerMenu(), 'Cover image').click();
    await ui.wait(() => !!coverPicker());
    inCoverPicker('Link').click();
    await ui.wait(() => !!coverPicker().querySelector('form'));
    ui.dom.window.Image = function TestCoverImage() {
      validationImage = new originalImage();
      return validationImage;
    };
    const coverLink = coverPicker().querySelector('input[aria-label="Image URL"]');
    const coverAdd = inCoverPicker('Add');
    assert.equal(coverAdd.disabled, false);
    const previousValidation = validationImage;
    coverAdd.click();
    assert.equal(ui.doc.activeElement, coverLink);
    assert.ok(coverLink.classList.contains('input__field--shake'));
    assert.equal(validationImage, previousValidation, 'an empty link should not start a load');
    for (const value of ['file:///invalid.png', 'https://example.test/cover.png']) {
      setInputValue(coverLink, value);
      coverLink.form.dispatchEvent(new ui.dom.window.Event('submit', { bubbles: true, cancelable: true }));
      if (value.startsWith('file:')) await ui.wait(() => !!coverPicker().querySelector('[role=alert]'));
    }
    await ui.wait(() => validationImage.src === 'https://example.test/cover.png');
    validationImage.dispatchEvent(new ui.dom.window.Event('load'));
    const cover = () => ui.doc.querySelector('.page-area > .page .page-cover');
    const coverMenu = () => ui.doc.querySelector('[role=menu][aria-label="Cover actions"]');
    const openCoverMenu = async () => {
      const trigger = cover().querySelector('button[aria-label="Cover actions"]');
      assert.ok(trigger.classList.contains('round-icon-button'));
      assert.ok(trigger.classList.contains('round-icon-button--white'));
      assert.ok(trigger.classList.contains('button--small'));
      trigger.click();
      await ui.wait(() => !!coverMenu());
    };
    await ui.wait(() => !coverPicker() && !!cover());
    assert.equal(cover().querySelector('img').src, 'https://example.test/cover.png');
    const previewCover = cover(), previewImage = previewCover.querySelector('img');
    previewImage.dispatchEvent(new ui.dom.window.Event('load'));
    assert.equal(previewCover.closest('.page-cover-slot').parentElement, emptyPage);
    await openCoverMenu();
    await ui.wait(() => menuChoice(coverMenu(), 'Reposition') && menuChoice(coverMenu(), 'Reposition').getAttribute('aria-disabled') !== 'true');
    menuChoice(coverMenu(), 'Top').click();
    await ui.wait(() => !coverMenu() && cover().closest('.page__content'));
    assert.equal(cover(), previewCover);
    assert.equal(cover().querySelector('img'), previewImage);
    assert.equal(cover().closest('.page-cover-slot').nextElementSibling, emptyPage.querySelector('.page-title-section'));
    await openCoverMenu();
    assert.ok(menuChoice(coverMenu(), 'Reposition') && menuChoice(coverMenu(), 'Reposition').getAttribute('aria-disabled') !== 'true', 'placement does not restart readiness');
    menuChoice(coverMenu(), 'Right').click();
    await ui.wait(() => !coverMenu() && !cover().closest('.page__content'));
    assert.equal(cover().querySelector('img'), previewImage);
    await openCoverMenu();
    menuChoice(coverMenu(), 'Top').click();
    await ui.wait(() => !coverMenu() && cover().closest('.page__content'));
    await openCoverMenu();
    menuChoice(coverMenu(), 'Hide').click();
    await ui.wait(() => cover()?.hasAttribute('data-hidden'));
    headerMore.click();
    await ui.wait(() => !!headerMenu());
    menuChoice(headerMenu(), 'Show cover image').click();
    await ui.wait(() => cover() && !cover().hasAttribute('data-hidden') && !headerMenu());
    assert.equal(cover().querySelector('img'), previewImage, 'show retains the loaded element');
    cover().querySelector('img').dispatchEvent(new ui.dom.window.Event('error'));
    await ui.wait(() => cover()?.hasAttribute('data-load-failed'));
    const retry = ui.doc.querySelector('.page-cover-recovery button');
    assert.equal(retry.textContent, 'Retry');
    retry.click();
    await ui.wait(() => cover()?.querySelector('img') && !cover().hasAttribute('data-load-failed'));
    assert.equal(cover().querySelector('img').src, 'https://example.test/cover.png');
    await openCoverMenu();
    menuChoice(coverMenu(), 'Change cover image').click();
    await ui.wait(() => !!coverPicker());
    const localCover = 'blob:http://127.0.0.1:12345/test-cover';
    ui.dom.window.URL.createObjectURL = () => localCover;
    const coverFile = coverPicker().querySelector('input[type=file]');
    Object.defineProperty(coverFile, 'files', {
      value: [new ui.dom.window.File(['cover image'], 'cover.png', { type: 'image/png' })],
    });
    coverFile.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }));
    assert.equal(validationImage.src, localCover);
    validationImage.dispatchEvent(new ui.dom.window.Event('load'));
    ui.dom.window.Image = originalImage;
    await ui.wait(() => !coverPicker() && cover().querySelector('img').src === localCover);
    await openCoverMenu();
    menuChoice(coverMenu(), 'Remove').click();
    await ui.wait(() => !cover() && revoked.includes(localCover));
    assert.equal(topBar.getAttribute('data-tauri-drag-region'), 'deep');
    assert.equal(sidebar.closest('[data-tauri-drag-region]'), null);
    assert.equal(toggle.nextElementSibling, sidebarSlot);
    assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    assert.ok(toggle.querySelector('[data-icon=sidebar] svg'));
    toggle.focus();
    toggle.click();
    await ui.wait(() => toggle.getAttribute('aria-pressed') === 'false');
    assert.equal(workspace.dataset.sidebarCollapsed, 'true');
    assert.ok(sidebarSlot.hasAttribute('inert'));
    assert.equal(ui.doc.activeElement, toggle);
    assert.equal(workspace.querySelector('.page-area > .page'), emptyPage);
    toggle.click();
    await ui.wait(() => !sidebarSlot.hasAttribute('inert'));
    assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    assert.equal(workspace.querySelector('.sidebar'), sidebar);
    let measuredWidth = 280;
    sidebarSlot.getBoundingClientRect = () => ({ width: measuredWidth });
    let capturedPointer;
    resizeHandle.setPointerCapture = (pointer) => { capturedPointer = pointer; };
    const point = (type, x, pointerId = 1) => resizeHandle.dispatchEvent(new ui.dom.window.PointerEvent(type, {
      bubbles: true, cancelable: true, button: 0, clientX: x, clientY: 240, pointerId,
    }));
    const sidebarWidth = () => workspace.style.getPropertyValue('--sidebar-preferred-width');
    point('pointerdown', 288);
    assert.equal(capturedPointer, 1);
    point('pointermove', 500, 2);
    assert.equal(sidebarWidth(), '');
    point('pointermove', 348);
    await ui.wait(() => sidebarWidth() === '340px');
    assert.ok(resizeHandle.hasAttribute('data-resizing'));
    point('pointermove', 688);
    await ui.wait(() => sidebarWidth() === '500px');
    point('lostpointercapture', 688);
    await ui.wait(() => !resizeHandle.hasAttribute('data-resizing'));
    assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    measuredWidth = 500;
    point('pointerdown', 508);
    point('pointermove', 50);
    await ui.wait(() => sidebarWidth() === '280px');
    point('pointercancel', 50);
    await ui.wait(() => !resizeHandle.hasAttribute('data-resizing'));

    Object.defineProperty(ui.dom.window, 'innerWidth', { value: 600, configurable: true });
    measuredWidth = 280;
    point('pointerdown', 288);
    point('pointermove', 450);
    await ui.wait(() => sidebarWidth() === '300px');
    point('pointerup', 450);
    await ui.wait(() => !resizeHandle.hasAttribute('data-resizing'));
    assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    const slide = Promise.withResolvers();
    sidebarSlot.getAnimations = () => [{ transitionProperty: 'flex-basis', finished: slide.promise }];
    point('pointerdown', 308);
    point('pointerup', 309);
    await ui.wait(() => toggle.getAttribute('aria-pressed') === 'false');
    assert.ok(workspace.hasAttribute('data-sidebar-sliding'));
    slide.resolve();
    await ui.wait(() => !workspace.hasAttribute('data-sidebar-sliding'));
    sidebarSlot.getAnimations = () => [];
    point('pointerdown', 4);
    point('pointermove', 30);
    point('pointerup', 30);
    assert.equal(toggle.getAttribute('aria-pressed'), 'false');
    point('pointerdown', 4);
    point('pointerup', 4);
    await ui.wait(() => toggle.getAttribute('aria-pressed') === 'true');
    assert.equal(sidebarWidth(), '300px');
    assert.equal(workspace.querySelector('.page-area > .page'), emptyPage);
    const create = sidebar.querySelector('button[aria-label=Create]');
    assert.equal(create.disabled, false);
    assert.equal(create.getAttribute('aria-haspopup'), 'menu');
    assert.equal(create.getAttribute('aria-expanded'), 'false');
    assert.ok(create.classList.contains('button--medium'));
    assert.deepEqual([...create.querySelectorAll('[data-icon]')].map((icon) => icon.dataset.icon), [
      'notePencil',
    ]);
    const createMenu = () => ui.doc.querySelector('[role=menu][aria-label="Create new"]');
    const createLabels = [
      'Note', 'Today’s daily note', 'Task', 'Folder', 'Tag', 'Template', 'Upload',
    ];
    const creationChoices = () => [...createMenu().querySelectorAll('[role=menuitem]')];
    create.focus();
    create.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true,
    }));
    create.click();
    await ui.wait(() => !!createMenu() && ui.doc.activeElement === createMenu());
    assert.equal(create.getAttribute('aria-expanded'), 'true');
    assert.ok(create.classList.contains('button--active'));
    assert.ok(createMenu().classList.contains('menu--medium'));
    assert.equal(createMenu().querySelector('.menu__group-title').textContent, 'Create new');
    assert.deepEqual(creationChoices().map((item) => item.querySelector('.menu__item-label').textContent), createLabels);
    assert.deepEqual(creationChoices().map((item) => item.querySelector('[data-icon]').dataset.icon), [
      'note', 'calendarToday', 'circleTick', 'folder', 'tag', 'template', 'upload',
    ]);
    assert.ok(creationChoices().every((item) => item.getAttribute('aria-disabled') === 'true'));
    assert.equal(createMenu().querySelectorAll('[role=separator]').length, 1);
    assert.equal(createMenu().querySelector('[role=separator]').nextElementSibling.querySelector('.menu__item-label').textContent, 'Template');
    creationChoices()[0].click();
    assert.ok(createMenu(), 'unavailable creation choices cannot launch a flow');
    assert.equal(sidebar.querySelector('[role=tab][aria-selected=true]').getAttribute('aria-label'), 'Notes');
    createMenu().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    }));
    await ui.wait(() => !createMenu() && ui.doc.activeElement === create);
    assert.equal(create.getAttribute('aria-expanded'), 'false');
    assert.equal(create.classList.contains('button--active'), false);
    create.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true,
    }));
    create.click();
    await ui.wait(() => !!createMenu() && ui.doc.activeElement === createMenu());
    createMenu().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'ArrowDown', bubbles: true, cancelable: true,
    }));
    assert.equal(createMenu().getAttribute('aria-activedescendant'), null);
    createMenu().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Tab', bubbles: true, cancelable: true,
    }));
    await ui.wait(() => !createMenu() && ui.doc.activeElement.getAttribute('aria-label') === 'Notes');
    create.dispatchEvent(new ui.dom.window.PointerEvent('pointerdown', { bubbles: true }));
    create.click();
    await ui.wait(() => !!createMenu());
    createMenu().closest('.overlay').querySelector('.overlay__backdrop').click();
    await ui.wait(() => !createMenu());
    assert.equal(sidebar.querySelector('button[aria-label=Search]').disabled, true);
    const tabs = [...sidebar.querySelectorAll('[role=tab]')];
    assert.deepEqual(tabs.map((tab) => tab.getAttribute('aria-label')), [
      'Notes', 'Daily Notes', 'Tasks, due today or overdue', 'Tags',
    ]);
    const selected = sidebar.querySelector('[role=tab][aria-selected=true]');
    assert.equal(selected, tabs[0]);
    const panel = sidebar.querySelector('[role=tabpanel]');
    assert.equal(panel.id, selected.getAttribute('aria-controls'));
    assert.equal(panel.getAttribute('aria-labelledby'), selected.id);
    assert.deepEqual(
      [...sidebar.querySelectorAll('.sidebar__navigation')].map((row) => row.textContent),
      ['New', 'Inbox', 'Templates', 'Assets']
    );
    assert.ok(sidebar.querySelector('[data-icon=calendarToday] svg'));
    assert.deepEqual(
      [...sidebar.querySelectorAll('.section-header__title')].map((header) => header.textContent),
      ['Favorites', 'Folders']
    );
    const footer = sidebar.querySelector('.sidebar__footer');
    const spaceSelector = footer.querySelector('.sidebar__space');
    const spaceMenu = () => ui.doc.querySelector('[role=menu][aria-label=Spaces]');
    assert.equal(spaceSelector.querySelector('.sidebar__space-title').textContent, 'Space');
    assert.ok(spaceSelector.querySelector('.entry__trailing [data-icon=caretDown] svg'));
    assert.equal(spaceSelector.getAttribute('aria-expanded'), 'false');
    assert.equal(spaceMenu(), null);
    const spaceAnchorTop = ui.dom.window.innerHeight - 50;
    spaceSelector.getBoundingClientRect = () => ({
      top: spaceAnchorTop, bottom: spaceAnchorTop + 30,
      left: 24, right: 110, width: 86, height: 30,
    });
    spaceSelector.focus();
    spaceSelector.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true,
    }));
    await ui.wait(() => !!spaceMenu() && ui.doc.activeElement === spaceMenu());
    const spaceSurface = spaceMenu().closest('.overlay__surface');
    assert.equal(spaceSurface.style.bottom, '56px');
    assert.equal(spaceSurface.style.left, '24px');
    assert.equal(spaceSelector.getAttribute('aria-expanded'), 'true');
    assert.ok(spaceSelector.classList.contains('entry-force-hover'));
    const spaceRows = [...spaceMenu().querySelectorAll('[role=menuitem], [role=separator]')];
    const [currentSpace, newSpace, divider, settings] = spaceRows;
    assert.deepEqual(spaceRows.map((row) => row.querySelector('.menu__item-label')?.textContent), [
      'Space', 'New space', undefined, 'Settings',
    ]);
    assert.equal(divider.getAttribute('role'), 'separator');
    assert.equal(currentSpace.getAttribute('aria-current'), 'true');
    assert.ok(currentSpace.querySelector('[data-icon=tick] svg'));
    assert.equal(currentSpace.querySelector('.entry__leading').innerHTML, spaceSelector.querySelector('.entry__leading').innerHTML);
    assert.equal(currentSpace.classList.contains('entry-disabled'), false);
    assert.ok([currentSpace, newSpace, settings].every((row) => row.getAttribute('aria-disabled') === 'true'));
    newSpace.click();
    settings.click();
    assert.ok(spaceMenu());
    spaceMenu().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    }));
    await ui.wait(() => !spaceMenu() && ui.doc.activeElement === spaceSelector);
    assert.equal(spaceSelector.getAttribute('aria-expanded'), 'false');
    spaceSelector.click();
    await ui.wait(() => !!spaceMenu());
    spaceMenu().closest('.overlay').querySelector('.overlay__backdrop').click();
    await ui.wait(() => !spaceMenu());
    const footerActions = [...footer.querySelectorAll('button')];
    assert.deepEqual(footerActions.map((button) => button.getAttribute('aria-label')), ['Help', 'Trash']);
    const [help, trash] = footerActions;
    assert.ok(trash.querySelector('[data-icon=trash] svg'));
    assert.equal(trash.disabled, true);
    assert.equal(help.disabled, false);
    assert.equal(help.getAttribute('aria-haspopup'), 'menu');
    assert.equal(help.getAttribute('aria-expanded'), 'false');
    assert.ok(help.querySelector('[data-icon=question] svg'));
    const helpMenu = () => ui.doc.querySelector('[role=menu][aria-label=Help]');
    assert.equal(helpMenu(), null);
    help.getBoundingClientRect = () => ({
      top: spaceAnchorTop, bottom: spaceAnchorTop + 30,
      left: 180, right: 212, width: 32, height: 30,
    });
    help.focus();
    help.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true,
    }));
    help.click();
    await ui.wait(() => !!helpMenu() && ui.doc.activeElement === helpMenu());
    assert.equal(help.getAttribute('aria-expanded'), 'true');
    assert.ok(help.classList.contains('button--active'));
    assert.ok(helpMenu().classList.contains('menu--medium'));
    const helpSurface = helpMenu().closest('.overlay__surface');
    assert.equal(helpSurface.style.bottom, '56px');
    assert.equal(helpSurface.style.left, '180px');
    const helpItems = [...helpMenu().querySelectorAll('[role=menuitem]')];
    assert.deepEqual(helpItems.map((item) => item.querySelector('.menu__item-label').textContent), [
      'Keyboard shortcuts', 'Markdown guide', 'Contact Us', 'Privacy Policy',
    ]);
    assert.deepEqual(helpItems.map((item) => item.querySelector('[data-icon]').dataset.icon), [
      'keyboard', 'option', 'chat', 'lock',
    ]);
    assert.equal(helpMenu().querySelector('[role=separator]'), null);
    assert.ok(helpItems.every((item) => item.getAttribute('aria-disabled') === 'true'));
    for (const item of helpItems) item.click();
    assert.ok(helpMenu());
    helpMenu().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    }));
    await ui.wait(() => !helpMenu() && ui.doc.activeElement === help);
    assert.equal(help.getAttribute('aria-expanded'), 'false');
    help.click();
    await ui.wait(() => !!helpMenu());
    helpMenu().closest('.overlay').querySelector('.overlay__backdrop').click();
    await ui.wait(() => !helpMenu());
    assert.deepEqual(
      [...sidebar.querySelectorAll('.sidebar--tabs button:not(:disabled)')],
      tabs
    );
    const entry = (label) => [...panel.querySelectorAll('.entry-interactive')].find(
      (row) => row.querySelector('.entry__content')?.textContent === label
    );
    const favorites = entry('Favorites');
    assert.equal(favorites.getAttribute('aria-expanded'), 'true');
    favorites.click();
    await ui.wait(() => favorites.getAttribute('aria-expanded') === 'false');
    assert.equal(favorites.closest('.section').querySelector('.section__content'), null);
    const project = entry('Projects');
    const design = entry('Design explorations');
    const projectCount = project.querySelector('.entry__meta .count-badge');
    assert.equal(projectCount.textContent, '12');
    assert.equal(projectCount.getAttribute('aria-label'), '12 items');
    assert.equal(entry('Ideas').querySelector('.count-badge'), null);
    const actionLabels = (row) => [...row.querySelectorAll('.entry__actions button')].map((button) => {
      assert.ok(button.classList.contains('button--xs'));
      assert.equal(button.disabled, button.getAttribute('aria-haspopup') !== 'menu');
      return button.getAttribute('aria-label');
    });
    assert.deepEqual(actionLabels(entry('Folders')), ['New folder', 'Folders actions']);
    assert.deepEqual(actionLabels(project), ['New note', 'More actions']);
    assert.deepEqual(actionLabels(entry('Project kickoff')), ['More actions']);
    assert.equal(entry('Workspace layout sketches'), undefined);
    design.focus();
    const arrow = (target, key) => target.dispatchEvent(new ui.dom.window.KeyboardEvent(
      'keydown', { key, bubbles: true, cancelable: true }
    ));
    const openMenu = () => ui.doc.querySelector('body > .overlay [role=menu]');
    const menuItem = (label) => [...openMenu().querySelectorAll('[role=menuitem]')]
      .find((item) => item.querySelector('.menu__item-label').textContent === label);
    const foldersMenuTrigger = entry('Folders').querySelector('button[aria-label="Folders actions"]');
    const nativeClick = (target) => target.dispatchEvent(new ui.dom.window.MouseEvent(
      'click', { bubbles: true, cancelable: true }
    ));
    const openRowMenu = async (row) => {
      nativeClick(row.querySelector('button[aria-label="More actions"]'));
      await ui.wait(() => !!openMenu());
    };
    const closeRowMenu = async () => {
      ui.doc.querySelector('body > .overlay .overlay__backdrop').click();
      await ui.wait(() => !openMenu());
    };
    const previewActions = () => [...openMenu().querySelectorAll('[role=menuitem]')].map((item) => {
      assert.equal(item.getAttribute('aria-disabled'), 'true');
      return item.querySelector('.menu__item-label').textContent;
    });
    foldersMenuTrigger.focus();
    arrow(foldersMenuTrigger, 'Enter');
    nativeClick(foldersMenuTrigger);
    await ui.wait(() => ui.doc.activeElement === openMenu());
    assert.ok(openMenu().closest('.overlay').querySelector('.overlay__backdrop [data-tauri-drag-region]'));
    assert.equal(openMenu().querySelector('.menu__group-title').textContent, 'Sort by');
    assert.notEqual(menuItem('Created').getAttribute('aria-disabled'), 'true');
    assert.ok(menuItem('Last opened'));
    assert.equal(openMenu().getAttribute('aria-activedescendant'), menuItem('Name').id);
    arrow(openMenu(), 'ArrowDown');
    await ui.wait(() => openMenu()?.getAttribute('aria-activedescendant') === menuItem('Created').id);
    arrow(openMenu(), 'Escape');
    await ui.wait(() => !openMenu() && ui.doc.activeElement === foldersMenuTrigger);

    nativeClick(foldersMenuTrigger);
    await ui.wait(() => !!openMenu());
    const menuDragRegion = openMenu().closest('.overlay')
      .querySelector('.overlay__backdrop [data-tauri-drag-region]');
    const mouse = (target, type, coordinates = {}, detail = 1) => {
      const Event = type === 'pointerdown'
        ? ui.dom.window.PointerEvent
        : ui.dom.window.MouseEvent;
      return target.dispatchEvent(new Event(type, {
        bubbles: true, cancelable: true, button: 0, detail,
        screenX: 20, screenY: 20, clientX: 20, clientY: 20,
        ...coordinates,
      }));
    };
    const press = (target, coordinates, detail) => {
      assert.equal(mouse(target, 'pointerdown', coordinates, detail), true);
      assert.equal(mouse(target, 'mousedown', coordinates, detail), true);
    };
    const release = (target, coordinates, detail) => {
      assert.equal(mouse(target, 'mouseup', coordinates, detail), true);
      assert.equal(mouse(target, 'click', coordinates, detail), true);
    };
    // A window drag can finish on the backdrop after the window moves.
    press(menuDragRegion);
    assert.ok(openMenu());
    release(menuDragRegion.closest('.overlay__backdrop'), { screenX: 80, screenY: 40 });
    assert.ok(openMenu());
    press(menuDragRegion);
    release(menuDragRegion);
    // Allow React's discrete event commit, without waiting out a double-click timer.
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(!openMenu(), 'a stationary drag-region click dismisses without delay');
    assert.equal(ui.doc.querySelector('[data-tauri-drag-region]'), dragRegion);
    // The next press still reaches the persistent host strip unchanged.
    press(dragRegion, {}, 2);
    release(dragRegion, {}, 2);
    assert.equal(mouse(dragRegion, 'dblclick', {}, 2), true);

    const menuSurface = () => ui.doc.querySelector('body > .overlay .overlay__surface');
    foldersMenuTrigger.getBoundingClientRect = () => ({
      top: 720, bottom: 740, left: 40, right: 60, width: 20, height: 20,
    });
    nativeClick(foldersMenuTrigger);
    await ui.wait(() => !!menuSurface());
    menuSurface().getBoundingClientRect = () => ({ width: 220, height: 100 });
    ui.dom.window.dispatchEvent(new ui.dom.window.Event('resize'));
    await ui.wait(() => menuSurface().style.bottom === '54px');
    assert.equal(menuSurface().style.top, '');
    menuItem('Name').click();
    await ui.wait(() => !openMenu());
    assert.ok(entry('Ideas').compareDocumentPosition(project) & ui.dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
    nativeClick(foldersMenuTrigger);
    await ui.wait(() => !!openMenu());
    menuItem('Manual').click();
    await ui.wait(() => !openMenu());
    assert.ok(project.compareDocumentPosition(entry('Ideas')) & ui.dom.window.Node.DOCUMENT_POSITION_FOLLOWING);

    project.focus();
    project.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'F10', shiftKey: true, bubbles: true, cancelable: true,
    }));
    project.dispatchEvent(new ui.dom.window.MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
    }));
    await ui.wait(() => ui.doc.activeElement === openMenu());
    assert.ok(ui.doc.querySelector('body > [data-menu-point]'));
    await ui.wait(() => openMenu()?.getAttribute('aria-activedescendant') === menuItem('Sort by').id);
    arrow(openMenu(), 'Enter');
    await ui.wait(() => !!openMenu() && !!menuItem('Name'));
    assert.equal(openMenu().querySelector('.menu__group-title').textContent, 'Sort by');
    arrow(openMenu(), 'Escape');
    await ui.wait(() => !!openMenu() && !!menuItem('Sort by'));
    arrow(openMenu(), 'Escape');
    await ui.wait(() => !openMenu() && ui.doc.activeElement === project);
    assert.equal(ui.doc.querySelector('[data-menu-point]'), null);
    assert.equal(project.classList.contains('entry-selected'), false);

    const brief = entry('Project brief');
    const briefMenuTrigger = brief.querySelector('button[aria-label="More actions"]');
    entry('Project kickoff').click();
    await ui.wait(() => entry('Project kickoff').classList.contains('entry-selected'));
    nativeClick(briefMenuTrigger);
    await ui.wait(() => !!openMenu());
    menuItem('Add to favorites').click();
    await ui.wait(() => !openMenu());
    favorites.click();
    await ui.wait(() => favorites.getAttribute('aria-expanded') === 'true');
    assert.ok(favorites.closest('.section').textContent.includes('Project brief'));
    const menuAppearance = () => [...openMenu().querySelectorAll('[role=menuitem], [role=separator]')]
      .map((row) => ({
        role: row.getAttribute('role'),
        label: row.textContent,
        disabled: row.getAttribute('aria-disabled'),
        icon: row.querySelector('[data-icon]')?.dataset.icon,
      }));
    await openRowMenu(entry('Project kickoff'));
    const noteMenuPreview = menuAppearance().map((row) =>
      row.role === 'menuitem' ? { ...row, disabled: 'true' } : row
    );
    await closeRowMenu();
    pageMore.getBoundingClientRect = () => ({
      left: 540, right: 568, top: 16, bottom: 44, width: 28, height: 28,
    });
    pageMore.focus();
    arrow(pageMore, 'Enter');
    nativeClick(pageMore);
    await ui.wait(() => ui.doc.activeElement === openMenu());
    assert.equal(openMenu().getAttribute('aria-label'), 'Page actions');
    assert.ok(pageMore.classList.contains('button--active'));
    assert.equal(pageMore.getAttribute('aria-expanded'), 'true');
    // The top bar has its own list: Rename, Edit, Change icon and Favorite stay with the sidebar and the page itself.
    assert.deepEqual(menuAppearance().filter((row) => row.role === 'menuitem').map((row) => [row.label, row.disabled]), [
      ['Duplicate', 'true'], ['Move to…', 'true'], ['Save as template', 'true'], ['Copy link', 'true'], ['Move to Trash', 'true'],
    ]);
    assert.ok(!noteMenuPreview.some((row) => row.label === 'Rename'), 'the sidebar note menu has Edit, not Rename');
    menuSurface().getBoundingClientRect = () => ({ width: 224, height: 300 });
    ui.dom.window.dispatchEvent(new ui.dom.window.Event('resize'));
    await ui.wait(() => menuSurface().style.left === '344px');
    assert.equal(menuSurface().style.top, '50px');
    menuItem('Duplicate').click();
    assert.ok(openMenu(), 'preview actions do not dispatch or dismiss');
    arrow(openMenu(), 'Escape');
    await ui.wait(() => !openMenu() && ui.doc.activeElement === pageMore);
    assert.equal(pageMore.getAttribute('aria-expanded'), 'false');
    assert.equal(pageMore.classList.contains('button--active'), false);
    nativeClick(pageMore.querySelector('[data-icon=moreVertical] svg'));
    await ui.wait(() => !!openMenu());
    await closeRowMenu();

    const favoriteBrief = entry('Project brief');
    assert.notEqual(favoriteBrief, brief);
    nativeClick(favoriteBrief.querySelector('button[aria-label="More actions"]'));
    await ui.wait(() => !!openMenu());
    assert.ok(menuItem('Remove from favorites'));
    const favoriteMenu = menuAppearance();
    ui.doc.querySelector('body > .overlay .overlay__backdrop').click();
    await ui.wait(() => !openMenu());
    favorites.click();
    await ui.wait(() => favorites.getAttribute('aria-expanded') === 'false');
    nativeClick(briefMenuTrigger);
    await ui.wait(() => !!openMenu());
    assert.ok(menuItem('Remove from favorites'));
    assert.deepEqual(menuAppearance(), favoriteMenu);
    ui.doc.querySelector('body > .overlay .overlay__backdrop').click();
    await ui.wait(() => !openMenu());
    brief.dispatchEvent(new ui.dom.window.MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, clientX: 40, clientY: 80,
    }));
    await ui.wait(() => !!openMenu());
    assert.deepEqual(menuAppearance(), favoriteMenu);
    ui.doc.querySelector('body > .overlay .overlay__backdrop').click();
    await ui.wait(() => !openMenu());
    assert.equal(brief.classList.contains('entry-selected'), false);
    assert.ok(entry('Project kickoff').classList.contains('entry-selected'));

    arrow(design, 'ArrowRight');
    await ui.wait(() => !!entry('Workspace layout sketches'));
    arrow(design, 'ArrowRight');
    assert.equal(ui.doc.activeElement, entry('Workspace layout sketches'));
    arrow(ui.doc.activeElement, 'ArrowLeft');
    assert.equal(ui.doc.activeElement, design);
    arrow(design, 'ArrowLeft');
    await ui.wait(() => !entry('Workspace layout sketches'));
    project.querySelector('button[aria-label="Collapse folder"]').click();
    await ui.wait(() => !entry('Design explorations'));
    project.querySelector('button[aria-label="Expand folder"]').click();
    await ui.wait(() => !!entry('Design explorations'));
    assert.equal(entry('Project retrospective'), undefined);
    entry('2 more').click();
    await ui.wait(() => !!entry('Project retrospective'));
    assert.equal(projectCount.textContent, '12');
    entry('Project retrospective').click();
    await ui.wait(() => entry('Project retrospective').classList.contains('entry-selected'));
    const [notes, dailyNotes, tasks, tags] = tabs;
    notes.focus();
    notes.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'ArrowRight', bubbles: true, cancelable: true,
    }));
    assert.equal(ui.doc.activeElement, dailyNotes);
    assert.equal(notes.getAttribute('aria-selected'), 'true');
    dailyNotes.click();
    await ui.wait(() => dailyNotes.getAttribute('aria-selected') === 'true');
    create.click();
    await ui.wait(() => !!createMenu());
    assert.deepEqual(creationChoices().map((item) => item.querySelector('.menu__item-label').textContent), createLabels);
    assert.equal(dailyNotes.getAttribute('aria-selected'), 'true');
    create.click();
    await ui.wait(() => !createMenu());
    assert.equal(panel.getAttribute('aria-labelledby'), dailyNotes.id);
    assert.ok(panel.querySelector('.view--navigation .calendar'));
    const emptyDailyNote = panel.querySelector('[data-daily-date][aria-current=date]');
    assert.equal(emptyDailyNote.querySelector('.daily-note__title--placeholder')?.textContent, 'Start typing…');
    assert.ok(emptyDailyNote.querySelector('.date-label'));
    const earlier = panel.querySelector('button.daily-notes-earlier-disclosure__action');
    // Upcoming is a titled, collapsible section like Favorites and Folders.
    const upcoming = entry('Upcoming');
    assert.ok(upcoming.closest('.section'), 'Upcoming is its own section');
    const upcomingBadge = upcoming.querySelector('.count-badge--on-sidebar-hover');
    assert.ok(upcomingBadge, 'Upcoming shows the shared hover count badge');
    const currentDate = panel.querySelector('.view--content [data-daily-date]').dataset.dailyDate;
    assert.deepEqual(actionLabels(panel.querySelector('[data-daily-date]')), ['More actions']);
    await openRowMenu(panel.querySelector('[data-daily-date]'));
    assert.deepEqual(previewActions(), [
      'Change icon', 'Save as template', 'Copy link', 'Move to Trash',
    ]);
    await closeRowMenu();
    const currentMonth = currentDate.slice(0, 7);
    const listedDates = () => [...panel.querySelectorAll('.view--content [data-daily-date]')]
      .map((row) => row.dataset.dailyDate);
    assert.equal(earlier.textContent.trim(), 'Show earlier');
    assert.ok(listedDates().every((date) => date.startsWith(currentMonth)));
    earlier.closest('.entry').querySelector('.daily-notes-earlier-disclosure__divider').click();
    assert.equal(earlier.getAttribute('aria-expanded'), 'false');
    earlier.focus();
    earlier.click();
    await ui.wait(() => earlier.getAttribute('aria-expanded') === 'true');
    assert.equal(ui.doc.activeElement, earlier);
    assert.ok(listedDates()[0].slice(0, 7) < currentMonth);
    assert.equal(upcoming.getAttribute('aria-expanded'), 'false');
    upcoming.click();
    await ui.wait(() => upcoming.getAttribute('aria-expanded') === 'true');
    assert.ok(listedDates().at(-1).slice(0, 7) > currentMonth);
    assert.equal(Number(upcomingBadge.textContent), listedDates().filter((date) => date.slice(0, 7) > currentMonth).length, 'the badge counts the upcoming notes');
    upcoming.click();
    await ui.wait(() => upcoming.getAttribute('aria-expanded') === 'false');
    assert.ok(listedDates().every((date) => date.slice(0, 7) <= currentMonth));
    const calendar = panel.querySelector('[role=grid]');
    const weekStart = calendar.querySelector('.calendar-cell').dataset.rovingNavigationItem;
    assert.equal(calendar.querySelectorAll('[role=columnheader]').length, 7);
    assert.equal(calendar.querySelectorAll('[role=gridcell]').length, 7);
    assert.ok(calendar.querySelector('button[aria-current=date]'));
    assert.ok(calendar.querySelector('[aria-current=date] .calendar-cell__dot'));
    panel.querySelector('[aria-label="Next period"]').click();
    await ui.wait(() => calendar.querySelector('.calendar-cell').dataset.rovingNavigationItem !== weekStart);
    assert.equal(calendar.querySelector('[aria-current=date]'), null);
    const today = listedDates().find((date) =>
      panel.querySelector(`[data-daily-date="${date}"][aria-current=date]`)
    );
    panel.querySelector('[aria-label="Today"]').click();
    await ui.wait(() => !!calendar.querySelector('[aria-current=date]'));
    await ui.wait(() => panel.querySelector(`[data-daily-date="${today}"].entry-selected`));
    const days = [...calendar.querySelectorAll('.calendar-cell')];
    days[0].focus();
    days[0].dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {
      key: 'ArrowRight', bubbles: true, cancelable: true,
    }));
    assert.equal(ui.doc.activeElement, days[1]);
    assert.ok(calendar.querySelector('[aria-selected=true] [aria-current=date]'));
    panel.querySelector('[aria-label="Show month"]').click();
    await ui.wait(() => calendar.querySelectorAll('[role=gridcell]').length === 42);
    assert.equal(panel.querySelector('[aria-label="Show week"]').getAttribute('aria-expanded'), 'true');
    const monthLabel = calendar.getAttribute('aria-label');
    panel.querySelector('[aria-label="Next period"]').click();
    await ui.wait(() => calendar.getAttribute('aria-label') !== monthLabel);
    const upcomingDay = [...calendar.querySelectorAll('.calendar-cell:not(.calendar-cell--outside-month)')]
      .find((day) => day.querySelector('.calendar-cell__dot'));
    assert.ok(upcomingDay);
    upcomingDay.click();
    await ui.wait(() => upcoming.getAttribute('aria-expanded') === 'true');
    assert.ok(panel.querySelector(`[data-daily-date="${upcomingDay.dataset.rovingNavigationItem}"].entry-selected`));
    panel.querySelector('[aria-label="Show week"]').click();
    await ui.wait(() => calendar.querySelectorAll('[role=gridcell]').length === 7);
    tasks.click();
    await ui.wait(() => tasks.getAttribute('aria-selected') === 'true');
    assert.equal(panel.getAttribute('aria-labelledby'), tasks.id);
    assert.ok(tasks.querySelector('.tab__indicator'));
    const taskShortcuts = [...panel.querySelectorAll('.sidebar__navigation')];
    assert.deepEqual(taskShortcuts.map((row) => row.querySelector('.entry__content').textContent),
      ['New', 'Task inbox', 'Tasks']);
    const taskCount = taskShortcuts[2].querySelector('.count-badge');
    assert.equal(taskCount.textContent, '18');
    assert.deepEqual(
      [...panel.querySelectorAll('.section-header__title')].map((header) => header.textContent),
      ['Today', 'Overdue', 'Upcoming', 'Unplanned']
    );
    const todayTasks = panel.querySelector('[data-section=today]').closest('.section');
    const overdueTasks = panel.querySelector('[data-section=overdue]').closest('.section');
    const taskRows = todayTasks.querySelectorAll('[data-entry-row-navigation]');
    assert.ok(taskRows[0].querySelector('.sidebar-task-entry__due-date').textContent);
    assert.equal(taskRows[1].querySelector('.sidebar-task-entry__due-date'), null);
    assert.deepEqual(actionLabels(taskRows[0]), ['More actions']);
    await openRowMenu(taskRows[0]);
    assert.deepEqual(previewActions(), ['Edit', 'Show in note', 'Due date', 'Duplicate', 'Delete']);
    assert.ok(menuItem('Due date').querySelector('.entry__meta').textContent);
    await closeRowMenu();
    taskRows[0].focus();
    arrow(taskRows[0], 'ArrowDown');
    assert.equal(ui.doc.activeElement, taskRows[1]);
    const upcomingTasks = entry('Upcoming');
    upcomingTasks.click();
    await ui.wait(() => upcomingTasks.getAttribute('aria-expanded') === 'false');
    assert.equal(upcomingTasks.closest('.section').querySelector('.section__content'), null);
    upcomingTasks.click();
    await ui.wait(() => !!entry('2 more'));
    entry('2 more').click();
    await ui.wait(() => !!entry('Show less'));
    assert.equal(upcomingTasks.closest('.section').querySelectorAll('[role=checkbox]').length, 12);
    for (const checkbox of [...todayTasks.querySelectorAll('[role=checkbox]')]) {
      checkbox.click();
      await ui.wait(() => !checkbox.isConnected);
    }
    assert.ok(todayTasks.textContent.includes('You’re all clear for today'));
    assert.ok(tasks.querySelector('.tab__indicator'));
    for (const checkbox of [...overdueTasks.querySelectorAll('[role=checkbox]')]) {
      checkbox.click();
      await ui.wait(() => !checkbox.isConnected);
    }
    assert.equal(panel.querySelector('[data-section=overdue]'), null);
    assert.equal(tasks.getAttribute('aria-label'), 'Tasks');
    assert.equal(tasks.querySelector('.tab__indicator'), null);
    assert.equal(taskCount.textContent, '14');
    notes.click();
    await ui.wait(() => notes.getAttribute('aria-selected') === 'true');
    assert.equal(panel.getAttribute('aria-labelledby'), notes.id);
    assert.ok(entry('Project retrospective').classList.contains('entry-selected'));
    assert.equal(entry('Favorites').getAttribute('aria-expanded'), 'false');
    tasks.click();
    await ui.wait(() => !!entry('Show less'));
    assert.ok(panel.textContent.includes('You’re all clear for today'));
    tags.click();
    await ui.wait(() => tags.getAttribute('aria-selected') === 'true');
    assert.equal(panel.getAttribute('aria-labelledby'), tags.id);
    assert.deepEqual([...panel.querySelectorAll('.sidebar__navigation')].map((row) => row.textContent), ['New']);
    assert.deepEqual([...panel.querySelectorAll('.section-header__title')].map((row) => row.textContent), ['Pinned', 'Others']);
    const tagRow = (label) => [...panel.querySelectorAll('.tag__title')]
      .find((title) => title.textContent === label)?.closest('.entry');
    const designTag = tagRow('design');
    const designTagCaret = designTag.querySelector('[aria-label="Expand tag"]');
    assert.ok(designTag.querySelector('.emoji-icon'));
    assert.equal(designTag.querySelector('.count-badge').textContent, '1');
    assert.deepEqual(actionLabels(designTag), ['New note', 'More actions']);
    await openRowMenu(designTag);
    assert.deepEqual(previewActions(), ['Rename', 'Change icon', 'Unpin', 'Delete']);
    await closeRowMenu();
    assert.ok(tagRow('reading').querySelector('[data-icon=tag] svg'));
    assert.equal(tagRow('roadmap').querySelector('.count-badge'), null);
    assert.ok(tagRow('roadmap').querySelector('[aria-label="Expand tag"]').disabled);
    const tidy = panel.querySelector('button[aria-label="Tidy unused tags"]');
    assert.ok(tidy.disabled);
    assert.ok(tidy.querySelector('[data-icon=brush] svg'));
    const follows = (before, after) =>
      before.compareDocumentPosition(after) & ui.dom.window.Node.DOCUMENT_POSITION_FOLLOWING;
    assert.ok(follows(tagRow('roadmap'), tidy));
    assert.ok(follows(tagRow('research'), tidy));
    assert.ok(follows(tidy, tagRow('someday')));
    assert.equal(entry('Project kickoff'), undefined);
    designTagCaret.click();
    await ui.wait(() => !!entry('Project kickoff'));
    assert.equal(designTagCaret.getAttribute('aria-expanded'), 'true');
    assert.equal(panel.querySelectorAll('.tag-context-entry__text').length, 2);
    const tagContext = panel.querySelector('.tag-context-entry__text').closest('.entry');
    assert.ok(tagContext.querySelector('[data-icon=squiggleLine] svg'));
    assert.deepEqual(actionLabels(tagContext), ['More actions']);
    tagContext.dispatchEvent(new ui.dom.window.MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, clientX: 40, clientY: 80,
    }));
    await ui.wait(() => !!openMenu());
    assert.deepEqual(previewActions(), ['Show in note']);
    await closeRowMenu();
    await openRowMenu(entry('Project kickoff'));
    assert.deepEqual(menuAppearance(), favoriteMenu);
    menuItem('Remove from favorites').click();
    await ui.wait(() => !openMenu());
    await openRowMenu(entry('Project kickoff'));
    assert.ok(menuItem('Add to favorites'));
    menuItem('Add to favorites').click();
    await ui.wait(() => !openMenu());
    designTag.focus();
    arrow(designTag, 'ArrowRight');
    assert.equal(ui.doc.activeElement, entry('Project kickoff'));
    arrow(ui.doc.activeElement, 'ArrowDown');
    assert.equal(ui.doc.activeElement, tagContext);
    arrow(tagContext, 'ArrowLeft');
    assert.equal(ui.doc.activeElement, designTag);
    arrow(designTag, 'ArrowLeft');
    await ui.wait(() => !entry('Project kickoff'));
    arrow(designTag, 'ArrowRight');
    await ui.wait(() => !!entry('Project kickoff'));
    entry('Project kickoff').click();
    await ui.wait(() => entry('Project kickoff').classList.contains('entry-selected'));
    entry('Others').click();
    await ui.wait(() => !tagRow('research'));
    assert.ok(tagRow('someday'));
    dailyNotes.click();
    await ui.wait(() => dailyNotes.getAttribute('aria-selected') === 'true');
    assert.equal(panel.querySelector('.daily-notes-earlier-disclosure__action').getAttribute('aria-expanded'), 'true');
    tags.click();
    await ui.wait(() => !!tagRow('design'));
    assert.ok(entry('Project kickoff').classList.contains('entry-selected'));
    assert.equal(entry('Others').getAttribute('aria-expanded'), 'false');
    assert.equal(workspace.querySelector('.ProseMirror, .page-bar, .editor-tools'), null);
    systemTheme.matches = true;
    systemTheme.dispatchEvent(new Event('change'));
    assert.equal(ui.doc.documentElement.dataset.theme, 'dark');
    assert.equal(ui.doc.querySelector('.workspace'), workspace);
    assert.equal(ui.doc.querySelector('.sidebar'), sidebar);
    assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
    assert.deepEqual(ui.errors, []);
    ui.dom.window.close();

    // Exercise the existing commands through the test-only controls.
    ui = renderBundledBrowser(config, {
      request,
      systemTheme: appearance(true),
      withControls: true,
    });
    await ui.wait(() => !!ui.button('+ New page'));
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const first = ui.doc.querySelector('.page-link[aria-current=page]')
      .dataset.page;
    await ui.type('Saved from the Notes sidebar');
    await ui.saved();

    ui.button('+ New page').click();
    await ui.wait(() =>
      ui.active()?.textContent === '' &&
      ui.doc.querySelectorAll('.page-link').length === 2
    );
    const firstRow = ui.doc.querySelector('.page-link[data-page="' + first + '"]');
    firstRow.focus();
    assert.equal(ui.doc.activeElement, firstRow);
    firstRow.click();
    await ui.wait(
      () => ui.active()?.textContent === 'Saved from the Notes sidebar'
    );
    assert.equal(firstRow.getAttribute('aria-current'), 'page');
    const read = await service.execute(
      { apiVersion: 1, method: 'page.read', spaceId: store.spaceId, pageId: first },
      { ...principal, peerId: 'automation' }
    );
    assert.equal(
      read.value.content.value.content[1].content[0].text,
      'Saved from the Notes sidebar'
    );

    assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
    assert.deepEqual(ui.errors, []);
    ui.dom.window.close();
    systemTheme = appearance(true);
    let openStarted = false;
    const openEditor = Promise.withResolvers();
    const fonts = Promise.withResolvers();
    ui = renderBundledBrowser(config, {
      systemTheme,
      fontsReady: fonts.promise,
      request: async (address, options) => {
        if (JSON.parse(options.body).method === 'editor.open') {
          openStarted = true;
          await openEditor.promise;
        }
        if (new URL(address).pathname === '/unsplash')
          return Response.json({ ok: true, value: [unsplashPhoto] });
        return request(address, options);
      },
    });
    await ui.wait(() => ui.events.some((event) => event.event === 'loading'));
    const loader = ui.doc.querySelector('[role=progressbar]');
    assert.ok(loader);
    // Hold restoration, then hold first layout after the real editor attaches.
    await ui.wait(() => openStarted);
    assert.equal(ui.active(), null);
    assert.equal(ui.doc.querySelector('[role=progressbar]'), loader);
    openEditor.resolve();
    await ui.wait(() => ui.active()?.textContent === 'Saved from the Notes sidebar');
    const editor = ui.active();
    assert.ok(editor.closest('.workspace').hasAttribute('inert'));
    assert.ok(editor.closest('.page-area > .page'));
    assert.ok(editor.closest('.note-scroll'));
    assert.equal(editor.closest('.page__content').hasAttribute('data-scroll-viewport'), false);
    const liveTitleSection = editor.closest('.page-title-section[data-unified-editor]');
    assert.ok(liveTitleSection);
    assert.equal(liveTitleSection.querySelectorAll('.ProseMirror > h1[data-title]').length, 1);
    assert.equal(liveTitleSection.querySelector('.page-title-section__title'), null);
    assert.ok(editor.closest('.editor-surface.page-column'));
    assert.ok(editor.closest('[data-block-selection-canvas]'));
    const restoredTopBar = editor.closest('.page__content').previousElementSibling;
    assert.ok(restoredTopBar.matches('.page-topbar'));
    // The restored pane has an earlier page behind it, so Back is available and Forward still waits.
    assert.deepEqual(
      [...ui.doc.querySelectorAll('.sidebar__history button')].map((button) => [button.getAttribute('aria-label'), button.disabled]),
      [['Back', false], ['Forward', true]],
    );
    assert.ok(restoredTopBar.querySelector('button[aria-label="More actions"]'));
    const restoredSidebar = ui.doc.querySelector('.sidebar');
    assert.ok(restoredSidebar?.closest('[inert]'));
    assert.equal(ui.doc.querySelector('[role=progressbar]'), loader);
    assert.notEqual(ui.doc.activeElement, editor);
    assert.deepEqual(ui.events.map(({ event }) => event), ['loading']);
    fonts.resolve();
    await ui.wait(() => ui.events.some((event) => event.event === 'ready'));
    assert.equal(ui.doc.documentElement.dataset.theme, 'dark');
    assert.equal(ui.active(), editor);
    assert.equal(ui.doc.querySelector('.sidebar'), restoredSidebar);
    assert.equal(ui.doc.querySelector('[role=progressbar]'), null);
    assert.equal(editor.closest('[inert]'), null);
    assert.equal(editor.closest('[data-tauri-drag-region]'), null);
    const liveTitleActions = ui.doc.querySelector('.page-title-section__controls button');
    liveTitleActions.click();
    await ui.wait(() => !!headerMenu());
    menuChoice(headerMenu(), 'Cover image').click();
    await ui.wait(() => !!coverPicker()?.querySelector('.unsplash-picker__card img'));
    coverPicker().querySelector('.unsplash-picker__card img').dispatchEvent(new ui.dom.window.Event('load'));
    const livePhoto = () => coverPicker()?.querySelector('button[aria-label="Use photo 1 by Test Photographer"]');
    await ui.wait(() => livePhoto() && !livePhoto().disabled);
    let coverProbe;
    const nativeImage = ui.dom.window.Image;
    ui.dom.window.Image = function TestCoverProbe() {
      coverProbe = new nativeImage();
      return coverProbe;
    };
    livePhoto().click();
    await ui.wait(() => !!coverProbe?.src);
    assert.equal(new URL(coverProbe.src).searchParams.get('w'), '1080');
    coverProbe.dispatchEvent(new ui.dom.window.Event('load'));
    await ui.wait(() => ui.doc.querySelector('.page-cover__credit')?.textContent.includes('Test Photographer') && !coverPicker());
    ui.dom.window.Image = nativeImage;
    const covered = await service.execute({
      apiVersion: 1, method: 'page.read', spaceId: store.spaceId, pageId: first,
    }, principal);
    assert.equal(covered.value.cover.src, unsplashPhoto.src);
    assert.equal(ui.active(), editor, 'cover selection should preserve the mounted editor');
    const rightCover = ui.doc.querySelector('.page-cover');
    const rightImage = rightCover.querySelector('.page-cover__image');
    rightImage.dispatchEvent(new ui.dom.window.Event('load'));
    const credit = ui.doc.querySelector('.page-cover__credit');
    assert.ok(credit.querySelector('[data-icon=signature]'));
    assert.equal(credit.querySelector('.cover-attribution__name').title, 'Test Photographer');
    assert.equal(new URL(credit.querySelector('.cover-attribution__name').href).searchParams.get('utm_source'), 'clutter');
    await openCoverMenu();
    menuChoice(coverMenu(), 'Top').click();
    const noteScroll = editor.closest('.note-scroll');
    await ui.wait(() => noteScroll.querySelector('.page-cover') && !coverMenu());
    assert.equal(ui.active(), editor, 'moving a cover should retain its editor');
    const topImage = noteScroll.querySelector('.page-cover__image');
    assert.equal(topImage, rightImage, 'placement retains the actual displayed image');
    assert.equal(noteScroll.querySelector('.page-cover'), rightCover);
    assert.equal(noteScroll.firstElementChild.contains(rightCover), true, 'top cover precedes the title');
    assert.equal(ui.doc.querySelectorAll('.page-cover').length, 1);
    await openCoverMenu();
    await ui.wait(() => menuChoice(coverMenu(), 'Reposition') && menuChoice(coverMenu(), 'Reposition').getAttribute('aria-disabled') !== 'true');
    menuChoice(coverMenu(), 'Reposition').click();
    await ui.wait(() => topImage.closest('[data-repositioning]'));
    const coverPointer = (type, y) => {
      const event = new ui.dom.window.MouseEvent(type, { bubbles: true, button: 0, clientY: y });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      topImage.dispatchEvent(event);
    };
    let coverGeometry = { width: 600, height: 200 };
    Object.defineProperties(topImage, {
      naturalWidth: { value: 1080 },
      naturalHeight: { value: 1440 },
      getBoundingClientRect: { value: () => coverGeometry },
      setPointerCapture: { value: () => {} },
    });
    coverPointer('pointerdown', 100);
    coverPointer('pointermove', 200);
    coverPointer('pointerup', 200);
    await ui.wait(() => topImage.style.objectPosition === '50% 42.5%');
    topImage.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await ui.wait(() => topImage.style.objectPosition === '50% 50%');
    assert.equal(topImage.closest('[data-repositioning]'), null);
    await openCoverMenu();
    menuChoice(coverMenu(), 'Right').click();
    await ui.wait(() => !coverMenu() && rightCover.closest('.page-cover-slot')?.dataset.placement === 'side');
    assert.equal(ui.doc.querySelector('.page-cover__image'), topImage);
    assert.equal(rightCover.closest('.note-scroll'), null);
    const retainedTrigger = rightCover.querySelector('button[aria-label="Cover actions"]');
    await ui.wait(() => ui.doc.activeElement === retainedTrigger);
    // An actual quality upgrade may start due to new geometry; it must not
    // retire the mounted lower tier or restart when its placement changes.
    coverGeometry = { width: 1400, height: 600 };
    ui.dom.window.dispatchEvent(new ui.dom.window.Event('resize'));
    await ui.wait(() => rightCover.querySelector('img[data-pending]'));
    const pendingImage = rightCover.querySelector('img[data-pending]');
    assert.equal(new URL(pendingImage.src).searchParams.get('w'), '1600');
    assert.equal(rightCover.querySelector('img:not([data-pending])'), topImage);
    await openCoverMenu();
    assert.ok(menuChoice(coverMenu(), 'Reposition') && menuChoice(coverMenu(), 'Reposition').getAttribute('aria-disabled') !== 'true');
    menuChoice(coverMenu(), 'Top').click();
    await ui.wait(() => !coverMenu() && noteScroll.contains(rightCover));
    assert.equal(noteScroll.querySelector('.page-cover__image:not([data-pending])'), topImage);
    assert.equal(rightCover.querySelector('img[data-pending]'), pendingImage);
    assert.equal(rightCover.querySelector('button[aria-label="Cover actions"]'), retainedTrigger);
    coverGeometry = { width: 600, height: 200 };
    Object.defineProperties(pendingImage, { naturalWidth: { value: 1600 }, naturalHeight: { value: 2133 } });
    pendingImage.dispatchEvent(new ui.dom.window.Event('load'));
    await ui.wait(() => rightCover.querySelector('img:not([data-pending])') === pendingImage && !topImage.isConnected);
    assert.equal(ui.active(), editor);
    assert.deepEqual((await service.execute({ apiVersion: 1, method: 'page.read', spaceId: store.spaceId, pageId: first }, principal)).value, covered.value, 'placement and crop changes are window-local');
    restoredSidebar.querySelector('[aria-label="Daily Notes"]').click();
    await ui.wait(() => !!restoredSidebar.querySelector('.calendar'));
    const calendarBeforeToggle = restoredSidebar.querySelector('.calendar');
    const restoredToggle = ui.doc.querySelector('button[aria-label="Toggle sidebar"]');
    restoredToggle.click();
    await ui.wait(() => restoredSidebar.parentElement.hasAttribute('inert'));
    assert.equal(ui.active(), editor);
    restoredToggle.click();
    await ui.wait(() => !restoredSidebar.parentElement.hasAttribute('inert'));
    assert.equal(restoredSidebar.querySelector('.calendar'), calendarBeforeToggle);
    assert.equal(ui.active(), editor);
    restoredSidebar.querySelector('.calendar-cell[aria-current=date]').click();
    await ui.wait(() => !!restoredSidebar.querySelector('[data-daily-date].entry-selected'));
    assert.equal(ui.active(), editor);
    restoredSidebar.querySelector('[aria-label="Tasks, due today or overdue"]').click();
    await ui.wait(() => !!restoredSidebar.querySelector('[data-section=today]'));
    const sampleCheckbox = restoredSidebar.querySelector('[role=checkbox]');
    sampleCheckbox.click();
    await ui.wait(() => !sampleCheckbox.isConnected);
    assert.equal(ui.active(), editor);
    assert.equal(editor.textContent, 'Saved from the Notes sidebar');
    restoredSidebar.querySelector('button[aria-label="Tags"]').click();
    await ui.wait(() => !!restoredSidebar.querySelector('.tag__title'));
    restoredSidebar.querySelector('button[aria-label="Expand tag"]:not(:disabled)').click();
    await ui.wait(() => !!restoredSidebar.querySelector('.tag-context-entry__text'));
    assert.equal(ui.active(), editor);
    assert.equal(editor.textContent, 'Saved from the Notes sidebar');
    assert.equal(
      ui.doc.querySelector('.page-bar, .tab-strip, .editor-tools'),
      null
    );
    systemTheme.matches = false;
    systemTheme.dispatchEvent(new Event('change'));
    assert.equal(ui.doc.documentElement.dataset.theme, 'light');
    assert.equal(ui.active(), editor);
    assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
    assert.deepEqual(ui.errors, []);
    ui.dom.window.close();
    ui = renderBundledBrowser({ ...config, titlebarOverlay: false }, { request });
    await ui.wait(() => ui.events.some((event) => event.event === 'ready'));
    assert.equal(ui.doc.querySelector('.native-window-shell, [data-tauri-drag-region]'), null);
    assert.ok(ui.doc.querySelector('.sidebar'));
    assert.equal(ui.active().textContent, 'Saved from the Notes sidebar');
    assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  } finally {
    firstLayout.resolve();
    ui.dom.window.close();
  }
  const styles = readFileSync(join(resources, 'web/style.css'), 'utf8');
  assert.match(styles, /\.startup-frame\s*\{/);
  assert.match(styles, /\.workspace__sidebar-slot\s*>\s*\.sidebar\s*\{/);
  assert.match(styles, /\.native-window-shell \.page-area\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*2;/);
  assert.ok(graph.styleInputs.some((path) => path.endsWith('components/page/Page.css')));
  assert.ok(graph.styleInputs.some((path) => path.endsWith('components/page/PageTopBar.css')));
  assert.ok(graph.styleInputs.some((path) => path.endsWith('components/page/PageBreadcrumb.css')));
  assert.ok(graph.styleInputs.some((path) => path.endsWith('components/page/PageTitleSection.css')));
  assert.ok(graph.styleInputs.some((path) => path.endsWith('features/page/PageCover.css')));
  assert.ok(graph.styleInputs.some((path) => path.endsWith('features/page/PageCoverPicker.css')));
  assert.match(styles, /\.page-cover-picker__source\s*\{[^}]*appearance:\s*none;[^}]*padding:\s*0;[^}]*border:\s*0;/);
  assert.match(styles, /\.input__field--shake\s*\{[^}]*animation:\s*input-rejection-shake\s+240ms/);
  assert.ok(graph.styleInputs.some((path) => path.endsWith('components/icon-picker/IconPicker.css')));
  assert.ok(graph.styleInputs.some((path) => path.endsWith('components/input/Input.css')));
  assert.match(styles, /\.icon-picker\s*\{[^}]*inline-size:\s*fit-content;/);
  assert.match(styles, /\.icon-picker__card\s*\{[^}]*--icon-picker-radius:\s*var\(--radius-xl\);[^}]*padding-block-end:\s*var\(--space-12\);[^}]*border-radius:\s*var\(--icon-picker-radius\);/);
  const iconPickerTabsStyles = styles.match(/\.icon-picker__tabs\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(iconPickerTabsStyles, /--icon-picker-tab-inset:\s*var\(--space-6\);/);
  assert.match(iconPickerTabsStyles, /(?:^|;)\s*padding:\s*var\(--icon-picker-tab-inset\);/);
  assert.match(styles, /\.icon-picker__tabs \.tab,\s*\.icon-picker__tabs\s*>\s*\.button\s*\{[^}]*border-radius:\s*calc\(var\(--icon-picker-radius\)\s*-\s*var\(--icon-picker-tab-inset\)\);/);
  assert.match(styles, /\.tabs--small \.tab\s*\{[^}]*height:\s*var\(--height-sm\);[^}]*font-size:\s*var\(--text-ui-caption\);/);
  assert.match(styles, /\.icon-picker__panels\s*\{\s*display:\s*grid;/);
  assert.match(styles, /\.icon-picker__image\s*\{[^}]*gap:\s*var\(--space-12\);/);
  assert.match(styles, /\.icon-picker__hint,\s*\.icon-picker__image-error\s*\{[^}]*text-align:\s*center;/);
  assert.ok(graph.styleInputs.some((path) => path.endsWith('components/emoji-tray/EmojiTray.css')));
  assert.ok(graph.styleInputs.some((path) => path.endsWith('components/page/PageBanner.css')));
  assert.ok(graph.styleInputs.some((path) => path.endsWith('features/page/PageHeaderControls.css')));
  assert.match(styles, /\.page-title-section\s*\{[^}]*gap:\s*var\(--space-12\);/);
  assert.match(styles, /\.page-column,[^}]*width:\s*var\(--content-width\);[^}]*max-width:\s*var\(--page-width-max\);/);
  assert.match(styles, /\.page-title-section__title\s*\{[^}]*font-size:\s*var\(--text-page-title\);/);
  // The title actions slot sits right of the title in the same row, one title line tall, content centered on it.
  assert.match(styles, /\.page-title-section__row\s*\{[^}]*justify-content:\s*space-between;/);
  assert.match(styles, /\.page-title-section__actions\s*\{[^}]*align-items:\s*center;[^}]*flex-shrink:\s*0;[^}]*min-height:\s*var\(--lh-page-title\);/);
  assert.match(styles, /\.editor-surface > \.ProseMirror > h1\[data-title\]\s*\{[^}]*font-size:\s*var\(--text-page-title\);[^}]*font-weight:\s*var\(--fw-bold\);[^}]*margin:\s*0 0 var\(--space-32\);/);
  assert.match(styles, /\.page-banner--inset\s*\{[^}]*margin-bottom:[^;]*--page-content-gap/);
  assert.doesNotMatch(styles, /\.page-cover-title-actions|padding:\s*10px 36px 0/);
  const headerMenuButtonStyles = styles.match(/\.page-title-section__controls > \.page-header-controls__menu\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(headerMenuButtonStyles, /appearance:\s*none;/);
  assert.match(headerMenuButtonStyles, /display:\s*inline-flex;/);
  assert.match(headerMenuButtonStyles, /block-size:\s*var\(--space-16\);/);
  assert.match(headerMenuButtonStyles, /inline-size:\s*var\(--height-sm\);/);
  // The hover area runs from the top bar through the description: pseudo-elements fill the gaps.
  assert.match(styles, /\.page-title-section\[data-unified-editor\] > \.page-title-section__controls::after\s*\{[^}]*top:\s*100%;[^}]*height:\s*var\(--space-12\)/);
  assert.match(styles, /h1\[data-title\]:has\(\+ \.page-description-slot\)::after\s*\{[^}]*top:\s*100%;[^}]*height:\s*var\(--space-4\)/);
  assert.match(styles, /\.sidebar__controls\s*\{/);
  assert.ok(graph.styleInputs.some((path) => path.endsWith('features/sidebar/SidebarResizeHandle.css')));
  const collapsedHandle = styles.match(/\[data-sidebar-collapsed=true\] > \.sidebar-resize-handle\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(collapsedHandle, /inset-inline-start:\s*0;/);
  assert.match(collapsedHandle, /inline-size:\s*var\(--space-20\);/);
  const collapsedBar = styles.match(/\[data-sidebar-collapsed=true\] > \.sidebar-resize-handle \.sidebar-resize-handle__bar\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(collapsedBar, /inset-inline-start:\s*auto;/);
  // The collapsed bar uses the approved shared 6px edge inset.
  assert.match(collapsedBar, /inset-inline-end:\s*var\(--space-6\);/);
  assert.match(styles, /\[data-sidebar-sliding\] > \.sidebar-resize-handle\s*\{\s*visibility:\s*hidden;/);
  assert.match(styles, /\.app-icon\s*\{/);
  assert.match(styles, /\.count-badge--small\s*\{/);
  assert.match(styles, /\.checkbox\s*\{/);
  assert.match(styles, /\.sidebar-task-entry__due-date\s*\{/);
  // Overlay carets replace the icon for hover/keyboard, but beside carets remain visible.
  assert.match(styles, /\.entry:is\(:hover,\s*:focus-visible,\s*:has\(:focus-visible\)\)\s+\.tree-entry-leading--has-caret:not\(\.tree-entry-leading--beside\)\s+\.tree-entry-leading__caret,/);
  assert.match(styles, /\.entry:where\(\[data-entry-row-navigation\]\):focus\s+\.tree-entry-leading--has-caret:not\(\.tree-entry-leading--beside\)\s+\.tree-entry-leading__caret\s*\{[^}]*opacity:\s*1;[^}]*pointer-events:\s*auto;/);
  assert.match(styles, /\.tags-tidy-divider__line\s*\{/);
  assert.match(styles, /\.overlay__backdrop\s*\{/);
  assert.match(styles, /\.menu__item-label\s*\{/);
  assert.match(styles, /--overlay-collision-padding/);
  assert.match(styles, /\.sidebar:has\(:focus-visible\) \.count-badge--on-sidebar-hover/);
  assert.match(styles, /\.calendar-week-row\s*\{/);
  assert.match(styles, /\.calendar-cell--today\s*\{/);
  assert.match(styles, /\.daily-note__title--placeholder\s*\{\s*color:\s*var\(--foreground-tertiary\)/);
  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
});

test('bundled startup error replaces the loader and leaves the close guard available', async () => {
  const layout = Promise.withResolvers();
  const ui = renderBundledBrowser({
    url: 'http://127.0.0.1:12345', spaceId: 'test-space',
    token: 'test-ui', windowId: 'failed-shell-window',
    titlebarOverlay: true,
  }, { request: () => layout.promise });
  try {
    await ui.wait(() => ui.events[0]?.event === 'loading');
    const closing = ui.dom.window.clutterWindow.prepareClose();
    layout.resolve(Response.json({}, { status: 503 }));
    await ui.wait(() => ui.events.some((event) => event.event === 'error'));
    assert.equal(
      ui.doc.querySelector('[role=alert]').textContent,
      'Could not connect. Your Space was not replaced.'
    );
    assert.equal(
      ui.doc.querySelector('[role=progressbar], .empty-state, .sidebar'),
      null
    );
    assert.deepEqual(ui.events.map(({ event }) => event), ['loading', 'error']);
    assert.ok(ui.doc.querySelector('[data-tauri-drag-region]'));
    assert.equal((await closing).safe, true);
    assert.deepEqual(ui.errors, []);
  } finally {
    ui.dom.window.close();
  }
});

async function browserWindow(
  dir,
  windowId = 'window54',
  {
    allowDuplicateNoteInTab = false,
    initialPageId = null,
    onOpenWindow = null,
  } = {}
) {
  const m = readSession(dir, resources),
    start = await run(dir);
  assert.equal(start.code, 0, start.err);
  const url = `http://127.0.0.1:${m.port}`;
  const { dom, doc, wait, button, active, type, saved, events, errors } =
    renderBundledBrowser({
      url, spaceId: m.spaceId, token: m.tokens.ui, windowId,
      allowDuplicateNoteInTab, initialPageId,
    }, { onOpenWindow, withControls: true });
  const panes = () => [
    ...doc.querySelectorAll('.tab-panel:not([hidden]) [data-pane]'),
  ];
  const tabs = () => [...doc.querySelectorAll('[role=tab]')];
  await wait(() => events.some((e) => e.event === 'ready'));
  await wait(() => button('+ New page') && !button('+ New page').disabled);
  const api = async (command) => {
    const r = await fetch(url + '/api', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + m.tokens.ui,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ apiVersion: 1, spaceId: m.spaceId, ...command }),
    });
    return r.json();
  };
  const menu = async (pageId, action) => {
    const row = doc
      .querySelector('.page-link[data-page="' + pageId + '"]')
      .closest('.page-row');
    row.querySelector('.note-menu-trigger').click();
    await wait(() => !!row.querySelector('[role=menuitem]'));
    [...row.querySelectorAll('[role=menuitem]')]
      .find((b) => b.textContent === action)
      .click();
  };
  const close = async () => {
    const r = await dom.window.clutterWindow.prepareClose();
    await new Promise((ok) => setTimeout(ok, 40));
    return r;
  };
  const dispose = async () => {
    try {
      await control(dir, {
        failSaves: false,
        failProtection: false,
        failViewState: false,
      });
      await close();
    } finally {
      dom.window.close();
    }
    assert.deepEqual(errors, []);
  };
  return {
    doc,
    dom,
    wait,
    button,
    active,
    panes,
    tabs,
    api,
    menu,
    type,
    saved,
    close,
    dispose,
    m,
    instanceId: JSON.parse(start.out).instanceId,
  };
}
test('React navigation stays in the current tab, owns split layouts per tab, and keeps same-note views consistent', async () => {
  const dir = await session();
  let ui = await browserWindow(dir, 'window54', {
    allowDuplicateNoteInTab: true,
  });
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const first = ui.panes()[0].dataset.page;
    await ui.type('FIRST PAGE');
    await ui.saved();
    ui.button('+ New page').click();
    await ui.wait(
      () =>
        ui.doc.querySelectorAll('.page-link').length === 2 &&
        ui.active()?.textContent === ''
    );
    const second = ui.panes()[0].dataset.page;
    await ui.type('SECOND PAGE');
    await ui.saved();
    assert.equal(ui.tabs().length, 1);
    ui.doc.querySelector('[aria-label=Back]').click();
    await ui.wait(() => ui.active()?.textContent === 'FIRST PAGE');
    ui.doc.querySelector('[aria-label=Forward]').click();
    await ui.wait(() => ui.active()?.textContent === 'SECOND PAGE');
    const previousEditor = ui.active();
    const originalFetch = ui.dom.window.fetch;
    let releaseNavigation,
      held = false;
    ui.dom.window.fetch = async (address, options = {}) => {
      if (
        !held &&
        String(address).endsWith('/view-state') &&
        JSON.parse(options.body).action === 'write'
      ) {
        held = true;
        await new Promise((ok) => (releaseNavigation = ok));
      }
      return originalFetch(address, options);
    };
    await ui.menu(first, 'Open in split view');
    await ui.wait(() => held);
    try {
      assert.equal(
        ui.active(),
        previousEditor,
        'current editor must remain mounted while navigation is prepared'
      );
      assert.equal(previousEditor.isConnected, true);
      assert.equal(previousEditor.getAttribute('contenteditable'), 'true');
      assert.equal(ui.button('+ New page').textContent, '+ New page');
      for (const control of ui.doc.querySelectorAll(
        '.sidebar button, [role=tab], .editor-tools button'
      ))
        assert.equal(control.disabled, false);
      assert.equal(
        ui.doc.querySelector('.page-bar button:last-child').disabled,
        false
      );
      assert(!ui.doc.body.textContent.includes('Preparing view'));
    } finally {
      releaseNavigation();
      ui.dom.window.fetch = originalFetch;
    }

    await ui.wait(
      () => ui.panes().length === 2 && ui.active()?.textContent === 'FIRST PAGE'
    );
    assert.deepEqual(
      ui.panes().map((p) => p.querySelector('.ProseMirror')?.textContent),
      ['SECOND PAGE', 'FIRST PAGE']
    );
    assert.equal(ui.tabs().length, 1);
    const untouchedPane = ui.panes()[0].querySelector('.ProseMirror');
    ui.doc.querySelector('.page-link[data-page="' + second + '"]').click();
    await ui.wait(() => ui.active()?.textContent === 'SECOND PAGE');
    assert.equal(
      ui.panes()[0].querySelector('.ProseMirror'),
      untouchedPane,
      'unaffected split editor must not remount'
    );
    ui.doc.querySelector('[aria-label=Back]').click();
    await ui.wait(() => ui.active()?.textContent === 'FIRST PAGE');
    assert.equal(ui.panes()[0].querySelector('.ProseMirror'), untouchedPane);
    await ui.menu(second, 'Open in new tab');
    await ui.wait(
      () =>
        ui.tabs().length === 2 &&
        ui.panes().length === 1 &&
        ui.active()?.textContent === 'SECOND PAGE'
    );
    // Normal click must not switch to another existing tab or create a tab.
    ui.doc.querySelector('.page-link[data-page="' + first + '"]').click();
    await ui.wait(() => ui.active()?.textContent === 'FIRST PAGE');
    assert.equal(ui.tabs()[1].getAttribute('aria-selected'), 'true');
    assert.equal(ui.tabs().length, 2);
    ui.tabs()[0].click();
    await ui.wait(
      () => ui.panes().length === 2 && ui.active()?.textContent === 'FIRST PAGE'
    );
    await ui.menu(second, 'Open in split view');
    await ui.wait(
      () =>
        ui.panes().length === 3 && ui.active()?.textContent === 'SECOND PAGE'
    );
    await ui.type('SECOND PAGE SHARED');
    await ui.saved();
    await ui.wait(
      () =>
        ui.panes()[0].querySelector('.ProseMirror')?.textContent ===
        'SECOND PAGE SHARED'
    );
    // A dirty context on a hidden tab must still refuse unsafe close.
    await control(dir, { failSaves: true, failProtection: true });
    await ui.type('SECOND PAGE SHARED PENDING');
    ui.tabs()[1].click();
    await ui.wait(
      () => ui.panes().length === 1 && ui.active()?.textContent === 'FIRST PAGE'
    );
    assert.equal((await ui.close()).safe, false);
    await ui.wait(
      () => ui.active()?.getAttribute('contenteditable') === 'true'
    );
    await control(dir, { failSaves: false, failProtection: false });
    const instance = ui.instanceId;
    assert.equal((await ui.close()).safe, true);
    const list = await ui.api({ method: 'page.list' });
    assert.equal(list.value.pages.length, 2);
    const bodies = [];
    for (const page of list.value.pages)
      bodies.push(
        (await ui.api({ method: 'page.read', pageId: page.pageId })).value
          .content.value.content[1].content[0].text
      );
    assert.deepEqual(
      bodies.sort(),
      ['FIRST PAGE', 'SECOND PAGE SHARED PENDING'].sort()
    );
    await ui.dispose();
    ui = null;
    // Reopening the same window restores tab-owned layouts and view identities.
    ui = await browserWindow(dir, 'window54', {
      allowDuplicateNoteInTab: true,
    });
    assert.equal(ui.instanceId, instance);
    await ui.wait(
      () => ui.tabs().length === 2 && ui.active()?.textContent === 'FIRST PAGE'
    );
    assert.equal(ui.tabs()[1].getAttribute('aria-selected'), 'true');
    ui.tabs()[0].click();
    await ui.wait(
      () =>
        ui.panes().length === 3 &&
        ui.active()?.textContent === 'SECOND PAGE SHARED PENDING'
    );
    assert.equal(ui.doc.querySelector('[aria-label=Back]').disabled, true);
  } finally {
    if (ui) await ui.dispose();
  }
});
test('protected edits remain recoverable in their original hidden tab after close and owner restart', async () => {
  const dir = await session();
  let ui = await browserWindow(dir, 'recover-window');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const page = ui.panes()[0].dataset.page;
    await ui.type('ACCEPTED');
    await ui.saved();
    await ui.menu(page, 'Open in new tab');
    await ui.wait(
      () => ui.tabs().length === 2 && ui.active()?.textContent === 'ACCEPTED'
    );
    const protectedPane = ui.panes()[0].dataset.pane;
    await control(dir, { failSaves: true });
    await ui.type('ACCEPTED PROTECTED');
    ui.tabs()[0].click();
    await ui.wait(() => ui.active()?.textContent === 'ACCEPTED');
    assert.equal((await ui.close()).safe, true);
    ui.dom.window.close();
    ui = null;
    await control(dir, 'stop');
    // The process-restart helper must reuse this same session, not a fresh Space.
    const metadata = readSession(dir, resources);
    for (let n = 0; n < 100; n++) {
      try {
        await fetch(`http://127.0.0.1:${metadata.port}/status`, {
          signal: AbortSignal.timeout(100),
        });
      } catch {
        break;
      }
      await new Promise((ok) => setTimeout(ok, 20));
    }
    ui = await browserWindow(dir, 'recover-window');
    await ui.wait(
      () => ui.tabs().length === 2 && ui.active()?.textContent === 'ACCEPTED'
    );
    ui.tabs()[1].click();
    await ui.wait(
      () =>
        ui.active()?.textContent === 'ACCEPTED' &&
        ui.active()?.closest('[data-pane]').dataset.pane === protectedPane
    );
    ui.button('Recover protected work').click();
    await ui.wait(() => ui.active()?.textContent === 'ACCEPTED PROTECTED');
    await ui.saved();
    assert.equal(
      (await ui.api({ method: 'page.read', pageId: page })).value.content.value
        .content[1].content[0].text,
      'ACCEPTED PROTECTED'
    );
  } finally {
    if (ui) await ui.dispose();
  }
});
test('window-state endpoint is UI-only and navigation write failure refuses close without replacing state', async () => {
  const dir = await session();
  let ui = await browserWindow(dir);
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const page = ui.panes()[0].dataset.page;
    await ui.type('BODY ONLY IN CORE');
    await ui.saved();
    const url = `http://127.0.0.1:${ui.m.port}/view-state`;
    const request = { action: 'read', windowId: 'window54' };
    const send = async (token, body) =>
      fetch(url, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    const record = await (await send(ui.m.tokens.ui, request)).json();
    assert(record.ok);
    assert(!record.value.value.includes('BODY ONLY IN CORE'));
    assert(record.value.value.includes(page));
    assert.equal((await send(ui.m.tokens.admin, request)).status, 403);
    assert.equal((await send(ui.m.tokens.automation, request)).status, 400);
    await control(dir, { failViewState: true });
    assert.equal((await ui.close()).safe, false);
    await ui.wait(
      () => ui.active()?.getAttribute('contenteditable') === 'true'
    );
    assert.equal(
      (await (await send(ui.m.tokens.ui, request)).json()).value.value,
      record.value.value
    );
    await control(dir, { failViewState: false });
    ui.button('Retry navigation').click();
    await ui.wait(
      () =>
        ui.active()?.textContent === 'BODY ONLY IN CORE' &&
        !ui.doc
          .querySelector('[role=status]')
          .textContent.includes('Retry navigation')
    );
    await control(dir, { failViewState: true });
    await ui.menu(page, 'Open in new tab');
    await ui.wait(() => !!ui.button('Retry navigation'));
    assert.equal(
      ui.tabs().length,
      1,
      'an unregistered destination must not be published'
    );
    assert.equal(ui.active()?.textContent, 'BODY ONLY IN CORE');
    assert.equal((await ui.close()).safe, false);
    await control(dir, { failViewState: false });
    ui.button('Retry navigation').click();
    await ui.wait(
      () =>
        ui.tabs().length === 2 &&
        ui.tabs()[1].getAttribute('aria-selected') === 'true' &&
        ui.active()?.textContent === 'BODY ONLY IN CORE'
    );
    assert.equal((await ui.close()).safe, true);
  } finally {
    if (ui) await ui.dispose();
  }
});
test('runtime/bootstrap pins fail closed and no secret is placed in the navigation address', () => {
  assert.doesNotThrow(() => checkBrowserGraph(['packages/ui/src/components/drag-ghost/DragGhost.tsx']));
  assert.throws(() => checkBrowserGraph(['packages/desktop-runtime/src/host/session.mjs']), /INVALID_BROWSER_GRAPH/);
  assert.throws(() => checkBrowserGraph(['host/session.mjs']), /INVALID_BROWSER_GRAPH/);
  assert.equal(lock.version, 'v24.24.0');
  assert.equal(lock.source, `https://nodejs.org/download/release/${lock.version}/SHASUMS256.txt`);
  for (const [arch, archive] of Object.entries(lock.archives)) {
    assert.equal(archive.file, `node-${lock.version}-darwin-${arch}.tar.gz`);
    assert.match(archive.sha256, /^[a-f0-9]{64}$/);
  }
  assert.throws(() => verifyArchive(Buffer.from('bad'), 'arm64'), /CHECKSUM/);
  assert.throws(() =>
    bootstrap({ url: 'https://example.invalid/', bootNonce: 'x', token: 't' })
  );
  const script = bootstrap({
    url: 'http://127.0.0.1:12345/',
    bootNonce: 'n',
    token: 'private',
    spaceId: 's',
    windowId: 'w',
  });
  assert.match(script, /location.origin/);
  assert.doesNotMatch(script, /clutter-structured53:\/\/event[^']*private/);
});

test('native ATS preparation replaces existing broad exceptions and fails closed on probe errors', () => {
  for (const exists of [true, false]) {
    const calls = [];
    setLoopbackPolicy('/generated/Test.app/Contents/Info.plist', (_, args) => {
      calls.push(args[1]);
      return calls.length === 1
        ? { status: exists ? 0 : 1, stderr: exists ? '' : 'Does Not Exist' }
        : { status: 0 };
    });
    assert.equal(calls.includes('Delete :NSAppTransportSecurity'), exists);
    assert.equal(
      calls.at(-1),
      'Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true'
    );
  }
  assert.throws(
    () =>
      setLoopbackPolicy('/generated/Test.app/Contents/Info.plist', () => ({
        status: 1,
        stderr: 'Permission denied',
      })),
    /ATS_PROBE_FAILED/
  );
  assert.throws(
    () => setLoopbackPolicy('/not-a-generated-plist', () => ({ status: 0 })),
    /GENERATED_APP_PLIST_REQUIRED/
  );
});

test('creation and split preparation preserve shell controls, existing editability and focus; actual PM surfaces stage before reveal', async () => {
  const dir = await session();
  const ui = await browserWindow(dir, 'stable-window');
  let release = () => {},
    restore;
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const first = ui.panes()[0].dataset.page;
    await ui.type('KEEP EDITABLE');
    await ui.saved();
    const shell = ui.doc.querySelector('.workspace'),
      sidebar = ui.doc.querySelector('.sidebar'),
      panel = ui.doc.querySelector('.tab-panel');
    const original = ui.active(),
      initialFocus = ui.doc.activeElement;
    const mutations = [],
      staged = [];
    const observer = new ui.dom.window.MutationObserver((records) => {
      for (const record of records) {
        if (
          record.type === 'attributes' &&
          record.attributeName === 'disabled' &&
          record.target.closest('.workspace') &&
          !record.target.matches('[aria-label=Back], [aria-label=Forward]')
        )
          mutations.push(record);
        for (const node of record.addedNodes)
          if (node.nodeType === 1 && node.matches('.ProseMirror'))
            staged.push({ node, staged: !!node.closest('.surface-staging') });
      }
    });
    observer.observe(ui.doc.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['disabled'],
    });
    restore = ui.dom.window.fetch;
    let held = false;
    ui.dom.window.fetch = async (address, options = {}) => {
      if (
        !held &&
        String(address).endsWith('/api') &&
        JSON.parse(options.body).method === 'page.create'
      ) {
        held = true;
        await new Promise((ok) => (release = ok));
      }
      return restore(address, options);
    };
    ui.button('+ New page').click();
    await ui.wait(() => held);
    assert.equal(ui.active(), original);
    assert.equal(original.getAttribute('contenteditable'), 'true');
    assert.equal(ui.doc.activeElement, initialFocus);
    assert.equal(ui.button('+ New page').textContent, '+ New page');
    for (const b of ui.doc.querySelectorAll(
      '.sidebar button, [role=tab], .editor-tools button'
    ))
      assert.equal(b.disabled, false);
    assert.equal(mutations.length, 0);
    // Duplicate activation joins the same request instead of creating another page.
    ui.button('+ New page').click();
    release();
    await ui.wait(
      () =>
        ui.doc.querySelectorAll('.page-link').length === 2 &&
        ui.active() !== original
    );
    ui.dom.window.fetch = restore;
    const second = ui.panes()[0].dataset.page;
    assert(staged.some((e) => e.node === ui.active() && e.staged));
    assert.equal(ui.doc.querySelector('.workspace'), shell);
    assert.equal(ui.doc.querySelector('.sidebar'), sidebar);
    assert.equal(ui.doc.querySelector('.tab-panel'), panel);
    const paneHost = ui.panes()[0];
    ui.doc.querySelector('.page-link[data-page="' + first + '"]').click();
    await ui.wait(() => ui.active() === original);
    assert.equal(
      ui.panes()[0],
      paneHost,
      'pane host outlives its page binding'
    );
    ui.doc.querySelector('.page-link[data-page="' + second + '"]').click();
    await ui.wait(() => ui.panes()[0].dataset.page === second && !!ui.active());
    const secondView = ui.active();
    held = false;
    ui.dom.window.fetch = async (address, options = {}) => {
      if (
        !held &&
        String(address).endsWith('/api') &&
        JSON.parse(options.body).method === 'editor.open'
      ) {
        held = true;
        await new Promise((ok) => (release = ok));
      }
      return restore(address, options);
    };
    await ui.menu(first, 'Open in split view');
    await ui.wait(() => held);
    assert.equal(
      ui.panes().length,
      1,
      'no empty split exposed during editor preparation'
    );
    assert.equal(ui.active(), secondView);
    assert.equal(secondView.getAttribute('contenteditable'), 'true');
    // Continue working in the source pane: completion must not steal active pane/focus.
    ui.panes()[0].dispatchEvent(
      new ui.dom.window.Event('pointerdown', { bubbles: true })
    );
    await ui.type('CONTINUED WHILE PREPARING', secondView);
    const focus = ui.doc.activeElement;
    release();
    await ui.wait(() => ui.panes().length === 2);
    assert.equal(ui.active(), secondView);
    assert.equal(ui.doc.activeElement, focus);
    assert.equal(
      ui.panes()[1].querySelector('.ProseMirror').textContent,
      'KEEP EDITABLE'
    );
    assert(
      staged.some(
        (e) =>
          e.node === ui.panes()[1].querySelector('.ProseMirror') && e.staged
      )
    );
    assert.equal(ui.panes()[0], paneHost);
    assert.equal(ui.doc.querySelector('.workspace'), shell);
    assert.equal(
      mutations.length,
      0,
      'normal lifecycle must not toggle unrelated disabled attributes'
    );
    observer.disconnect();
    ui.dom.window.fetch = restore;
    await ui.saved();
  } finally {
    release();
    if (restore) ui.dom.window.fetch = restore;
    await ui.dispose();
  }
});

test('default menu blocks only already-displayed split notes; new tabs/windows share Core with independent views and close guards', async () => {
  const dir = await session();
  let child = null,
    requests = [];
  const ui = await browserWindow(dir, 'parent-window', {
    onOpenWindow: async (request) => {
      requests.push(request);
      child = await browserWindow(dir, 'child-window', {
        initialPageId: request.pageId,
      });
      return { windowId: 'child-window' };
    },
  });
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const page = ui.panes()[0].dataset.page;
    await ui.type('SHARED PAGE');
    await ui.saved();
    const row = ui.doc.querySelector('.page-row');
    row.querySelector('.note-menu-trigger').click();
    await ui.wait(() => !!row.querySelector('[role=menu]'));
    const split = [...row.querySelectorAll('[role=menuitem]')].find(
      (b) => b.textContent === 'Open in split view'
    );
    assert.equal(split.disabled, true);
    split.click();
    assert.equal(ui.panes().length, 1);
    [...row.querySelectorAll('[role=menuitem]')]
      .find((b) => b.textContent === 'Open in new window')
      .click();
    await ui.wait(() => child?.active()?.textContent === 'SHARED PAGE');
    assert.equal(requests.length, 1);
    assert.equal(
      child.instanceId,
      ui.instanceId,
      'both UIs use one running owner'
    );
    assert.notEqual(child.active(), ui.active());
    assert.equal(ui.tabs().length, 1, 'new window does not add a source tab');
    await child.type('SHARED PAGE FROM CHILD');
    await child.saved();
    await ui.wait(() => ui.active()?.textContent === 'SHARED PAGE FROM CHILD');
    await control(dir, { failSaves: true, failProtection: true });
    await child.type('CHILD PENDING');
    assert.equal((await child.close()).safe, false);
    assert.equal(ui.active().getAttribute('contenteditable'), 'true');
    await control(dir, { failSaves: false, failProtection: false });
    await child.saved();
    assert.equal((await child.close()).safe, true);
    await ui.menu(page, 'Open in new tab');
    await ui.wait(() => ui.tabs().length === 2);
    assert.equal(ui.panes().length, 1);
  } finally {
    if (child) await child.dispose();
    await ui.dispose();
  }
});

test('3A real UI title starts empty, updates tab/sidebar without replacing the editor, and persists with body', async () => {
  const dir = await session();
  const ui = await browserWindow(dir, 'title60');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const editor = ui.active(),
      pageId = ui.panes()[0].dataset.page;
    const title = editor.querySelector('[data-title]');
    assert.equal(title.textContent, '');
    assert.equal(title.getAttribute('data-placeholder'), 'New note');
    const selection = ui.dom.window.getSelection();
    assert(
      title.contains(selection.anchorNode) || selection.anchorNode === title,
      'new note focuses title'
    );
    title.textContent = 'Working title';
    selection.selectAllChildren(title);
    selection.collapseToEnd();
    await ui.wait(
      () =>
        ui.doc.querySelector('.page-link span:last-child').textContent ===
        'Working title'
    );
    assert(ui.tabs()[0].textContent.includes('Working title'));
    assert.equal(ui.active(), editor);
    assert.equal(editor.querySelector('[data-title]'), title);
    await ui.type('Body belongs to same document', editor);
    await ui.saved();
    const read = await ui.api({ method: 'page.read', pageId });
    assert(read.ok);
    assert.equal(read.value.title, 'Working title');
    assert.equal(
      read.value.content.value.content[1].content[0].text,
      'Body belongs to same document'
    );
    assert.equal(ui.active(), editor);
    ui.button('+ New page').click();
    await ui.wait(() => ui.panes()[0].dataset.page !== pageId);
    ui.doc.querySelector('.page-link[data-page="' + pageId + '"]').click();
    await ui.wait(() => ui.panes()[0].dataset.page === pageId);
    assert.equal(ui.active(), editor);
    assert.equal(
      editor.querySelector('[data-title]').textContent,
      'Working title'
    );
  } finally {
    await ui.dispose();
  }
});

test('61 production React slash menu inserts a heading without remount or focus loss, then persists it', async () => {
  const dir = await session(),
    ui = await browserWindow(dir, 'slash61');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const editor = ui.active(),
      pageId = ui.panes()[0].dataset.page,
      p = editor.querySelector('p > .editor-block__content > .editor-block__text');
    editor.focus();
    p.textContent = 'before/h2after';
    ui.dom.window
      .getSelection()
      .setBaseAndExtent(p.firstChild, 9, p.firstChild, 9);
    await ui.wait(() => !!ui.doc.querySelector('[role=listbox]'));
    const menu = ui.doc.querySelector('[role=listbox]');
    assert.deepEqual(
      [...menu.querySelectorAll('[role=option]')].map((n) => n.textContent),
      ['Heading 2']
    );
    const option = menu.querySelector('button');
    option.dispatchEvent(
      new ui.dom.window.MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      })
    );
    option.click();
    await ui.wait(() => !!editor.querySelector('h2'));
    assert.equal(ui.active(), editor);
    assert.equal(ui.doc.activeElement, editor);
    assert.equal(editor.querySelector('h2').textContent, 'beforeafter');
    assert.deepEqual(
      [...editor.querySelectorAll('p')].map((n) => n.textContent),
      []
    );
    assert(
      editor
        .querySelector('h2')
        .contains(ui.dom.window.getSelection().anchorNode)
    );
    await ui.saved();
    const value = (await ui.api({ method: 'page.read', pageId })).value;
    assert.equal(value.content.value.content[1].type, 'heading');
    assert.equal(value.content.value.content[1].attrs.level, 2);
    assert.equal(ui.active(), editor);
  } finally {
    await ui.dispose();
  }
});

test('67 production separator selection, continuation, deletion and accepted persistence keep one editor', async () => {
  const dir = await session(),
    ui = await browserWindow(dir, 'separator67');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const editor = ui.active(),
      pageId = ui.panes()[0].dataset.page;
    await ui.type('prefix/separator', editor);
    await ui.wait(
      () => ui.doc.querySelector('[role=option]')?.textContent === 'Separator'
    );
    ui.doc.querySelector('[role=option]').click();
    await ui.wait(() => !!editor.querySelector('hr.ProseMirror-selectednode'));
    assert.equal(editor.querySelector('p').textContent, 'prefix');
    assert.equal(editor.querySelectorAll('p').length, 1);
    assert.equal(ui.doc.activeElement, editor);
    editor.dispatchEvent(
      new ui.dom.window.KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      })
    );
    await ui.wait(() => editor.querySelectorAll('p').length === 2);
    const after = editor.querySelectorAll('p')[1];
    const selection = ui.dom.window.getSelection();
    assert(
      after.contains(selection.anchorNode) || selection.anchorNode === after
    );
    assert.equal(editor.querySelector('hr.ProseMirror-selectednode'), null);
    await ui.saved();
    const read = (await ui.api({ method: 'page.read', pageId })).value;
    assert.deepEqual(
      read.content.value.content.map((n) => n.type),
      ['title', 'paragraph', 'separator', 'paragraph']
    );
    assert.equal(ui.active(), editor);
  } finally {
    await ui.dispose();
  }
});

test('64 real list menu, markers, Enter/Tab and saved reopen use the retained editor and shared Core', async () => {
  const dir = await session();
  let ui = await browserWindow(dir, 'lists64');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const editor = ui.active();
    await ui.type('/ol');
    await ui.wait(
      () =>
        ui.doc.querySelector('[role=option]')?.textContent === 'Ordered list'
    );
    ui.doc.querySelector('[role=option]').click();
    await ui.wait(() => !!editor.querySelector('[data-list-style]'));
    const typeList = async (value) => {
      const selected = ui.dom.window.getSelection();
      const list = [...editor.querySelectorAll('[data-list-style]')].at(-1);
      editor.focus();
      list.textContent = value;
      selected.selectAllChildren(list);
      selected.collapseToEnd();
      await new Promise((ok) => setTimeout(ok, 30));
    };
    const key = (key, extra = {}) =>
      editor.dispatchEvent(
        new ui.dom.window.KeyboardEvent('keydown', {
          key,
          bubbles: true,
          cancelable: true,
          ...extra,
        })
      );
    await typeList('First');
    key('Enter');
    await ui.wait(
      () => editor.querySelectorAll('[data-list-style]').length === 2
    );
    await typeList('Second');
    key('Tab');
    await ui.wait(
      () =>
        [...editor.querySelectorAll('[data-list-style]')].at(-1).dataset
          .indent === '1'
    );
    key('Tab', { shiftKey: true });
    await ui.wait(
      () =>
        [...editor.querySelectorAll('[data-list-style]')].at(-1).dataset
          .indent === '0'
    );
    assert.deepEqual(
      [...editor.querySelectorAll('[data-list-style]')].map(
        (n) => n.dataset.marker
      ),
      ['1.', '2.']
    );
    assert(ui.active() === editor);
    await ui.saved();
    const pageId = ui.panes()[0].dataset.page;
    const read = (await ui.api({ method: 'page.read', pageId })).value;
    assert.equal(read.content.value.content[1].type, 'list_item');
    assert.equal(read.content.value.content[2].content[0].text, 'Second');
    await ui.dispose();
    ui = await browserWindow(dir, 'lists64');
    await ui.wait(
      () => ui.active()?.querySelectorAll('[data-list-style]').length === 2
    );
    assert.deepEqual(
      [...ui.active().querySelectorAll('[data-list-style]')].map(
        (n) => n.textContent
      ),
      ['First', 'Second']
    );
  } finally {
    await ui.dispose();
  }
});

test('66 production paragraphs and converted headings share indentation and the paragraph margin cascade', async () => {
  const dir = await session(),
    ui = await browserWindow(dir, 'indent66');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const editor = ui.active();
    const key = (key, extra = {}) =>
      editor.dispatchEvent(
        new ui.dom.window.KeyboardEvent('keydown', {
          key,
          bubbles: true,
          cancelable: true,
          ...extra,
        })
      );
    await ui.type('Source');
    key('Tab');
    key('Tab');
    await ui.wait(() => editor.querySelector('p').dataset.indent === '2');
    assert.equal(
      editor.querySelector('p').style.getPropertyValue('--block-indent'),
      '2'
    );
    // jsdom cannot resolve var/calc layout pixels here. Assert the actual DOM
    // projection; native visual confirmation for C01 remains a separate check.

    await ui.type('Source/h2');
    await ui.wait(
      () => ui.doc.querySelector('[role=option]')?.textContent === 'Heading 2'
    );
    ui.doc.querySelector('[role=option]').click();
    await ui.wait(() => !!editor.querySelector('h2'));
    let heading = editor.querySelector('h2');
    assert.equal(heading.textContent, 'Source');
    assert.equal(heading.dataset.indent, '2');
    assert.equal(editor.querySelectorAll('p').length, 0);
    key('Tab', { shiftKey: true });
    await ui.wait(() => editor.querySelector('h2').dataset.indent === '1');
    key('Tab', { shiftKey: true });
    assert.equal(editor.querySelector('h2').dataset.indent, '0');
    heading = editor.querySelector('h2');
    heading.textContent = 'Source/ol';
    const selection = ui.dom.window.getSelection();
    selection.selectAllChildren(heading);
    selection.collapseToEnd();
    await ui.wait(
      () =>
        ui.doc.querySelector('[role=option]')?.textContent === 'Ordered list'
    );
    ui.doc.querySelector('[role=option]').click();
    await ui.wait(() => !!editor.querySelector('[data-list-style]'));
    assert.equal(
      editor.querySelector('[data-list-style]').textContent,
      'Source'
    );
    assert.equal(editor.querySelectorAll('h2').length, 0);
    key('Tab');
    key('Tab');
    const row = editor.querySelector('[data-list-style]');
    selection.selectAllChildren(row);
    selection.collapseToStart();
    await new Promise((ok) => setTimeout(ok, 30));
    key('Backspace');
    await ui.wait(() => !!editor.querySelector('p'));
    const paragraph = editor.querySelector('p');
    assert.equal(paragraph.dataset.indent, '2');
    assert.equal(paragraph.style.getPropertyValue('--block-indent'), '2');

    assert(ui.active() === editor);
    await ui.saved();
    const read = (
      await ui.api({ method: 'page.read', pageId: ui.panes()[0].dataset.page })
    ).value;
    assert.equal(read.content.value.content[1].attrs.indent, 2);
    assert.equal(read.content.value.content[1].type, 'paragraph');
  } finally {
    await ui.dispose();
  }
});

// Native window IDs are represented by short-lived processes ONLY for the PID
// transition guard. React/PM and bundled CLI/MCP/Core/SQLite below are real; this
// does not qualify a native Mac window or its visual restoration.
test('68 bundled CLI/MCP acceptance runner verifies conflict, UI save and same-session context reopen', async () => {
  const dir = await session(),
    reportDir = join(base, 'client-check68-' + crypto.randomUUID());
  mkdirSync(reportDir, { mode: 0o700 });
  const locator = join(reportDir, 'current.json'),
    processes = [];
  const fakeWindow = () => {
    const p = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], {
      stdio: 'ignore',
    });
    processes.push(p);
    return p;
  };
  let windowProcess = fakeWindow(),
    ui = await browserWindow(dir, 'clients68');
  const current = {
    format: 'clutter-structured-run53',
    resources,
    session: dir,
    uiPid: windowProcess.pid,
  };
  privateJSON(locator, current);
  const check = async (phase) => {
    const child = spawn(
      process.execPath,
      [
        resolve(
          'packages/desktop-runtime/test/fixtures/client-check-entry.mjs'
        ),
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );
    let output = '',
      stderr = '';
    child.stdout.on('data', (c) => (output += c));
    child.stderr.on('data', (c) => (stderr += c));
    const ended = once(child, 'exit');
    child.stdin.end(
      JSON.stringify({
        phase,
        locator,
        recordsDirectory: join(reportDir, 'reports'),
      })
    );
    const [code] = await ended;
    const reply = JSON.parse(output);
    if (!reply.ok) throw Error(reply.error);
    assert.equal(code, 0, stderr);
    return reply.value;
  };
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    await ui.type('UNRELATED NOTE');
    await ui.saved();
    const unrelatedId = ui.panes()[0].dataset.page;
    const unrelated = (
      await ui.api({ method: 'page.read', pageId: unrelatedId })
    ).value;
    const prepared = await check('prepare');
    assert.equal(prepared.status, 'peer-checks-pass-awaiting-ui');
    assert.equal(prepared.checks.cliReadWrite, 'PASS');
    assert.equal(prepared.checks.mcpHandshakeReadWrite, 'PASS');
    assert.equal(prepared.checks.cliStaleConflict, 'PASS');
    assert.equal(prepared.checks.mcpStaleConflict, 'PASS');
    await assert.rejects(() => check('prepare'), /CHECK_ALREADY_PREPARED/);
    await assert.rejects(
      () => check('verify'),
      /UI_MARKER_OR_TEST_TEXT_NOT_SAVED/
    );
    const listing = await ui.api({ method: 'page.list', limit: 50 });
    assert.equal(listing.ok, true, JSON.stringify(listing));
    ui.button('Refresh pages').click();
    await ui.wait(() =>
      ui.doc.querySelector('[data-page="' + prepared.pageId + '"]')
    );
    ui.doc
      .querySelector('.page-link[data-page="' + prepared.pageId + '"]')
      .click();
    await ui.wait(() => ui.active()?.textContent.includes('MCP UPDATED'));
    const editor = ui.active();
    assert(editor.textContent.includes('CLI CREATED'));
    assert(editor.textContent.includes('CLI UPDATED'));
    const p = editor.querySelectorAll('p')[2];
    p.textContent += ' UI VERIFIED';
    const selection = ui.dom.window.getSelection();
    selection.selectAllChildren(p);
    selection.collapseToEnd();
    await new Promise((resolve) => setTimeout(resolve, 40));
    await ui.saved();
    const saved = await check('verify');
    assert.equal(saved.status, 'ui-save-visible-to-cli-and-mcp');
    assert.equal(
      saved.nativeVisual,
      'not inferred; operator confirmation required'
    );
    await assert.rejects(() => check('verify-reopen'), /CLOSE_AND_REOPEN/);
    const before = (
      await ui.api({ method: 'page.read', pageId: prepared.pageId })
    ).value;
    await ui.dispose();
    ui = null;
    const ended = once(windowProcess, 'exit');
    windowProcess.kill();
    await ended;
    windowProcess = fakeWindow();
    current.uiPid = windowProcess.pid;
    privateJSON(locator, current);
    ui = await browserWindow(dir, 'clients68');
    await ui.wait(() => ui.active()?.textContent.includes('UI VERIFIED'));
    const reopened = await check('verify-reopen');
    assert.equal(reopened.status, 'same-root-after-window-reopen');
    assert.equal(reopened.windowProcessReplaced, true);
    assert.equal(
      reopened.ownerRestart,
      'not performed; this is window/context reopen'
    );
    const after = (
      await ui.api({ method: 'page.read', pageId: prepared.pageId })
    ).value;
    assert.equal(after.head, before.head);
    assert.equal(
      (await ui.api({ method: 'page.read', pageId: unrelatedId })).value.head,
      unrelated.head
    );
    const report = JSON.stringify(reopened);
    assert(!report.includes(readSession(dir, resources).tokens.automation));
    assert(!report.includes(readSession(dir, resources).tokens.ui));
  } finally {
    if (ui) await ui.dispose();
    for (const p of processes)
      if (p.exitCode === null && p.signalCode === null) {
        const done = once(p, 'exit');
        p.kill();
        await done;
      }
  }
});

test('69 production floating toolbar preserves body range through controls, saves formats and restores after context reopen', async () => {
  const dir = await session();
  let ui = await browserWindow(dir, 'format69');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    await ui.type('Alpha beta gamma');
    const editor = ui.active(),
      pageId = ui.panes()[0].dataset.page,
      p = editor.querySelector('p > .editor-block__content > .editor-block__text');
    const range = ui.doc.createRange();
    range.setStart(p.firstChild, 0);
    range.setEnd(p.firstChild, 5);
    const selection = ui.dom.window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    ui.doc.dispatchEvent(new ui.dom.window.Event('selectionchange'));
    await ui.wait(() =>
      ui.doc.querySelector('[role=toolbar][aria-label="Text formatting"]')
    );
    const toolbar = () =>
      ui.doc.querySelector('[role=toolbar][aria-label="Text formatting"]');
    for (const [label, tag] of [
      ['Bold', 'strong'],
      ['Italic', 'em'],
      ['Underline', 'u'],
      ['Strikethrough', 's'],
    ]) {
      const button = toolbar().querySelector(
        'button[aria-label="' + label + '"]'
      );
      const down = new ui.dom.window.MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      button.dispatchEvent(down);
      assert(down.defaultPrevented);
      button.click();
      await ui.wait(() => editor.querySelector(tag)?.textContent === 'Alpha');
      assert.equal(selection.toString(), 'Alpha');
      assert.equal(ui.active(), editor);
    }
    for (const [label, value, selector] of [
      [
        'Text colour',
        'blue',
        'span[data-format="text_color"][data-preset="blue"]',
      ],
      [
        'Text highlight',
        'yellow',
        'span[data-format="highlight"][data-preset="yellow"]',
      ],
      ['Block background', 'green', 'p[data-background="green"]'],
    ]) {
      const select = toolbar().querySelector(
        'select[aria-label="' + label + '"]'
      );
      select.focus();
      select.value = value;
      select.dispatchEvent(
        new ui.dom.window.Event('change', { bubbles: true })
      );
      await ui.wait(() => !!editor.querySelector(selector));
      assert.equal(selection.toString(), 'Alpha');
      assert.equal(ui.doc.activeElement, editor);
    }
    toolbar().querySelector('[aria-label="Link"]').click();
    await ui.wait(
      () => !!toolbar()?.querySelector('input[aria-label="Link URL"]')
    );
    const input = toolbar().querySelector('input');
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(
      ui.dom.window.HTMLInputElement.prototype,
      'value'
    ).set;
    setter.call(input, 'javascript:alert(1)');
    input.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    toolbar()
      .querySelector('form')
      .dispatchEvent(
        new ui.dom.window.Event('submit', { bubbles: true, cancelable: true })
      );
    await ui.wait(() => !!toolbar()?.querySelector('[role=alert]'));
    setter.call(input, 'https://example.com');
    input.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    toolbar()
      .querySelector('form')
      .dispatchEvent(
        new ui.dom.window.Event('submit', { bubbles: true, cancelable: true })
      );
    await ui.wait(
      () =>
        editor.querySelector('a')?.getAttribute('href') ===
        'https://example.com'
    );
    assert.equal(selection.toString(), 'Alpha');
    await ui.saved();
    const read = (await ui.api({ method: 'page.read', pageId })).value;
    const block = read.content.value.content[1];
    assert.equal(block.attrs.background, 'green');
    assert.deepEqual(
      block.content[0].marks.map((m) => m.type).sort(),
      [
        'bold',
        'highlight',
        'italic',
        'link',
        'strike',
        'text_color',
        'underline',
      ].sort()
    );
    await ui.dispose();
    ui = await browserWindow(dir, 'format69');
    await ui.wait(() =>
      ui.active()?.querySelector('p[data-background="green"]')
    );
    assert.equal(ui.active().querySelector('strong').textContent, 'Alpha');
    assert.equal(
      ui.active().querySelector('a').getAttribute('href'),
      'https://example.com'
    );
    assert.equal(
      ui.doc.querySelector('[role=toolbar]'),
      null,
      'no stale toolbar on reopen without body range'
    );
  } finally {
    await ui.dispose();
  }
});

test('70 toolbar owns dropdown/link focus gaps without losing controls or mapped body selection', async () => {
  const dir = await session(),
    ui = await browserWindow(dir, 'toolbar70');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    await ui.type('Alpha beta gamma');
    const editor = ui.active(),
      pageId = ui.panes()[0].dataset.page,
      p = editor.querySelector('p > .editor-block__content > .editor-block__text');
    const selectAlpha = () => {
      editor.focus();
      const range = ui.doc.createRange();
      range.setStart(p.firstChild, 0);
      range.setEnd(p.firstChild, 5);
      const selection = ui.dom.window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      ui.doc.dispatchEvent(new ui.dom.window.Event('selectionchange'));
    };
    selectAlpha();
    const toolbar = () =>
      ui.doc.querySelector('[role=toolbar][aria-label="Text formatting"]');
    await ui.wait(() => !!toolbar());
    const gap = async (target, keyboard = false) => {
      if (keyboard)
        editor.dispatchEvent(
          new ui.dom.window.FocusEvent('focusout', {
            bubbles: true,
            relatedTarget: target,
          })
        );
      else
        target.dispatchEvent(
          new ui.dom.window.Event('pointerdown', {
            bubbles: true,
            cancelable: true,
          })
        );
      editor.blur();
      // Deliberately expose the missing-focus interval and an update, rather than
      // focusing the control immediately as the earlier jsdom test did.
      assert.equal(ui.doc.activeElement, ui.doc.body);
      await new Promise((resolve) => setTimeout(resolve, 20));
      ui.doc.dispatchEvent(new ui.dom.window.Event('scroll'));
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert(
        target.isConnected,
        'native control must not be unmounted during focus gap'
      );
      assert(toolbar(), 'toolbar retained while its control owns interaction');
      target.focus();
      await new Promise((resolve) => setTimeout(resolve, 10));
    };
    for (const [label, value, selector] of [
      ['Text colour', 'red', '[data-format="text_color"][data-preset="red"]'],
      [
        'Text highlight',
        'yellow',
        '[data-format="highlight"][data-preset="yellow"]',
      ],
      ['Block background', 'green', 'p[data-background="green"]'],
    ]) {
      const control = toolbar().querySelector(
        'select[aria-label="' + label + '"]'
      );
      await gap(control);
      control.value = value;
      control.dispatchEvent(
        new ui.dom.window.Event('change', { bubbles: true })
      );
      await ui.wait(() => !!editor.querySelector(selector));
      assert.equal(ui.dom.window.getSelection().toString(), 'Alpha');
      assert.equal(ui.doc.activeElement, editor);
    }
    toolbar().querySelector('[aria-label="Link"]').click();
    await ui.wait(() => !!toolbar()?.querySelector('input'));
    const input = toolbar().querySelector('input');
    await gap(input, true);
    const set = Object.getOwnPropertyDescriptor(
      ui.dom.window.HTMLInputElement.prototype,
      'value'
    ).set;
    set.call(input, 'https://example.com/focus');
    input.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    input.blur();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert(input.isConnected);
    assert.equal(input.value, 'https://example.com/focus');
    const apply = [...toolbar().querySelectorAll('button')].find(
      (button) => button.textContent === 'Apply link'
    );
    apply.dispatchEvent(
      new ui.dom.window.Event('pointerdown', { bubbles: true })
    );
    apply.focus();
    toolbar()
      .querySelector('form')
      .dispatchEvent(
        new ui.dom.window.Event('submit', { bubbles: true, cancelable: true })
      );
    await ui.wait(
      () =>
        editor.querySelector('a')?.getAttribute('href') ===
        'https://example.com/focus'
    );
    assert.equal(ui.dom.window.getSelection().toString(), 'Alpha');
    toolbar().querySelector('[aria-label="Link"]').click();
    await ui.wait(() => !!toolbar()?.querySelector('input'));
    const remove = [...toolbar().querySelectorAll('button')].find(
      (button) => button.textContent === 'Remove link'
    );
    await gap(remove);
    remove.click();
    await ui.wait(() => !editor.querySelector('a'));
    assert.equal(ui.dom.window.getSelection().toString(), 'Alpha');
    // Genuine focus outside still dismisses; claiming toolbar interaction cannot
    // pin a stale toolbar after moving to application controls.
    ui.button('Save').dispatchEvent(
      new ui.dom.window.Event('pointerdown', { bubbles: true })
    );
    ui.button('Save').focus();
    await ui.wait(() => !toolbar());
    await ui.saved();
    const saved = (await ui.api({ method: 'page.read', pageId })).value;
    assert.equal(saved.content.value.content[1].attrs.background, 'green');
    const marks = saved.content.value.content[1].content[0].marks;
    assert(!marks.some((mark) => mark.type === 'link'));
    assert(
      marks.some(
        (mark) => mark.type === 'text_color' && mark.attrs.preset === 'red'
      )
    );
  } finally {
    await ui.dispose();
  }
});

test('71 production select-all excludes title, suppresses text replacement and saves explicit deletion with Undo/reopen', async () => {
  const dir = await session();
  let ui = await browserWindow(dir, 'blocks71');
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    const pageId = ui.panes()[0].dataset.page,
      editor = ui.active();
    const read = (await ui.api({ method: 'page.read', pageId })).value;
    const content = pageContent('Visible title', 'Alpha beta', {
      title: 'select-title',
      body: 'select-one',
    });
    content.value.content.push({
      type: 'paragraph',
      attrs: { blockId: 'select-two', indent: 0, parentId: null },
      content: [{ type: 'text', text: 'Second' }],
    });
    assert(
      (
        await ui.api({
          method: 'page.update',
          pageId,
          operationId: crypto.randomUUID(),
          expectedHead: read.head,
          patch: { content },
        })
      ).ok
    );
    await ui.wait(
      () => editor.querySelector('p')?.textContent === 'Alpha beta'
    );
    editor.focus();
    const selection = ui.dom.window.getSelection();
    selection.selectAllChildren(editor.querySelector('p'));
    selection.collapseToEnd();
    ui.doc.dispatchEvent(new ui.dom.window.Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 25));
    const key = (key, extra = {}) =>
      editor.dispatchEvent(
        new ui.dom.window.KeyboardEvent('keydown', {
          key,
          bubbles: true,
          cancelable: true,
          ...extra,
        })
      );
    key('a', { metaKey: true });
    await ui.wait(() => selection.toString() === 'Alpha beta');
    key('a', { metaKey: true });
    await ui.wait(
      () => editor.querySelectorAll('.selected-body-block').length === 2
    );
    assert.equal(
      editor.querySelector('[data-title]').textContent,
      'Visible title'
    );
    assert(
      !editor
        .querySelector('[data-title]')
        .classList.contains('selected-body-block')
    );
    assert(editor.hasAttribute('data-body-selection'));
    await ui.wait(
      () =>
        !ui.doc.querySelector('[role=toolbar][aria-label="Text formatting"]')
    );
    const before = editor.textContent;
    const input = new ui.dom.window.InputEvent('beforeinput', {
      inputType: 'insertText',
      data: 'X',
      bubbles: true,
      cancelable: true,
    });
    editor.dispatchEvent(input);
    assert(input.defaultPrevented);
    key('x');
    assert.equal(editor.textContent, before);
    key('Escape');
    assert.equal(editor.querySelectorAll('.selected-body-block').length, 0);
    assert(editor.hasAttribute('data-body-selection'));
    key('a', { metaKey: true });
    key('Delete');
    await ui.wait(
      () =>
        editor.querySelectorAll('p').length === 1 &&
        editor.querySelector('p').textContent === ''
    );
    assert.equal(
      editor.querySelector('[data-title]').textContent,
      'Visible title'
    );
    await ui.saved();
    const deleted = (await ui.api({ method: 'page.read', pageId })).value;
    assert.equal(deleted.title, 'Visible title');
    assert.equal(deleted.content.value.content.length, 2);
    ui.button('Undo').click();
    await ui.wait(
      () => editor.querySelector('p')?.textContent === 'Alpha beta'
    );
    await ui.saved();
    const restored = (await ui.api({ method: 'page.read', pageId })).value;
    assert.equal(restored.content.value.content.length, 3);
    await ui.dispose();
    ui = await browserWindow(dir, 'blocks71');
    await ui.wait(
      () => ui.active()?.querySelector('p')?.textContent === 'Alpha beta'
    );
    assert.equal(
      ui.active().querySelectorAll('.selected-body-block').length,
      0,
      'block selection is not saved with document'
    );
  } finally {
    await ui.dispose();
  }
});

test('served editor CSS includes framework hidden-selection rules and resolves package imports', () => {
  assert.ok(!graph.browserInputs.some((p) => p.endsWith('editor/src/table-selection-handles.mjs')));
  assert.ok(graph.styleInputs.some((p) => p.endsWith('prosemirror-tables/style/tables.css')));
  assert.ok(graph.styleInputs.some((p) => p.endsWith('prosemirror-view/style/prosemirror.css')));
  assert.ok(graph.styleInputs.some((p) => p.endsWith('editor/src/Editor.css')));
  assert.ok(graph.styleInputs.some((p) => p.endsWith('design-system/tokens.css')));
  assert.ok(graph.styleInputs.some((p) => p.endsWith('design-system/theme.css')));
  const css = readFileSync(join(resources, 'web/style.css'), 'utf8');
  assert.match(css, /\.truncate\s*\{[^}]*overflow:\s*hidden;[^}]*white-space:\s*nowrap;[^}]*text-overflow:\s*ellipsis;/);
  assert.match(css, /\.input__leading,\s*\.input__trailing\s*\{/);
  assert.match(css, /\.input--background\s*\{[^}]*background:\s*var\(--surface-layer\)/);
  assert.match(css, /\.input--multiline \.input__field\s*\{[^}]*resize:\s*none;/);
  assert.match(css, /\.page__document\s*\{[^}]*padding-bottom:\s*1px;/);

  assert.doesNotMatch(css, /@import/);
  assert.doesNotMatch(css, /table-selection-handle-layer/);
  assert.match(css, /\.selectedCell:{1,2}after/);
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>');
  try {
    const { document } = dom.window;
    const style = document.createElement('style');
    style.textContent = '.ProseMirror { caret-color: #292a2c; }\n' + css;
    document.head.append(style);
    const html = document.documentElement;
    const { getComputedStyle } = dom.window;
    const windowShell = document.createElement('div');
    windowShell.className = 'window-shell';
    windowShell.innerHTML = '<div class="sidebar"></div><main class="page-area"><div class="tab-panel"><section class="editor-pane"></section></div></main>';
    document.body.append(windowShell);
    const shellSurface = windowShell.querySelector('.sidebar');
    const documentPane = windowShell.querySelector('.editor-pane');
    const background = (element) => getComputedStyle(element).background.replaceAll(' ', '');
    assert.equal(background(html), 'var(--surface-secondary,var(--neutral-50))');
    const rules = [...style.sheet.cssRules];
    const darkFallback = rules.find((rule) => rule.conditionText === '(prefers-color-scheme: dark)');
    assert.ok([...darkFallback.cssRules].some((rule) =>
      rule.selectorText === ':root:not([data-theme])' && rule.style.background === 'var(--neutral-875)'
    ));
    const themeSurface = () =>
      dom.window.getComputedStyle(html).getPropertyValue('--surface-primary').trim();
    html.dataset.theme = 'light';
    assert.equal(themeSurface(), 'var(--neutral-0)');
    assert.equal(getComputedStyle(html).getPropertyValue('--surface-secondary').trim(), 'var(--neutral-50)');
    html.dataset.theme = 'dark';
    assert.equal(themeSurface(), 'var(--neutral-900)');
    assert.equal(getComputedStyle(html).getPropertyValue('--surface-secondary').trim(), 'var(--neutral-875)');
    assert.equal(background(windowShell), 'var(--surface-secondary)');
    assert.equal(background(shellSurface), 'var(--surface-secondary)');
    assert.equal(background(documentPane), 'var(--surface-primary)');
    const root = document.createElement('div');
    root.className = 'ProseMirror ProseMirror-hideselection';
    document.body.append(root);
    const caret = dom.window.getComputedStyle(root).caretColor.replaceAll(' ', '');
    assert.ok(['transparent', 'rgba(0,0,0,0)'].includes(caret));
    // The native range overlay is a pseudo-element and has no jsdom pixel renderer.
    assert.ok(rules.some((rule) => rule.selectorText?.includes('.ProseMirror-hideselection *::selection') &&
      rule.style.background === 'transparent'));
    root.classList.remove('ProseMirror-hideselection');
    assert.notEqual(dom.window.getComputedStyle(root).caretColor, caret);
  } finally { dom.window.close(); }
});


test('bundled launcher executes through directory aliases and stays inert when imported', async () => {
  const dir = await session(), alias = join(base, 'Resources alias');
  symlinkSync(resources, alias, 'dir');
  const launch = spawn(process.execPath, [
    join(alias, 'launcher.mjs'), '--session', dir, '--ensure',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  launch.stdout.on('data', (bytes) => { out += bytes; });
  launch.stderr.on('data', (bytes) => { err += bytes; });
  const [code] = await once(launch, 'exit');
  assert.equal(code, 0, err);
  assert.match(out, /"runtimeBundled":true/, 'executed entry must actually run main');
  const started = JSON.parse(out);
  const regular = JSON.parse((await run(dir)).out);
  assert.equal(started.instanceId, regular.instanceId);

  const imported = spawn(process.execPath, ['--input-type=module', '-e',
    'await import(' + JSON.stringify(pathToFileURL(join(alias, 'launcher.mjs')).href) + '); console.log("IMPORTED_ONLY");',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let importedOut = '', importedErr = '';
  imported.stdout.on('data', (bytes) => { importedOut += bytes; });
  imported.stderr.on('data', (bytes) => { importedErr += bytes; });
  const [importCode] = await once(imported, 'exit');
  assert.equal(importCode, 0, importedErr);
  assert.equal(importedOut.trim(), 'IMPORTED_ONLY', 'importing helpers must not launch a session or CLI');
});

test('quit refusal cancels a window still preparing close and resumes it after pending work settles', async () => {
  const dir = await session();
  let releaseOpen, requested = false;
  const gate = new Promise((resolve) => { releaseOpen = resolve; });
  const ui = await browserWindow(dir, 'quit-cancellation', {
    onOpenWindow: () => { requested = true; return gate; },
  });
  try {
    ui.button('+ New page').click();
    await ui.wait(() => !!ui.active());
    await ui.type('Before canceled quit');
    await ui.saved();
    const editor = ui.active(), pageId = ui.panes()[0].dataset.page;
    await ui.menu(pageId, 'Open in new window');
    await ui.wait(() => requested);
    const closing = ui.dom.window.clutterWindow.prepareClose();
    assert.equal(editor.getAttribute('contenteditable'), 'false');
    // Native quit refusal resumes every peer, including this still-pending one.
    const resuming = Promise.resolve(ui.dom.window.clutterWindow.resume());
    releaseOpen({ windowId: 'completed-pending-window' });
    const result = await closing;
    await resuming;
    assert.equal(result.safe, false, 'an abandoned close must not send a safe reply for another attempt');
    assert.equal(editor.getAttribute('contenteditable'), 'true', 'late close work must not refreeze the resumed editor');
    assert.equal(ui.button('+ New page').disabled, false);
    assert.equal(ui.active(), editor, 'resume preserves the mounted editing surface');
    await ui.type('After canceled quit');
    await ui.saved();
    const accepted = await ui.api({ method: 'page.read', pageId });
    assert.equal(accepted.ok, true);
    assert.equal(accepted.value.content.value.content[1].content[0].text, 'After canceled quit');
    assert.equal((await ui.close()).safe, true, 'a fresh close can still complete');
  } finally {
    releaseOpen({ windowId: 'completed-pending-window' });
    await ui.dispose();
  }
});

for (const method of ['page.create', 'editor.open'])
  test('production close drains an accepted ' + method + ' response before saving retained work and reopening', async () => {
    const { peerRequest } = await import('../../../tools/check-clients.mjs');
    const dir = await session(), windowId = 'inflight-' + method.replace('.', '-');
    let ui = await browserWindow(dir, windowId), release = () => {}, restore;
    try {
      ui.button('+ New page').click();
      await ui.wait(() => !!ui.active());
      const first = ui.panes()[0].dataset.page;
      await ui.type('FIRST ACCEPTED'); await ui.saved();
      if (method === 'editor.open') {
        ui.button('+ New page').click();
        await ui.wait(() => ui.panes()[0].dataset.page !== first);
        await ui.type('SECOND ACCEPTED'); await ui.saved();
      }
      const original = ui.active(), sourcePage = ui.panes()[0].dataset.page;
      const knownContexts = new Set();
      if (method === 'editor.open') {
        const { EditorWorkspace } = await import('../../../packages/ui/src/editor-workspace.mjs');
        const { WindowNavigation } = await import('../../../packages/ui/src/navigation.mjs');
        const state = readJSON(join(dir, 'window-state', hash(windowId) + '.json'));
        const navigation = new WindowNavigation(() => {}, parseWindowState(JSON.parse(state.value)).navigation);
        for (const tab of navigation.tabs) for (const pane of tab.panes) for (const pageId of pane.visited) {
          const workspace = new EditorWorkspace({ client: null, spaceId: ui.m.spaceId, pageId, windowId });
          knownContexts.add((await workspace.scope(navigation.viewKey(tab, pane))).contextId);
        }
      }
      const gate = new Promise((resolve) => { release = resolve; });
      let heldCommand;
      restore = ui.dom.window.fetch;
      ui.dom.window.fetch = async (address, options = {}) => {
        const response = await restore(address, options);
        if (!heldCommand && String(address).endsWith('/api') && options.body) {
          const command = JSON.parse(options.body);
          if (command.method === method && (method !== 'editor.open' ||
            (command.pageId === first && !knownContexts.has(command.contextId)))) {
            heldCommand = command;
            await gate; // Core has replied; UI has not received its accepted result yet.
          }
        }
        return response;
      };
      if (method === 'page.create') ui.button('+ New page').click();
      else await ui.menu(first, 'Open in new tab');
      await ui.wait(() => !!heldCommand);
      assert.ok(ui.active() === original, JSON.stringify({ message: 'pending destination must not replace the current editor',
        sourcePage, currentPage: ui.panes()[0]?.dataset.page, heldPage: heldCommand.pageId,
        originalText: original?.textContent, currentText: ui.active()?.textContent,
        originalConnected: original?.isConnected }));
      await ui.type('DIRTY WHILE RESPONSE PENDING');
      let closed = false;
      const closing = ui.dom.window.clutterWindow.prepareClose().then((result) => { closed = true; return result; });
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(closed, false, 'shutdown must wait for the actual pending request');
      assert.equal(original.getAttribute('contenteditable'), 'false');
      const current = { resources, session: dir };
      const request = (pageId) => ({ apiVersion: 1, spaceId: ui.m.spaceId, method: 'page.read', pageId });
      const acceptedPage = method === 'page.create' ? heldCommand.pageId : sourcePage;
      for (const mode of ['cli', 'mcp'])
        assert.equal(peerRequest(current, mode, request(acceptedPage)).ok, true,
          'accepted Core work must remain addressable before the UI reply is released');
      release();
      assert.equal((await closing).safe, true);
      ui.dom.window.fetch = restore;
      const reads = ['cli', 'mcp'].map((mode) => peerRequest(current, mode, request(sourcePage)));
      assert.deepEqual(reads[0], reads[1]);
      assert.equal(reads[0].value.content.value.content[1].content[0].text, 'DIRTY WHILE RESPONSE PENDING');
      assert.equal((await ui.api({ method: 'page.list' })).value.pages.length, 2,
        'close must not lose or duplicate the accepted page');
      await ui.dispose(); ui = null; restore = undefined;
      ui = await browserWindow(dir, windowId);
      assert.equal(ui.doc.querySelectorAll('.page-link').length, 2);
      ui.doc.querySelector('.page-link[data-page="' + sourcePage + '"]').click();
      await ui.wait(() => ui.active()?.querySelector('p')?.textContent === 'DIRTY WHILE RESPONSE PENDING');
    } finally {
      release();
      if (ui && restore) ui.dom.window.fetch = restore;
      if (ui) await ui.dispose();
    }
  });

test('native helper distinguishes absent processes from denied or failed liveness probes', async () => {
  const { testProcessAlive } = await import('../../../tools/check-lifecycle.mjs');
  const failure = (code) => () => { throw Object.assign(Error(code), { code }); };
  assert.equal(testProcessAlive(42, () => {}), true);
  assert.equal(testProcessAlive(42, failure('ESRCH')), false);
  for (const code of ['EPERM', 'EACCES'])
    assert.throws(() => testProcessAlive(42, failure(code)), /TEST_PROCESS_PROBE_DENIED_RUN_CHECK_FROM_TERMINAL/);
  assert.throws(() => testProcessAlive(42, failure('EIO')), { code: 'EIO' });
  assert.equal(testProcessAlive(undefined, () => assert.fail('invalid PID must not be probed')), false);
});

test('native refusal helper scopes faults and reset to one disposable session and verifies real UI saves through CLI/MCP', async () => {
  const { runLifecycleCheck } = await import('../../../tools/check-lifecycle.mjs');
  const dir = await session(), directory = join(base, 'refusal-helper-' + crypto.randomUUID());
  mkdirSync(directory, { mode: 0o700 });
  const locator = join(directory, 'current.json'), recordsDirectory = join(directory, 'records');
  // PID guard stand-in only. This test does not claim Tauri/OS window observations.
  const processGuard = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
  const current = { format: 'clutter-structured-run53', resources, session: dir,
    uiPid: processGuard.pid, windowId: 'refusal-clean' };
  privateJSON(locator, current);
  const check = (phase) => runLifecycleCheck({ phase, locator, recordsDirectory });
  let clean, draft, guardClosed = false;
  try {
    const prepared = await check('prepare');
    assert.equal(prepared.status, 'faults-armed-awaiting-native-observation');
    assert.equal(prepared.native, 'not-verified-by-helper');
    const active = readJSON(join(recordsDirectory, 'active.json'));
    const planFile = join(recordsDirectory, active.identity, 'plan.json');
    renameSync(planFile, planFile + '.held');
    try {
      await assert.rejects(check('prepare'), { code: 'ENOENT' }, 'missing armed-plan evidence must fail closed');
    } finally { renameSync(planFile + '.held', planFile); }
    await assert.rejects(check('prepare'), /ACTIVE_CHECK_USE_RESET_FIRST/);
    await assert.rejects(check('verify-saved'), /RESET_FAULTS_BEFORE_SAVE_VERIFICATION/);
    const listed = JSON.parse((await run(dir, [], JSON.stringify({
      apiVersion: 1, spaceId: readSession(dir, resources).spaceId, method: 'page.list',
    }))).out).value.pages;
    const cleanId = listed.find((page) => page.title === 'Lifecycle — clean peer').pageId;
    const draftId = listed.find((page) => page.title === 'Lifecycle — pending work').pageId;
    clean = await browserWindow(dir, 'refusal-clean', { initialPageId: cleanId });
    draft = await browserWindow(dir, 'refusal-draft', { initialPageId: draftId });
    await clean.wait(() => clean.active()?.textContent.includes('ACCEPTED PEER'));
    await draft.wait(() => draft.active()?.textContent.includes('ACCEPTED DRAFT'));
    await draft.type('ACCEPTED DRAFT REFUSAL DRAFT');
    const results = await Promise.all([
      clean.dom.window.clutterWindow.prepareClose(), draft.dom.window.clutterWindow.prepareClose(),
    ]);
    assert.equal(results[0].safe, true);
    assert.equal(results[1].safe, false);
    // Simulate the existing native refusal callback; actual Mac coordination is manual.
    await Promise.all([clean.dom.window.clutterWindow.resume(), draft.dom.window.clutterWindow.resume()]);
    assert.equal(clean.active().getAttribute('contenteditable'), 'true');
    assert.equal(draft.active().getAttribute('contenteditable'), 'true');
    assert.equal(draft.active().textContent.includes('REFUSAL DRAFT'), true);
    await clean.type('ACCEPTED PEER PEER RESUMED');
    const verified = await check('verify-refusal');
    assert.equal(verified.acceptedHeadsUnchanged, true);
    assert.equal(verified.cliMcpAgree, true);
    assert.equal(verified.nativeWindowRetentionAndEditability, 'requires-user-observation');
    // Reset must remain usable even if a different run has replaced/broken latest.
    privateJSON(locator, { format: 'different-run' });
    assert.equal((await check('reset')).status, 'faults-disabled');
    await assert.rejects(check('verify-saved'), /WRONG_STRUCTURED_RUN/);
    privateJSON(locator, current);
    await clean.saved(); await draft.saved();
    const saved = await check('verify-saved');
    assert.equal(saved.bothUiMarkersSaved, true);
    assert.equal(saved.nativeAllWindowQuitRefusal, 'requires-user-observation');
    await assert.rejects(check('prepare'), /FRESH_EMPTY_DISPOSABLE_SPACE_REQUIRED/);
    const report = readFileSync(join(recordsDirectory, 'active.json'), 'utf8');
    for (const token of Object.values(readSession(dir, resources).tokens)) assert.ok(!report.includes(token));

    await clean.dispose(); clean = null;
    await draft.dispose(); draft = null;
    assert.equal((await check('prepare-recovery')).status, 'recovery-save-failure-armed');
    await assert.rejects(check('prepare-recovery'), /FINISH_PREVIOUS_CHECK_BEFORE_RECOVERY/);
    await assert.rejects(check('restart-owner'), /CLOSE_ALL_TEST_WINDOWS_BEFORE_RECOVERY_CHECK/);
    const recoveryNote = readJSON(planFile).recovery.note;
    const { windowDirectory } = await import('../../../apps/desktop/host/window-records.mjs');
    const childRecords = windowDirectory(directory, dir);
    privateJSON(join(childRecords, 'recovery-child.json'), {
      windowId: 'recovery-child', initialPageId: recoveryNote.pageId,
    });
    // The main window's saved clean note remains unrelated. Recovery must follow
    // the child's persisted identity, not assume the developer locator's root ID.
    clean = await browserWindow(dir, 'recovery-child', { initialPageId: recoveryNote.pageId });
    clean.doc.querySelector('.page-link[data-page="' + recoveryNote.pageId + '"]').click();
    await clean.wait(() => clean.active()?.textContent.includes('ACCEPTED RECOVERY'));
    await clean.menu(cleanId, 'Open in new tab');
    await clean.wait(() => clean.tabs().length === 2 && clean.active()?.textContent.includes('ACCEPTED PEER'));
    clean.tabs()[0].click();
    await clean.wait(() => clean.active()?.textContent.includes('ACCEPTED RECOVERY'));
    const recoveryPane = clean.panes()[0].dataset.pane;
    await clean.type('ACCEPTED RECOVERY PROTECTED DRAFT');
    clean.tabs()[1].click();
    await clean.wait(() => clean.active()?.textContent.includes('ACCEPTED PEER'));
    assert.equal((await clean.close()).safe, true, 'hidden draft must be protected despite failed save');
    clean.dom.window.close(); clean = null;
    const exited = once(processGuard, 'exit');
    processGuard.kill('SIGTERM'); await exited; guardClosed = true;
    await assert.rejects(check('restart-owner'), /PROTECTION_EVIDENCE_REQUIRED_BEFORE_RESTART/);
    const childRecord = join(childRecords, 'recovery-child.json');
    renameSync(childRecord, childRecord + '.held');
    try {
      await assert.rejects(check('verify-protected'), { code: 'ENOENT' },
        'missing child reopen locator must not authorize restart');
    } finally { renameSync(childRecord + '.held', childRecord); }
    await assert.rejects(check('restart-owner'), /PROTECTION_EVIDENCE_REQUIRED_BEFORE_RESTART/);
    const protectedResult = await check('verify-protected');
    assert.equal(protectedResult.status, 'hidden-protection-verified');
    assert.equal(protectedResult.acceptedBaselineUnchanged, true);
    const protection = readJSON(planFile).recovery.protection;
    assert.equal(protection.windowId, 'recovery-child');
    assert.equal(protection.paneId, recoveryPane);
    assert.equal(protectedResult.reopenCommand, 'npm run desktop:reopen -- --window-id recovery-child');
    // Automation cannot read a UI actor's protected draft, even with its context ID.
    const automationRecovery = JSON.parse((await run(dir, [], JSON.stringify({
      apiVersion: 1, spaceId: readSession(dir, resources).spaceId, method: 'editor.recovery',
      pageId: recoveryNote.pageId, contextId: protection.contextId,
    }))).out);
    assert.equal(automationRecovery.ok, false);
    assert.equal(automationRecovery.error.code, 'NOT_FOUND');
    await assert.rejects(check('verify-recovered'), /RESTART_OWNER_FIRST/);
    const restarted = await check('restart-owner');
    assert.equal(restarted.newOwnerInstance, true);
    assert.equal(restarted.sameProtectedMarkerAndContext, true);
    assert.equal(restarted.faultsDisabled, true);
    assert.equal(restarted.reopenCommand, protectedResult.reopenCommand);
    await assert.rejects(check('verify-recovered'), /RECOVERED_UI_MARKER_NOT_SAVED/);
    clean = await browserWindow(dir, 'recovery-child', { initialPageId: recoveryNote.pageId });
    await clean.wait(() => clean.tabs().length === 2 && clean.active()?.textContent.includes('ACCEPTED PEER'));
    clean.tabs()[0].click();
    await clean.wait(() => clean.active()?.querySelector('p')?.textContent === 'ACCEPTED RECOVERY' &&
      clean.panes()[0].dataset.pane === recoveryPane);
    clean.button('Recover protected work').click();
    await clean.wait(() => clean.active()?.textContent.includes('PROTECTED DRAFT'));
    await clean.saved();
    const recovered = await check('verify-recovered');
    assert.equal(recovered.status, 'recovered-save-verified');
    assert.equal(recovered.cliMcpAgree, true);
    assert.equal(recovered.nativeHiddenTabAndRecovery, 'requires-user-observation');
    const savedPlan = readJSON(planFile);
    assert.equal(savedPlan.phase, 'verified-saved', 'recovery must preserve completed refusal evidence');
    assert.equal(savedPlan.recovery.phase, 'verified-recovered');
    for (const token of Object.values(readSession(dir, resources).tokens))
      assert.ok(!JSON.stringify(savedPlan).includes(token), 'plans must not copy auth tokens');
  } finally {
    await control(dir, { failSaves: false, failProtection: false });
    if (clean) await clean.dispose();
    if (draft) await draft.dispose();
    if (!guardClosed) {
      const exited = once(processGuard, 'exit');
      processGuard.kill('SIGTERM'); await exited;
    }
  }
});

test('Space Settings rename and typed permanent deletion share CLI/MCP and invalidate peer drafts through Welcome', async (t) => {
  const profileDir = join(realpathSync(base), 'lifecycle-profile');
  const dir = await createSession(resources, { profileDir });
  sessions.push(dir);
  const session = readSession(dir, resources);
  const execute = async (command) => JSON.parse((await run(dir, [], JSON.stringify({
    apiVersion: 1, ...command,
  }))).out);
  const first = (await execute({ method: 'space.create', name: 'Studio', operationId: 'lifecycle-studio' })).value;
  const second = (await execute({ method: 'space.create', name: 'Home', operationId: 'lifecycle-home' })).value;
  const created = await execute(command({ spaceId: first.spaceId }, {
    method: 'page.create', operationId: 'lifecycle-note', pageId: 'lifecycle-note', kind: 'note',
    content: pageContent('Retained note', 'Original content'), properties: {},
  }));
  assert.equal(created.ok, true);
  const otherNote = await execute(command({ spaceId: second.spaceId }, {
    method: 'page.create', operationId: 'home-note', pageId: 'home-note', kind: 'note',
    content: pageContent('Other Space note', 'Other Space saved content'), properties: {},
  }));
  assert.equal(otherNote.ok, true);
  const owner = JSON.parse((await run(dir)).out);
  const config = {
    url: owner.url, token: session.tokens.ui, spaceId: null,
    initialSpaceId: first.spaceId, initialPageId: 'lifecycle-note', windowId: 'lifecycle-main',
  };
  const ui = renderBundledBrowser(config);
  const peer = renderBundledBrowser({ ...config, windowId: 'lifecycle-peer' });
  const otherWindow = renderBundledBrowser({
    ...config, initialSpaceId: second.spaceId, initialPageId: 'home-note', windowId: 'lifecycle-other-space',
  });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); otherWindow.dom.window.close(); });
  const selected = (window) => window.doc.querySelector('.sidebar__space-title')?.textContent;
  await ui.wait(() => ui.active()?.querySelector('p')?.textContent === 'Original content');
  await peer.wait(() => peer.active()?.querySelector('p')?.textContent === 'Original content');
  await otherWindow.wait(() => otherWindow.active()?.querySelector('p')?.textContent === 'Other Space saved content');
  const otherEditor = otherWindow.active();
  const retainedEditor = ui.active();
  ui.doc.querySelector('.sidebar__space').click();
  await ui.wait(() => [...ui.doc.querySelectorAll('[role=menuitem]')].some(row => row.textContent === 'Settings'));
  [...ui.doc.querySelectorAll('[role=menuitem]')].find(row => row.textContent === 'Settings').click();
  const settings = () => ui.doc.querySelector('[role=dialog][aria-label=Settings]');
  await ui.wait(settings);
  const edit = () => settings().querySelector('button[aria-label="Edit space name"]');
  const input = () => settings().querySelector('.space-page__input input');
  const displayedId = () => settings().querySelector('.space-page__id');
  const copyId = () => settings().querySelector('button[aria-label="Copy space ID"]');
  const copiedIds = [];
  let clipboardRefused = false;
  Object.defineProperty(ui.dom.window.navigator, 'clipboard', { configurable: true, value: {
    async writeText(value) {
      if (clipboardRefused) throw Error('Clipboard denied');
      copiedIds.push(value);
    },
  } });
  assert.equal(displayedId().textContent, first.spaceId);
  assert.equal(settings().textContent.includes(first.createdAt), false);
  assert.equal(displayedId().title, first.spaceId);
  assert.ok(copyId().classList.contains('button--ghost'));
  const copyToast = () => ui.doc.querySelector('.toast');
  clipboardRefused = true;
  copyId().click();
  await ui.wait(() => copyToast()?.textContent === 'Couldn’t copy the space ID. Try again.');
  assert.equal(copyToast().getAttribute('role'), 'alert');
  assert.equal(copyToast().querySelector('.toast__leading [data-icon]')?.dataset.icon, 'copy');
  assert.deepEqual(copiedIds, []);
  await new Promise(resolve => setTimeout(resolve, 5100));
  await ui.wait(() => !copyToast());
  clipboardRefused = false;
  copyId().click();
  await ui.wait(() => copyToast()?.textContent === 'Space ID copied to clipboard');
  assert.equal(copyId().querySelector('[data-icon]').getAttribute('data-icon'), 'copy');
  assert.equal(copyToast().getAttribute('role'), 'status');
  assert.equal(copyToast().firstElementChild.className, 'toast__leading');
  assert.equal(copyToast().querySelector('.toast__leading [data-icon]')?.dataset.icon, 'copy');
  assert.equal(copyToast().querySelector('.toast__leading').getAttribute('aria-hidden'), 'true');
  assert.ok(copyToast().classList.contains('toast--bottom-center'));
  assert.equal(Boolean(copyToast().closest('[inert]')), false);
  assert.deepEqual(copiedIds, [first.spaceId]);
  settings().querySelector('[role=tab][aria-label=Home]').click();
  await ui.wait(() => displayedId()?.textContent === second.spaceId);
  assert.equal(selected(ui), 'Studio');
  copyId().click();
  await ui.wait(() => copiedIds.length === 2 && copyToast()?.textContent === 'Space ID copied to clipboard');
  assert.deepEqual(copiedIds, [first.spaceId, second.spaceId]);
  assert.equal(ui.doc.querySelector('.toast[role=alert]'), null);
  settings().querySelector('[role=tab][aria-label=Studio]').click();
  await ui.wait(() => displayedId()?.textContent === first.spaceId);
  const enterName = async (name, key) => {
    edit().click();
    await ui.wait(() => ui.doc.activeElement === input() && !input().readOnly);
    Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(input(), name);
    input().dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    await ui.wait(() => input().value === name);
    input().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key, bubbles: true }));
  };
  await enterName('Cancelled', 'Escape');
  await ui.wait(() => input().readOnly);
  assert.equal(input().value, 'Studio');
  await enterName('Design', 'Enter');
  await ui.wait(() => selected(ui) === 'Design' && input().value === 'Design' && edit());
  await peer.wait(() => selected(peer) === 'Design');
  assert.equal(ui.active(), retainedEditor);
  assert.equal((await execute({ method: 'space.list' })).value.spaces.find(space => space.spaceId === first.spaceId).displayName, 'Design');

  const deleteButton = () => [...settings().querySelectorAll('button')].find(button => button.textContent === 'Delete space');
  const confirmation = () => ui.doc.querySelector('[role=dialog][aria-label="Delete space?"]');
  const confirmButton = () => [...confirmation().querySelectorAll('button')].find(button => button.textContent === 'Delete space');
  const typeConfirmation = async (name) => {
    const field = confirmation().querySelector('input');
    Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(field, name);
    field.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    await ui.wait(() => field.value === name);
  };
  deleteButton().click();
  await ui.wait(confirmation);
  assert.match(confirmation().textContent, /Permanently delete this space, including all notes and files/);
  assert.equal(confirmButton().disabled, false);
  assert.equal(confirmation().querySelector('input').placeholder, 'Design');
  confirmButton().click();
  await ui.wait(() => confirmation().querySelector('input')?.classList.contains('input__field--shake'));
  assert.equal(ui.doc.activeElement, confirmation().querySelector('input'));
  assert.equal(confirmation().querySelector('input').getAttribute('aria-invalid'), 'true');
  await typeConfirmation('design');
  assert.equal(confirmButton().disabled, false);
  confirmButton().click();
  await ui.wait(() => confirmation().querySelector('input')?.classList.contains('input__field--shake'));
  assert.equal((await execute({ method: 'space.list' })).value.spaces.length, 2);
  [...confirmation().querySelectorAll('button')].find(button => button.textContent === 'Cancel').click();
  await ui.wait(() => !confirmation());

  await control(dir, { failSaves: true, failProtection: true });
  await peer.type('Draft deliberately deleted with its Space');
  await otherWindow.type('Unrelated Space unsaved draft');
  deleteButton().click();
  await ui.wait(confirmation);
  assert.equal(confirmation().querySelector('input').value, '');
  await typeConfirmation('Design');
  await ui.wait(() => !confirmButton().disabled);
  confirmButton().click();
  await ui.wait(() => ui.closeRequested);
  await peer.wait(() => peer.closeRequested);
  assert.equal(ui.doc.querySelector('.workspace'), null);
  assert.equal(peer.doc.querySelector('.workspace'), null);
  assert.equal(peer.doc.body.textContent.includes('Draft deliberately deleted'), false);
  await otherWindow.wait(() => otherWindow.doc.querySelector('.sidebar__space-title')?.textContent === 'Home');
  assert.equal(otherWindow.active(), otherEditor);
  assert.equal(otherWindow.active().querySelector('p').textContent, 'Unrelated Space unsaved draft');
  otherWindow.doc.querySelector('.sidebar__space').click();
  await otherWindow.wait(() => otherWindow.doc.querySelector('[role=menu]'));
  await otherWindow.wait(() => ![...otherWindow.doc.querySelectorAll('[role=menuitem]')]
    .some(row => row.querySelector('.sidebar__space-title')?.textContent === 'Design'));
  otherWindow.doc.querySelector('.sidebar__space').click();
  assert.equal((await execute({ method: 'space.list' })).value.spaces.length, 1);
  const deletedRead = await execute({ method: 'page.read', spaceId: first.spaceId, pageId: 'lifecycle-note' });
  assert.equal(deletedRead.ok, false);
  const lateWrite = await execute(command({ spaceId: first.spaceId }, {
    method: 'page.create', operationId: 'late-write', pageId: 'late-note', kind: 'note',
    content: pageContent('Late note', 'Must not reappear'), properties: {},
  }));
  assert.equal(lateWrite.ok, false);
  const preserved = await execute({ method: 'page.read', spaceId: second.spaceId, pageId: 'home-note' });
  assert.equal(preserved.ok, true);
  assert.equal(preserved.value.content.value.content.find(block => block.type === 'paragraph').content[0].text,
    'Other Space saved content');
  const discoveryFrames = [
    { jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'deletion-audit', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'clutter_command',
      arguments: { apiVersion: 1, method: 'space.list' } } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'clutter_command',
      arguments: { apiVersion: 1, method: 'page.read', spaceId: first.spaceId, pageId: 'lifecycle-note' } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'clutter_command',
      arguments: { apiVersion: 1, method: 'page.read', spaceId: second.spaceId, pageId: 'home-note' } } },
  ];
  const discovery = await run(dir, ['--mcp'], discoveryFrames.map(JSON.stringify).join('\n') + '\n');
  assert.equal(discovery.code, 0, discovery.err);
  const discoveryReplies = discovery.out.trim().split('\n').map(JSON.parse);
  const discoveryValue = id => JSON.parse(discoveryReplies.find(reply => reply.id === id).result.content[0].text);
  assert.deepEqual(discoveryValue(2), await execute({ method: 'space.list' }));
  assert.equal(discoveryValue(3).ok, false);
  assert.deepEqual(discoveryValue(4), preserved);
  await control(dir, { failSaves: false, failProtection: false });
  assert.equal((await otherWindow.dom.window.clutterWindow.prepareClose()).safe, true);
  await otherWindow.dom.window.clutterWindow.resume();
  const savedOther = await execute({ method: 'page.read', spaceId: second.spaceId, pageId: 'home-note' });
  assert.equal(savedOther.value.content.value.content.find(block => block.type === 'paragraph').content[0].text,
    'Unrelated Space unsaved draft');

  const cliRename = { apiVersion: 1, method: 'space.rename', spaceId: second.spaceId,
    name: 'Renamed by CLI', operationId: 'rename-from-cli' };
  const cliRenamed = await execute(cliRename);
  assert.equal(cliRenamed.ok, true);
  await otherWindow.wait(() => selected(otherWindow) === 'Renamed by CLI');
  assert.equal(otherWindow.active(), otherEditor);

  const deleteLast = { apiVersion: 1, method: 'space.delete', spaceId: second.spaceId,
    operationId: 'delete-last', confirmationName: 'Renamed by CLI' };
  assert.equal((await execute({ ...deleteLast, confirmationName: 'Home' })).error.code, 'SPACE_NAME_MISMATCH');
  const deleted = await execute(deleteLast);
  assert.equal(deleted.ok, true);
  await otherWindow.wait(() => otherWindow.doc.querySelector('button[aria-label="Create a new space"]'));
  assert.equal(ui.doc.querySelector('.workspace'), null);
  const initialize = {
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'space-lifecycle', version: '1' } },
  };
  const mcp = await run(dir, ['--mcp'], [
    initialize, { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'clutter_command', arguments: deleteLast } },
  ].map(JSON.stringify).join('\n') + '\n');
  assert.equal(mcp.code, 0, mcp.err);
  const replies = mcp.out.trim().split('\n').map(JSON.parse);
  const value = id => JSON.parse(replies.find(reply => reply.id === id).result.content[0].text);
  assert.deepEqual(value(2), deleted);
  const noResurrection = await execute({ method: 'space.create', name: 'Studio', operationId: 'lifecycle-studio' });
  assert.equal(noResurrection.error.code, 'SPACE_DELETED');
  otherWindow.doc.querySelector('button[aria-label="Create a new space"]').click();
  await otherWindow.wait(() => otherWindow.doc.querySelector('#space-details-name'));
  const newName = otherWindow.doc.querySelector('#space-details-name');
  Object.getOwnPropertyDescriptor(otherWindow.dom.window.HTMLInputElement.prototype, 'value').set.call(newName, 'New after deletion');
  newName.dispatchEvent(new otherWindow.dom.window.Event('input', { bubbles: true }));
  otherWindow.button('Create').click();
  await otherWindow.wait(() => selected(otherWindow) === 'New after deletion');
  const currentSpaces = (await execute({ method: 'space.list' })).value.spaces;
  assert.equal(currentSpaces.length, 1);
  assert.notEqual(currentSpaces[0].spaceId, first.spaceId);
  assert.notEqual(currentSpaces[0].spaceId, second.spaceId);
  const selection = await fetch(owner.url + '/workspace', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.tokens.ui },
    body: JSON.stringify({ action: 'read', windowId: 'lifecycle-other-space', initialSpaceId: null }),
  });
  assert.equal((await selection.json()).value.spaceId, currentSpaces[0].spaceId);
  const mcpSpace = (await execute({ method: 'space.create', name: 'MCP deletion target', operationId: 'mcp-delete-target' })).value;
  const mcpDeletion = { apiVersion: 1, method: 'space.delete', spaceId: mcpSpace.spaceId,
    confirmationName: 'MCP deletion target', operationId: 'mcp-initiated-delete' };
  const mcpDeleted = await run(dir, ['--mcp'], [
    initialize, { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'clutter_command', arguments: mcpDeletion } },
  ].map(JSON.stringify).join('\n') + '\n');
  assert.equal(mcpDeleted.code, 0, mcpDeleted.err);
  const mcpReceipt = JSON.parse(mcpDeleted.out.trim().split('\n').map(JSON.parse)
    .find(reply => reply.id === 7).result.content[0].text);
  assert.equal(mcpReceipt.ok, true);
  assert.deepEqual(await execute(mcpDeletion), mcpReceipt);
  assert.equal((await execute({ method: 'space.list' })).value.spaces.some(space => space.spaceId === mcpSpace.spaceId), false);
  assert.equal(selected(otherWindow), 'New after deletion');
  assert.deepEqual(otherWindow.errors, []);
  assert.deepEqual(ui.errors, []);
  assert.deepEqual(peer.errors, []);
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.equal((await peer.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.equal((await otherWindow.dom.window.clutterWindow.prepareClose()).safe, true);
});

for (const source of ['ui', 'cli', 'mcp']) {
  test('deletion from ' + source + ' keeps one of five windows and uses its MRU, list and Welcome fallbacks', async (t) => {
    const profileDir = join(realpathSync(base), 'window-lifecycle-' + source);
    const dir = await createSession(resources, { profileDir });
    sessions.push(dir);
    const m = readSession(dir, resources);
    const execute = async command => JSON.parse((await run(dir, [], JSON.stringify({ apiVersion: 1, ...command }))).out);
    const first = (await execute({ method: 'space.create', name: 'Alpha', operationId: 'alpha' })).value;
    const recent = (await execute({ method: 'space.create', name: 'Recent', operationId: 'recent' })).value;
    const target = (await execute({ method: 'space.create', name: 'Target', operationId: 'target' })).value;
    const owner = JSON.parse((await run(dir)).out);
    const windows = [];
    const keeperIndex = source === 'ui' ? 2 : 0;
    t.after(() => { for (const window of windows) window.dom.window.close(); });
    const selected = window => window.doc.querySelector('.sidebar__space-title')?.textContent;
    for (let index = 0; index < 5; index++) {
      const window = renderBundledBrowser({
        url: owner.url, token: m.tokens.ui, spaceId: null,
        initialSpaceId: index === keeperIndex ? recent.spaceId : target.spaceId,
        initialPageId: null, windowId: 'lifecycle-' + source + '-' + index,
      });
      windows.push(window);
      await window.wait(() => selected(window) === (index === keeperIndex ? 'Recent' : 'Target'));
    }
    const keeper = windows[keeperIndex];
    keeper.doc.querySelector('.sidebar__space').click();
    const targetRow = () => [...keeper.doc.querySelectorAll('[role=menuitem]')]
      .find(row => row.querySelector('.sidebar__space-title')?.textContent === 'Target');
    await keeper.wait(targetRow);
    targetRow().click();
    await keeper.wait(() => selected(keeper) === 'Target');

    const deletion = { apiVersion: 1, method: 'space.delete', spaceId: target.spaceId,
      confirmationName: 'Target', operationId: 'delete-target' };
    const initialize = { jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'window-lifecycle', version: '1' } } };
    const viaMcp = async command => {
      const result = await run(dir, ['--mcp'], [
        initialize, { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'clutter_command', arguments: command } },
      ].map(JSON.stringify).join('\n') + '\n');
      assert.equal(result.code, 0, result.err);
      const reply = result.out.trim().split('\n').map(JSON.parse).find(reply => reply.id === 2);
      return JSON.parse(reply.result.content[0].text);
    };
    if (source === 'ui') {
      keeper.doc.querySelector('.sidebar__space').click();
      const settingsRow = () => [...keeper.doc.querySelectorAll('[role=menuitem]')].find(row => row.textContent === 'Settings');
      await keeper.wait(settingsRow);
      settingsRow().click();
      await keeper.wait(() => keeper.doc.querySelector('[role=dialog][aria-label=Settings]'));
      [...keeper.doc.querySelector('[aria-label=Settings]').querySelectorAll('button')]
        .find(button => button.textContent === 'Delete space').click();
      const confirmation = () => keeper.doc.querySelector('[role=dialog][aria-label="Delete space?"]');
      await keeper.wait(confirmation);
      const input = confirmation().querySelector('input');
      Object.getOwnPropertyDescriptor(keeper.dom.window.HTMLInputElement.prototype, 'value').set.call(input, 'Target');
      input.dispatchEvent(new keeper.dom.window.Event('input', { bubbles: true }));
      [...confirmation().querySelectorAll('button')].find(button => button.textContent === 'Delete space').click();
    } else {
      assert.equal((source === 'cli' ? await execute(deletion) : await viaMcp(deletion)).ok, true);
    }
    await keeper.wait(() => selected(keeper) === 'Recent');
    assert.equal(keeper.closeRequested, false);
    for (const [index, window] of windows.entries()) {
      if (index !== keeperIndex) await window.wait(() => window.closeRequested);
      assert.deepEqual(window.errors, []);
    }
    const list = await execute({ method: 'space.list' });
    assert.deepEqual(list.value.spaces.map(space => space.displayName), ['Alpha', 'Recent']);

    const next = { apiVersion: 1, method: 'space.delete', spaceId: recent.spaceId,
      confirmationName: 'Recent', operationId: 'delete-recent' };
    assert.equal((await execute(next)).ok, true);
    await keeper.wait(() => selected(keeper) === 'Alpha');
    assert.equal(keeper.closeRequested, false);
    assert.deepEqual(await viaMcp(next), await execute(next));
    assert.equal(keeper.closeRequested, false);

    assert.equal((await viaMcp({ apiVersion: 1, method: 'space.delete', spaceId: first.spaceId,
      confirmationName: 'Alpha', operationId: 'delete-alpha' })).ok, true);
    await keeper.wait(() => keeper.doc.querySelector('button[aria-label="Create a new space"]'));
    assert.equal(keeper.closeRequested, false);
    assert.equal(windows.filter(window => !window.closeRequested).length, 1);
    assert.deepEqual((await execute({ method: 'space.list' })).value.spaces, []);
    assert.deepEqual(keeper.errors, []);
  });
}

test('bundled per-level resource sorting persists across windows, preserves manual order and records only actual page opens', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'sort-profile') });
  sessions.push(dir);
  const session = readSession(dir, resources);
  const owner = JSON.parse((await run(dir)).out);
  const command = async input => {
    const result = await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }));
    assert.equal(result.code, 0, result.err + result.out);
    return JSON.parse(result.out).value;
  };
  const space = await command({ method: 'space.create', name: 'Sorting', operationId: 'sorting-space' });
  const folder = (name, parentFolderId = null) => command({ method: 'folder.create', spaceId: space.spaceId, area: 'notes',
    parentFolderId, name, operationId: 'create-' + name.replaceAll(' ', '-') });
  const a = await folder('A folder');
  await command({ method: 'page.create', spaceId: space.spaceId, pageId: 'one', kind: 'note', operationId: 'page-one', properties: {}, content: pageContent('Z note', 'One') });
  const b = await folder('B folder');
  await command({ method: 'page.create', spaceId: space.spaceId, pageId: 'two', kind: 'note', operationId: 'page-two', properties: {}, content: pageContent('M note', 'Two') });
  const parent = await folder('Container');
  await folder('A child', parent.folderId);
  await folder('Z child', parent.folderId);
  const metadata = () => command({ method: 'resource.metadata.list', spaceId: space.spaceId });
  const views = () => command({ method: 'collection.view.list', spaceId: space.spaceId, area: 'notes' });
  const config = { url: owner.url, spaceId: session.spaceId, initialSpaceId: space.spaceId,
    token: session.tokens.ui, bootNonce: 'sort-test' };
  let loseSort = true;
  const changes = [], openings = [];
  let ui = renderBundledBrowser({ ...config, windowId: 'sort-ui' }, {
    async request(address, options) {
      if (address.endsWith('/api')) {
        const input = JSON.parse(options.body);
        if (input.method === 'resource.opened') openings.push(input);
        if (input.method === 'collection.view.update') {
          changes.push(input);
          if (loseSort) {
            loseSort = false;
            const response = await fetch(address, options);
            assert.equal((await response.json()).ok, true);
            throw Error('Lost durable sort response');
          }
        }
      }
      return fetch(address, options);
    },
  });
  const other = renderBundledBrowser({ ...config, windowId: 'sort-peer' });
  t.after(() => { ui.dom.window.close(); other.dom.window.close(); });
  // The Folders tree only: Recent and Favorites list notes too.
  const foldersTree = browser => [...browser.doc.querySelectorAll('.section-header__title')].find(node => node.textContent === 'Folders')?.closest('.section');
  const title = (browser, name) => [...(foldersTree(browser)?.querySelectorAll('.sidebar__note-title') ?? [])].find(node => node.textContent === name)?.closest('.entry');
  const displayed = (browser, level = 0) => [...(foldersTree(browser)?.querySelectorAll('[data-roving-navigation-item]') ?? [])]
    .filter(row => Number(row.style.getPropertyValue('--tree-level')) === level)
    .map(row => row.querySelector('.sidebar__note-title')?.textContent).filter(Boolean);
  const menu = () => ui.doc.querySelector('body > .overlay [role="menu"]');
  const item = name => [...menu().querySelectorAll('[role="menuitem"]')].find(node => node.querySelector('.menu__item-label')?.textContent === name);
  const sortBy = async (name, parentName) => {
    if (parentName) {
      title(ui, parentName).querySelector('[aria-label="More actions"]').click();
      await ui.wait(() => menu() && item('Sort by'));
      item('Sort by').click();
      await ui.wait(() => menu() && item(name));
    } else {
      ui.doc.querySelector('[aria-label="Folders actions"]').click();
      await ui.wait(menu);
    }
    assert.notEqual(item(name).getAttribute('aria-disabled'), 'true');
    item(name).click();
    if (parentName) menu().closest('.overlay').querySelector('.overlay__backdrop').click();
    await ui.wait(() => !menu());
  };
  await ui.wait(() => displayed(ui).length === 3 && displayed(other).length === 3);
  // A level with no saved choice shows Last edited, newest first (the Core default).
  assert.deepEqual(displayed(ui), ['Container', 'B folder', 'A folder']);
  assert.ok((await metadata()).resources.every(resource => resource.lastOpenedAt === null), 'restoration and background preparation do not record an opening');
  await sortBy('Created');
  await ui.wait(() => ui.doc.querySelector('.toast')?.textContent.includes('Couldn’t confirm the change. Try again.'));
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, false, 'unknown sort cannot be silently lost on close');
  await sortBy('Name');
  await ui.wait(() => ui.doc.querySelector('.toast')?.textContent === 'Finish the previous change first.');
  assert.equal(changes.length, 1, 'blocked sort never submits another mutation');
  await sortBy('Created');
  await ui.wait(() => changes.length === 2 && displayed(ui)[0] === 'Container');
  assert.deepEqual(changes[0], changes[1], 'the same key retries the admitted command instead of flipping direction');
  const newest = ['Container', 'B folder', 'A folder'];
  assert.deepEqual(displayed(ui), newest);
  await other.wait(() => displayed(other).join('|') === newest.join('|'));
  await sortBy('Created');
  const oldest = [...newest].reverse();
  await ui.wait(() => displayed(ui).join('|') === oldest.join('|'));
  title(ui, 'Container').querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => title(ui, 'A child'));
  await sortBy('Created', 'Container');
  await ui.wait(() => displayed(ui, 1).join('|') === 'Z child|A child');
  assert.deepEqual(displayed(ui), oldest, 'folder-level choice never changes root sorting');
  assert.equal((await metadata()).resources.find(resource => resource.resourceId === parent.folderId).lastOpenedAt, null, 'caret expansion is not a page opening');
  title(ui, 'Container').click();
  assert.equal((await metadata()).resources.find(resource => resource.resourceId === parent.folderId).lastOpenedAt, null, 'selection without an actual folder page is not fabricated activity');
  await command({ method: 'folder.rename', spaceId: space.spaceId, folderId: a.folderId,
    expectedRevision: 1, operationId: 'recently-edited', name: 'A folder edited' });
  await ui.wait(() => title(ui, 'A folder edited'));
  await sortBy('Last edited');
  await ui.wait(() => displayed(ui)[0] === 'A folder edited');
  const noteWindow = renderBundledBrowser({ ...config, windowId: 'sort-open-note', initialPageId: 'two' }, {
    async request(address, options) {
      if (address.endsWith('/api') && JSON.parse(options.body).method === 'resource.opened') openings.push(JSON.parse(options.body));
      return fetch(address, options);
    },
  });
  t.after(() => noteWindow.dom.window.close());
  await noteWindow.wait(() => noteWindow.active()?.textContent.includes('Two') && openings.some(input => input.resourceId === 'two'));
  await sortBy('Last opened');
  await ui.wait(() => displayed(ui).join('|') === 'A folder edited|B folder|Container');
  assert.equal(title(ui, 'M note'), undefined, 'opening a note never adds it to the Folders tree');
  assert.equal(title(ui, 'Z note'), undefined);
  const activity = (await metadata()).resources;
  assert.equal(activity.find(resource => resource.resourceId === 'one').lastOpenedAt, null);
  assert.ok(activity.find(resource => resource.resourceId === 'two').lastOpenedAt);
  assert.equal(openings.some(input => input.resourceType === 'folder'), false);
  const rootView = (await views()).views.find(view => view.parentFolderId === null);
  const manualOrder = [{ resourceType: 'folder', resourceId: b.folderId },
    { resourceType: 'folder', resourceId: a.folderId }];
  await command({ method: 'collection.view.update', spaceId: space.spaceId, area: 'notes', parentFolderId: null,
    expectedRevision: rootView.revision, operationId: 'peer-manual-order', sort: { key: 'manual', descending: false }, manualOrder });
  const manualNames = ['B folder', 'A folder edited', 'Container'];
  await ui.wait(() => displayed(ui).join('|') === manualNames.join('|'));
  await other.wait(() => displayed(other).join('|') === manualNames.join('|'));
  await sortBy('Name');
  await ui.wait(() => displayed(ui)[0] === 'A folder edited');
  await sortBy('Manual');
  await ui.wait(() => displayed(ui).join('|') === manualNames.join('|'));
  assert.deepEqual((await views()).views.find(view => view.parentFolderId === null).manualOrder, manualOrder);
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  ui.dom.window.close();
  ui = renderBundledBrowser({ ...config, windowId: 'sort-ui' });
  await ui.wait(() => displayed(ui).join('|') === manualNames.join('|'));
  assert.ok(title(ui, 'Z child'), 'folder expansion survives reopening this window');
  assert.equal(title(other, 'Z child'), undefined, 'expansion stays independent in another window');
  let childOpenRequests = 0;
  const childOptions = { ...config, windowId: 'sort-explicit-child', initialPageId: 'one' };
  const childTransport = { async request(address, options) {
    if (address.endsWith('/api') && JSON.parse(options.body).method === 'resource.opened') childOpenRequests++;
    return fetch(address, options);
  } };
  let child = renderBundledBrowser(childOptions, childTransport);
  t.after(() => child.dom.window.close());
  await child.wait(() => child.active() && childOpenRequests === 1);
  assert.equal((await child.dom.window.clutterWindow.prepareClose()).safe, true);
  const openedInChild = (await metadata()).resources.find(resource => resource.resourceId === 'one').lastOpenedAt;
  assert.ok(openedInChild, 'an explicit new-window page request records its actual opening');
  child.dom.window.close();
  child = renderBundledBrowser(childOptions, childTransport);
  await child.wait(() => child.active());
  assert.equal(childOpenRequests, 1, 'restoring that window never repeats its original open activity');
  assert.equal((await metadata()).resources.find(resource => resource.resourceId === 'one').lastOpenedAt, openedInChild);
  assert.deepEqual((await command({ method: 'page.list', spaceId: space.spaceId })).pages.map(page => page.pageId), ['one', 'two']);
  assert.equal((await command({ method: 'page.read', spaceId: space.spaceId, pageId: 'two' })).title, 'M note');
  assert.equal(title(ui, 'M note'), undefined, 'reopening keeps unfiled notes out of folders');
  assert.deepEqual(ui.errors, []); assert.deepEqual(other.errors, []); assert.deepEqual(child.errors, []); assert.deepEqual(noteWindow.errors, []);
});

test('bundled single-folder drag matches main targets, sort transitions, More reveal and retained retry across windows', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'folder-drag-profile') });
  sessions.push(dir);
  const session = readSession(dir, resources), owner = JSON.parse((await run(dir)).out);
  const command = async input => {
    const result = await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }));
    assert.equal(result.code, 0, result.out + result.err); return JSON.parse(result.out).value;
  };
  const space = await command({ method: 'space.create', name: 'Drag', operationId: 'drag-space' });
  const folder = (name, parentFolderId = null) => command({ method: 'folder.create', spaceId: space.spaceId, area: 'notes', name, parentFolderId, operationId: 'create-' + name });
  const a = await folder('Alpha'), b = await folder('Beta'), c = await folder('Charlie');
  const child = await folder('Child', a.folderId); await folder('Nested', b.folderId);
  for (let n = 0; n < 11; n++) await folder('Other' + String(n).padStart(2, '0'));
  await command({ method: 'collection.view.update', spaceId: space.spaceId, area: 'notes', parentFolderId: b.folderId,
    operationId: 'beta-sort', expectedRevision: 0, sort: { key: 'created', descending: true } });
  // This test is about drag mechanics, so the root keeps a stable name order instead of the Last edited default.
  await command({ method: 'collection.view.update', spaceId: space.spaceId, area: 'notes', parentFolderId: null,
    operationId: 'root-name-sort', expectedRevision: 0, sort: { key: 'name', descending: false } });
  const config = { url: owner.url, spaceId: session.spaceId, initialSpaceId: space.spaceId, token: session.tokens.ui, bootNonce: 'drag-ui' };
  const moves = []; let loseNext = false;
  const ui = renderBundledBrowser({ ...config, windowId: 'drag-ui' }, { async request(address, options) {
    if (address.endsWith('/api') && JSON.parse(options.body).method === 'folder.move') {
      moves.push(JSON.parse(options.body));
      if (loseNext) { loseNext = false; const response = await fetch(address, options); assert.equal((await response.json()).ok, true); throw Error('lost durable drop'); }
    }
    return fetch(address, options);
  } });
  const peer = renderBundledBrowser({ ...config, windowId: 'drag-peer' });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); });
  const rows = browser => [...browser.doc.querySelectorAll('.section__content [data-drag-id]')];
  const title = (browser, name) => rows(browser).find(row => row.querySelector('.sidebar__note-title')?.textContent === name);
  const rootNames = browser => rows(browser).filter(row => !row.dataset.dragParent).map(row => row.querySelector('.sidebar__note-title').textContent);
  await ui.wait(() => rows(ui).length === 10 && rows(peer).length === 10);
  const proto = ui.dom.window.HTMLElement.prototype, originalRect = proto.getBoundingClientRect;
  // jsdom does not implement native pointer capture; retain its ownership for lifecycle assertions.
  const captures = new Map();
  proto.setPointerCapture = function(id) { captures.set(id, this); };
  proto.hasPointerCapture = function(id) { return captures.get(id) === this; };
  proto.releasePointerCapture = function(id) { if (captures.get(id) === this) captures.delete(id); };
  proto.getBoundingClientRect = function() {
    if (this.classList.contains('sidebar--content')) return { left: 0, right: 300, top: 0, bottom: 1000, width: 300, height: 1000 };
    if (this.matches('[data-drag-id], .show-more-entry') && !this.closest('.drag-visuals')) {
      const siblings = [...ui.doc.querySelectorAll('.section__content [data-drag-id], .section__content .show-more-entry')];
      const top = 100 + siblings.indexOf(this) * 32;
      return { left: 0, right: 280, top, bottom: top + 32, width: 280, height: 32 };
    }
    return originalRect.call(this);
  };
  ui.doc.querySelector('.sidebar--content').style.overflowY = 'auto';
  const point = (target, type, x, y) => target.dispatchEvent(new ui.dom.window.PointerEvent(type, {
    bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true, pointerId: 3, clientX: x, clientY: y }));
  const start = row => { const r = row.getBoundingClientRect(); point(row, 'pointerdown', 80, r.top + 16); };
  const hover = (row, edge = 'inside', x = 80) => { const r = row.getBoundingClientRect(); point(ui.doc, 'pointermove', x, edge === 'before' ? r.top + 1 : edge === 'after' ? r.bottom - 1 : r.top + 16); };
  const release = () => point(ui.doc, 'pointerup', 80, 0);
  const cancel = () => { ui.doc.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); release(); };
  const feedback = () => ui.doc.querySelector('[data-drop-feedback]');
  start(title(ui, 'Alpha')); hover(title(ui, 'Charlie'), 'before');
  await ui.wait(() => feedback()?.dataset.dropFeedback === 'insert');
  assert.equal(captures.get(3) === ui.doc.documentElement, true);
  assert.ok(ui.doc.querySelector('.drag-snapshot'));
  assert.equal(title(ui, 'Alpha').getAttribute('data-drag-source'), 'true');
  assert.ok(title(ui, 'Alpha').hasAttribute('inert'));
  cancel(); await ui.wait(() => !feedback() && !ui.doc.querySelector('.drag-snapshot'));
  assert.equal(captures.size, 0);
  assert.equal(moves.length, 0, 'cancel never submits a move or changes sort');
  start(title(ui, 'Alpha')); hover(title(ui, 'Charlie'), 'before');
  await ui.wait(() => feedback()); release();
  await ui.wait(() => rootNames(ui).slice(0, 3).join('|') === 'Beta|Alpha|Charlie');
  assert.equal(captures.size, 0);
  await peer.wait(() => rootNames(peer).slice(0, 3).join('|') === 'Beta|Alpha|Charlie');
  assert.equal(moves[0].position.edge, 'before');
  const views = () => command({ method: 'collection.view.list', spaceId: space.spaceId, area: 'notes' });
  assert.equal((await views()).views.find(view => view.parentFolderId === null).sort.key, 'manual');
  start(title(ui, 'Alpha')); hover(title(ui, 'Beta'));
  await ui.wait(() => feedback()?.dataset.dropFeedback === 'inside'); release();
  await ui.wait(() => !title(ui, 'Alpha'));
  assert.equal(moves[1].position, undefined);
  assert.equal((await views()).views.find(view => view.parentFolderId === b.folderId).sort.key, 'created');
  title(ui, 'Beta').querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => title(ui, 'Alpha'));
  title(ui, 'Alpha').querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => title(ui, 'Child'));
  start(title(ui, 'Alpha')); hover(title(ui, 'Child'), 'before');
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(Boolean(feedback()), false, 'a descendant child list is never a drop destination'); cancel();
  assert.equal(moves.length, 2);
  start(title(ui, 'Alpha')); hover(title(ui, 'Charlie'), 'before');
  await ui.wait(() => feedback()?.dataset.dropFeedback === 'insert'); release();
  await ui.wait(() => rootNames(ui).slice(0, 3).join('|') === 'Beta|Alpha|Charlie');
  const returned = (await command({ method: 'folder.list', spaceId: space.spaceId, area: 'notes' })).folders;
  assert.equal(returned.find(folder => folder.folderId === child.folderId).parentFolderId, a.folderId);
  const more = ui.doc.querySelector('[data-cap-key="root"]'); assert.ok(more);
  start(title(ui, 'Charlie')); hover(more);
  await ui.wait(() => rootNames(ui).length === 14);
  assert.equal(moves.length, 3, 'temporary More reveal writes nothing'); cancel();
  await ui.wait(() => rootNames(ui).length === 10);
  loseNext = true;
  start(title(ui, 'Charlie')); hover(title(ui, 'Beta'), 'before');
  await ui.wait(() => feedback()?.dataset.dropFeedback === 'insert'); release();
  const retry = () => [...ui.doc.querySelectorAll('.toast button')].find(button => button.textContent === 'Retry');
  await ui.wait(retry); retry().click();
  await ui.wait(() => moves.length === 5 && rootNames(ui)[0] === 'Charlie');
  assert.deepEqual(moves[3], moves[4], 'lost drop replays the same operation and position');
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.deepEqual(ui.errors, []); assert.deepEqual(peer.errors, []);
});

test('bundled folder Favorites share actions, durable data, peer refresh and retained exact retry', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'folder-favorites-profile') });
  sessions.push(dir);
  const session = readSession(dir, resources), owner = JSON.parse((await run(dir)).out);
  const command = async input => {
    const result = await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }));
    assert.equal(result.code, 0, result.out + result.err); return JSON.parse(result.out).value;
  };
  const space = await command({ method: 'space.create', name: 'Favorites', operationId: 'space' });
  const elsewhere = await command({ method: 'space.create', name: 'Elsewhere', operationId: 'elsewhere' });
  const parent = await command({ method: 'folder.create', spaceId: space.spaceId, area: 'notes', parentFolderId: null,
    name: 'Z Parent', operationId: 'parent', icon: { type: 'emoji', emoji: '🍊' } });
  const child = await command({ method: 'folder.create', spaceId: space.spaceId, area: 'notes', parentFolderId: parent.folderId,
    name: 'Apricot', operationId: 'child', icon: { type: 'emoji', emoji: '🍑' } });
  const config = { url: owner.url, spaceId: session.spaceId, initialSpaceId: space.spaceId, token: session.tokens.ui, bootNonce: 'favorite-ui' };
  const writes = []; let loseNext = false;
  const ui = renderBundledBrowser({ ...config, windowId: 'favorite-ui' }, { async request(address, options) {
    const input = JSON.parse(options.body);
    if (input.method === 'folder.update' && input.patch.favorite !== undefined) {
      writes.push(input);
      if (loseNext) { loseNext = false; const response = await fetch(address, options); assert.equal((await response.json()).ok, true); throw Error('lost favorite response'); }
    }
    return fetch(address, options);
  } });
  const peer = renderBundledBrowser({ ...config, windowId: 'favorite-peer' });
  const other = renderBundledBrowser({ ...config, initialSpaceId: elsewhere.spaceId, windowId: 'favorite-other-space' });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); other.dom.window.close(); });
  const section = (browser, title) => [...browser.doc.querySelectorAll('.section-header__title')].find(node => node.textContent === title)?.closest('.section');
  const tree = (browser, id) => section(browser, 'Folders')?.querySelector(`[data-drag-id="${id}"]`);
  const favorite = (browser, name) => [...(section(browser, 'Favorites')?.querySelectorAll('.folder__title') ?? [])]
    .find(node => node.textContent === name)?.closest('.entry');
  const choose = async (browser, row, label) => {
    row.querySelector('button[aria-label="More actions"]').click();
    const item = () => [...browser.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
    await browser.wait(item); item().click();
  };
  await ui.wait(() => tree(ui, parent.folderId) && tree(peer, parent.folderId));
  assert.equal(Boolean(section(ui, 'Favorites')), false);
  await choose(ui, tree(ui, parent.folderId), 'Add to favorites');
  await ui.wait(() => favorite(ui, 'Z Parent'));
  await peer.wait(() => favorite(peer, 'Z Parent'));
  assert.equal(section(ui, 'Favorites').querySelectorAll('.folder__title').length, 1);
  assert.equal(Boolean(tree(ui, parent.folderId)), true, 'favorite remains in original tree');
  assert.equal(Boolean(favorite(ui, 'Z Parent').querySelector('[aria-label="Expand folder"]')), false, 'shortcut is flat');
  assert.equal(favorite(ui, 'Z Parent').querySelector('.emoji-icon').textContent, '🍊');
  assert.equal(favorite(ui, 'Z Parent').querySelector('button[aria-label="New note"]').disabled, false);
  await choose(ui, favorite(ui, 'Z Parent'), 'Remove from favorites');
  await ui.wait(() => !section(ui, 'Favorites'));
  await peer.wait(() => !section(peer, 'Favorites'));
  tree(ui, parent.folderId).querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => tree(ui, child.folderId));
  await choose(ui, tree(ui, child.folderId), 'Add to favorites');
  await ui.wait(() => favorite(ui, 'Apricot'));
  await peer.wait(() => favorite(peer, 'Apricot'));
  assert.equal(Boolean(tree(peer, child.folderId)), false, 'nested shortcut appears while parent stays collapsed');
  let current = (await command({ method: 'folder.list', spaceId: space.spaceId, area: 'notes' })).folders.find(row => row.folderId === child.folderId);
  await command({ method: 'folder.update', spaceId: space.spaceId, folderId: child.folderId, expectedRevision: current.revision,
    operationId: 'metadata', patch: { name: 'Peach', icon: { type: 'emoji', emoji: '🍒' } } });
  await ui.wait(() => favorite(ui, 'Peach')?.querySelector('.emoji-icon')?.textContent === '🍒');
  await peer.wait(() => favorite(peer, 'Peach')?.querySelector('.emoji-icon')?.textContent === '🍒');
  loseNext = true;
  await choose(ui, tree(ui, parent.folderId), 'Add to favorites');
  const retry = () => [...ui.doc.querySelectorAll('.toast button')].find(node => node.textContent === 'Retry');
  await ui.wait(retry);
  retry().click();
  await ui.wait(() => favorite(ui, 'Z Parent') && writes.length === 5);
  assert.deepEqual(writes[3], writes[4], 'uncertain menu action replays exact inputs and operation ID');
  assert.deepEqual([...section(ui, 'Favorites').querySelectorAll('.folder__title')].map(node => node.textContent), ['Peach', 'Z Parent']);
  current = (await command({ method: 'folder.list', spaceId: space.spaceId, area: 'notes' })).folders.find(row => row.folderId === child.folderId);
  await command({ method: 'folder.move', spaceId: space.spaceId, folderId: child.folderId, expectedRevision: current.revision,
    operationId: 'transfer', destinationSpaceId: elsewhere.spaceId, parentFolderId: null });
  await ui.wait(() => !favorite(ui, 'Peach'));
  await peer.wait(() => !favorite(peer, 'Peach'));
  await other.wait(() => favorite(other, 'Peach'));
  loseNext = true;
  await choose(ui, favorite(ui, 'Z Parent'), 'Remove from favorites');
  await ui.wait(retry);
  const beforeClose = writes.at(-1);
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.deepEqual(writes.at(-1), beforeClose, 'close guard replays the retained exact favorite action');
  await ui.wait(() => !section(ui, 'Favorites'));
  await peer.wait(() => !section(peer, 'Favorites'));
  assert.deepEqual(ui.errors, []); assert.deepEqual(peer.errors, []); assert.deepEqual(other.errors, []);
});

test('bundled folder Trash menu removes tree and favorite shortcuts in peer windows and permits headless restore', async t => {
  const dir=await createSession(resources,{profileDir:join(realpathSync(base),'folder-trash-profile')});
  sessions.push(dir);
  const session=readSession(dir,resources),owner=JSON.parse((await run(dir)).out);
  const command=async input=>{
    const result=await run(dir,[],JSON.stringify({apiVersion:1,...input}));
    assert.equal(result.code,0,result.out+result.err);return JSON.parse(result.out).value;
  };
  const space=await command({method:'space.create',name:'Trash',operationId:'space'});
  const parent=await command({method:'folder.create',spaceId:space.spaceId,area:'notes',parentFolderId:null,name:'Parent',operationId:'parent'});
  const child=await command({method:'folder.create',spaceId:space.spaceId,area:'notes',parentFolderId:parent.folderId,name:'Child',operationId:'child'});
  await command({method:'folder.update',spaceId:space.spaceId,folderId:child.folderId,expectedRevision:child.revision,patch:{favorite:true},operationId:'favorite'});
  const config={url:owner.url,spaceId:session.spaceId,initialSpaceId:space.spaceId,token:session.tokens.ui,bootNonce:'trash-ui'};
  const writes=[];let loseNext=true;
  const ui=renderBundledBrowser({...config,windowId:'trash-ui'},{async request(address,options){
    const input=JSON.parse(options.body);
    if(input.method==='folder.trash'){
      writes.push(input);
      if(loseNext){loseNext=false;const response=await fetch(address,options);assert.equal((await response.json()).ok,true);throw Error('lost Trash response');}
    }
    return fetch(address,options);
  }});
  const peer=renderBundledBrowser({...config,windowId:'trash-peer'});
  t.after(()=>{ui.dom.window.close();peer.dom.window.close()});
  const tree=browser=>browser.doc.querySelector(`[data-drag-id="${parent.folderId}"]`);
  const shortcut=browser=>[...browser.doc.querySelectorAll('.folder__title')].some(node=>node.textContent==='Child');
  await ui.wait(()=>tree(ui)&&tree(peer)&&shortcut(ui)&&shortcut(peer));
  assert.equal(ui.doc.querySelector('button[aria-label="Trash"]').disabled,true);
  assert.equal(ui.doc.querySelector('button[aria-label="Archive"]'),null);
  tree(ui).querySelector('button[aria-label="More actions"]').click();
  const action=()=>[...ui.doc.querySelectorAll('[role="menuitem"]')].find(node=>node.textContent.trim()==='Move to Trash');
  await ui.wait(action);assert.notEqual(action().getAttribute('aria-disabled'),'true');action().click();
  const retry=()=>[...ui.doc.querySelectorAll('.toast button')].find(node=>node.textContent==='Retry');
  await ui.wait(retry);retry().click();
  await ui.wait(()=>!tree(ui)&&!shortcut(ui)&&writes.length===2);
  await peer.wait(()=>!tree(peer)&&!shortcut(peer));
  assert.deepEqual(writes[0],writes[1]);
  let hidden=(await command({method:'folder.list',spaceId:space.spaceId,area:'notes',status:'trashed'})).folders;
  assert.equal(hidden.length,2);
  const undo=()=>[...ui.doc.querySelectorAll('.toast button')].find(node=>node.textContent==='Undo');
  await ui.wait(undo);
  assert.ok(ui.doc.querySelector('.toast [data-icon="trash"]'));
  undo().click();
  await ui.wait(()=>tree(ui)&&shortcut(ui));await peer.wait(()=>tree(peer)&&shortcut(peer));
  // A later headless Trash/Restore operation uses the same active-list refresh.
  const live=(await command({method:'folder.list',spaceId:space.spaceId,area:'notes'})).folders;
  await command({method:'folder.trash',spaceId:space.spaceId,folderId:parent.folderId,expectedRevision:live.find(row=>row.folderId===parent.folderId).revision,operationId:'headless-trash'});
  await ui.wait(()=>!tree(ui)&&!shortcut(ui));await peer.wait(()=>!tree(peer)&&!shortcut(peer));
  hidden=(await command({method:'folder.list',spaceId:space.spaceId,area:'notes',status:'trashed'})).folders;
  await command({method:'folder.restore',spaceId:space.spaceId,folderId:parent.folderId,expectedRevision:hidden.find(row=>row.folderId===parent.folderId).revision,operationId:'restore'});
  await ui.wait(()=>tree(ui)&&shortcut(ui));await peer.wait(()=>tree(peer)&&shortcut(peer));
  assert.deepEqual(ui.errors,[]);assert.deepEqual(peer.errors,[]);
});

test('bundled title-section Description uses the saved note metadata path and retains the document surface', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'note-description-profile') });
  sessions.push(dir);
  const session = readSession(dir, resources), launched = await run(dir);
  assert.equal(launched.code, 0, launched.err || launched.out);
  const owner = JSON.parse(launched.out);
  const command = async input => {
    const result = await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }));
    assert.equal(result.code, 0, result.out + result.err);
    const reply = JSON.parse(result.out); assert.equal(reply.ok, true, result.out); return reply.value;
  };
  const space = await command({ method: 'space.create', name: 'Descriptions', operationId: 'space' });
  const spaceId = space.spaceId;
  for (const pageId of ['a', 'b']) await command({ method: 'page.create', spaceId, pageId, operationId: 'note-' + pageId,
    kind: 'note', content: pageContent('Note ' + pageId, 'Body ' + pageId), properties: {} });
  const original = await command({ method: 'page.read', spaceId, pageId: 'a' });
  const config = { url: owner.url, spaceId: session.spaceId, initialSpaceId: spaceId,
    token: session.tokens.ui, bootNonce: 'description-ui', initialPageId: 'a' };
  const writes = []; let loseNext = false;
  const ui = renderBundledBrowser({ ...config, windowId: 'description-ui' }, { async request(address, options) {
    if (String(address).endsWith('/api')) {
      const input = JSON.parse(options.body);
      if (input.method === 'page.metadata.update') {
        writes.push(input);
        if (loseNext) {
          loseNext = false;
          const response = await fetch(address, options);
          assert.equal((await response.json()).ok, true);
          throw Error('lost description response');
        }
      }
    }
    return fetch(address, options);
  } });
  const peer = renderBundledBrowser({ ...config, windowId: 'description-peer' });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); });
  const field = browser => browser.doc.querySelector('.editor-pane[data-page=a] .page-description [role=textbox]');
  const header = () => ui.doc.querySelector('button[aria-label="Title section actions"]');
  const menu = () => ui.doc.querySelector('[role=menu][aria-label="Title section actions"]');
  const chooseDescription = () => [...(menu()?.querySelectorAll('[role=menuitem]') ?? [])].find(node => node.textContent.trim() === 'Description');
  const openMenu = async () => { header().click(); await ui.wait(menu); };
  const dismissMenu = async () => {
    menu().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await ui.wait(() => !menu());
  };
  const openField = async () => {
    await openMenu(); await ui.wait(chooseDescription);
    assert.notEqual(chooseDescription().getAttribute('aria-disabled'), 'true');
    chooseDescription().click();
    await ui.wait(() => !menu() && field(ui) && ui.doc.activeElement === field(ui));
  };
  const typeDescription = text => {
    const editable = field(ui);
    editable.focus();
    editable.textContent = text;
    editable.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  };
  const key = key => field(ui).dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const metadata = async () => (await command({ method: 'page.metadata.list', spaceId })).metadata.find(item => item.pageId === 'a');
  await ui.wait(() => header() && ui.events.some(event => event.event === 'ready'));
  await peer.wait(() => peer.doc.querySelector('.editor-pane[data-page=a] .ProseMirror h1'));
  const documentView = ui.doc.querySelector('.editor-pane[data-page=a] .ProseMirror');
  assert.equal(field(ui), null);
  await openField();
  const slot = field(ui).closest('.page-description-slot');
  assert.equal(slot.previousElementSibling.dataset.title !== undefined, true);
  assert.ok(slot.nextElementSibling.matches('.page-divider-slot'));
  assert.equal(slot.nextElementSibling.nextElementSibling.textContent, 'Body a');
  assert.equal(slot.getAttribute('contenteditable'), 'false');
  assert.equal(field(ui).getAttribute('contenteditable'), 'true');
  // The canvas marquee must not take over a click into the description.
  const press = new ui.dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 });
  field(ui).dispatchEvent(press); assert.equal(press.defaultPrevented, false);
  field(ui).blur();
  await ui.wait(() => !field(ui));
  assert.equal(writes.length, 0, 'empty open and blur does not save');
  await openField(); typeDescription('Cancel me'); key('Escape');
  await ui.wait(() => !field(ui));
  assert.equal(writes.length, 0);
  await openField(); typeDescription('First description'); key('Enter');
  await ui.wait(() => field(ui)?.textContent === 'First description' && ui.doc.activeElement !== field(ui));
  await peer.wait(() => field(peer)?.textContent === 'First description');
  assert.equal((await metadata()).revision, 2);
  await openMenu(); assert.equal(chooseDescription(), undefined); await dismissMenu();
  assert.equal(ui.doc.querySelector('.editor-pane[data-page=a] .ProseMirror'), documentView);
  assert.deepEqual(await command({ method: 'page.read', spaceId, pageId: 'a' }), original);
  typeDescription('Debounced edit');
  await ui.wait(() => writes.length === 2);
  await peer.wait(() => field(peer)?.textContent === 'Debounced edit');
  // Capture the local base while focused, then update from a different client.
  await ui.wait(() => !ui.doc.querySelector('.page-description-error'));
  field(ui).focus();
  const beforePeer = await metadata();
  await command({ method: 'page.metadata.update', spaceId, pageId: 'a', expectedRevision: beforePeer.revision,
    patch: { description: 'Peer saved description' }, operationId: 'peer-description' });
  await peer.wait(() => field(peer)?.textContent === 'Peer saved description');
  typeDescription('Local conflicting draft'); field(ui).blur();
  await ui.wait(() => /changed elsewhere/.test(ui.doc.querySelector('.page-description-error')?.textContent ?? ''));
  assert.equal(field(ui).textContent, 'Local conflicting draft');
  assert.equal((await metadata()).description, 'Peer saved description');
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, false);
  field(ui).focus(); key('Escape');
  await ui.wait(() => field(ui)?.textContent === 'Peer saved description' && !ui.doc.querySelector('.page-description-error'));
  typeDescription(''); field(ui).blur();
  await ui.wait(() => !field(ui)); await peer.wait(() => !field(peer));
  assert.equal((await metadata()).description, null);
  await openField(); typeDescription('Lost acknowledgement'); loseNext = true; field(ui).blur();
  await ui.wait(() => ui.doc.querySelector('.page-description-error'));
  assert.equal((await metadata()).description, 'Lost acknowledgement');
  const close = await ui.dom.window.clutterWindow.prepareClose();
  assert.equal(close.safe, true);
  assert.deepEqual(writes.at(-1), writes.at(-2), 'close replays the original metadata mutation');
  assert.deepEqual(await command({ method: 'page.read', spaceId, pageId: 'a' }), original);
  assert.ok(!ui.doc.querySelector('.toast'), 'no success toast');
  assert.deepEqual(ui.errors, []);
  assert.deepEqual(peer.errors, []);
  assert.equal((await peer.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.ok(graph.styleInputs.some(path => path.endsWith('components/page/PageDescription.css')));
  assert.ok(graph.styleInputs.some(path => path.endsWith('components/editable-text/EditableText.css')));
  assert.ok(graph.browserInputs.some(path => path.endsWith('components/page/PageDescription.tsx')));
});

test('bundled saved-note icon picker uses guarded current metadata, scoped image bytes and retained editor', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'note-icon-profile') });
  sessions.push(dir);
  const session = readSession(dir, resources), launched = await run(dir);
  assert.equal(launched.code, 0, launched.err || launched.out);
  const owner = JSON.parse(launched.out);
  const command = async input => {
    const result = await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }));
    assert.equal(result.code, 0, result.out + result.err);
    const reply = JSON.parse(result.out); assert.equal(reply.ok, true, result.out); return reply.value;
  };
  const { spaceId } = await command({ method: 'space.create', name: 'Icons', operationId: 'space' });
  const pageId = 'a';
  await command({ method: 'page.create', spaceId, pageId, operationId: 'create', kind: 'note', content: pageContent('Note', 'Body'), properties: {} });
  await command({ method: 'page.metadata.update', spaceId, pageId, operationId: 'description', expectedRevision: 1, patch: { description: 'Keep description' } });
  const original = await command({ method: 'page.read', spaceId, pageId });
  const config = { url: owner.url, spaceId: session.spaceId, initialSpaceId: spaceId,
    token: session.tokens.ui, bootNonce: 'icon-ui', initialPageId: pageId };
  const writes = []; let lose = false;
  const ui = renderBundledBrowser({ ...config, windowId: 'icon-ui' }, { async request(address, options) {
    if (String(address).endsWith('/api')) {
      const input = JSON.parse(options.body);
      if (input.method === 'page.metadata.update') {
        writes.push(input);
        if (lose) { lose = false; assert.equal((await (await fetch(address, options)).json()).ok, true); throw Error('lost icon receipt'); }
      }
    }
    return fetch(address, options);
  } });
  const peer = renderBundledBrowser({ ...config, windowId: 'icon-peer' });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); });
  const picker = () => ui.doc.querySelector('[role=dialog][aria-label="Choose icon"]');
  const header = () => ui.doc.querySelector('button[aria-label="Title section actions"]');
  const icon = browser => browser.doc.querySelector('.page-title-section__controls button[aria-label="Change icon"]:not([hidden])');
  const breadcrumb = browser => browser.doc.querySelector('.page-breadcrumb--current');
  const menu = () => ui.doc.querySelector('[role=menu][aria-label="Title section actions"]');
  const choice = () => [...(menu()?.querySelectorAll('[role=menuitem]') ?? [])].find(node => node.textContent.trim() === 'Change icon');
  const openMenu = async () => { header().click(); await ui.wait(menu); };
  const openPicker = async () => { await openMenu(); await ui.wait(choice); choice().click(); await ui.wait(picker); };
  const metadata = async () => (await command({ method: 'page.metadata.list', spaceId })).metadata.find(item => item.pageId === pageId);
  await ui.wait(() => header() && ui.events.some(event => event.event === 'ready'));
  await peer.wait(() => peer.doc.querySelector('.ProseMirror h1'));
  const documentView = ui.doc.querySelector('.ProseMirror');
  assert.equal(icon(ui), null);
  await openPicker();
  const emoji = picker().querySelector('.emoji-tray__grid button'), glyph = emoji.textContent;
  emoji.click();
  await ui.wait(() => !picker() && icon(ui)?.textContent === glyph);
  await peer.wait(() => icon(peer)?.textContent === glyph && breadcrumb(peer)?.querySelector('.emoji-icon')?.textContent === glyph);
  assert.equal(breadcrumb(ui).querySelector('.emoji-icon').textContent, glyph);
  assert.equal((await metadata()).description, 'Keep description');
  await openMenu(); assert.equal(choice(), undefined);
  menu().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !menu());
  icon(ui).click(); await ui.wait(picker);
  picker().querySelector('button[role=tab][aria-controls$="-image-panel"]').click();
  const OriginalImage = ui.dom.window.Image;
  let validationImage;
  ui.dom.window.Image = function () { validationImage = new OriginalImage(); return validationImage; };
  const revoked = [];
  let count = 0;
  ui.dom.window.URL.createObjectURL = () => 'blob:note-icon-' + (++count);
  ui.dom.window.URL.revokeObjectURL = src => revoked.push(src);
  const input = picker().querySelector('input[type=file]');
  const imageBytes = screenshotPng(3, 2);
  const file = new ui.dom.window.File([imageBytes], 'icon.png', { type: 'image/png' });
  file.arrayBuffer = async () => imageBytes.buffer.slice(imageBytes.byteOffset, imageBytes.byteOffset + imageBytes.byteLength);
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }));
  assert.ok(validationImage);
  validationImage.dispatchEvent(new ui.dom.window.Event('load'));
  ui.dom.window.Image = OriginalImage;
  // The saved icon displays from its owner media URL in every window and in the
  // breadcrumb; only the upload preview was a temporary local Blob URL.
  const savedSource = (browser) => browser.doc.querySelector('.page-title-section__controls img')?.src;
  await ui.wait(() => !picker() && savedSource(ui)?.includes('/media/v1/page-icon/'));
  await peer.wait(() => savedSource(peer)?.includes('/media/v1/page-icon/'));
  const saved = await metadata();
  const savedUrl = owner.url + mediaReferencePath({ kind: 'page-icon', spaceId, pageId, hash: saved.icon.hash });
  assert.equal(savedSource(ui), savedUrl);
  assert.equal(savedSource(peer), savedUrl);
  await ui.wait(() => breadcrumb(ui)?.querySelector('img')?.src === savedUrl);
  const image = ui.doc.querySelector('.page-title-section__controls img');
  image.dispatchEvent(new ui.dom.window.Event('load'));
  peer.doc.querySelector('.page-title-section__controls img').dispatchEvent(new peer.dom.window.Event('load'));
  await ui.wait(() => icon(ui) && revoked.includes('blob:note-icon-1'));
  const read = await command({ method: 'page.icon.read', spaceId, pageId, hash: saved.icon.hash });
  assert.equal(read.payload, imageBytes.toString('base64'));
  // A concurrent edit may not be overwritten by an already-open picker.
  icon(ui).click(); await ui.wait(picker);
  await command({ method: 'page.metadata.update', spaceId, pageId, expectedRevision: saved.revision, operationId: 'peer-description', patch: { description: 'Changed elsewhere' } });
  await peer.wait(() => peer.doc.querySelector('.page-description')?.textContent.includes('Changed elsewhere'));
  picker().querySelector('button[aria-label="Remove icon"]').click();
  await ui.wait(() => picker()?.textContent.includes('changed elsewhere'));
  assert.equal((await metadata()).icon.hash, saved.icon.hash);
  picker().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !picker());
  // Failed images preserve the configured slot and remain directly recoverable.
  image.dispatchEvent(new ui.dom.window.Event('error'));
  await ui.wait(() => icon(ui)?.querySelector('[data-thumbnail-state=failed]'));
  icon(ui).click(); await ui.wait(picker);
  lose = true; picker().querySelector('button[aria-label="Remove icon"]').click();
  await ui.wait(() => picker()?.textContent.includes('Retry with the same details'));
  assert.equal((await metadata()).icon, null);
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.deepEqual(writes.at(-1), writes.at(-2));
  assert.deepEqual(await command({ method: 'page.read', spaceId, pageId }), original);
  assert.equal(ui.doc.querySelector('.ProseMirror'), documentView);
  assert.equal((await metadata()).description, 'Changed elsewhere');
  assert.ok(!ui.doc.querySelector('.toast'));
  assert.deepEqual(ui.errors, []); assert.deepEqual(peer.errors, []);
});

test('bundled saved-note Favorites use topbar catalogue, mixed shortcuts and exact retry', async t => {
  // Real emitted application, SQLite and Core; only the host transport is injected.
  const {ProfileSpaces, isProfileCommand} = await import('@clutter/core');
  const {SqliteProfile} = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'note-favorite-profile');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Note Favorites'), {spaceId} = space;
  const principal = {spaceId,peerId:'ui',scopes:['read','write']};
  const core = new ProfileSpaces(profile);
  const service = new SpaceService(profile.space(spaceId),qualifiedEngine,{newGrant:()=>crypto.randomUUID()});
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input,principal) : service.execute(input,principal);
  const command = async input => {
    const result=JSON.parse(JSON.stringify(await route({apiVersion:1,...input})));
    assert.equal(result.ok,true,JSON.stringify(result)); return result.value;
  };
  const folder = await command({method:'folder.create',spaceId,area:'notes',parentFolderId:null,name:'Zebra',operationId:'folder'});
  await command({method:'folder.update',spaceId,folderId:folder.folderId,expectedRevision:1,operationId:'favorite-folder',patch:{favorite:true}});
  for (const [pageId,title] of [['a','Apricot'],['b','Banana']])
    await command({method:'page.create',spaceId,pageId,operationId:'create-'+pageId,kind:'note',content:pageContent(title,'Body'),properties:{}});
  await command({method:'page.metadata.update',spaceId,pageId:'a',expectedRevision:1,operationId:'identity',patch:{icon:{type:'emoji',emoji:'🍑'}}});
  const before = await command({method:'page.read',spaceId,pageId:'a'});
  const config = {url:'http://127.0.0.1:12345',spaceId:null,initialSpaceId:spaceId,token:'test-ui',bootNonce:'note-favorites',initialPageId:'a'};
  const request = async (address,options) => {
    const path=new URL(address).pathname, input=JSON.parse(options.body);
    if(path==='/window-events') return new Response(JSON.stringify({type:'connected'})+'\n');
    if(path==='/workspace') return Response.json({ok:true,value:space});
    if(path==='/view-state'){
      const {spaceId:target,...record}=input;
      return Response.json({ok:true,value:layout.execute(record,target)});
    }
    assert.equal(path,'/api');return Response.json(await route(input));
  };
  const writes=[]; let lose=true;
  const ui=renderBundledBrowser({...config,windowId:'note-favorite-ui'},{async request(address,options){
    if(String(address).endsWith('/api')){
      const input=JSON.parse(options.body);
      if(input.method==='page.metadata.update' && 'favorite' in input.patch){
        writes.push(input);
        if(lose){lose=false;assert.equal((await(await request(address,options)).json()).ok,true);throw Error('lost favorite reply');}
      }
    }
    return request(address,options);
  }});
  const peer=renderBundledBrowser({...config,windowId:'note-favorite-peer',initialPageId:'b'},{request});
  t.after(()=>{ui.dom.window.close();peer.dom.window.close();profile.close();});
  const top=(browser,label)=>browser.doc.querySelector('.page-topbar button[aria-label="'+label+'"]');
  const section=browser=>[...browser.doc.querySelectorAll('.section-header__title')].find(node=>node.textContent==='Favorites')?.closest('.section');
  const shortcut=browser=>[...(section(browser)?.querySelectorAll('.sidebar__note-title')??[])].find(node=>node.textContent==='Apricot')?.closest('.entry');
  await ui.wait(()=>top(ui,'Add to favorites')); await peer.wait(()=>top(peer,'Add to favorites'));
  const retained=ui.doc.querySelector('.ProseMirror');
  top(ui,'Add to favorites').click();
  const retry=()=>[...ui.doc.querySelectorAll('.toast button')].find(node=>node.textContent==='Retry');
  await ui.wait(retry);retry().click();
  await ui.wait(()=>shortcut(ui)&&top(ui,'Remove from favorites')&&writes.length===2);
  assert.deepEqual(writes[0],writes[1]);
  await peer.wait(()=>shortcut(peer));
  assert.equal(shortcut(ui).querySelector('.emoji-icon').textContent,'🍑');
  assert.deepEqual([...section(ui).querySelectorAll('.sidebar__note-title')].map(node=>node.textContent),['Apricot','Zebra']);
  assert.equal(ui.doc.querySelector('.ProseMirror'),retained);
  assert.deepEqual(await command({method:'page.read',spaceId,pageId:'a'}),before);
  shortcut(peer).click();
  await peer.wait(()=>top(peer,'Remove from favorites'));
  assert.equal(peer.doc.querySelector('.ProseMirror h1').textContent,'Apricot');
  shortcut(ui).querySelector('button[aria-label="More actions"]').click();
  const menu=()=>[...ui.doc.querySelectorAll('[role="menuitem"]')].find(item=>item.textContent.trim()==='Remove from favorites');
  await ui.wait(menu);menu().click();
  await ui.wait(()=>!shortcut(ui)&&top(ui,'Add to favorites'));
  await peer.wait(()=>!shortcut(peer)&&top(peer,'Add to favorites'));
  assert.equal(ui.doc.querySelector('.ProseMirror'),retained);
  assert.deepEqual(await command({method:'page.read',spaceId,pageId:'a'}),before);
  const treeRow=ui.doc.querySelector('[data-drag-id="'+folder.folderId+'"]');
  treeRow.querySelector('button[aria-label="More actions"]').click();
  const subfolder=()=>[...ui.doc.querySelectorAll('[role="menuitem"]')].find(item=>item.textContent.trim()==='New subfolder');
  await ui.wait(subfolder);
  const items=[...subfolder().closest('[role="menu"]').querySelectorAll('[role="menuitem"]')];
  assert.deepEqual(items.slice(0, 3).map(item => item.textContent.trim()), ['Empty note', 'New subfolder', 'From template']);
  assert.ok(items.some(item => item.textContent.trim() === 'Copy link'));
  subfolder().click();
  const dialog=()=>ui.doc.querySelector('[role="dialog"][aria-label="New folder"]');
  await ui.wait(dialog);
  const input=dialog().querySelector('input[aria-label="Folder name"]');
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype,'value').set.call(input,'Nested');
  input.dispatchEvent(new ui.dom.window.Event('input',{bubbles:true}));
  dialog().querySelector('button[type="submit"]').click();
  await ui.wait(()=>!dialog());
  const nested=(await command({method:'folder.list',spaceId,area:'notes'})).folders.find(item=>item.name==='Nested');
  assert.equal(nested.parentFolderId,folder.folderId);
  lose=true;
  // Favorite is the star button in the top bar, not a menu item.
  await ui.wait(()=>top(ui,'Add to favorites'));top(ui,'Add to favorites').click();await ui.wait(retry);
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe,true);
  assert.deepEqual(writes.at(-1),writes.at(-2),'close retries exactly');
  await peer.wait(()=>shortcut(peer));
  assert.deepEqual(ui.errors,[]);assert.deepEqual(peer.errors,[]);
});

test('bundled Space restores an empty pane after navigation fallback without a dummy document', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'empty-note-pane-profile');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Empty pane fallback'), { spaceId } = space;
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const core = new ProfileSpaces(profile);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const layout = new WindowStateStore(directory);
  const requests = [];
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  async function accepted(input) {
    const result = await route({ apiVersion: 1, spaceId, ...input });
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.value;
  }
  for (const [pageId, title] of [['keep', 'Keep this note'], ['next', 'Next note']])
    await accepted({ method: 'page.create', pageId, operationId: 'create-' + pageId,
      kind: 'note', content: pageContent(title, 'Content'), properties: {} });
  await accepted({ method: 'page.metadata.update', pageId: 'next', operationId: 'favorite',
    expectedRevision: 1, patch: { favorite: true } });
  const empty = { id: 'empty-pane', history: [], visited: [], index: -1 };
  const sibling = { id: 'retained-pane', history: ['keep'], visited: ['keep'], index: 0 };
  const seed = (windowId, panes) => layout.execute({
    action: 'write', windowId, revision: 1, value: JSON.stringify({ version: 1,
      tabs: [{ id: 'original-tab', panes, activePaneId: empty.id }], activeTabId: 'original-tab' }),
  }, spaceId);
  seed('empty-only', [empty]);
  seed('empty-split', [empty, sibling]);
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') {
      const { spaceId: target, ...record } = input;
      return Response.json({ ok: true, value: layout.execute(record, target) });
    }
    assert.equal(path, '/api');
    requests.push(input);
    return Response.json(await route(input));
  };
  const config = { url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId,
    token: 'test-ui', bootNonce: 'empty-pane-fallback' };
  const single = renderBundledBrowser({ ...config, windowId: 'empty-only' }, { request });
  const split = renderBundledBrowser({ ...config, windowId: 'empty-split' }, { request });
  t.after(() => { single.dom.window.close(); split.dom.window.close(); profile.close(); });
  const emptyPane = browser => browser.doc.querySelector('[data-pane="empty-pane"][aria-label="No note open"]');
  await single.wait(() => emptyPane(single));
  await split.wait(() => emptyPane(split) && split.doc.querySelector('[data-pane="retained-pane"] .ProseMirror h1'));
  assert.equal(single.doc.querySelector('.ProseMirror'), null);
  assert.equal(split.doc.querySelector('[data-pane="retained-pane"] .ProseMirror h1').textContent, 'Keep this note');
  assert.equal(single.doc.querySelector('.page-topbar button[aria-label="Add to favorites"]'), null);
  const shortcut = browser => [...browser.doc.querySelectorAll('.sidebar__note-title')]
    .find(node => node.textContent === 'Next note')?.closest('.entry');
  for (const browser of [single, split]) {
    await browser.wait(() => shortcut(browser));
    shortcut(browser).click();
    await browser.wait(() => browser.doc.querySelector('[data-pane="empty-pane"] .ProseMirror h1')?.textContent === 'Next note');
    assert.equal(emptyPane(browser), null);
    assert.ok(browser.doc.querySelector('#tab-panel-original-tab'));
    assert.equal((await browser.dom.window.clutterWindow.prepareClose()).safe, true);
  }
  assert.equal(split.doc.querySelector('[data-pane="retained-pane"] .ProseMirror h1').textContent, 'Keep this note');
  assert.ok(requests.filter(input => input.method === 'editor.open').every(input => ['next', 'keep'].includes(input.pageId)));
  for (const windowId of ['empty-only', 'empty-split']) {
    const record = layout.execute({ action: 'read', windowId }, spaceId);
    const saved = parseWindowState(JSON.parse(record.value)).navigation;
    assert.equal(saved.activeTabId, 'original-tab');
    assert.equal(saved.tabs[0].activePaneId, 'empty-pane');
    assert.equal(saved.tabs[0].panes[0].history[0], 'next');
    assert.equal(saved.tabs[0].panes.length, windowId === 'empty-only' ? 1 : 2);
  }
  assert.deepEqual(single.errors, []);
  assert.deepEqual(split.errors, []);
});

test('bundled saved page shares the title section and centered column without replacing the editor', async t => {
  // The host transport alone is injected; the emitted application still uses
  // the production Core, SQLite metadata and retained editor.
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'shared-page-layout-profile');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Page layout');
  const { spaceId } = space;
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const core = new ProfileSpaces(profile);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  async function command(input) {
    const reply = await route({ apiVersion: 1, spaceId, ...input });
    assert.equal(reply.ok, true, JSON.stringify(reply));
    return reply.value;
  }
  const pageId = 'layout-note';
  await command({ method: 'page.create', pageId, operationId: 'layout-create', kind: 'note',
    content: pageContent('Project kickoff', 'Bring together the ideas, decisions and next steps.'), properties: {} });
  await command({ method: 'page.metadata.update', pageId, expectedRevision: 1,
    operationId: 'layout-identity', patch: { icon: { type: 'emoji', emoji: '🍊' }, description: 'A shared space for the project.' } });
  const otherPageId = 'layout-other';
  await command({ method: 'page.create', pageId: otherPageId, operationId: 'layout-other-create', kind: 'note',
    content: pageContent('Other layout note', 'Another body'), properties: {} });
  await command({ method: 'page.metadata.update', pageId: otherPageId, expectedRevision: 1,
    operationId: 'layout-other-metadata', patch: { description: 'Another description', favorite: true } });
  const before = await command({ method: 'page.read', pageId });
  const config = { url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId,
    token: 'test-ui', bootNonce: 'shared-page-layout', initialPageId: pageId, windowId: 'shared-page-layout' };
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') {
      const { spaceId: target, ...record } = input;
      return Response.json({ ok: true, value: layout.execute(record, target) });
    }
    assert.equal(path, '/api');
    return Response.json(await route(input));
  };
  const ui = renderBundledBrowser(config, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const section = () => ui.doc.querySelector('.note-scroll > .page-title-section[data-unified-editor]');
  await ui.wait(() => section()?.querySelector('.page-description [role=textbox]') &&
    section()?.querySelector('.page-header-controls__identity'));
  const initial = section();
  const editor = initial.querySelector('.editor-surface.page-column > .ProseMirror');
  assert.ok(editor);
  const controls = initial.firstElementChild;
  assert.ok(controls.matches('.page-title-section__controls'));
  assert.equal(controls.querySelector('.emoji-icon').textContent, '🍊');
  assert.equal(initial.lastElementChild.className, 'editor-content');
  assert.equal(editor.querySelector('h1[data-title]').textContent, 'Project kickoff');
  assert.ok(editor.querySelector('h1[data-title]').nextElementSibling.matches('.page-description-slot'));
  assert.equal(editor.querySelector('.page-description').textContent, 'A shared space for the project.');
  // The page divider (solid by default) sits after the title and description, before the body; it is not document content.
  const divider = editor.querySelector('.page-divider-slot > .page-divider');
  assert.ok(divider);
  assert.equal(divider.dataset.variant, 'solid');
  assert.equal(divider.getAttribute('role'), 'separator');
  assert.ok(editor.querySelector('.page-description-slot').nextElementSibling.matches('.page-divider-slot'));
  assert.equal(editor.closest('.note-scroll').parentElement.dataset.page, pageId);
  assert.equal(editor.closest('.page__content').hasAttribute('data-scroll-viewport'), false);
  assert.equal(editor.closest('.note-scroll').hasAttribute('data-scroll-viewport'), true);
  assert.equal(initial.querySelector('.page-title-section__title'), null);
  assert.equal(initial.querySelector('.page-header-controls__menu').getAttribute('aria-label'), 'Title section actions');

  // A true peer metadata update writes the same owner; the header and
  // description update without remounting the title/body or changing history.
  await command({ method: 'page.metadata.update', pageId, expectedRevision: 2,
    operationId: 'layout-clear', patch: { icon: null, description: null } });
  await ui.wait(() => !initial.querySelector('.page-description-slot') &&
    !initial.querySelector('.page-header-controls__identity'));
  assert.equal(section(), initial);
  assert.equal(initial.querySelector('.ProseMirror'), editor);
  // With the description gone the divider stays, right after the title.
  assert.ok(editor.querySelector('h1[data-title]').nextElementSibling.matches('.page-divider-slot'));
  assert.deepEqual(await command({ method: 'page.read', pageId }), before);
  assert.equal(editor.querySelector('.page-divider-slot > .page-divider'), divider,
    'metadata changes keep the same header host');
  const originalDividerHost = divider.parentElement;
  const pane = initial.closest('.editor-pane');
  const otherShortcut = () => [...ui.doc.querySelectorAll('.sidebar__note-title')]
    .find(node => node.textContent === 'Other layout note')?.closest('.entry');
  await ui.wait(otherShortcut);
  otherShortcut().click();
  await ui.wait(() => pane.dataset.page === otherPageId &&
    pane.querySelector('.page-description')?.textContent === 'Another description');
  assert.equal(section().closest('.editor-pane'), pane, 'the pane frame stays mounted');
  const otherEditor = pane.querySelector('.ProseMirror');
  assert.notEqual(otherEditor, editor);
  const otherDividerHost = otherEditor.querySelector('.page-divider-slot');
  assert.ok(otherDividerHost);
  assert.notEqual(otherDividerHost, originalDividerHost,
    'another page cannot inherit a previous header host');
  ui.doc.querySelector('.sidebar__history button[aria-label="Back"]').click();
  await ui.wait(() => pane.dataset.page === pageId &&
    pane.querySelector('.ProseMirror') === editor &&
    pane.querySelector('.page-divider-slot'));
  assert.equal(pane.querySelector('.page-description-slot'), null);
  assert.notEqual(editor.querySelector('.page-divider-slot'), otherDividerHost);
  assert.deepEqual(await command({ method: 'page.read', pageId }), before);
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.deepEqual(ui.errors, []);
});

test('bundled folder + creates a placed note and shared lifecycle keeps peer views safely read-only until Restore or purge', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const { WindowLifecycle } = await import('../src/host/window-lifecycle.mjs');
  const { SpaceAdmission } = await import('../src/host/space-admission.mjs');
  const profile = SqliteProfile.create(join(realpathSync(base), 'complete-note-profile'));
  const space = profile.createSpace('Note lifecycle'), { spaceId } = space;
  const destination = profile.createSpace('Destination');
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const services = new Map([space, destination].map(item => [item.spaceId, new SpaceService(profile.space(item.spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() })]));
  const principal = { peerId: 'ui', scopes: ['read', 'write'] };
  const raw = input => isProfileCommand(input) ? core.execute(input, principal) : services.get(input.spaceId).execute(input, { ...principal, spaceId: input.spaceId });
  const accepted = async input => {
    const reply = await raw({ apiVersion: 1, spaceId, ...input });
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const folder = await accepted({ method: 'folder.create', name: 'Fruit', area: 'notes', parentFolderId: null, operationId: 'folder' });
  await accepted({ method: 'page.create', pageId: 'keep', kind: 'note', content: pageContent('Keep', 'Previous note'), properties: {}, operationId: 'keep' });
  const layout = new WindowStateStore(profile.directory ?? join(realpathSync(base), 'complete-note-profile'));
  const lifecycle = new WindowLifecycle({ exists: () => true, fallback: () => null });
  const admission = new SpaceAdmission(), requests = [];
  let refuseSaves = false, loseTrashReply = false;
  const execute = input => {
    requests.push(input);
    if (refuseSaves && input.method === 'editor.apply') return { ok: false, error: { code: 'INJECTED_SAVE_FAILURE' } };
    if (['page.trash', 'page.move', 'page.delete', 'folder.trash'].includes(input.method)) {
      return admission.mutate([input.spaceId, ...('destinationSpaceId' in input ? [input.destinationSpaceId] : [])], async () => {
        const group = await lifecycle.prepareResourceGroup(input.spaceId, () => core.affectedPageIds(input, principal), () => crypto.randomUUID(), 5000);
        const reply = await raw(input);
        group.finish(reply.ok && (input.method === 'page.delete' || input.destinationSpaceId && input.destinationSpaceId !== input.spaceId) ? group.pageIds : [], reply.ok);
        return reply;
      });
    }
    return admission.run([input.spaceId], () => raw(input), input.method === 'page.create' || isProfileCommand(input) && input.method !== 'page.metadata.update' && !input.method.endsWith('.list') && !input.method.endsWith('.read') && input.method !== 'resource.opened');
  };
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') {
      return new Response(new ReadableStream({ start(controller) {
        const disconnect = lifecycle.connect(input.windowId, input.spaceId, event => controller.enqueue(new TextEncoder().encode(JSON.stringify(event) + '\n')), () => controller.close());
        options.signal?.addEventListener('abort', () => { disconnect(); try { controller.close(); } catch {} }, { once: true });
      } }));
    }
    if (path === '/window-lifecycle') { lifecycle.acknowledgeResources(input.windowId, input.token, input.safe); return Response.json({ ok: true }); }
    if (path === '/workspace') { lifecycle.select(input.windowId, spaceId); return Response.json({ ok: true, value: space }); }
    if (path === '/view-state') {
      const { spaceId: target, ...record } = input;
      return Response.json({ ok: true, value: layout.execute(record, target) });
    }
    assert.equal(path, '/api');
    const reply = await execute(input);
    if (input.method === 'page.trash' && loseTrashReply) { loseTrashReply = false; throw Error('Lost accepted Trash reply'); }
    return Response.json(reply);
  };
  // Keep the peer's second pane and history intact through reversible Trash.
  for (const [windowId, split] of [['notes-ui', false], ['notes-peer', true]])
    layout.execute({ action: 'write', windowId, revision: 1, value: JSON.stringify({ version: 1,
      tabs: [{ id: 'original-tab', panes: [{ id: 'main-pane', history: ['keep'], visited: ['keep'], index: 0 },
        ...(split ? [{ id: 'other-pane', history: ['keep'], visited: ['keep'], index: 0 }] : [])], activePaneId: 'main-pane' }], activeTabId: 'original-tab' }) }, spaceId);
  const config = { url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui', bootNonce: 'note-lifecycle' };
  const ui = renderBundledBrowser({ ...config, windowId: 'notes-ui' }, { request });
  const peer = renderBundledBrowser({ ...config, windowId: 'notes-peer' }, { request });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); lifecycle.stop(); profile.close(); });
  const folderRow = browser => browser.doc.querySelector('[data-drag-id="' + folder.folderId + '"]');
  const title = browser => browser.active()?.querySelector('h1')?.textContent;
  const menuItem = (browser, label) => [...browser.doc.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.trim() === label);
  const topMenu = async browser => {
    browser.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]').click();
    await browser.wait(() => browser.doc.querySelector('[role="menuitem"]'));
  };
  await ui.wait(() => title(ui) === 'Keep' && folderRow(ui));
  await peer.wait(() => title(peer) === 'Keep' && folderRow(peer));
  folderRow(ui).querySelector('button[aria-label="New note"]').click();
  await ui.wait(() => title(ui) === '');
  const create = requests.find(input => input.method === 'page.create');
  assert.equal(create.parentFolderId, folder.folderId);
  const pageId = create.pageId;
  assert.equal((await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === pageId).parentFolderId, folder.folderId);
  assert.equal((await accepted({ method: 'folder.list', area: 'notes' })).folders.length, 1, 'row + creates no folder');
  const expand = browser => folderRow(browser).querySelector('button[aria-expanded]')?.click();
  await peer.wait(() => folderRow(peer).querySelector('button[aria-expanded]')?.disabled === false);
  expand(ui); expand(peer);
  const newRow = browser => [...browser.doc.querySelectorAll('.sidebar__note-title')].find(node => node.textContent === 'New note')?.closest('.entry');
  await peer.wait(() => newRow(peer)); newRow(peer).click();
  await peer.wait(() => title(peer) === '');
  const uiView = ui.active(), peerView = peer.active();
  const otherView = peer.doc.querySelector('[data-pane="other-pane"] .ProseMirror');
  await peer.type('Retained pending draft', peerView);
  refuseSaves = true;
  const metadata = (await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === pageId);
  await assert.rejects(execute({ apiVersion: 1, method: 'page.trash', spaceId, pageId, expectedRevision: metadata.revision, operationId: 'refused-trash' }), /SAVE_REQUIRED/);
  await peer.wait(() => peerView.getAttribute('contenteditable') === 'true');
  assert.equal(peerView.querySelector('p').textContent, 'Retained pending draft');
  assert.equal((await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === pageId).status, undefined);
  refuseSaves = false;
  await topMenu(ui); menuItem(ui, 'Move to Trash').click();
  const banner = browser => browser.doc.querySelector('.page-banner');
  await ui.wait(() => banner(ui)?.textContent.includes('This note is in Trash.'));
  await peer.wait(() => banner(peer)?.textContent.includes('This note is in Trash.'));
  assert.equal(ui.active(), uiView); assert.equal(peer.active(), peerView);
  assert.equal(peer.doc.querySelector('[data-pane="other-pane"] .ProseMirror'), otherView);
  assert.equal(uiView.getAttribute('contenteditable'), 'false');
  assert.equal(peerView.getAttribute('contenteditable'), 'false');
  const original = await accepted({ method: 'page.read', pageId });
  assert.equal(original.content.value.content[1].content[0].text, 'Retained pending draft', 'the peer draft was saved before Trash');
  const trashTimeHead = original.head;
  await topMenu(ui);
  assert.deepEqual([...ui.doc.querySelectorAll('[role="menuitem"]')].map(item => item.textContent.trim()), ['Restore', 'Delete permanently']);
  menuItem(ui, 'Restore').click();
  await ui.wait(() => !banner(ui) && uiView.getAttribute('contenteditable') === 'true');
  await peer.wait(() => !banner(peer) && peerView.getAttribute('contenteditable') === 'true');
  loseTrashReply = true;
  await topMenu(ui); menuItem(ui, 'Move to Trash').click();
  await peer.wait(() => banner(peer));
  const uncertainToast = () => [...ui.doc.querySelectorAll('.toast')].find(node => node.textContent.includes('Could not confirm the change. Retry with the same details.'));
  await ui.wait(uncertainToast);
  await topMenu(ui); menuItem(ui, 'Restore').click();
  await ui.wait(() => ui.doc.body.textContent.includes('Retry the previous note change before starting another.'));
  const previousChangeToast = [...ui.doc.querySelectorAll('.toast')].find(node => node.textContent.includes('Retry the previous note change before starting another.'));
  [...previousChangeToast.querySelectorAll('button')].find(button => button.textContent === 'Retry').click();
  await ui.wait(() => requests.filter(input => input.method === 'page.trash' && input.operationId !== 'refused-trash').length === 3 && folderRow(ui).querySelector('button[aria-label="New note"]')?.disabled === false);
  const trashRequests = requests.filter(input => input.method === 'page.trash' && input.operationId !== 'refused-trash');
  assert.deepEqual(trashRequests.at(-1), trashRequests.at(-2), 'unknown Trash retries keep the exact command');
  [...banner(peer).querySelectorAll('button')].find(button => button.textContent === 'Restore').click();
  await ui.wait(() => !banner(ui) && uiView.getAttribute('contenteditable') === 'true');
  assert.equal((await accepted({ method: 'page.read', pageId })).head, trashTimeHead, 'Trash and Restore leave the saved document head unchanged');
  // The heading + retains root folder creation, independently of the row +.
  const section = [...ui.doc.querySelectorAll('.section-header__title')].find(node => node.textContent === 'Folders').closest('.section');
  section.querySelector('.section-header button[aria-label="New folder"]').click();
  const folderDialog = () => ui.doc.querySelector('[role="dialog"][aria-label="New folder"]');
  await ui.wait(folderDialog);
  const input = folderDialog().querySelector('input[aria-label="Folder name"]');
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(input, 'Vegetables');
  input.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  folderDialog().querySelector('button[type="submit"]').click(); await ui.wait(() => !folderDialog());
  const folders = (await accepted({ method: 'folder.list', area: 'notes' })).folders;
  assert.equal(folders.find(item => item.name === 'Vegetables').parentFolderId, null);
  await topMenu(ui); menuItem(ui, 'Move to Trash').click(); await ui.wait(() => banner(ui));
  await topMenu(ui); menuItem(ui, 'Delete permanently').click();
  const deletion = () => ui.doc.querySelector('[role="dialog"][aria-label="Delete permanently?"]');
  await ui.wait(deletion);
  [...deletion().querySelectorAll('button')].find(button => button.textContent === 'Cancel').click();
  await ui.wait(() => !deletion());
  assert.equal((await accepted({ method: 'page.read', pageId })).head, original.head);
  await topMenu(ui); menuItem(ui, 'Delete permanently').click(); await ui.wait(deletion);
  [...deletion().querySelectorAll('button')].find(button => button.textContent === 'Delete permanently').click();
  await ui.wait(() => !deletion() && title(ui) === 'Keep');
  await peer.wait(() => title(peer) === 'Keep');
  assert.equal(peer.doc.querySelector('[data-pane="other-pane"] .ProseMirror'), otherView);
  assert.equal((await raw({ apiVersion: 1, method: 'page.read', spaceId, pageId })).error.code, 'NOT_FOUND');
  await ui.wait(() => folderRow(ui).querySelector('button[aria-label="New note"]')?.disabled === false);
  // A new note shares the existing destination picker and retains its surface
  // within a Space. Cross-Space movement reconciles each original view locally.
  folderRow(ui).querySelector('button[aria-label="New note"]').click();
  await ui.wait(() => title(ui) === '');
  const movedId = requests.filter(input => input.method === 'page.create').at(-1).pageId;
  const placedView = ui.active();
  const picker = () => ui.doc.querySelector('[role="dialog"][aria-label="Move to"]');
  await topMenu(ui); menuItem(ui, 'Move to…').click(); await ui.wait(picker);
  const vegetables = folders.find(item => item.name === 'Vegetables');
  await ui.wait(() => ui.doc.getElementById(vegetables.folderId));
  ui.doc.getElementById(vegetables.folderId).click(); await ui.wait(() => !picker());
  assert.equal((await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === movedId).parentFolderId, vegetables.folderId);
  assert.equal(ui.active(), placedView);
  const movedBefore = await accepted({ method: 'page.read', pageId: movedId });
  // Effective parent Trash shows an explicit ancestor Restore action.
  const trashFolder = await execute({ apiVersion: 1, method: 'folder.trash', spaceId, folderId: vegetables.folderId, expectedRevision: 1, operationId: 'inherited-trash' });
  assert.equal(trashFolder.ok, true, JSON.stringify(trashFolder));
  await ui.wait(() => banner(ui)?.textContent.includes('Restore folder'));
  assert.equal(placedView.getAttribute('contenteditable'), 'false');
  [...banner(ui).querySelectorAll('button')].find(button => button.textContent === 'Restore folder').click();
  await ui.wait(() => !banner(ui) && placedView.getAttribute('contenteditable') === 'true');
  const vegetableRow = () => peer.doc.querySelector('[data-drag-id="' + vegetables.folderId + '"]');
  await peer.wait(() => vegetableRow()?.querySelector('button[aria-expanded]')?.disabled === false);
  vegetableRow().querySelector('button[aria-expanded]').click();
  await peer.wait(() => newRow(peer)); newRow(peer).click(); await peer.wait(() => title(peer) === '');
  await topMenu(ui); menuItem(ui, 'Move to…').click(); await ui.wait(picker);
  picker().querySelector('[aria-label="Destination Space"]').click();
  await ui.wait(() => ui.doc.querySelector('[role="menuitem"][id="'+destination.spaceId+'"]'));
  ui.doc.querySelector('[role="menuitem"][id="'+destination.spaceId+'"]').click();
  await ui.wait(() => picker()?.querySelector('.move-space-selector__title')?.textContent === 'Destination' && !picker()?.textContent.includes('Loading folders') && ui.doc.getElementById('__space-root__')?.textContent.includes('Move to Inbox'));
  ui.doc.getElementById('__space-root__').click();
  await ui.wait(() => !picker() && title(ui) === 'Keep'); await peer.wait(() => title(peer) === 'Keep');
  assert.equal(peer.doc.querySelector('[data-pane="other-pane"] .ProseMirror'), otherView);
  assert.deepEqual(await accepted({ method: 'page.read', spaceId: destination.spaceId, pageId: movedId }), movedBefore);
  assert.deepEqual(ui.errors, []); assert.deepEqual(peer.errors, []);
});

test('bundled Note Change icon binds sidebar tree, Favorites and page menus to guarded metadata without navigating', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'sidebar-note-icons');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Sidebar icons'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const folder = await accepted({ method: 'folder.create', name: 'Fruit', parentFolderId: null, area: 'notes', operationId: 'folder' });
  for (const [pageId, title] of [['a', 'Apricot'], ['b', 'Banana']])
    await accepted({ method: 'page.create', pageId, kind: 'note', parentFolderId: folder.folderId, content: pageContent(title, 'Keep body'), properties: {}, operationId: 'create-' + pageId });
  await accepted({ method: 'page.metadata.update', pageId: 'b', expectedRevision: 1, patch: { favorite: true, description: 'Keep description' }, operationId: 'favorite' });
  const originals = await Promise.all(['a', 'b'].map(pageId => accepted({ method: 'page.read', pageId })));
  const layout = new WindowStateStore(directory), writes = [];
  let loseReply = false;
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') {
      const { spaceId: target, ...record } = input;
      return Response.json({ ok: true, value: layout.execute(record, target) });
    }
    assert.equal(path, '/api');
    if (input.method === 'page.metadata.update') writes.push(input);
    const reply = await route(input);
    if (input.method === 'page.metadata.update' && loseReply) { loseReply = false; assert.equal(reply.ok, true); throw Error('Lost accepted icon reply'); }
    return Response.json(reply);
  };
  const config = { url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, initialPageId: 'a', token: 'test-ui', bootNonce: 'sidebar-icons' };
  const ui = renderBundledBrowser({ ...config, windowId: 'sidebar-icon-ui' }, { request });
  const peer = renderBundledBrowser({ ...config, windowId: 'sidebar-icon-peer' }, { request });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); profile.close(); });
  const section = (browser, title) => [...browser.doc.querySelectorAll('.section-header__title')].find(node => node.textContent === title)?.closest('.section');
  const row = (browser, sectionTitle, title) => [...(section(browser, sectionTitle)?.querySelectorAll('.sidebar__note-title') ?? [])].find(node => node.textContent === title)?.closest('.entry');
  const picker = () => ui.doc.querySelector('[role="dialog"][aria-label="Choose icon"]');
  const metadata = async () => (await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === 'b');
  const open = async (sectionTitle, title) => {
    const trigger = row(ui, sectionTitle, title).querySelector('button[aria-label="More actions"]');
    trigger.click();
    const action = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === 'Change icon');
    await ui.wait(action);
    assert.equal(action().getAttribute('aria-disabled'), null, 'saved sidebar Note Change icon is available');
    action().click(); await ui.wait(picker); return trigger;
  };
  await ui.wait(() => row(ui, 'Favorites', 'Banana') && ui.active()?.querySelector('h1')?.textContent === 'Apricot');
  await peer.wait(() => row(peer, 'Favorites', 'Banana') && peer.active());
  const retained = ui.active(), peerRetained = peer.active();
  const favoriteTrigger = await open('Favorites', 'Banana');
  assert.ok(favoriteTrigger.classList.contains('button--active'), 'More actions stays active during the icon picker handoff');
  assert.equal(ui.active(), retained);
  const emoji = picker().querySelector('.emoji-tray__grid button'), glyph = emoji.textContent;
  emoji.click();
  await ui.wait(() => !picker() && row(ui, 'Favorites', 'Banana').querySelector('.emoji-icon')?.textContent === glyph);
  await peer.wait(() => row(peer, 'Favorites', 'Banana').querySelector('.emoji-icon')?.textContent === glyph);
  assert.equal(writes[0].pageId, 'b'); assert.equal(writes[0].expectedRevision, 2);
  assert.equal(ui.doc.activeElement, favoriteTrigger);
  assert.equal((await metadata()).description, 'Keep description');
  assert.equal((await metadata()).favorite, true);
  ui.doc.querySelector('[data-drag-id="' + folder.folderId + '"] button[aria-label="Expand folder"]').click();
  await ui.wait(() => row(ui, 'Folders', 'Banana'));
  const treeTrigger = await open('Folders', 'Banana');
  picker().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !picker() && ui.doc.querySelector('[role="menu"]'));
  assert.ok(treeTrigger.classList.contains('button--active'));
  ui.doc.querySelector('[role="menu"]').dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !ui.doc.querySelector('[role="menu"]') && ui.doc.activeElement === treeTrigger);
  assert.equal(writes.length, 1, 'cancelling makes no mutation');
  await open('Folders', 'Banana');
  picker().querySelector('button[aria-label="Remove icon"]').click();
  await ui.wait(() => !picker() && !row(ui, 'Favorites', 'Banana').querySelector('.emoji-icon'));
  assert.equal((await metadata()).icon, null);
  // The top bar menu leaves Change icon to the title section menu, which writes through the same guarded path.
  ui.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]').click();
  const menuLabels = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].map(node => node.textContent.trim());
  await ui.wait(() => menuLabels().includes('Duplicate'));
  for (const hidden of ['Rename', 'Edit', 'Change icon', 'Add to favorites', 'Remove from favorites']) assert.equal(menuLabels().includes(hidden), false, hidden + ' is not in the top bar menu');
  ui.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]').click();
  await ui.wait(() => !ui.doc.querySelector('[role="menu"]'));
  ui.doc.querySelector('button[aria-label="Title section actions"]').click();
  const topIcon = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === 'Change icon');
  await ui.wait(topIcon); assert.equal(topIcon().getAttribute('aria-disabled'), null);
  topIcon().click(); await ui.wait(picker); picker().querySelector('.emoji-tray__grid button').click();
  await ui.wait(() => !picker() && ui.doc.querySelector('.page-title-section__controls .emoji-icon'));
  assert.equal(writes.at(-1).pageId, 'a');
  // Upload follows the same scoped bytes/read and preview cleanup as the folder picker.
  const revoked = []; let blob = 0, validationImage;
  ui.dom.window.URL.createObjectURL = () => 'blob:sidebar-note-' + (++blob);
  ui.dom.window.URL.revokeObjectURL = url => revoked.push(url);
  peer.dom.window.URL.createObjectURL = () => 'blob:peer-sidebar-note';
  peer.dom.window.URL.revokeObjectURL = () => {};
  await open('Favorites', 'Banana');
  picker().querySelector('button[role="tab"][aria-controls$="-image-panel"]').click();
  const OriginalImage = ui.dom.window.Image;
  ui.dom.window.Image = function () { validationImage = new OriginalImage(); return validationImage; };
  const urlInput = picker().querySelector('input[aria-label="Image URL"]');
  const setURL = value => {
    Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(urlInput, value);
    urlInput.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    picker().querySelector('form').dispatchEvent(new ui.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  };
  const beforeInvalid = writes.length;
  setURL('invalid'); await ui.wait(() => picker()?.textContent.includes('Enter a valid image URL.'));
  assert.equal(writes.length, beforeInvalid);
  const linkedImage = 'https://images.unsplash.com/photo-sidebar-note-icon';
  setURL(linkedImage); validationImage.dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => !picker() && row(ui, 'Favorites', 'Banana').querySelector('img')?.src === linkedImage);
  assert.equal((await metadata()).icon.src, linkedImage);
  await open('Folders', 'Banana');
  picker().querySelector('button[role="tab"][aria-controls$="-image-panel"]').click();
  const bytes = screenshotPng(4, 3), input = picker().querySelector('input[type="file"]');
  const file = new ui.dom.window.File([bytes], 'note.png', { type: 'image/png' });
  file.arrayBuffer = async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }));
  validationImage.dispatchEvent(new ui.dom.window.Event('load')); ui.dom.window.Image = OriginalImage;
  await ui.wait(() => !picker() && row(ui, 'Favorites', 'Banana').querySelector('img'));
  await peer.wait(() => row(peer, 'Favorites', 'Banana').querySelector('img'));
  const uploaded = await metadata();
  assert.equal((await accepted({ method: 'page.icon.read', pageId: 'b', hash: uploaded.icon.hash })).payload, bytes.toString('base64'));
  await ui.wait(() => revoked.includes('blob:sidebar-note-1'));
  await open('Folders', 'Banana');
  await accepted({ method: 'page.metadata.update', pageId: 'b', expectedRevision: uploaded.revision, patch: { description: 'Peer description' }, operationId: 'peer' });
  picker().querySelector('button[aria-label="Remove icon"]').click();
  await ui.wait(() => picker()?.textContent.includes('changed elsewhere'));
  assert.equal((await metadata()).icon.hash, uploaded.icon.hash, 'stale picker cannot overwrite peer metadata');
  picker().dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !picker());
  await open('Favorites', 'Banana'); loseReply = true;
  picker().querySelector('button[aria-label="Remove icon"]').click();
  await ui.wait(() => picker()?.textContent.includes('Retry with the same details'));
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.deepEqual(writes.at(-1), writes.at(-2), 'close retries the captured sidebar icon command exactly');
  assert.equal((await metadata()).description, 'Peer description');
  for (let i = 0; i < originals.length; i++) assert.deepEqual(await accepted({ method: 'page.read', pageId: originals[i].pageId }), originals[i]);
  assert.equal(ui.active(), retained); assert.equal(peer.active(), peerRetained);
  assert.equal(ui.doc.querySelector('.toast'), null);
  assert.deepEqual(ui.errors, []); assert.deepEqual(peer.errors, []);
});

test('bundled shared resource pickers keep stable menu anchors, Escape back, Inbox counts and linked covers in read mode', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'resource-picker-regressions');
  const profile = SqliteProfile.create(directory), space = profile.createSpace('Picker checks'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const folder = await accepted({ method: 'folder.create', name: 'Fruit', parentFolderId: null, area: 'notes', operationId: 'fruit' });
  await accepted({ method: 'folder.create', name: 'Vegetables', parentFolderId: null, area: 'notes', operationId: 'vegetables' });
  await accepted({ method: 'page.create', pageId: 'a', kind: 'note', parentFolderId: folder.folderId, content: pageContent('Apricot', 'Keep body'), properties: {}, operationId: 'a' });
  await accepted({ method: 'page.create', pageId: 'b', kind: 'note', content: pageContent('Banana', ''), properties: {}, operationId: 'b' });
  await accepted({ method: 'page.metadata.update', pageId: 'a', expectedRevision: 1, patch: { favorite: true, icon: { type: 'emoji', emoji: '🍋' } }, operationId: 'favorite' });
  const layout = new WindowStateStore(directory), writes = [];
  let failCover = false;
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') {
      const { spaceId: target, ...record } = input;
      return Response.json({ ok: true, value: layout.execute(record, target) });
    }
    assert.equal(path, '/api');
    if (input.method === 'page.update' && Object.hasOwn(input.patch ?? {}, 'cover')) {
      writes.push(input);
      if (failCover) throw Error('Injected cover transport failure');
    }
    return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, initialPageId: 'a', token: 'test-ui', bootNonce: 'resource-pickers', windowId: 'picker-check' }, { request });
  let split;
  t.after(() => { split?.dom.window.close(); ui.dom.window.close(); profile.close(); });
  const choice = text => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === text);
  const move = () => ui.doc.querySelector('[role="dialog"][aria-label="Move to"]');
  const icon = () => ui.doc.querySelector('[role="dialog"][aria-label="Choose icon"]');
  const escape = node => node.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  const inbox = () => [...ui.doc.querySelectorAll('.sidebar__navigation')].find(node => node.textContent.startsWith('Inbox'));
  const folderRow = () => ui.doc.querySelector('[data-drag-id="' + folder.folderId + '"]');
  const noteRow = section => [...ui.doc.querySelectorAll('.section')].find(node => node.querySelector('.section-header__title')?.textContent === section)?.querySelector('.sidebar__note-title')?.closest('.entry');
  await ui.wait(() => ui.active()?.querySelector('h1')?.textContent === 'Apricot' && folderRow());
  assert.equal(inbox().querySelector('.count-badge').textContent, '1');
  folderRow().querySelector('button[aria-label="Expand folder"]').click();
  await ui.wait(() => [...ui.doc.querySelectorAll('.sidebar__note-title')].filter(node => node.textContent === 'Apricot').length === 2);
  const treeNote = () => [...ui.doc.querySelectorAll('.sidebar__note-title')].filter(node => node.textContent === 'Apricot').at(-1).closest('.entry');
  const favoriteNote = () => noteRow('Favorites');
  const topTrigger = () => ui.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]');
  for (const [row, getTrigger] of [
    [folderRow, () => folderRow().querySelector('button[aria-label="More actions"]')],
    [treeNote, () => treeNote().querySelector('button[aria-label="More actions"]')],
    [favoriteNote, () => favoriteNote().querySelector('button[aria-label="More actions"]')],
    [null, topTrigger],
  ]) {
    const trigger = getTrigger();
    trigger.getBoundingClientRect = () => ({ left: 420, right: 444, top: 180, bottom: 204, width: 24, height: 24 });
    // The page top bar edits icons from the title section menu, so it only offers Move.
    for (const [label, picker] of row ? [['Move to…', move], ['Change icon', icon]] : [['Move to…', move]]) {
      trigger.click(); await ui.wait(() => choice(label));
      const parentLeft = choice(label).closest('.overlay__surface').style.left;
      assert.notEqual(parentLeft, '0px');
      choice(label).click(); await ui.wait(picker);
      await ui.wait(() => picker().closest('.overlay__surface').style.left === parentLeft);
      assert.ok(trigger.isConnected);
      assert.ok(trigger.classList.contains('button--active'), label + ' keeps the More button active');
      if (row) assert.ok(row().classList.contains('entry-force-hover'), label + ' holds row affordances');
      escape(picker()); await ui.wait(() => !picker() && choice(label));
      assert.ok(trigger.classList.contains('button--active'));
      escape(choice(label)); await ui.wait(() => !ui.doc.querySelector('[role="menu"]') && ui.doc.activeElement === trigger);
    }
  }
  const retained = ui.active();
  topTrigger().click(); await ui.wait(() => choice('Move to…')); choice('Move to…').click(); await ui.wait(move);
  await ui.wait(() => ui.doc.getElementById('__space-root__'));
  ui.doc.getElementById('__space-root__').click(); await ui.wait(() => !move() && inbox().querySelector('.count-badge')?.textContent === '2');
  assert.equal(ui.active(), retained);
  // Ordinary web links use the shared picker, save through Core and retain failure feedback.
  const coverPicker = () => ui.doc.querySelector('[role="dialog"][aria-label="Cover image"]');
  ui.doc.querySelector('button[aria-label="Title section actions"]').click(); await ui.wait(() => choice('Cover image'));
  choice('Cover image').click(); await ui.wait(coverPicker);
  [...coverPicker().querySelectorAll('button')].find(node => node.textContent.trim() === 'Link').click();
  await ui.wait(() => coverPicker().querySelector('input[aria-label="Image URL"]'));
  const OriginalImage = ui.dom.window.Image; let validationImage;
  ui.dom.window.Image = function () { validationImage = new OriginalImage(); return validationImage; };
  const submitURL = value => {
    const field = coverPicker().querySelector('input[aria-label="Image URL"]');
    Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(field, value);
    field.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    coverPicker().querySelector('form').dispatchEvent(new ui.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  };
  submitURL('file:///tmp/image.png'); await ui.wait(() => coverPicker()?.querySelector('[role="alert"]')); assert.equal(writes.length, 0);
  const linked = 'https://example.test/apricot.png';
  failCover = true; submitURL(linked); await ui.wait(() => validationImage); validationImage.dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => coverPicker()?.textContent.includes('Couldn’t add this image. Try again.'));
  failCover = false; validationImage = null; submitURL(linked); await ui.wait(() => validationImage); validationImage.dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => !coverPicker() && ui.doc.querySelector('.page-cover__image')?.src === linked);
  ui.dom.window.Image = OriginalImage;
  assert.deepEqual(writes.at(-1), writes.at(-2), 'failed cover retries the retained command exactly');
  assert.deepEqual((await accepted({ method: 'page.read', pageId: 'a' })).cover, { provider: 'link', src: linked });
  assert.equal(ui.doc.querySelector('.cover-attribution__credit'), null, 'ordinary links have no invented provider credit');
  const originalCoverBytes = readFileSync(new URL('./fixtures/tiny.png', import.meta.url));
  const oldImage = ui.doc.querySelector('.page-cover__image');
  oldImage.dispatchEvent(new ui.dom.window.Event('load'));
  const changePlacement = async (image, label, placement) => {
    const cover = image.closest('.page-cover');
    const previousWrites = writes.length;
    cover.querySelector('button[aria-label="Cover actions"]').click();
    await ui.wait(() => choice(label) && choice('Reposition') && choice('Reposition').getAttribute('aria-disabled') !== 'true');
    choice(label).click();
    await ui.wait(() => !choice(label) && cover.closest('.page-cover-slot')?.dataset.placement === placement);
    assert.equal(ui.doc.querySelector('.page-cover__image'), image);
    assert.equal(ui.doc.querySelectorAll('.page-cover').length, 1);
    assert.equal(ui.active(), retained);
    assert.equal(writes.length, previousWrites, 'placement does not write through Core');
  };
  await changePlacement(oldImage, 'Top', 'above');
  await changePlacement(oldImage, 'Right', 'side');
  ui.doc.querySelector('button[aria-label="Cover actions"]').click();
  await ui.wait(() => choice('Change cover image'));
  choice('Change cover image').click(); await ui.wait(coverPicker);
  [...coverPicker().querySelectorAll('button')].find(node => node.textContent.trim() === 'Images').click();
  await ui.wait(() => coverPicker().querySelector('input[type=file]'));
  let objectCount = 0;
  const revokedCoverUrls = [];
  ui.dom.window.URL.createObjectURL = () => 'blob:cover-upload-' + (++objectCount);
  ui.dom.window.URL.revokeObjectURL = url => revokedCoverUrls.push(url);
  ui.dom.window.Image = function () { validationImage = new OriginalImage(); return validationImage; };
  const upload = () => {
    const input = coverPicker().querySelector('input[type=file]');
    const file = new ui.dom.window.File([originalCoverBytes], 'cover.png', { type: 'image/png' });
    file.arrayBuffer = async () => originalCoverBytes.buffer.slice(originalCoverBytes.byteOffset, originalCoverBytes.byteOffset + originalCoverBytes.byteLength);
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    validationImage = null;
    input.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }));
  };
  failCover = true; upload(); await ui.wait(() => validationImage);
  validationImage.dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => coverPicker()?.textContent.includes('Couldn’t add this image. Try again.'));
  failCover = false; upload(); await ui.wait(() => validationImage);
  validationImage.dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => !coverPicker() && ui.doc.querySelector('.page-cover__image')?.src.includes('/media/v1/page-attachment/'));
  ui.dom.window.Image = OriginalImage;
  assert.deepEqual(writes.at(-1), writes.at(-2), 'uploaded cover retries the same guarded command');
  assert.equal(ui.active(), retained);
  const uploadedCover = (await accepted({ method: 'page.read', pageId: 'a' })).cover;
  assert.equal(uploadedCover.provider, 'asset');
  assert.equal((await accepted({ method: 'media.read', pageId: 'a', attachmentId: uploadedCover.attachmentId })).payload, originalCoverBytes.toString('base64'));
  assert.ok(revokedCoverUrls.includes('blob:cover-upload-1'));
  assert.ok(revokedCoverUrls.includes('blob:cover-upload-2'));
  const assetImage = ui.doc.querySelector('.page-cover__image');
  // The saved cover displays from its owner media URL on first render: no read
  // of its bytes into the window and no display Blob URL.
  assert.equal(assetImage.src, 'http://127.0.0.1:12345' + mediaReferencePath({ kind: 'page-attachment', spaceId,
    pageId: 'a', attachmentId: uploadedCover.attachmentId, hash: uploadedCover.hash }));
  assert.notEqual(assetImage, oldImage, 'a genuinely different source gets a new image lifecycle');
  assetImage.dispatchEvent(new ui.dom.window.Event('load'));
  await changePlacement(assetImage, 'Top', 'above');
  await changePlacement(assetImage, 'Right', 'side');
  assert.equal(objectCount, 2, 'only the two upload previews allocate local URLs; placement creates none');
  assert.equal(ui.doc.querySelector('.page-cover__image'), assetImage);
  topTrigger().click(); await ui.wait(() => choice('Move to Trash')); choice('Move to Trash').click();
  await ui.wait(() => ui.doc.querySelector('.page-banner'));
  const identity = ui.doc.querySelector('.page-header-controls__identity');
  assert.equal(identity.disabled, false, 'read-only identity does not use Button opacity');
  assert.equal(identity.getAttribute('aria-disabled'), 'true'); assert.equal(identity.tabIndex, -1);
  identity.click(); assert.equal(icon(), null);
  const restore = [...ui.doc.querySelectorAll('.page-banner button')].find(node => node.textContent === 'Restore');
  assert.ok(restore.classList.contains('button--outline'));
  assert.equal(inbox().querySelector('.count-badge').textContent, '1', 'Trash is excluded from the Inbox count');
  restore.click(); await ui.wait(() => !ui.doc.querySelector('.page-banner') && inbox().querySelector('.count-badge')?.textContent === '2');
  assert.deepEqual(ui.errors, []);

  // Two views of the same note plus an unrelated note exercise the active slot
  // independently of the page identity. Both split scrollports stay mounted.
  const panes = [['left', 'a'], ['middle', 'a'], ['right', 'b']].map(([id, pageId]) => ({ id, history: [pageId], visited: [pageId], index: 0 }));
  layout.execute({ action: 'write', windowId: 'cover-split', revision: 1,
    value: JSON.stringify({ version: 1, tabs: [{ id: 'cover-tab', panes, activePaneId: 'left' }], activeTabId: 'cover-tab' }) }, spaceId);
  split = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui', bootNonce: 'cover-split', windowId: 'cover-split' }, { request });
  const paneScroll = id => split.doc.querySelector('[data-pane="' + id + '"] .note-scroll');
  const splitChoice = label => [...split.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  await split.wait(() => paneScroll('left')?.querySelector('.ProseMirror') && paneScroll('middle')?.querySelector('.ProseMirror') && paneScroll('right')?.querySelector('.ProseMirror') && split.doc.querySelector('.page-cover__image'));
  const left = paneScroll('left'), middle = paneScroll('middle'), right = paneScroll('right');
  const splitImage = split.doc.querySelector('.page-cover__image');
  splitImage.dispatchEvent(new split.dom.window.Event('load'));
  split.doc.querySelector('button[aria-label="Cover actions"]').click();
  await split.wait(() => splitChoice('Top') && splitChoice('Reposition') && splitChoice('Reposition').getAttribute('aria-disabled') !== 'true');
  splitChoice('Top').click(); await split.wait(() => left.contains(splitImage) && !splitChoice('Top'));
  assert.equal(middle.querySelector('.page-cover'), null);
  assert.equal(right.querySelector('.page-cover'), null);
  const choosePane = id => paneScroll(id).dispatchEvent(new split.dom.window.Event('pointerdown', { bubbles: true }));
  choosePane('middle'); await split.wait(() => middle.contains(splitImage));
  assert.equal(paneScroll('left'), left); assert.equal(paneScroll('middle'), middle); assert.equal(paneScroll('right'), right);
  assert.equal(left.querySelector('.page-cover'), null);
  splitImage.dispatchEvent(new split.dom.window.Event('pointerdown', { bubbles: true }));
  assert.equal(split.doc.querySelector('[data-pane="middle"]').dataset.active, 'true', 'top cover input respects the active pane after same-page switch');
  choosePane('right'); await split.wait(() => !split.doc.querySelector('.page-cover'));
  assert.equal(splitImage.isConnected, false, 'another page cannot inherit the previous cover');
  choosePane('left'); await split.wait(() => left.querySelector('.page-cover__image'));
  assert.notEqual(left.querySelector('.page-cover__image'), splitImage, 'returning to a retired resource starts a new occurrence');
  assert.equal(split.doc.querySelectorAll('.page-cover').length, 1);
  assert.deepEqual(split.errors, []);
});

test('bundled Duplicate opens topbar copies while sidebar actions retain navigation and exact retries', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const profile = SqliteProfile.create(join(realpathSync(base), 'resource-duplicate'));
  const space = profile.createSpace('Copies'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const exec = async input => {
    const reply = await route({ apiVersion: 1, spaceId, ...input });
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const folder = await exec({ method: 'folder.create', name: 'Fruit', area: 'notes', parentFolderId: null, operationId: 'folder' });
  for (const [pageId, title] of [['a', 'Apricot'], ['b', 'Banana']])
    await exec({ method: 'page.create', pageId, kind: 'note', parentFolderId: folder.folderId, content: pageContent(title, 'Keep body'), properties: {}, operationId: 'create-' + pageId });
  await exec({ method: 'page.metadata.update', pageId: 'a', expectedRevision: 1,
    operationId: 'favorite-source', patch: { favorite: true } });
  const layout = new WindowStateStore(profile.directory), writes = [], copies = new Map();
  let loseReply = false, holdReply, releaseReply;
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api');
    if (input.method.endsWith('.duplicate')) writes.push(input);
    const reply = await route(input);
    if (input.method.endsWith('.duplicate') && reply.ok) {
      copies.set(input.operationId, reply.value.resourceId);
      if (holdReply) { const held = holdReply; holdReply = null; await held; }
    }
    if (input.method.endsWith('.duplicate') && loseReply) { loseReply = false; assert.equal(reply.ok, true); throw Error('Lost duplication response'); }
    return Response.json(reply);
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId,
    initialPageId: 'a', windowId: 'copy-ui', token: 'test-ui', bootNonce: 'copy' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  // Rows of the Folders tree: Favorites and Recent list notes too, and these steps are about the tree.
  const treeSection = () => [...ui.doc.querySelectorAll('.section-header__title')].find(node => node.textContent === 'Folders')?.closest('.section');
  const row = title => [...(treeSection()?.querySelectorAll('.sidebar__note-title') ?? [])].find(node => node.textContent === title)?.closest('.entry');
  const tree = () => [...ui.doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit')?.closest('.entry');
  const currentPage = () => ui.doc.querySelector('[data-pane][data-active=true]')?.dataset.page;
  await ui.wait(() => tree() && ui.active()?.querySelector('h1')?.textContent === 'Apricot');
  tree().querySelector('button[aria-label="Expand folder"]').click();
  await ui.wait(() => row('Banana'));
  let retained = ui.active();
  async function duplicate(trigger) {
    trigger.click();
    const item = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === 'Duplicate');
    await ui.wait(item); assert.equal(item().getAttribute('aria-disabled'), null); item().click();
  }
  await duplicate(row('Banana').querySelector('button[aria-label="More actions"]'));
  await ui.wait(() => row('Copy of Banana'));
  assert.equal(ui.active(), retained); assert.equal(writes.length, 1); assert.equal(writes[0].pageId, 'b');
  assert.equal(ui.doc.querySelector('.sidebar [role="textbox"]'), null);
  await duplicate(ui.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]'));
  await ui.wait(() => row('Copy of Apricot') && ui.active()?.querySelector('h1')?.textContent === 'Copy of Apricot');
  assert.notEqual(ui.active(), retained); assert.equal(writes.at(-1).pageId, 'a');
  retained = ui.active();
  const favorites = [...ui.doc.querySelectorAll('.section-header__title')].find(node => node.textContent === 'Favorites').closest('.section');
  assert.deepEqual([...favorites.querySelectorAll('.sidebar__note-title')].map(node => node.textContent), ['Apricot'], 'duplicate does not join Favorites');
  const originalDisclosure = tree().querySelector('button[aria-expanded]').getAttribute('aria-expanded');
  await duplicate(tree().querySelector('button[aria-label="More actions"]'));
  await ui.wait(() => [...ui.doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Copy of Fruit'));
  assert.equal(ui.active(), retained); assert.equal(tree().querySelector('button[aria-expanded]').getAttribute('aria-expanded'), originalDisclosure);
  const copiedFolder = profile.listFolders(spaceId, 'notes').find(item => item.name === 'Copy of Fruit');
  assert.equal([...treeSection().querySelectorAll('.sidebar__note-title')].filter(node => node.textContent === 'Banana').length, 1, 'copied folder stays collapsed');
  assert.ok(profile.listPageMetadata(spaceId).some(page => page.parentFolderId === copiedFolder.folderId));
  loseReply = true;
  await duplicate(row('Banana').querySelector('button[aria-label="More actions"]'));
  const retry = () => [...ui.doc.querySelectorAll('.toast button')].find(node => node.textContent.trim() === 'Retry');
  await ui.wait(retry); retry().click();
  await ui.wait(() => writes.filter(input => input.pageId === 'b').length === 3);
  await ui.wait(() => !retry() && [...treeSection().querySelectorAll('.sidebar__note-title')].filter(node => node.textContent === 'Copy of Banana').length === 2);
  const attempts = writes.filter(input => input.pageId === 'b');
  assert.deepEqual(attempts[1], attempts[2]);
  assert.equal(ui.active(), retained);
  // A topbar retry opens the accepted copy, without issuing a second operation.
  loseReply = true;
  const topbarSource = currentPage(), beforeRetry = writes.length;
  await duplicate(ui.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]'));
  await ui.wait(() => writes.length === beforeRetry + 1 && retry());
  const accepted = writes.at(-1), copiedId = copies.get(accepted.operationId);
  assert.equal(accepted.pageId, topbarSource); assert.equal(ui.active(), retained);
  retry().click();
  await ui.wait(() => currentPage() === copiedId);
  assert.equal(writes.length, beforeRetry + 2); assert.deepEqual(writes.at(-1), accepted);
  // User navigation after invocation supersedes a slow copy's reveal.
  holdReply = new Promise(resolve => { releaseReply = resolve; });
  const beforeDelayed = writes.length;
  await duplicate(ui.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]'));
  await ui.wait(() => writes.length === beforeDelayed + 1 && copies.has(writes.at(-1).operationId));
  const delayedId = copies.get(writes.at(-1).operationId);
  row('Banana').querySelector('.sidebar__note-title').click();
  await ui.wait(() => currentPage() === 'b');
  releaseReply();
  await ui.wait(() => row('Copy of Copy of Copy of Apricot'));
  assert.notEqual(delayedId, 'b'); assert.equal(currentPage(), 'b');
  // A silent menu action also retains its uncertain request for the close guard.
  loseReply = true;
  await duplicate(row('Banana').querySelector('button[aria-label="More actions"]'));
  await ui.wait(retry);
  const closed = await ui.dom.window.clutterWindow.prepareClose();
  assert.equal(closed.safe, true);
  const finalAttempts = writes.filter(input => input.pageId === 'b');
  assert.deepEqual(finalAttempts.at(-1), finalAttempts.at(-2));
  assert.equal(currentPage(), 'b', 'a completed delayed copy never replaces newer user navigation');
});

test('bundled repeated cover copies can be permanently deleted through the guarded owner without changing their sources', async t => {
  const { ProfileSpaces, isProfileCommand, toBase64 } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const profile = SqliteProfile.create(join(realpathSync(base), 'copy-cover-purge'));
  const space = profile.createSpace('Copy cover purge'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read','write'] };
  let raw = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = await raw({ apiVersion: 1, spaceId, ...input });
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const created = await accepted({ method: 'page.create', pageId: 'a', kind: 'note', content: pageContent('Apricot', ''), properties: {}, operationId: 'create' });
  await accepted({ method: 'page.update', pageId: 'a', expectedHead: created.head, operationId: 'cover',
    patch: { cover: { provider: 'link', src: 'https://images.unsplash.com/photo-apricot?w=1080' } } });
  await accepted({ method: 'page.metadata.update', pageId: 'a', expectedRevision: 1, operationId: 'icon',
    patch: { icon: { type: 'image', mime: 'image/png', payload: toBase64(screenshotPng(3, 3)) } } });
  await accepted({ method: 'collection.view.update', area: 'notes', parentFolderId: null, expectedRevision: 0,
    sort: { key: 'created', descending: true }, operationId: 'sort-before-purge' });
  const profileDir = profile.directory;
  profile.close();
  const dir = await createSession(resources, { profileDir }); sessions.push(dir);
  const started = await run(dir); assert.equal(started.code, 0, started.err);
  const m = readSession(dir, resources), url = 'http://127.0.0.1:' + m.port;
  raw = async input => (await fetch(url + '/api', { method: 'POST', headers: {
    authorization: 'Bearer ' + m.tokens.ui, 'content-type': 'application/json',
  }, body: JSON.stringify(input) })).json();
  const deletions = [];
  let refusePeer = false;
  const request = async (address, options) => {
    if (new URL(address).pathname === '/window-lifecycle') {
      const input = JSON.parse(options.body);
      if (input.windowId === 'copy-purge-peer' && refusePeer)
        options = { ...options, body: JSON.stringify({ ...input, safe: false }) };
    }
    const response = await fetch(address, options);
    if (new URL(address).pathname === '/api') {
      const input = JSON.parse(options.body);
      if (input.method === 'page.delete') deletions.push({ input, reply: await response.clone().json() });
    }
    return response;
  };
  const ui = renderBundledBrowser({ url, spaceId: null, initialSpaceId: spaceId, initialPageId: 'a',
    windowId: 'copy-cover-purge', token: m.tokens.ui, bootNonce: 'purge' }, { request });
  const peer = renderBundledBrowser({ url, spaceId: null, initialSpaceId: spaceId, initialPageId: 'a',
    windowId: 'copy-purge-peer', token: m.tokens.ui, bootNonce: 'purge-peer' }, { request });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); });
  const currentPage = () => ui.doc.querySelector('[data-pane][data-active=true]')?.dataset.page;
  const action = async label => {
    ui.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]').click();
    const item = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
    await ui.wait(item); item().click();
  };
  await ui.wait(() => ui.active()?.querySelector('h1')?.textContent === 'Apricot' && ui.doc.querySelector('.page-cover__image'));
  await peer.wait(() => peer.active()?.querySelector('h1')?.textContent === 'Apricot');
  const image = ui.doc.querySelector('.page-cover__image'), cover = ui.doc.querySelector('.page-cover');
  image.dispatchEvent(new ui.dom.window.Event('load'));
  const copies = [];
  for (let index = 1; index <= 3; index++) {
    await action('Duplicate');
    await ui.wait(() => ui.active()?.querySelector('h1')?.textContent === 'Copy of '.repeat(index) + 'Apricot');
    copies.push(currentPage());
    assert.ok(ui.doc.querySelector('.page-cover') === cover, 'same-source duplication retains the mounted cover');
    assert.ok(ui.doc.querySelector('.page-cover__image') === image, 'the decoded image is not requested or decoded again');
  }
  await action('Move to Trash');
  await ui.wait(() => ui.doc.querySelector('.page-banner')?.textContent.includes('This note is in Trash.'));
  await action('Delete permanently');
  const dialog = () => ui.doc.querySelector('[role="dialog"][aria-label^="Delete"]');
  await ui.wait(dialog);
  assert.ok(dialog().textContent.includes('This note will be permanently deleted. You can’t undo this action.'));
  assert.ok(!dialog().textContent.includes('owned tasks'));
  refusePeer = true;
  [...dialog().querySelectorAll('button')].find(node => node.textContent === 'Delete permanently').click();
  await ui.wait(() => deletions.length || dialog()?.querySelector('[role="alert"]'));
  assert.equal(deletions.at(-1)?.reply.error?.code, 'SAVE_REQUIRED');
  await ui.wait(() => dialog()?.querySelector('[role="alert"]')?.textContent.includes('Finish saving changes in your other Clutter windows'));
  assert.equal((await accepted({ method: 'page.read', pageId: copies[2] })).title, 'Copy of Copy of Copy of Apricot');
  refusePeer = false;
  await ui.wait(() => ![...dialog().querySelectorAll('button')].find(node => node.textContent === 'Delete permanently').disabled);
  [...dialog().querySelectorAll('button')].find(node => node.textContent === 'Delete permanently').click();
  await ui.wait(() => deletions.length === 2);
  assert.equal(deletions.at(-1)?.reply.ok, true, JSON.stringify(deletions) + ' ' + dialog()?.textContent);
  await ui.wait(() => !dialog() && currentPage() === copies[1]);
  assert.equal((await raw({ apiVersion: 1, method: 'page.read', spaceId, pageId: copies[2] })).error.code, 'NOT_FOUND');
  assert.equal((await accepted({ method: 'page.read', pageId: 'a' })).title, 'Apricot');
  // Each uploaded copy displays its own owner-authorized URL. Identical bytes
  // are one presentation identity, so the decoded cover stays on screen while
  // the copy's URL loads instead of collapsing to an empty frame.
  const coverUrl = pageId => {
    const cover = ui.doc.querySelector('.page-cover__image');
    return cover && cover.getAttribute('src') === pageId;
  };
  const urlFor = (pageId, cover) => mediaReferencePath({ kind: 'page-attachment', spaceId, pageId,
    attachmentId: cover.attachmentId, hash: cover.hash });
  const pending = () => [...ui.doc.querySelectorAll('.page-cover__image')].at(-1);
  const sourceId = currentPage(), source = await accepted({ method: 'page.read', pageId: sourceId });
  const coverBytes = screenshotPng(30, 10);
  await accepted({ method: 'page.update', pageId: sourceId, expectedHead: source.head, operationId: 'uploaded-cover',
    patch: { cover: { provider: 'upload', name: 'Apricot.png', mime: 'image/png', payload: toBase64(coverBytes) } } });
  const sourceCover = (await accepted({ method: 'page.read', pageId: sourceId })).cover;
  await ui.wait(() => coverUrl(urlFor(sourceId, sourceCover)));
  const uploaded = ui.doc.querySelector('.page-cover__image'); uploaded.dispatchEvent(new ui.dom.window.Event('load'));
  await action('Duplicate');
  await ui.wait(() => currentPage() !== sourceId);
  const uploadedCopy = currentPage(), copyCover = (await accepted({ method: 'page.read', pageId: uploadedCopy })).cover;
  assert.equal(copyCover.hash, sourceCover.hash);
  await ui.wait(() => pending()?.getAttribute('src') === urlFor(uploadedCopy, copyCover));
  assert.ok(uploaded.isConnected, 'same immutable bytes stay visible while the copy URL loads');
  pending().dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => !uploaded.isConnected && coverUrl(urlFor(uploadedCopy, copyCover)));
  const loadedCopy = ui.doc.querySelector('.page-cover__image');
  // A failed copy URL never keeps showing the previous page's bytes.
  await action('Duplicate');
  await ui.wait(() => currentPage() !== uploadedCopy);
  const failing = currentPage(), failingCover = (await accepted({ method: 'page.read', pageId: failing })).cover;
  await ui.wait(() => pending()?.getAttribute('src') === urlFor(failing, failingCover));
  assert.ok(loadedCopy.isConnected);
  pending().dispatchEvent(new ui.dom.window.Event('error'));
  await ui.wait(() => ui.doc.querySelector('.page-cover-recovery'));
  assert.equal(ui.doc.querySelector('.page-cover__image'), null);
  assert.equal((await accepted({ method: 'page.read', pageId: failing })).cover.provider, 'asset');
  [...ui.doc.querySelectorAll('.page-cover-recovery button')].find(button => button.textContent === 'Retry').click();
  await ui.wait(() => coverUrl(urlFor(failing, failingCover)));
  ui.doc.querySelector('.page-cover__image').dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => !ui.doc.querySelector('.page-cover-recovery'));
});

test('bundled Note Edit reuses shared fields and Core guards without navigating the invoking note', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const profile = SqliteProfile.create(join(realpathSync(base), 'note-rename-edit'));
  const space = profile.createSpace('Note details'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const folder = await accepted({ method: 'folder.create', name: 'Fruit', parentFolderId: null, area: 'notes', operationId: 'folder' });
  for (const [pageId, title] of [['a', 'Apricot'], ['b', 'Banana']])
    await accepted({ method: 'page.create', pageId, kind: 'note', parentFolderId: folder.folderId, content: pageContent(title, 'Keep body'), properties: {}, operationId: 'create-' + pageId });
  await accepted({ method: 'page.metadata.update', pageId: 'b', expectedRevision: 1, patch: { favorite: true, description: 'Description' }, operationId: 'favorite' });
  const layout = new WindowStateStore(profile.directory), writes = [];
  let loseReply = false;
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api');
    if (input.method === 'page.update' || input.method === 'page.metadata.update') writes.push(input);
    const reply = await route(input);
    if (input.method === 'page.update' && loseReply) { loseReply = false; assert.equal(reply.ok, true); throw Error('Lost edit reply'); }
    return Response.json(reply);
  };
  const config = { url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, initialPageId: 'a', token: 'test-ui', bootNonce: 'note-edit' };
  const ui = renderBundledBrowser({ ...config, windowId: 'note-edit-ui' }, { request });
  const peer = renderBundledBrowser({ ...config, windowId: 'note-edit-peer' }, { request });
  t.after(() => { ui.dom.window.close(); peer.dom.window.close(); profile.close(); });
  const row = (browser, title) => [...browser.doc.querySelectorAll('.sidebar__note-title')].find(node => node.textContent === title)?.closest('.entry');
  const open = async (title, label) => {
    const trigger = row(ui, title).querySelector('button[aria-label="More actions"]'); trigger.click();
    const action = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
    await ui.wait(action); assert.equal(action().getAttribute('aria-disabled'), null); action().click(); return trigger;
  };
  const field = () => ui.doc.querySelector('.sidebar [role="textbox"][aria-label="Note title"]');
  const dialog = () => ui.doc.querySelector('[role="dialog"][aria-label="Edit note"]');
  const key = (element, name) => element.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  const input = (element, value) => {
    const prototype = element.tagName === 'TEXTAREA' ? ui.dom.window.HTMLTextAreaElement.prototype : ui.dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    element.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  };
  await ui.wait(() => row(ui, 'Banana') && ui.active()?.querySelector('h1')?.textContent === 'Apricot');
  await peer.wait(() => row(peer, 'Banana'));
  const retained = ui.active(), original = await accepted({ method: 'page.read', pageId: 'b' });
  assert.equal(writes.length, 0);
  await open('Banana', 'Edit'); await ui.wait(dialog);
  assert.equal(dialog().querySelector('input[aria-label="Note title"]').value, 'Banana');
  assert.equal(dialog().querySelector('[aria-label="Description"]').value, 'Description');
  dialog().querySelector('button[aria-label="Choose icon"]').click();
  const noteIconPicker = () => ui.doc.querySelector('[role="dialog"][aria-label="Choose icon"]');
  await ui.wait(noteIconPicker);
  const glyphButton = noteIconPicker().querySelector('.emoji-tray__grid button'), glyph = glyphButton.textContent;
  glyphButton.click(); await ui.wait(() => !noteIconPicker());
  input(dialog().querySelector('input[aria-label="Note title"]'), 'Blackberry');
  input(dialog().querySelector('[aria-label="Description"]'), 'Updated description');
  dialog().querySelector('form').dispatchEvent(new ui.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await ui.wait(() => !dialog() && row(ui, 'Blackberry'));
  const combined = writes.at(-1); assert.equal(combined.method, 'page.update'); assert.equal(combined.patch.title, 'Blackberry');
  assert.equal(combined.metadata.patch.description, 'Updated description'); assert.equal(ui.active(), retained);
  assert.equal(combined.metadata.patch.icon.emoji, glyph);
  await open('Blackberry', 'Edit'); await ui.wait(dialog);
  input(dialog().querySelector('input[aria-label="Note title"]'), 'Unsaved');
  [...dialog().querySelectorAll('button')].find(button => button.textContent === 'Cancel').click();
  await ui.wait(() => !dialog()); assert.equal((await accepted({ method: 'page.read', pageId: 'b' })).title, 'Blackberry');
  await open('Blackberry', 'Edit'); await ui.wait(dialog);
  input(dialog().querySelector('input[aria-label="Note title"]'), 'Conflict');
  input(dialog().querySelector('[aria-label="Description"]'), 'Conflict description');
  const metadata = (await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === 'b');
  await accepted({ method: 'page.metadata.update', pageId: 'b', expectedRevision: metadata.revision, patch: { description: 'Peer description' }, operationId: 'peer-details' });
  dialog().querySelector('form').dispatchEvent(new ui.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await ui.wait(() => dialog()?.querySelector('[role="alert"]'));
  assert.equal(dialog().querySelector('input[aria-label="Note title"]').value, 'Conflict');
  assert.equal((await accepted({ method: 'page.read', pageId: 'b' })).title, 'Blackberry');
  key(dialog(), 'Escape'); await ui.wait(() => !dialog());
  // The title is edited in the page, so the top bar menu no longer offers Rename or Edit.
  ui.doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]').click();
  const topItems = () => [...ui.doc.querySelectorAll('[role="menuitem"]')].map(node => node.textContent.trim());
  await ui.wait(() => topItems().includes('Move to Trash'));
  assert.ok(!topItems().includes('Rename') && !topItems().includes('Edit'));
  key(ui.doc.activeElement, 'Escape'); await ui.wait(() => topItems().length === 0);
  await open('Blackberry', 'Edit'); await ui.wait(dialog);
  input(dialog().querySelector('input[aria-label="Note title"]'), 'Dialog draft');
  input(dialog().querySelector('[aria-label="Description"]'), 'Dialog description');
  const beforeClose = (await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === 'b');
  await accepted({ method: 'page.metadata.update', pageId: 'b', expectedRevision: beforeClose.revision, patch: { description: 'Peer wins' }, operationId: 'peer-before-close' });
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, false, 'a conflicting unsubmitted dialog draft refuses close');
  assert.equal(dialog().querySelector('input[aria-label="Note title"]').value, 'Dialog draft');
  await ui.dom.window.clutterWindow.resume();
  [...dialog().querySelectorAll('button')].find(button => button.textContent === 'Cancel').click();
  await ui.wait(() => !dialog());
  assert.deepEqual(ui.errors, []);
});

test('packed owner records original purge failure and safe client diagnostics with exact IPC policy', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const { DatabaseSync } = await import('node:sqlite');
  const profile = SqliteProfile.create(join(realpathSync(base), 'diagnostic-purge'));
  const { spaceId } = profile.createSpace('Diagnostic space');
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const accepted = async input => {
    const command = { apiVersion: 1, spaceId, ...input };
    const reply = await (isProfileCommand(command) ? core : service).execute(command, principal);
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const created = await accepted({ method: 'page.create', pageId: 'failed-note', kind: 'note',
    content: pageContent('PRIVATE_NOTE_TITLE', 'PRIVATE_NOTE_BODY'), properties: {}, operationId: 'create' });
  const trashed = await accepted({ method: 'page.trash', pageId: 'failed-note', expectedRevision: 1, operationId: 'trash' });
  const profileDir = profile.directory; profile.close();
  const db = new DatabaseSync(join(profileDir, 'clutter.sqlite'));
  db.exec("CREATE TRIGGER diagnostic_purge_failure BEFORE DELETE ON heads WHEN OLD.page_id='failed-note' BEGIN SELECT RAISE(ABORT,'DIAGNOSTIC_PURGE_FAILURE'); END;");
  db.close();
  const dir = await createSession(resources, { profileDir }); sessions.push(dir);
  const started = await run(dir); assert.equal(started.code, 0, started.err);
  const m = readSession(dir, resources), url = 'http://127.0.0.1:' + m.port;
  const post = (path, value, token = m.tokens.ui) => fetch(url + path, { method: 'POST', headers: {
    authorization: 'Bearer ' + token, 'content-type': 'application/json', 'x-clutter-window-id': 'diagnostic-window',
  }, body: JSON.stringify(value) });
  const response = await post('/api', { apiVersion: 1, method: 'page.delete', spaceId, pageId: 'failed-note',
    expectedRevision: trashed.revision, expectedHead: created.head, confirm: true, operationId: 'failed-purge' });
  const reply = await response.json();
  assert.equal(reply.error.code, 'INTERNAL_ERROR');
  const records = () => readFileSync(join(dir, 'diagnostics.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const failure = records().find(record => record.event === 'core.failure' && record.operationId === 'failed-purge');
  assert.ok(failure, JSON.stringify(records()));
  assert.equal(failure.error.code, 'ERR_SQLITE_ERROR');
  assert.equal(failure.error.sqliteCode, 1811);
  assert.ok(failure.error.message.includes('DIAGNOSTIC_PURGE_FAILURE'));
  assert.equal(failure.pageId, 'failed-note');
  assert.equal(failure.windowId, 'diagnostic-window');
  assert.ok(records().some(record => record.event === 'command.result' && record.requestId === failure.requestId && record.code === 'INTERNAL_ERROR'));
  assert.equal((await (await post('/api', { apiVersion: 1, method: 'page.read', spaceId, pageId: 'failed-note' })).json()).ok, true,
    'a failed purge leaves the note intact');
  assert.equal((await post('/diagnostics', { windowId: 'diagnostic-window', stage: 'ui.confirm-delete', code: 'INTERNAL_ERROR', operationId: 'failed-purge' })).status, 200);
  assert.equal((await post('/diagnostics', { windowId: 'diagnostic-window', stage: 'ui.confirm-delete', payload: 'private' })).status, 400);
  assert.equal((await post('/diagnostics', { windowId: 'diagnostic-window', stage: 'ui.confirm-delete' }, m.tokens.automation)).status, 403);
  assert.ok(records().some(record => record.event === 'client.failure' && record.stage === 'ui.confirm-delete'));
  assert.ok(!/PRIVATE_NOTE_TITLE|PRIVATE_NOTE_BODY/.test(readFileSync(join(dir, 'diagnostics.jsonl'), 'utf8')));
  const policy = (await fetch(url + '/')).headers.get('content-security-policy');
  assert.ok(policy.includes("connect-src 'self' ipc://localhost http://ipc.localhost;"));
  assert.ok(policy.includes("img-src 'self' blob: data: https: http:;"), 'owner media URLs and approved HTTP(S) cover links can reach the image loader');
  assert.ok(policy.includes('font-src data:;'), 'only fonts embedded in the app stylesheet load, never remote ones');
  assert.ok(!policy.includes('connect-src *'));
});

test('bundled Inbox is a collection page for notes with no folder: its own saved view, the plus alone, and an empty state that makes a note', async t => {
  // Real emitted application, SQLite and Core. The Inbox page has no writer; its count and later body read
  // page.metadata.list (parentFolderId null), the same projection the CLI and MCP list.
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'inbox-page');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Inbox page'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'inbox-page', initialPageId: 'a', windowId: 'inbox-page-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc;
  const inbox = () => [...doc.querySelectorAll('.sidebar__navigation')].find(node => node.textContent.startsWith('Inbox'));
  await ui.wait(() => doc.querySelector('.ProseMirror') && inbox());
  assert.equal(inbox().textContent.includes('1'), true, 'the Inbox count shows the one unfiled note');
  const metadata = (await accepted({ method: 'page.metadata.list' })).metadata;
  assert.equal(JSON.stringify(metadata.filter(item => item.parentFolderId === null).map(item => item.pageId)), JSON.stringify(['a']));
  inbox().click();
  const pane = () => doc.querySelector('section[aria-label="Folder pane: Inbox"]');
  await ui.wait(() => pane() && [...pane().querySelectorAll('[role="row"], tr')].some(row => row.textContent.includes('Apricot')));
  assert.equal(doc.querySelector('.page-title-section__title').textContent, 'Inbox');
  assert.equal(pane().getAttribute('data-view'), 'unsorted');
  assert.equal(doc.querySelector('.page-topbar .page-breadcrumb'), null, 'a system view has no parent, so no breadcrumb is drawn');
  assert.equal(doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]'), null, 'a system view has no page menu');
  assert.equal(doc.querySelector('button[aria-label="Title section actions"]'), null, 'and no icon or title row menu');
  assert.equal((inbox().closest('.entry') ?? inbox()).classList.contains('entry-selected'), true);
  assert.equal(pane().querySelector('.ProseMirror'), null, 'a view never creates an editor');
  // Create is the plus alone: no subfolder, template or default template, so no options menu.
  const create = doc.querySelector('.page-title-section__actions [role="group"][aria-label="Create"]');
  assert.deepEqual([...create.querySelectorAll('button')].map(button => button.getAttribute('aria-label')), ['New note']);
  assert.equal(pane().querySelector('ul.card-grid[aria-label^="Subfolders"]'), null, 'and the top-level folders are not listed here');
  // Preferences write the Inbox page's own saved view, not the Notes top level's.
  const menuItem = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  doc.querySelector('.page-title-section__actions [role="group"][aria-label="Preferences"] button').click();
  await ui.wait(() => menuItem('Gallery')); menuItem('Gallery').click();
  for (let i = 0; i < 100; i++) {
    if ((await accepted({ method: 'collection.view.list', area: 'unsorted' })).views.some(view => view.layout === 'gallery')) break;
    await new Promise(r => setTimeout(r, 20));
  }
  assert.equal((await accepted({ method: 'collection.view.list', area: 'unsorted' })).views[0].layout, 'gallery');
  assert.deepEqual((await accepted({ method: 'collection.view.list', area: 'notes' })).views, [], 'the Notes top level keeps no view');
  // The plus makes a note with no folder, so it appears here; with nothing left the page offers New note.
  const apricot = (await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === 'a');
  await accepted({ method: 'page.trash', pageId: 'a', operationId: 'trash-a', expectedRevision: apricot.revision });
  await ui.wait(() => pane().textContent.includes('Notes that are not in a folder show up here'), 8000);
  const before = (await accepted({ method: 'page.metadata.list' })).metadata.length;
  [...pane().querySelectorAll('button')].find(button => button.textContent.trim() === 'New note').click();
  for (let i = 0; i < 100 && (await accepted({ method: 'page.metadata.list' })).metadata.length === before; i++) await new Promise(r => setTimeout(r, 20));
  const created = (await accepted({ method: 'page.metadata.list' })).metadata.filter(item => item.status !== 'trashed');
  assert.equal(created.length, 1, 'the empty state made one note');
  assert.equal(created[0].parentFolderId ?? null, null, 'with no folder, so it belongs to the Inbox');
});

test('bundled sidebar Back and Forward step through the active pane history across notes, folders and views', async t => {
  // Real emitted application, SQLite and Core. WindowNavigation owns the history; the buttons only ask it to travel.
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'history-buttons');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('History'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'history-buttons', initialPageId: 'a', windowId: 'history-buttons-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc;
  const button = label => doc.querySelector(`.sidebar__history button[aria-label="${label}"]`);
  const state = () => [button('Back').disabled, button('Forward').disabled].join();
  await ui.wait(() => doc.querySelector('.ProseMirror') && [...doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Fruit'));
  assert.equal(state(), 'true,true', 'a first page has nowhere to go');
  // Folder, then Inbox: each opens in the same pane and adds a history entry.
  [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit').closest('.entry').click();
  await ui.wait(() => doc.querySelector('section[aria-label="Folder pane: Fruit"]'));
  assert.equal(state(), 'false,true');
  [...doc.querySelectorAll('.sidebar__navigation')].find(node => node.textContent.startsWith('Inbox')).click();
  await ui.wait(() => doc.querySelector('section[aria-label="Folder pane: Inbox"]'));
  button('Back').click();
  await ui.wait(() => doc.querySelector('section[aria-label="Folder pane: Fruit"]') && !doc.querySelector('section[aria-label="Folder pane: Inbox"]'));
  assert.equal(state(), 'false,false', 'in the middle both ways are open');
  button('Back').click();
  await ui.wait(() => doc.querySelector('.ProseMirror') && !doc.querySelector('section[aria-label="Folder pane: Fruit"]'));
  assert.equal(state(), 'true,false', 'back at the first page: only Forward');
  button('Forward').click();
  await ui.wait(() => doc.querySelector('section[aria-label="Folder pane: Fruit"]'));
  button('Forward').click();
  await ui.wait(() => doc.querySelector('section[aria-label="Folder pane: Inbox"]'));
  assert.equal(state(), 'false,true', 'at the last page: only Back');
  // Opening somewhere new after going Back drops the Forward entries, as a browser does.
  button('Back').click();
  await ui.wait(() => doc.querySelector('section[aria-label="Folder pane: Fruit"]'));
  [...doc.querySelectorAll('.sidebar__navigation')].find(node => node.textContent.startsWith('Templates')).click();
  await ui.wait(() => doc.querySelector('section[aria-label="Folder pane: Templates"]'));
  assert.equal(state(), 'false,true');
});

test('bundled folder page cover: add a link, move it, upload an image and remove it from the page; the CLI reads and sets the same cover', async t => {
  // Real emitted application, SQLite and Core. The page writes folder.update { cover }; the CLI and MCP use that command.
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'folder-cover-page');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Folder cover page'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const fruit = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  const current = async () => (await accepted({ method: 'folder.list', area: 'notes', status: 'all' })).folders.find(item => item.folderId === fruit.folderId);
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'folder-cover-page', initialPageId: 'a', windowId: 'folder-cover-page-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc;
  const menuItem = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  const picker = () => doc.querySelector('[role=dialog][aria-label="Cover image"]');
  const cover = () => doc.querySelector('.page-area > .page .page-cover');
  const coverMenu = () => doc.querySelector('[role=menu][aria-label="Cover actions"]');
  const inPicker = label => [...picker().querySelectorAll('button')].find(button => button.textContent.trim() === label);

  await ui.wait(() => doc.querySelector('.ProseMirror') && [...doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Fruit'));
  [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit').closest('.entry').click();
  await ui.wait(() => doc.querySelector('section[aria-label="Folder pane: Fruit"]'));
  assert.equal(cover(), null, 'a folder starts with no cover');

  // "Cover image" in the title row menu opens the shared picker; a link is saved through folder.update.
  doc.querySelector('button[aria-label="Title section actions"]').click();
  await ui.wait(() => menuItem('Cover image')); menuItem('Cover image').click();
  await ui.wait(picker);
  inPicker('Link').click();
  await ui.wait(() => picker().querySelector('form'));
  const OriginalImage = ui.dom.window.Image; let probe;
  ui.dom.window.Image = function ProbeImage() { probe = new OriginalImage(); return probe; };
  const input = picker().querySelector('input[aria-label="Image URL"]');
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(input, 'https://example.test/folder-cover.png');
  input.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  input.form.dispatchEvent(new ui.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await ui.wait(() => probe && probe.src === 'https://example.test/folder-cover.png');
  probe.dispatchEvent(new ui.dom.window.Event('load'));
  await ui.wait(() => !picker() && cover());
  assert.equal(cover().querySelector('img').src, 'https://example.test/folder-cover.png');
  for (let i = 0; i < 100 && !(await current()).cover; i++) await new Promise(r => setTimeout(r, 20));
  assert.equal(JSON.stringify((await current()).cover), JSON.stringify({ provider: 'link', src: 'https://example.test/folder-cover.png' }));
  assert.equal((await current()).revision, 2, 'one accepted folder.update');

  // The cover menu moves the cover above the title, then it is removed through the same command.
  cover().querySelector('button[aria-label="Cover actions"]').click();
  await ui.wait(coverMenu);
  [...coverMenu().querySelectorAll('[role=menuitem]')].find(item => item.querySelector('.menu__item-label')?.textContent === 'Top').click();
  await ui.wait(() => !coverMenu() && cover().closest('.page__content'));
  assert.notEqual(doc.querySelector('section[aria-label="Folder pane: Fruit"] .page-cover'), null, 'the top cover is drawn inside the folder page');

  // The real CLI, over the same Core, reads the cover the page wrote.
  const { runHumanCli } = await import('../src/cli.mjs');
  const { CoreClient } = await import('@clutter/core');
  const cli = new CoreClient(input => route(input));
  const human = async args => {
    let out = '', err = '';
    const result = await runHumanCli([...args, '--space', spaceId, '--json'], {
      connect: async () => cli, input: { isTTY: false },
      output: { write: value => { out += value; } }, errorOutput: { write: value => { err += value; } },
    });
    assert.equal(result.ok, true, err + out);
    return JSON.parse(out);
  };
  const listed = (await human(['folders', 'list'])).folders.find(item => item.folderId === fruit.folderId);
  assert.equal(listed.cover.src, 'https://example.test/folder-cover.png', 'the CLI sees the cover set on the page');

  // Change cover image: an uploaded file is stored by hash through the same folder.update, and the page shows it.
  const png = screenshotPng(5, 3);
  cover().querySelector('button[aria-label="Cover actions"]').click();
  await ui.wait(coverMenu);
  [...coverMenu().querySelectorAll('[role=menuitem]')].find(item => item.querySelector('.menu__item-label')?.textContent === 'Change cover image').click();
  await ui.wait(picker);
  ui.dom.window.URL.createObjectURL = () => 'blob:folder-cover-upload';
  ui.dom.window.URL.revokeObjectURL = () => {};
  const file = new ui.dom.window.File([png], 'folder-cover.png', { type: 'image/png' });
  file.arrayBuffer = async () => png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength);
  inPicker('Images').click();
  await ui.wait(() => picker().querySelector('input[type=file]'));
  const fileInput = picker().querySelector('input[type=file]');
  Object.defineProperty(fileInput, 'files', { value: [file] });
  fileInput.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }));
  await ui.wait(() => probe && probe.src === 'blob:folder-cover-upload');
  probe.dispatchEvent(new ui.dom.window.Event('load'));
  ui.dom.window.Image = OriginalImage;
  for (let i = 0; i < 100 && (await current()).cover?.provider !== 'asset'; i++) await new Promise(r => setTimeout(r, 20));
  const stored = (await current()).cover;
  assert.equal(stored.provider, 'asset'); assert.equal(stored.mime, 'image/png'); assert.equal(stored.bytes, png.length);
  const read = await accepted({ method: 'folder.cover.read', folderId: fruit.folderId, hash: stored.hash });
  assert.deepEqual([...Buffer.from(read.payload, 'base64')], [...png], 'the stored bytes are the uploaded file');
  await ui.wait(() => !picker() && cover());
  assert.equal(cover().querySelector('img').src.includes('/folder-cover/'), true, 'the page displays the stored cover through its scoped media URL');
  assert.equal((await human(['folders', 'list'])).folders.find(item => item.folderId === fruit.folderId).cover.hash, stored.hash);

  // Remove from the cover menu: the same command with cover null.
  cover().querySelector('button[aria-label="Cover actions"]').click();
  await ui.wait(coverMenu);
  [...coverMenu().querySelectorAll('[role=menuitem]')].find(item => item.querySelector('.menu__item-label')?.textContent === 'Remove').click();
  await ui.wait(() => !cover());
  for (let i = 0; i < 100 && (await current()).cover; i++) await new Promise(r => setTimeout(r, 20));
  assert.equal((await current()).cover, undefined, 'the Core record has no cover');

  // The CLI sets a link through the same command.
  const set = await human(['folders', 'cover', fruit.folderId, '--url', 'https://example.test/from-cli.png', '--revision', String((await current()).revision)]);
  assert.equal(set.cover.src, 'https://example.test/from-cli.png');
  assert.equal((await current()).cover.src, 'https://example.test/from-cli.png');
  assert.deepEqual(ui.errors, []);
});

test('bundled folder page Create and Preferences: New note, New folder and Sort by run through the shared Core; the rest are unavailable', async t => {
  // Real emitted application, SQLite and Core; only the host transport is injected. CLI and MCP call these same
  // folder.update, folder.create, folder.duplicate and collection.view.update commands.
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'folder-actions');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Folder page'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const fruit = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  const folders = async () => (await accepted({ method: 'folder.list', area: 'notes' })).folders;
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'folder-actions', initialPageId: 'a', windowId: 'folder-actions-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc;
  const key = (node, name, extra = {}) => node.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra }));
  const pane = name => doc.querySelector(`section[aria-label="Folder pane: ${name}"]`);
  const menuItem = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  const topMenu = () => doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]');

  const group = name => doc.querySelector(`.page-title-section__actions [role="group"][aria-label="${name}"]`);
  const open = async (button, label) => { button.click(); await ui.wait(() => menuItem(label)); };

  await ui.wait(() => doc.querySelector('.ProseMirror') && [...doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Fruit'));
  [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit').closest('.entry').click();
  await ui.wait(() => pane('Fruit') && group('Create'));

  // Both controls sit in the title actions slot, right of the title, Preferences first (as in main).
  const slot = doc.querySelector('.page-title-section__actions');
  assert.deepEqual([...slot.querySelectorAll('[role="group"]')].map(node => node.getAttribute('aria-label')), ['Preferences', 'Create']);
  assert.equal(slot.previousElementSibling.matches('.page-title-section__title'), true);

  // Sort by (the folder's own order, shared with the sidebar) is written through collection.view.update.
  await open(group('Preferences').querySelector('button'), 'Sort by');
  // A folder offers Table, Gallery and List. Reset view is unavailable while the view is at its defaults.
  assert.deepEqual(['Table', 'Gallery', 'List'].map(label => menuItem(label).getAttribute('aria-disabled')), [null, null, null]);
  assert.equal(menuItem('Reset view').getAttribute('aria-disabled'), 'true');
  // Each sub menu has a title row with a dismiss circle that goes back to the root view.
  const back = () => doc.querySelector('.menu__group-title button[aria-label="Back"]');
  menuItem('Properties').click();
  await ui.wait(() => back());
  assert.equal(doc.querySelector('.menu__group-title').textContent, 'Properties');
  back().click();
  await ui.wait(() => menuItem('Sort by'));
  menuItem('Sort by').click();
  await ui.wait(() => [...doc.querySelectorAll('[role="menuitem"]')].some(node => node.textContent.startsWith('Last edited')));
  assert.equal(doc.querySelector('.menu__group-title').textContent, 'Sort by');
  back().click();
  await ui.wait(() => menuItem('Sort by'));
  menuItem('Sort by').click();
  await ui.wait(() => [...doc.querySelectorAll('[role="menuitem"]')].some(node => node.textContent.startsWith('Last edited')));
  menuItem('Name').click();
  await ui.wait(async () => (await accepted({ method: 'collection.view.list', area: 'notes' })).views
    .some(view => view.parentFolderId === fruit.folderId && view.sort.key === 'name'));
  // Choosing a sort keeps the menu open so the order can be tried out; the tick follows the saved sort.
  const sortItem = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim().startsWith(label));
  await ui.wait(() => sortItem('Name')?.querySelector('[data-icon=tick]'));
  assert.ok(sortItem('Created'));
  sortItem('Created').click();
  await ui.wait(async () => (await accepted({ method: 'collection.view.list', area: 'notes' })).views
    .some(view => view.parentFolderId === fruit.folderId && view.sort.key === 'created'));
  await ui.wait(() => sortItem('Created')?.querySelector('[data-icon=tick]'));
  assert.ok(sortItem('Name'), 'the menu is still open after two sort choices');
  key(doc.querySelector('.menu'), 'Escape');

  // The plus creates a note in this folder through the same command as the sidebar.
  const before = (await accepted({ method: 'page.metadata.list' })).metadata.length;
  group('Create').querySelector('button[aria-label="New note"]').click();
  await ui.wait(async () => (await accepted({ method: 'page.metadata.list' })).metadata.length === before + 1);
  const created = (await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId !== 'a');
  assert.equal(created.folderId ?? created.parentFolderId, fruit.folderId);

  // The caret menu has New folder, From template and Default template, all live on a Notes folder.
  await ui.wait(() => pane('Fruit') && group('Create'));
  const caret = () => group('Create').querySelector('button[aria-label="Add options"]');
  await open(caret(), 'New folder');
  assert.equal(menuItem('New folder').getAttribute('aria-disabled'), null);
  assert.equal(menuItem('From template').getAttribute('aria-disabled'), null);
  assert.equal(menuItem('Select template').getAttribute('aria-disabled'), null);
  assert.ok([...doc.querySelectorAll('.menu__group-title')].some(node => node.textContent === 'Default template'));
  menuItem('New folder').click();
  await ui.wait(() => doc.querySelector('[role="dialog"] input'));
  assert.deepEqual(ui.errors, []);
});

test('bundled folder page opens from the sidebar; description and top bar actions go through the shared Core', async t => {
  // Real emitted application, SQLite and Core; only the host transport is injected. CLI and MCP call these same
  // folder.update, folder.create, folder.duplicate and collection.view.update commands.
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'folder-page');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Folder page'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const fruit = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  const folders = async () => (await accepted({ method: 'folder.list', area: 'notes' })).folders;
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'folder-page', initialPageId: 'a', windowId: 'folder-page-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc;
  const key = (node, name, extra = {}) => node.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra }));
  const pane = name => doc.querySelector(`section[aria-label="Folder pane: ${name}"]`);
  const menuItem = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  const topMenu = () => doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]');

  // Clicking the folder row opens its page.
  await ui.wait(() => doc.querySelector('.ProseMirror') && [...doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Fruit'));
  [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit').closest('.entry').click();
  await ui.wait(() => pane('Fruit'));
  assert.equal(doc.querySelector('.page-title-section__title').textContent, 'Fruit');
  assert.equal(doc.querySelector('.page-topbar').textContent.includes('Fruit'), true, 'the breadcrumb follows the open folder');

  // Description: reveal the editor from the title row menu; Enter saves it through folder.update.
  assert.equal(doc.querySelector('[aria-label="Description"]'), null);
  doc.querySelector('button[aria-label="Title section actions"]').click();
  await ui.wait(() => menuItem('Description')); menuItem('Description').click();
  await ui.wait(() => doc.querySelector('[aria-label="Description"]'));
  const field = doc.querySelector('[aria-label="Description"]');
  field.focus(); field.textContent = 'Sweet things'; field.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true })); key(field, 'Enter');
  await ui.wait(async () => false, 0).catch(() => {});
  for (let i = 0; i < 100 && (await folders()).find(item => item.folderId === fruit.folderId).description !== 'Sweet things'; i++) await new Promise(r => setTimeout(r, 20));
  assert.equal((await folders()).find(item => item.folderId === fruit.folderId).description, 'Sweet things');

  // The top bar menu: every action runs through Core.
  topMenu().click();
  await ui.wait(() => menuItem('Duplicate'));
  assert.deepEqual([...doc.querySelectorAll('[role="menuitem"]')].map(node => node.textContent.trim()),
    ['Duplicate', 'Move to…', 'Copy link', 'Move to Trash'], 'New subfolder and Sort by are in the title actions, not here');
  assert.equal(menuItem('Copy link').getAttribute('aria-disabled'), 'true', 'Copy link semantics stay deferred');
  doc.querySelector('.menu').dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !doc.querySelector('.menu'));

  // A subfolder made through Core opens from its card; Duplicate below acts on it.
  await accepted({ method: 'folder.create', area: 'notes', parentFolderId: fruit.folderId, name: 'Berries', operationId: 'berries' });
  await ui.wait(() => [...doc.querySelectorAll('.card__title')].some(node => node.textContent === 'Berries'), 8000);
  [...doc.querySelectorAll('.card__title')].find(node => node.textContent === 'Berries').closest('.card').click();
  await ui.wait(() => pane('Berries'));
  assert.equal((await folders()).find(item => item.name === 'Berries').parentFolderId, fruit.folderId);

  // Duplicate opens the copy in the same pane.
  doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]').click();
  await ui.wait(() => menuItem('Duplicate')); menuItem('Duplicate').click();
  await ui.wait(() => pane('Copy of Berries'));
  assert.ok((await folders()).some(item => item.name === 'Copy of Berries'));

  // Trash shows the banner with Restore.
  doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]').click();
  await ui.wait(() => menuItem('Move to Trash')); menuItem('Move to Trash').click();
  await ui.wait(() => doc.body.textContent.includes('This folder is in Trash.'));
  assert.ok(pane('Copy of Berries'), 'the page stays open on the trashed folder');
  const all = (await accepted({ method: 'folder.list', area: 'notes', status: 'all' })).folders;
  assert.equal(all.find(item => item.name === 'Copy of Berries').status, 'trashed');
  // Restore from the banner goes through folder.restore.
  [...doc.querySelectorAll('button')].find(node => node.textContent === 'Restore').click();
  await ui.wait(() => !doc.body.textContent.includes('This folder is in Trash.'));
  assert.equal((await folders()).find(item => item.name === 'Copy of Berries').folderId.length > 0, true);

  // CLI parity: the real CLI, over the same Core, reads and edits what the page wrote (MCP exposes the same commands).
  const { runHumanCli } = await import('../src/cli.mjs');
  const { CoreClient } = await import('@clutter/core');
  const cli = new CoreClient(input => route(input));
  const human = async args => {
    let out = '', err = '';
    const result = await runHumanCli([...args, '--space', spaceId, '--json'], {
      connect: async () => cli, input: { isTTY: false },
      output: { write: value => { out += value; } }, errorOutput: { write: value => { err += value; } },
    });
    assert.equal(result.ok, true, err + out);
    return JSON.parse(out);
  };
  const listed = (await human(['folders', 'list', '--status', 'all'])).folders;
  const cliFruit = listed.find(item => item.folderId === fruit.folderId);
  assert.equal(cliFruit.description, 'Sweet things', 'CLI sees the description written on the page');
  assert.equal(listed.find(item => item.name === 'Berries').parentFolderId, fruit.folderId, 'and the subfolder made through Core');
  assert.equal(listed.find(item => item.name === 'Copy of Berries').status, 'active', 'and the duplicate restored from the banner');
  const cleared = await human(['folders', 'description', fruit.folderId, '--clear', '--revision', String(cliFruit.revision)]);
  assert.equal(cleared.description, undefined, 'the CLI clears it through the same folder.update');
  assert.equal((await folders()).find(item => item.folderId === fruit.folderId).description, undefined);
  assert.deepEqual(ui.errors, []);
});

// jsdom has no layout or elementFromPoint. Collection-drag fixtures already
// supply explicit rectangles; project only those synthetic, visible targets
// into the browser hit-test API. Real clipping/overlap remains a browser check.
function mockCollectionHitTest(doc) {
  doc.elementFromPoint = (x, y) => [...doc.querySelectorAll('[data-drag-kind][data-drag-id]')]
    .find(element => {
      if (element.closest('[hidden], [inert]')) return false;
      const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
      return width > 0 && height > 0 && x >= left && x < right && y >= top && y < bottom;
    }) ?? doc.body;
}

test('bundled folder page batch actions: favorite, move, trash, the Delete key and a multi-item drop run per item through Core', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'folder-batch');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Folder batch'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const fruit = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  const berries = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: fruit.folderId, name: 'Berries', operationId: 'berries' });
  const citrus = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: fruit.folderId, name: 'Citrus', operationId: 'citrus' });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  for (const [pageId, title] of [['b', 'Banana'], ['c', 'Cherry'], ['e', 'Date'], ['f', 'Fig'], ['g', 'Grape'], ['h', 'Honeydew'], ['i', 'Kiwi']])
    await accepted({ method: 'page.create', pageId, operationId: 'create-' + pageId, kind: 'note', parentFolderId: fruit.folderId, content: pageContent(title, 'Body'), properties: {} });
  const info = async id => (await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === id);
  const settled = async (check, what) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await check()) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.fail(what);
  };
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    // A real store takes time to trash a note: a batch must wait for each before starting the next, not fire them together.
    if (input.method === 'page.trash') await new Promise(resolve => setTimeout(resolve, 60));
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'folder-batch', initialPageId: 'a', windowId: 'folder-batch-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc, win = ui.dom.window;
  const pane = () => doc.querySelector('section[aria-label="Folder pane: Fruit"]');
  const folderRow = name => [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === name)?.closest('.entry');
  const rows = () => [...pane().querySelectorAll('[role="table"] [role="rowgroup"] [role="row"]')];
  const titles = () => rows().map(row => row.querySelector('.table-name__title').textContent);
  const boxOf = name => pane().querySelector(`[role="checkbox"][aria-label="Select ${name}"]`);
  const checkedNow = () => [...pane().querySelectorAll('[data-selection-id][data-checked]')].map(node => node.getAttribute('data-selection-id'));
  const group = () => doc.querySelector('[role="group"][aria-label="Selection actions"]');
  const groupButton = label => group().querySelector(`[aria-label="${label}"]`);
  const clear = async () => { doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await ui.wait(() => checkedNow().length === 0); };
  const select = async (...names) => { for (const name of names) boxOf(name).click(); await ui.wait(() => checkedNow().length === names.length); };
  const toastText = () => [...doc.querySelectorAll('.toast')].map(node => node.textContent).join('|');

  await ui.wait(() => doc.querySelector('.ProseMirror') && folderRow('Fruit'));
  folderRow('Fruit').click();
  await ui.wait(() => pane() && rows().length === 7);
  assert.equal(group(), null, 'no selection group until something is checked');

  // Favorite from the group runs per item: both selected notes become favorites, then the same button removes them.
  await select('Banana', 'Cherry');
  groupButton('Add to favorites').click();
  await settled(async () => (await info('b')).favorite === true && (await info('c')).favorite === true, 'both notes favorited');
  assert.equal((await info('e')).favorite, false, 'an unselected note is untouched');
  await ui.wait(() => groupButton('Remove from favorites'));
  groupButton('Remove from favorites').click();
  await settled(async () => (await info('b')).favorite === false && (await info('c')).favorite === false, 'both favorites removed');
  await clear();

  // Move to from the group moves every selected item through the picker: two notes into Berries.
  await select('Banana', 'Cherry');
  groupButton('Move to…').click();
  const picker = () => doc.querySelector('[role="dialog"][aria-label="Move to"]');
  await ui.wait(() => picker());
  await ui.wait(() => [...picker().querySelectorAll('[role="menuitem"]')].some(node => node.textContent.includes('Berries')));
  [...picker().querySelectorAll('[role="menuitem"]')].find(node => node.textContent.includes('Berries')).click();
  await ui.wait(() => !picker());
  await settled(async () => (await info('b')).parentFolderId === berries.folderId && (await info('c')).parentFolderId === berries.folderId, 'both notes moved into Berries');
  assert.equal((await info('e')).parentFolderId, fruit.folderId);
  await ui.wait(() => titles().length === 5 && toastText().includes('Moved 2 items'));
  assert.equal(checkedNow().length, 0, 'moved items leave the selection');

  // The batch toast has one Undo that puts every item back where it was.
  const undoButton = () => [...doc.querySelectorAll('.toast button')].find(node => node.textContent === 'Undo');
  undoButton().click();
  await settled(async () => (await info('b')).parentFolderId === fruit.folderId && (await info('c')).parentFolderId === fruit.folderId, 'Undo returned both notes to Fruit');
  await ui.wait(() => titles().length === 7 && toastText().includes('Moves undone'));

  // A folder and two notes selected, then the folder deselected with a Cmd click: Trash takes exactly the two notes left.
  await select('Berries', 'Date', 'Fig');
  pane().querySelector(`[data-selection-id="folder:${berries.folderId}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }));
  await ui.wait(() => checkedNow().length === 2 && !checkedNow().includes('folder:' + berries.folderId));
  groupButton('Move to Trash').click();
  await settled(async () => (await info('e')).status === 'trashed' && (await info('f')).status === 'trashed', 'both notes trashed after the folder was deselected');
  assert.notEqual((await accepted({ method: 'folder.list', area: 'notes' })).folders.find(folder => folder.folderId === berries.folderId).status, 'trashed', 'the deselected folder is untouched');
  // Put them back through Core so the next step starts from the same page.
  for (const [pageId, id] of [['e', 'e'], ['f', 'f']]) {
    const item = await info(id);
    await accepted({ method: 'page.restore', pageId, operationId: 'restore-' + pageId, expectedRevision: item.revision });
  }
  await ui.wait(() => titles().length === 7);

  // Trash from the group trashes every selected note.
  await select('Date', 'Fig');
  groupButton('Move to Trash').click();
  await settled(async () => (await info('e')).status === 'trashed' && (await info('f')).status === 'trashed', 'both notes trashed');
  await ui.wait(() => titles().length === 5 && !titles().includes('Date') && !titles().includes('Fig') && group() === null);

  // The Delete key trashes the selection while selecting (here: the last note), and does nothing with no selection.
  doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  assert.notEqual((await info('g')).status, 'trashed', 'Delete with nothing selected does nothing');
  await select('Grape');
  pane().querySelector('.collection-body').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  await settled(async () => (await info('g')).status === 'trashed', 'Delete trashed the selection');
  await ui.wait(() => titles().length === 4 && !titles().includes('Grape'));

  // A multi-item drop: two notes dragged together onto the Citrus card (the pressed note and the other checked one).
  await select('Honeydew', 'Kiwi');
  mockCollectionHitTest(doc);
  for (const name of ['setPointerCapture', 'releasePointerCapture']) win.Element.prototype[name] = () => {};
  win.Element.prototype.hasPointerCapture = () => false;
  const pointer = (target, type, x, y) => {
    const event = new win.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true });
    target.dispatchEvent(event);
  };
  const cards = () => [...pane().querySelectorAll('ul.card-grid[aria-label^="Subfolders in"] > li > .card')];
  const citrusCard = cards().find(card => card.querySelector('.card__title').textContent === 'Citrus');
  citrusCard.getBoundingClientRect = () => ({ left: 100, top: 100, right: 300, bottom: 164, width: 200, height: 64, x: 100, y: 100 });
  const rowOf = name => boxOf(name).closest('[data-selection-id]');
  pointer(rowOf('Honeydew'), 'pointerdown', 10, 300);
  pointer(doc, 'pointermove', 150, 130);
  await ui.wait(() => doc.querySelector('[data-drop-feedback="inside"]'));
  assert.equal(doc.querySelector('.drag-snapshot__count'), null, 'the ghost carries no count');
  pointer(doc, 'pointerup', 150, 130);
  await settled(async () => (await info('h')).parentFolderId === citrus.folderId && (await info('i')).parentFolderId === citrus.folderId, 'both notes dropped into Citrus');
  await ui.wait(() => titles().length === 2);
  undoButton().click();
  await settled(async () => (await info('h')).parentFolderId === fruit.folderId && (await info('i')).parentFolderId === fruit.folderId, 'Undo returned the dropped notes');
  await ui.wait(() => titles().length === 4 && toastText().includes('Moves undone'));

  // A subfolder card dragged onto another subfolder card moves the folder in (Citrus into Berries).
  const berriesCard = cards().find(card => card.querySelector('.card__title').textContent === 'Berries');
  berriesCard.getBoundingClientRect = () => ({ left: 400, top: 100, right: 600, bottom: 164, width: 200, height: 64, x: 400, y: 100 });
  pointer(cards().find(card => card.querySelector('.card__title').textContent === 'Citrus'), 'pointerdown', 150, 130);
  pointer(doc, 'pointermove', 450, 130);
  await ui.wait(() => doc.querySelector('[data-drop-feedback="inside"]'));
  pointer(doc, 'pointerup', 450, 130);
  await settled(async () => (await accepted({ method: 'folder.list', area: 'notes' })).folders.find(folder => folder.folderId === citrus.folderId).parentFolderId === berries.folderId, 'Citrus moved into Berries');

  // The sidebar's tree places a dragged folder between rows, like its own reorder: Berries (inside Fruit) dragged to the top edge of
  // the Fruit row lands before Fruit at the top level, and the toast's Undo puts it back inside Fruit. The Folders header itself
  // is no target.
  const tree = doc.querySelector('[data-folder-drop-root]');
  assert.ok(tree, 'the folder tree takes drops');
  assert.equal(doc.querySelector('[data-drop-root]'), null, 'the Folders header is no drop target');
  const treeRows = () => [...tree.querySelectorAll('[data-drag-id]')];
  treeRows().forEach((row, index) => { row.getBoundingClientRect = () => ({ left: 0, top: 500 + index * 30, right: 200, bottom: 530 + index * 30, width: 200, height: 30, x: 0, y: 500 + index * 30 }); });
  const fruitRow = treeRows().find(row => row.dataset.dragId === fruit.folderId);
  const fruitTop = fruitRow.getBoundingClientRect().top;
  pointer(cards().find(card => card.querySelector('.card__title').textContent === 'Berries'), 'pointerdown', 450, 130);
  pointer(doc, 'pointermove', 100, fruitTop + 2);
  await ui.wait(() => doc.querySelector('[data-drop-feedback="insert"]'));
  assert.equal(doc.querySelector('[data-drop-feedback="inside"]'), null, 'a line between rows, not a highlighted row');
  pointer(doc, 'pointerup', 100, fruitTop + 2);
  const parentOf = async folder => (await accepted({ method: 'folder.list', area: 'notes' })).folders.find(item => item.folderId === folder.folderId).parentFolderId;
  await settled(async () => (await parentOf(berries)) === null, 'Berries moved to the top level');
  const rootOrder = async () => ((await accepted({ method: 'collection.view.list', area: 'notes' })).views.find(view => view.parentFolderId === null)?.manualOrder ?? []).map(item => item.resourceId);
  await settled(async () => { const order = await rootOrder(); return order.indexOf(berries.folderId) !== -1 && order.indexOf(berries.folderId) < order.indexOf(fruit.folderId); }, 'Berries is placed before Fruit');
  await ui.wait(() => toastText().includes('Berries') && undoButton());
  undoButton().click();
  await settled(async () => (await parentOf(berries)) === fruit.folderId, 'Undo put Berries back inside Fruit');
});

test('bundled folder page notes table: a folder shows its notes with dates and cover, headers sort through Core, a row opens the note', async t => {
  // Real emitted application, SQLite and Core; only the host transport is injected. The rows come from page.list (with each
  // note cover) and the saved resource dates; the sort is the same collection.view.update the sidebar and the CLI/MCP use.
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'folder-table');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Folder table'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const fruit = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Empty', operationId: 'empty' });
  const berries = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: fruit.folderId, name: 'Berries', operationId: 'berries' });
  await accepted({ method: 'page.create', pageId: 'd', operationId: 'create-d', kind: 'note', parentFolderId: berries.folderId, content: pageContent('Blueberry', 'Body'), properties: {} });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  for (const [pageId, title] of [['b', 'Banana'], ['c', 'Cherry']])
    await accepted({ method: 'page.create', pageId, operationId: 'create-' + pageId, kind: 'note', parentFolderId: fruit.folderId, content: pageContent(title, 'Body'), properties: {} });
  await accepted({ method: 'page.metadata.update', pageId: 'b', operationId: 'describe-b', expectedRevision: 1, patch: { description: 'Ripe and yellow' } });
  const cover = { provider: 'link', src: 'https://example.test/cherry.png' };
  const read = await accepted({ method: 'page.read', pageId: 'c' });
  await accepted({ method: 'page.update', pageId: 'c', operationId: 'cherry-cover', expectedHead: read.head, patch: { cover } });
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'folder-table', initialPageId: 'a', windowId: 'folder-table-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc;
  const key = (node, name, extra = {}) => node.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra }));
  const pane = name => doc.querySelector(`section[aria-label="Folder pane: ${name}"]`);
  const folderRow = name => [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === name)?.closest('.entry');
  const rows = () => [...pane('Fruit').querySelectorAll('[role="table"] [role="rowgroup"] [role="row"]')];
  const titles = () => rows().map(row => row.querySelector('.table-name__title').textContent);
  const headerLabel = name => [...pane('Fruit').querySelectorAll('[role="columnheader"]')].find(node => node.textContent.trim() === name);
  const savedSort = async () => (await accepted({ method: 'collection.view.list', area: 'notes' })).views.find(view => view.parentFolderId === fruit.folderId)?.sort;

  await ui.wait(() => doc.querySelector('.ProseMirror') && folderRow('Fruit') && folderRow('Empty'));
  folderRow('Fruit').click();
  await ui.wait(() => pane('Fruit') && rows().length === 2);
  // Subfolders are a row of compact cards above the notes (here, with the table), with their counts and no create card.
  const folderCards = () => [...pane('Fruit').querySelectorAll('ul.card-grid[aria-label^="Subfolders in"] > li > .card')];
  const counts = card => [...card.querySelectorAll('.folder-summary > span')].map(node => node.textContent).join(' | ');
  await ui.wait(() => folderCards().length === 1);
  assert.equal(folderCards()[0].querySelector('.card__title').textContent, 'Berries');
  assert.equal(counts(folderCards()[0]), '0 Subfolders | 1 Notes', 'the counts are two parts with a gap, no dot');
  assert.ok(pane('Fruit').querySelector('.collection-body > ul.card-grid') !== null && pane('Fruit').querySelector('.collection-body > ul.card-grid').nextElementSibling.matches('[role="table"]'), 'the folder cards sit above the notes');
  assert.equal(folderCards().length + rows().length, 3, 'one folder card and two note rows: nothing else is drawn, no create card');
  folderCards()[0].click();
  await ui.wait(() => pane('Berries') && !pane('Fruit'));
  folderRow('Fruit').click();
  await ui.wait(() => pane('Fruit') && rows().length === 2);
  // Right-click on an item opens its actions menu in every layout: Edit (never Rename), Favorite, Duplicate, Move to and Trash.
  const contextMenu = node => node.dispatchEvent(new ui.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 }));
  const menuLabels = () => [...doc.querySelectorAll('.menu [role="menuitem"]')].map(node => node.textContent);
  const closeMenu = async () => { key(doc.querySelector('.menu'), 'Escape'); await ui.wait(() => !doc.querySelector('.menu')); };
  contextMenu(rows()[0]);
  await ui.wait(() => doc.querySelector('.menu'));
  // The item the menu opened on carries the marker the accent tint hangs on, for as long as the menu is open.
  assert.ok(rows()[0].hasAttribute('data-context-open'), 'the right-clicked row is marked while its menu is open');
  assert.ok(menuLabels().includes('Edit') && menuLabels().includes('Add to favorites') && menuLabels().includes('Duplicate') && !menuLabels().includes('Rename'), menuLabels().join());
  assert.ok(menuLabels().some(label => label.startsWith('Move to')) && menuLabels().some(label => label.includes('Trash')), menuLabels().join());
  [...doc.querySelectorAll('.menu [role="menuitem"]')].find(node => node.textContent === 'Edit').click();
  await ui.wait(() => doc.querySelector('[role="dialog"]'));
  key(doc.querySelector('[role="dialog"]'), 'Escape');
  await ui.wait(() => !doc.querySelector('[role="dialog"]'));
  // A subfolder card has its own: New subfolder, Edit, Favorite, Duplicate, Move to and Trash.
  contextMenu(folderCards()[0]);
  await ui.wait(() => doc.querySelector('.menu'));
  assert.ok(menuLabels().some(label => label.includes('subfolder')) && menuLabels().includes('Edit') && !menuLabels().includes('Rename'), menuLabels().join());
  assert.ok(folderCards()[0].hasAttribute('data-context-open'), 'the right-clicked card is marked while its menu is open');
  await closeMenu();
  assert.equal(folderCards()[0].hasAttribute('data-context-open'), false, 'the mark is gone once the menu closes');
  // Favorite writes through Core like the sidebar's.
  contextMenu(rows()[0]);
  await ui.wait(() => doc.querySelector('.menu'));
  const choose = label => [...doc.querySelectorAll('.menu [role="menuitem"]')].find(node => node.textContent === label).click();
  choose('Add to favorites');
  await ui.wait(() => !doc.querySelector('.menu'));
  for (let attempt = 0; attempt < 40; attempt++) {
    contextMenu(rows()[0]);
    await ui.wait(() => doc.querySelector('.menu'));
    if (menuLabels().includes('Remove from favorites')) break;
    await closeMenu();
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(menuLabels().includes('Remove from favorites'), 'Favorite was saved: the menu now offers to remove it');
  choose('Remove from favorites');
  await ui.wait(() => !doc.querySelector('.menu'));
  // Selecting: a checkbox on each item (one selection across the subfolder cards and the notes). Checking one puts every item in
  // selection mode, and while it lasts an ordinary click flips the item instead of opening it.
  const boxOf = name => pane('Fruit').querySelector(`[role="checkbox"][aria-label="Select ${name}"]`);
  const rowOf = name => boxOf(name).closest('[data-selection-id]');
  const checkedNow = () => [...pane('Fruit').querySelectorAll('[data-selection-id][data-checked]')].map(node => node.getAttribute('data-selection-id'));
  assert.ok(boxOf('Cherry') && boxOf('Banana') && boxOf('Berries'), 'every item has a checkbox');
  assert.deepEqual(checkedNow(), []);
  assert.ok(pane('Fruit').querySelector('[data-selecting]') === null, 'no selection mode until something is checked');
  boxOf('Cherry').click();
  await ui.wait(() => checkedNow().length === 1);
  assert.equal(rowOf('Cherry').getAttribute('aria-selected'), 'true');
  assert.ok([...pane('Fruit').querySelectorAll('[data-selection-id]')].every(node => node.getAttribute('data-selecting') === 'true'), 'every item is in selection mode');
  rowOf('Banana').click();
  await ui.wait(() => checkedNow().length === 2);
  assert.ok(pane('Fruit') !== null && rows().length === 2, 'a plain click while selecting selects, it does not open the note');
  const pressKey = (name, extra = {}) => doc.body.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra }));
  pressKey('Escape');
  await ui.wait(() => checkedNow().length === 0);
  assert.ok(pane('Fruit').querySelector('[data-selecting]') === null, 'Escape leaves selection mode');
  // A Ctrl or Cmd click selects without opening; Shift extends a range across the sections (subfolders, then notes).
  const modifierClick = (node, extra) => node.dispatchEvent(new ui.dom.window.MouseEvent('click', { bubbles: true, cancelable: true, ...extra }));
  modifierClick(rowOf('Berries'), { ctrlKey: true, metaKey: false });
  await ui.wait(() => checkedNow().length === 1);
  modifierClick(rowOf('Banana'), { shiftKey: true });
  await ui.wait(() => checkedNow().length === 3);
  assert.deepEqual(checkedNow(), ['folder:' + berries.folderId, 'note:c', 'note:b']);
  pressKey('Escape');
  await ui.wait(() => checkedNow().length === 0);
  // Select all is scoped to the body: with focus inside it, Ctrl or Cmd+A checks everything.
  pane('Fruit').querySelector('.collection-body').dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }));
  await ui.wait(() => checkedNow().length === 3);
  // The selection actions sit in the title actions slot as their own group before Preferences, with the count.
  const group = () => doc.querySelector('[role="group"][aria-label="Selection actions"]');
  assert.ok(group() !== null, 'the selection group is shown while items are selected');
  assert.equal(group().querySelector('[role="status"]').textContent, '3 selected');
  assert.deepEqual([...group().querySelectorAll('button')].map(node => node.getAttribute('aria-label')),
    ['Deselect all', 'Add to favorites', 'Move to…', 'Move to Trash']);
  assert.ok(group().compareDocumentPosition(doc.querySelector('[role="group"][aria-label="Preferences"]')) & ui.dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'it comes before Preferences');
  // Right-click on a checked item while several are selected: one menu for the whole selection (no Edit, no single-item Move to).
  contextMenu(rows()[0]);
  await ui.wait(() => doc.querySelector('.menu'));
  assert.deepEqual(menuLabels(), ['3 selected', 'Add to favorites', 'Move to…', 'Move to Trash']);
  choose('Add to favorites');
  await ui.wait(() => !doc.querySelector('.menu'));
  for (let attempt = 0; attempt < 60; attempt++) {
    contextMenu(rows()[0]);
    await ui.wait(() => doc.querySelector('.menu'));
    if (menuLabels().includes('Remove from favorites')) break;
    await closeMenu();
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(menuLabels().includes('Remove from favorites'), 'every selected item was favorited: ' + menuLabels().join());
  assert.equal(checkedNow().length, 3, 'the selection survives the action');
  choose('Remove from favorites');
  await ui.wait(() => !doc.querySelector('.menu'));
  contextMenu(rows()[0]);
  await ui.wait(() => doc.querySelector('.menu'));
  choose('3 selected');
  await ui.wait(() => checkedNow().length === 0 && group() === null);
  // In selection mode a right-click on an unchecked item adds it to the selection and opens the selection menu (not its own).
  modifierClick(rowOf('Cherry'), { ctrlKey: true, metaKey: false });
  await ui.wait(() => checkedNow().length === 1);
  contextMenu(rowOf('Banana'));
  await ui.wait(() => doc.querySelector('.menu'));
  assert.deepEqual(menuLabels(), ['2 selected', 'Add to favorites', 'Move to…', 'Move to Trash']);
  assert.equal(checkedNow().length, 2, 'the right-clicked item was added to the selection');
  await closeMenu();
  pressKey('Escape');
  await ui.wait(() => checkedNow().length === 0);
  // Outside selection mode it keeps its own menu.
  contextMenu(rowOf('Banana'));
  await ui.wait(() => doc.querySelector('.menu'));
  assert.ok(menuLabels().includes('Edit'), menuLabels().join());
  await closeMenu();
  // The header group follows the selection: it appears with one checked item, counts it, and Clear selection removes it.
  modifierClick(rowOf('Berries'), { ctrlKey: true, metaKey: false });
  await ui.wait(() => checkedNow().length === 1 && group() !== null);
  assert.equal(group().querySelector('[role="status"]').textContent, '1 selected');
  // Half selected: a click selects all (the box then reads checked); a click again deselects all and the group goes.
  const toggleAll = () => group().querySelector('[role="checkbox"]');
  assert.equal(toggleAll().getAttribute('aria-checked'), 'mixed');
  assert.equal(toggleAll().getAttribute('aria-label'), 'Select all');
  toggleAll().click();
  await ui.wait(() => checkedNow().length === 3);
  assert.equal(toggleAll().getAttribute('aria-checked'), 'true');
  toggleAll().click();
  await ui.wait(() => checkedNow().length === 0 && group() === null);
  // Move to from the group opens the move dialog for the selection.
  modifierClick(rowOf('Berries'), { ctrlKey: true, metaKey: false });
  modifierClick(rowOf('Banana'), { ctrlKey: true, metaKey: false });
  await ui.wait(() => checkedNow().length === 2);
  assert.equal(group().querySelector('[aria-label="Move to…"]').getAttribute('aria-expanded'), 'false');
  group().querySelector('[aria-label="Move to…"]').click();
  await ui.wait(() => doc.querySelector('.overlay [role="dialog"], [role="dialog"]'));
  assert.equal(group().querySelector('[aria-label="Move to…"]').getAttribute('aria-expanded'), 'true', 'the trigger shows its open state while the picker is open');
  key(doc.querySelector('[role="dialog"]'), 'Escape');
  await ui.wait(() => !doc.querySelector('[role="dialog"]'));
  assert.equal(group().querySelector('[aria-label="Move to…"]').getAttribute('aria-expanded'), 'false', 'and drops it when the picker closes');
  pressKey('Escape');
  await ui.wait(() => checkedNow().length === 0);

  // Dragging a note onto a subfolder card moves it into that folder (one item: with Undo, which puts it back). Cherry is the newest
  // note, so a move and its undo leave the default order as it was.
  mockCollectionHitTest(doc);
  const dragPointer = (target, type, x, y) => {
    const event = new ui.dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true });
    target.dispatchEvent(event);
  };
  for (const name of ['setPointerCapture', 'releasePointerCapture']) ui.dom.window.Element.prototype[name] = () => {};
  ui.dom.window.Element.prototype.hasPointerCapture = () => false;
  const cardRect = { left: 100, top: 100, right: 300, bottom: 164, width: 200, height: 64, x: 100, y: 100 };
  const target = folderCards()[0];
  const realRect = target.getBoundingClientRect;
  target.getBoundingClientRect = () => cardRect;
  dragPointer(rowOf('Cherry'), 'pointerdown', 10, 300);
  dragPointer(doc, 'pointermove', 150, 130);
  await ui.wait(() => doc.querySelector('[data-drop-feedback="inside"]'));
  dragPointer(doc, 'pointerup', 150, 130);
  target.getBoundingClientRect = realRect;
  await ui.wait(() => rows().length === 1 && counts(folderCards()[0]) === '0 Subfolders | 2 Notes');
  assert.equal(doc.querySelector('[data-drop-feedback]'), null, 'the indicator goes with the drag');
  const undo = () => [...doc.querySelectorAll('button')].find(node => node.textContent === 'Undo');
  await ui.wait(() => undo());
  undo().click();
  await ui.wait(() => rows().length === 2 && counts(folderCards()[0]) === '0 Subfolders | 1 Notes');

  // The columns, in the requested order, and only this folder's notes (not the unfiled Apricot).
  assert.deepEqual([...pane('Fruit').querySelectorAll('[role="columnheader"]')].map(node => node.textContent.trim()),
    ['Name', 'Last edited', 'Cover image']);
  // Default sort is Last edited, newest first: Cherry was edited last (its cover was set after creation).
  assert.deepEqual(titles(), ['Cherry', 'Banana']);
  // A fresh folder is in its default view: no dot on Preferences, no header arrow.
  assert.ok(!doc.querySelector('.page-title-section__actions [role="group"][aria-label="Preferences"] .button__indicator'), 'a default view has no dot');
  // The default order draws no header arrow (as in main); one appears only once a header or Sort by chooses an order.
  assert.equal(pane('Fruit').querySelector('[role="columnheader"][aria-sort]'), null);
  // The date cell is filled from the saved resource date. Created and Last opened are off by default (as in main).
  const cells = row => [...row.querySelectorAll('[role="cell"]')];
  assert.match(cells(rows()[0])[1].textContent, /^(Just now|Yesterday|\d+ (min|hours?) ago)$/);
  // The cover comes from the page list: Cherry has a thumbnail, Banana an empty cell.
  assert.equal(rows()[0].querySelector('.table-thumbnail img').getAttribute('src'), cover.src);
  assert.equal(rows()[1].querySelector('.table-thumbnail'), null);

  // A header click writes the same collection view the sidebar and Sort by menu write, and the rows follow it.
  headerLabel('Name').querySelector('button').click();
  await ui.wait(async () => (await savedSort())?.key === 'name');
  assert.deepEqual(await savedSort(), { key: 'name', descending: false });
  await ui.wait(() => titles().join() === 'Banana,Cherry');
  assert.equal(headerLabel('Name').getAttribute('aria-sort'), 'ascending');
  headerLabel('Name').querySelector('button').click();
  await ui.wait(() => titles().join() === 'Cherry,Banana');
  assert.equal((await savedSort()).descending, true);
  // Cover image is not a sortable column.
  assert.equal(headerLabel('Cover image').querySelector('button'), null);

  // Properties: one global panel on Preferences. Name is locked; the ticks match the defaults; nothing is stored yet.
  const savedView = async () => (await accepted({ method: 'collection.view.list', area: 'notes' })).views.find(view => view.parentFolderId === fruit.folderId);
  const headers = () => [...pane('Fruit').querySelectorAll('[role="columnheader"]')].map(node => node.textContent.trim());
  const item = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  // The Properties panel is a reorderable list: a row's eye is on (aria-checked) when the property is shown.
  const propertyRow = label => [...doc.querySelectorAll('.reorder-list__row')].find(node => node.querySelector('.reorder-list__label').textContent === label);
  const propertyEntry = label => propertyRow(label)?.querySelector('.entry');
  const ticked = label => propertyEntry(label)?.getAttribute('aria-checked') === 'true';
  const propertyOrder = () => [...doc.querySelectorAll('.reorder-list[aria-label="Properties"] .reorder-list__label')].map(node => node.textContent);
  const preferences = () => doc.querySelector('.page-title-section__actions [role="group"][aria-label="Preferences"] button');
  // A saved sort already differs from the default, so the dot is on (the header clicks above wrote one).
  assert.ok(preferences().querySelector('.button__indicator'), 'a chosen sort shows the dot');
  assert.equal(preferences().getAttribute('aria-label'), 'View options, changed from default');
  preferences().click();
  await ui.wait(() => item('Properties'));
  item('Properties').click();
  await ui.wait(() => propertyRow('Last opened'));
  assert.deepEqual(['Name', 'Description', 'Created', 'Last edited', 'Last opened', 'Cover image'].map(ticked), [true, true, false, true, false, true]);
  assert.deepEqual(propertyOrder(), ['Name', 'Description', 'Created', 'Last edited', 'Last opened', 'Cover image'], 'one list, the same in every layout');
  assert.equal(doc.querySelector('.reorder-list[aria-label="Title options"]'), null, 'no property is listed apart');
  assert.equal(propertyEntry('Name').getAttribute('aria-disabled'), 'true');
  assert.equal(propertyEntry('Created').getAttribute('aria-disabled'), null);
  // Every row can move, Name and Description included.
  assert.equal(propertyRow('Name').hasAttribute('data-reorder-row'), true);
  assert.equal(propertyRow('Description').hasAttribute('data-reorder-row'), true);
  assert.equal((await savedView())?.properties, undefined);

  // Showing Created and Last opened writes the choice through collection.view.update; the columns follow in registry order.
  propertyEntry('Created').click();
  await ui.wait(() => headers().includes('Created'));
  propertyEntry('Last opened').click();
  await ui.wait(() => headers().includes('Last opened'));
  assert.deepEqual(headers(), ['Name', 'Created', 'Last edited', 'Last opened', 'Cover image']);
  assert.match(cells(rows()[0])[1].textContent, /^\d{1,2} [A-Z][a-z]+(?: \d{4})?$/);
  assert.match(cells(rows()[0])[2].textContent, /^(Just now|Yesterday|\d+ (min|hours?) ago)$/);
  assert.ok(preferences().querySelector('.button__indicator'), 'a saved choice shows the dot');
  assert.equal(preferences().getAttribute('aria-label'), 'View options, changed from default');
  assert.equal(ticked('Created'), true);
  assert.deepEqual(JSON.parse(JSON.stringify((await savedView()).properties)), { visibility: { created: true, opened: true } });
  // The Name column cannot be hidden: choosing it changes nothing.
  propertyEntry('Name').click();
  // Hiding Cover image removes its column and its thumbnails; hiding Description removes the line under the titles.
  propertyEntry('Cover image').click();
  await ui.wait(() => !headers().includes('Cover image'));
  assert.equal(pane('Fruit').querySelector('.table-thumbnail'), null);
  propertyEntry('Description').click();
  await ui.wait(async () => (await savedView()).properties.visibility.description === false);
  assert.deepEqual(JSON.parse(JSON.stringify((await savedView()).properties)), { visibility: { created: true, opened: true, cover: false, description: false } });
  assert.equal(headers()[0], 'Name');

  // Reordering: Alt+ArrowDown on Last edited moves it after Last opened, the table columns follow
  // and the order is saved with the property choices; moving it back to its default place stores nothing.
  const moveDown = label => key(propertyEntry(label), 'ArrowDown', { altKey: true });
  const moveUp = label => key(propertyEntry(label), 'ArrowUp', { altKey: true });
  moveDown('Last edited');
  await ui.wait(() => headers().join() === 'Name,Created,Last opened,Last edited');
  assert.deepEqual(propertyOrder(), ['Name', 'Description', 'Created', 'Last opened', 'Last edited', 'Cover image']);
  await ui.wait(async () => JSON.stringify((await savedView()).properties.order) === JSON.stringify(['name', 'description', 'created', 'opened', 'updated', 'cover']));
  assert.equal(doc.activeElement, propertyEntry('Last edited'), 'a keyboard move keeps focus on the row');
  moveUp('Last edited');
  await ui.wait(() => headers().join() === 'Name,Created,Last edited,Last opened');
  await ui.wait(async () => !(await savedView()).properties.order);
  // Name moves like the rest: below Description (which has no column) and Created, Created leads the columns.
  moveDown('Name');
  await ui.wait(() => propertyOrder()[1] === 'Name');
  moveDown('Name');
  await ui.wait(() => headers().join() === 'Created,Name,Last edited,Last opened');
  moveUp('Name');
  await ui.wait(() => propertyOrder()[1] === 'Name');
  moveUp('Name');
  await ui.wait(() => headers().join() === 'Name,Created,Last edited,Last opened');
  assert.ok(preferences().querySelector('.button__indicator'), 'a saved choice keeps the dot');
  // Sort and properties are one saved view; Reset view clears both in one write and restores the default columns.
  key(doc.querySelector('.menu'), 'Escape');
  await ui.wait(() => item('Reset view'));
  assert.equal(item('Reset view').getAttribute('aria-disabled'), null);
  item('Reset view').click();
  await ui.wait(() => headers().join() === 'Name,Last edited,Cover image');
  const reset = await savedView();
  assert.equal(reset.properties, undefined);
  assert.ok(!preferences().querySelector('.button__indicator'), 'Reset view removes the dot');
  assert.deepEqual(JSON.parse(JSON.stringify(reset.sort)), { key: 'updated', descending: true });
  assert.deepEqual(titles(), ['Cherry', 'Banana']);
  assert.equal(pane('Fruit').querySelector('[role="columnheader"][aria-sort]'), null, 'Reset view returns to the default order with no arrow');
  await ui.wait(() => !doc.querySelector('.menu'));

  // Layout: Table, Gallery and List are live; the choice is saved through Core, each layout keeps its
  // own properties, and the list opens a note like a table row.
  const listItems = () => [...pane('Fruit').querySelectorAll('ul.list > li .list__row')];
  const listTitles = () => listItems().map(row => row.querySelector('.list__title').textContent);
  preferences().click();
  await ui.wait(() => item('List'));
  assert.deepEqual(['Table', 'Gallery', 'List'].map(label => item(label).getAttribute('aria-disabled')), [null, null, null]);
  item('List').click();
  await ui.wait(() => listItems().length === 2);
  assert.equal((await savedView()).layout, 'list');
  assert.ok(!pane('Fruit').querySelector('[role="table"]'), 'the table is replaced by the list');
  assert.deepEqual(listTitles(), ['Cherry', 'Banana']);
  contextMenu(listItems()[0]);
  await ui.wait(() => doc.querySelector('.menu'));
  assert.ok(menuLabels().includes('Edit') && !menuLabels().includes('Rename'), 'a list row has the item menu: ' + menuLabels().join());
  await closeMenu();
  boxOf('Cherry').click();
  await ui.wait(() => checkedNow().length === 1 && rowOf('Cherry').classList.contains('list__row--checked'));
  boxOf('Cherry').click();
  await ui.wait(() => checkedNow().length === 0);
  // The list starts with the same properties as every layout: Name, Description, Last edited and Cover image.
  assert.ok(pane('Fruit').querySelector('.list__values'), 'a list shows the default properties');
  assert.ok(pane('Fruit').querySelector('.list__text'), 'with the description');
  assert.ok(!preferences().querySelector('.button__indicator'), 'a chosen layout alone shows no dot');
  // Properties are shared by every layout: the panel is the table's, and a choice here would reach the table too.
  preferences().click();
  await ui.wait(() => item('Properties'));
  item('Properties').click();
  await ui.wait(() => propertyRow('Last opened'));
  assert.deepEqual(['Name', 'Description', 'Created', 'Last edited', 'Last opened', 'Cover image'].map(ticked), [true, true, false, true, false, true]);
  assert.deepEqual(['Name', 'Description'].map(label => propertyRow(label).hasAttribute('data-reorder-row')), [true, true]);
  assert.equal(doc.querySelector('.reorder-list[aria-label="Title options"]'), null);
  assert.deepEqual(propertyOrder(), ['Name', 'Description', 'Created', 'Last edited', 'Last opened', 'Cover image']);
  assert.ok(pane('Fruit').querySelector('.list__value .table-thumbnail img'), 'the cover is a thumbnail value');
  assert.equal(pane('Fruit').querySelector('.list__value .table-thumbnail img').getAttribute('src'), cover.src);
  // Description is an ordinary trailing text value in a list. Name is the divider: moved down one, the description (now above
  // it) is a leading value; moved back, it trails again. Nothing is stored once the order is the default again.
  assert.equal(pane('Fruit').querySelector('.list__values--leading'), null);
  key(propertyEntry('Name'), 'ArrowDown', { altKey: true });
  await ui.wait(() => pane('Fruit').querySelector('.list__values--leading .list__text'));
  assert.equal(pane('Fruit').querySelector('.list__body > .list__values--leading + .list__leading') !== null, true, 'the leading values come before the note icon and title');
  assert.equal(pane('Fruit').querySelector('.list__values:not(.list__values--leading) .list__text'), null);
  await ui.wait(async () => JSON.stringify((await savedView()).properties.order) === JSON.stringify(['description', 'name', 'created', 'updated', 'opened', 'cover']));
  key(propertyEntry('Name'), 'ArrowUp', { altKey: true });
  await ui.wait(() => pane('Fruit').querySelector('.list__values:not(.list__values--leading) .list__text'));
  await ui.wait(async () => (await savedView()).properties === undefined);
  // Hiding Description removes its text; showing it brings it back and stores nothing.
  propertyEntry('Description').click();
  await ui.wait(() => !pane('Fruit').querySelector('.list__text'));
  assert.deepEqual(JSON.parse(JSON.stringify((await savedView()).properties)), { visibility: { description: false } });
  propertyEntry('Description').click();
  await ui.wait(() => pane('Fruit').querySelector('.list__text'));
  await ui.wait(async () => (await savedView()).properties === undefined);
  key(doc.querySelector('.menu'), 'Escape');
  await ui.wait(() => item('Reset view'));
  preferences().click();
  await ui.wait(() => !doc.querySelector('.menu'));
  // A list row opens its note.
  listItems().find(row => row.textContent.includes('Banana')).click();
  await ui.wait(() => !pane('Fruit') && doc.querySelector('.ProseMirror h1[data-title]')?.textContent === 'Banana');
  folderRow('Fruit').click();
  await ui.wait(() => pane('Fruit') && listItems().length === 2);
  // Back to Table: the default layout is stored as no choice.
  preferences().click();
  await ui.wait(() => item('Table'));
  item('Table').click();
  await ui.wait(() => rows().length === 2);
  assert.equal((await savedView()).layout, undefined);
  assert.deepEqual(headers(), ['Name', 'Last edited', 'Cover image']);
  // Gallery: a grid of cards. It starts with the same properties as every layout; each card draws its own lines, and a card
  // opens its note like a row.
  const cardEls = () => [...pane('Fruit').querySelectorAll('ul.card-grid[aria-label^="Notes in"] > li > .card')];
  const cardTitles = () => cardEls().map(card => card.querySelector('.card__title').textContent);
  preferences().click();
  await ui.wait(() => item('Gallery'));
  item('Gallery').click();
  await ui.wait(() => cardEls().length === 2);
  assert.equal((await savedView()).layout, 'gallery');
  assert.ok(!pane('Fruit').querySelector('[role="table"], ul.list'), 'the table and the list are replaced by the grid');
  assert.deepEqual(cardTitles(), ['Cherry', 'Banana']);
  contextMenu(cardEls()[0]);
  await ui.wait(() => doc.querySelector('.menu'));
  assert.ok(menuLabels().includes('Edit') && !menuLabels().includes('Rename'), 'a note card has the item menu: ' + menuLabels().join());
  await closeMenu();
  boxOf('Cherry').click();
  await ui.wait(() => checkedNow().length === 1 && rowOf('Cherry').classList.contains('card--checked'));
  boxOf('Cherry').click();
  await ui.wait(() => checkedNow().length === 0);
  assert.deepEqual(cardEls().map(card => [...card.querySelectorAll('.card__metadata-item')].map(line => line.textContent.split(' ')[0] + ' ' + line.textContent.split(' ')[1])), [['Last edited'], ['Last edited']], 'one date line by default: Last edited');
  assert.ok(cardEls().some(card => card.querySelector('.card__description')?.textContent === 'Ripe and yellow'), 'the description is on by default');
  assert.equal(cardEls()[0].querySelector('.note-cover-banner img').getAttribute('src'), cover.src, 'Cherry has a cover banner');
  assert.ok(cardEls()[1].querySelector('.note-cover-banner') === null, 'Banana has none');
  // The preview area shows the note's own body, drawn by the editor's read-only view (not editable); the document title is the
  // card's own title, so it is not repeated in the preview's text.
  await ui.wait(() => cardEls().every(card => card.querySelector('.note-preview[data-preview-state="ready"] .note-preview__canvas .ProseMirror p')?.textContent === 'Body'));
  assert.ok(cardEls().every(card => card.querySelector('.note-preview__canvas .ProseMirror').getAttribute('contenteditable') === 'false'), 'a preview cannot be edited');
  // The skeleton may stay for the 200ms crossfade (laid over the body, fading out), then it is gone.
  await ui.wait(() => cardEls().every(card => card.querySelector('.note-preview__skeleton') === null));
  // Properties in the gallery are the same panel: every property can be placed (Name has no eye: it cannot be hidden), and the
  // cover banner is drawn as the banner wherever it is in the order.
  preferences().click();
  await ui.wait(() => item('Properties'));
  item('Properties').click();
  await ui.wait(() => propertyRow('Cover image'));
  assert.deepEqual(propertyOrder(), ['Name', 'Description', 'Created', 'Last edited', 'Last opened', 'Cover image']);
  assert.deepEqual(['Name', 'Description', 'Created', 'Last edited', 'Last opened', 'Cover image'].map(ticked), [true, true, false, true, false, true]);
  assert.ok(propertyRow('Name').querySelector('.reorder-list__state svg') === null, 'Name cannot be hidden, so it has no eye');
  assert.ok(propertyRow('Last edited').querySelector('.reorder-list__state svg') !== null);
  assert.equal(doc.querySelectorAll('.reorder-list [data-movable]').length, 6, 'a grip on every property');
  // Moving Last edited above Name puts the date line above the title on every card, and it is saved for every layout.
  for (const before of ['Created', 'Description', 'Name']) { moveUp('Last edited'); await ui.wait(() => propertyOrder().indexOf('Last edited') < propertyOrder().indexOf(before)); }
  await ui.wait(() => propertyOrder()[0] === 'Last edited');
  await ui.wait(() => cardEls().every(card => card.querySelector('.card__header').firstElementChild.classList.contains('card__metadata')));
  assert.deepEqual(JSON.parse(JSON.stringify((await savedView()).properties.order)), ['updated', 'name', 'description', 'created', 'opened', 'cover']);
  for (const after of ['Name', 'Description', 'Created']) { moveDown('Last edited'); await ui.wait(() => propertyOrder().indexOf('Last edited') > propertyOrder().indexOf(after)); }
  await ui.wait(() => propertyOrder()[0] === 'Name');
  await ui.wait(() => cardEls().every(card => card.querySelector('.card__header').firstElementChild.classList.contains('card__heading')));
  await ui.wait(async () => (await savedView()).properties === undefined);
  propertyEntry('Description').click();
  await ui.wait(() => cardEls().every(card => !card.querySelector('.card__description')));
  propertyEntry('Created').click();
  await ui.wait(() => cardEls()[0].querySelectorAll('.card__metadata-item').length === 2); // Created, then Last edited
  assert.ok(cardEls()[0].querySelector('.card__metadata-item').textContent.startsWith('Created '));
  assert.deepEqual(JSON.parse(JSON.stringify((await savedView()).properties)), { visibility: { description: false, created: true } });
  propertyEntry('Description').click();
  await ui.wait(() => ticked('Description') && cardEls().some(card => card.querySelector('.card__description')));
  propertyEntry('Created').click();
  await ui.wait(() => !ticked('Created') && cardEls().every(card => card.querySelectorAll('.card__metadata-item').length === 1));
  await ui.wait(async () => (await savedView()).properties === undefined);
  key(doc.querySelector('.menu'), 'Escape');
  await ui.wait(() => item('Reset view'));
  preferences().click();
  await ui.wait(() => !doc.querySelector('.menu'));
  cardEls().find(card => card.textContent.includes('Banana')).click();
  await ui.wait(() => !pane('Fruit') && doc.querySelector('.ProseMirror h1[data-title]')?.textContent === 'Banana');
  folderRow('Fruit').click();
  await ui.wait(() => pane('Fruit') && cardEls().length === 2);
  // Reset view clears the sort and the properties, not the layout: the layout is where the user is looking. A choice made in the
  // list (hiding the cover) lights the dot for every layout, and Reset view clears it.
  preferences().click();
  await ui.wait(() => item('List'));
  item('List').click();
  await ui.wait(() => listItems().length === 2);
  assert.ok(!preferences().querySelector('.button__indicator'), 'a layout alone leaves no dot');
  preferences().click();
  await ui.wait(() => item('Properties'));
  item('Properties').click();
  await ui.wait(() => propertyRow('Cover image'));
  propertyEntry('Cover image').click();
  await ui.wait(() => !pane('Fruit').querySelector('.list__value .table-thumbnail img'));
  key(doc.querySelector('.menu'), 'Escape');
  await ui.wait(() => item('Reset view'));
  key(doc.querySelector('.menu'), 'Escape');
  await ui.wait(() => !doc.querySelector('.menu'));
  assert.ok(preferences().querySelector('.button__indicator'), 'a property choice turns the dot on');
  preferences().click();
  await ui.wait(() => item('Reset view'));
  assert.equal(item('Reset view').getAttribute('aria-disabled'), null);
  item('Reset view').click();
  await ui.wait(async () => (await savedView()).properties === undefined);
  const clean = await savedView();
  assert.equal(clean.layout, 'list', 'Reset view keeps the chosen layout');
  assert.equal(listItems().length, 2, 'and the list stays on screen');
  await ui.wait(() => !preferences().querySelector('.button__indicator')); // the layout alone leaves no dot
  await ui.wait(() => !doc.querySelector('.menu'));
  preferences().click();
  await ui.wait(() => item('Reset view'));
  assert.equal(item('Reset view').getAttribute('aria-disabled'), 'true', 'a chosen layout alone leaves Reset view unavailable');
  key(doc.querySelector('.menu'), 'Escape');
  await ui.wait(() => !doc.querySelector('.menu'));
  preferences().click();
  await ui.wait(() => item('Table'));
  item('Table').click();
  await ui.wait(() => rows().length === 2);
  await ui.wait(async () => (await savedView()).layout === undefined);
  await ui.wait(() => !doc.querySelector('.menu'));

  // A row opens its note in the pane, like a sidebar click.
  rows().find(row => row.textContent.includes('Banana')).click();
  await ui.wait(() => !pane('Fruit') && doc.querySelector('.ProseMirror h1[data-title]')?.textContent === 'Banana');

  // A folder with no notes says so instead of drawing an empty table.
  folderRow('Empty').click();
  await ui.wait(() => pane('Empty'));
  assert.match(pane('Empty').textContent, /Create notes or folders to organize your notes/);
  assert.equal(pane('Empty').querySelector('.collection-empty-state')?.getAttribute('role'), 'status');
  assert.ok([...pane('Empty').querySelectorAll('.collection-empty-state button')].some(button => button.textContent === 'New note'), 'the empty state offers New note');
  assert.equal(pane('Empty').querySelector('[role="table"]'), null);
});

for (const withTemplates of [true, false]) test(`bundled From template: ${withTemplates ? 'makes a note from a template in the folder' : 'says there are no templates'}`, async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'from-template-' + withTemplates);
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('From template'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const fruit = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  const meetings = await accepted({ method: 'folder.create', area: 'templates', parentFolderId: null, name: 'Meetings', operationId: 'meetings' });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  if (withTemplates) await accepted({ method: 'page.create', pageId: 't1', operationId: 'create-t1', kind: 'note', role: 'template',
    parentFolderId: meetings.folderId, content: pageContent('Agenda', 'Template body'), properties: {} });
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'from-template', initialPageId: 'a', windowId: 'from-template-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc;
  const pane = name => doc.querySelector(`section[aria-label="Folder pane: ${name}"]`);
  const menuItem = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  await ui.wait(() => doc.querySelector('.ProseMirror') && [...doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Fruit'));
  [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit').click();
  await ui.wait(() => pane('Fruit'));
  pane('Fruit').querySelector('button[aria-label="Add options"]').click();
  await ui.wait(() => menuItem('From template'));
  assert.notEqual(menuItem('From template').getAttribute('aria-disabled'), 'true', 'From template is available on a Notes folder');
  menuItem('From template').click();
  const dialog = () => doc.querySelector('[role="dialog"][aria-label="Templates"], [role="dialog"]');
  await ui.wait(dialog);
  if (!withTemplates) {
    await ui.wait(() => dialog().textContent.includes('No templates yet. Type a name to create one.'));
    // Typing a name offers Create, as the folder picker does: it makes a template in Templates and opens it, and no note.
    const typed = dialog().querySelector('input');
    Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(typed, 'Standup');
    typed.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
    await ui.wait(() => doc.querySelector('.picker-list__create-row'));
    doc.querySelector('.picker-list__create-row').click();
    const templates = async () => (await accepted({ method: 'page.metadata.list' })).metadata.filter(item => item.role === 'template');
    for (let attempt = 0; attempt < 100 && !(await templates()).length; attempt++) await new Promise(resolve => setTimeout(resolve, 30));
    const [made] = await templates();
    assert.ok(made, 'a template was made');
    assert.equal(made.parentFolderId, null);
    assert.equal((await accepted({ method: 'page.metadata.list' })).metadata.filter(item => item.role === 'note').length, 1, 'no note was made');
    await ui.wait(() => doc.querySelector('.ProseMirror') && doc.body.textContent.includes('Standup'), 5000);
    // A template note says so in the top bar.
    await ui.wait(() => doc.querySelector('.page-topbar__trailing')?.textContent.includes('Editing template'), 5000);
    // A template's menu has New note from template where an ordinary note has Save as template.
    doc.querySelector('.page-topbar__trailing button[aria-label="More actions"]').click();
    await ui.wait(() => menuItem('New note from template'));
    assert.equal(menuItem('Save as template'), undefined, 'a template is not saved as a template');
    menuItem('New note from template').click();
    const notesNow = async () => (await accepted({ method: 'page.metadata.list' })).metadata.filter(item => item.role === 'note' && item.pageId !== 'a');
    for (let attempt = 0; attempt < 100 && !(await notesNow()).length; attempt++) await new Promise(resolve => setTimeout(resolve, 30));
    const [fromMenu] = await notesNow();
    assert.ok(fromMenu, 'an ordinary note was made from the template');
    assert.equal(fromMenu.parentFolderId, null);
    return;
  }
  // The tree opens at its folders; searching lists the templates with their folders.
  await ui.wait(() => dialog().textContent.includes('Meetings'));
  const search = dialog().querySelector('input');
  Object.getOwnPropertyDescriptor(ui.dom.window.HTMLInputElement.prototype, 'value').set.call(search, 'Agenda');
  search.dispatchEvent(new ui.dom.window.Event('input', { bubbles: true }));
  await ui.wait(() => dialog().textContent.includes('Agenda'));
  const row = [...dialog().querySelectorAll('.picker-list *')].filter(node => node.textContent.includes('Agenda') && node.tagName !== 'INPUT').at(-1);
  assert.ok(row, 'the template is listed');
  row.click();
  const made = async () => (await accepted({ method: 'page.metadata.list' })).metadata.filter(item => item.pageId !== 'a' && item.role === 'note');
  for (let attempt = 0; attempt < 100 && !(await made()).length; attempt++) await new Promise(resolve => setTimeout(resolve, 30));
  const [note] = await made();
  assert.ok(note, 'an ordinary note was made');
  await ui.wait(() => doc.querySelector('.ProseMirror')?.textContent.includes('Template body'), 5000);
  assert.ok(!doc.querySelector('.page-topbar__trailing').textContent.includes('Editing template'), 'a note made from a template is an ordinary note');
  assert.equal(note.parentFolderId, fruit.folderId);
  assert.equal((await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === 't1').role, 'template', 'the template is untouched');
});

test('bundled default template: a folder\'s plus makes its notes from the template chosen in the picker', async t => {
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'default-template');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Default template'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const fruit = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  await accepted({ method: 'folder.update', folderId: fruit.folderId, operationId: 'fav-fruit', expectedRevision: fruit.revision, patch: { favorite: true } });
  const berries = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: fruit.folderId, name: 'Berries', operationId: 'berries' });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  await accepted({ method: 'page.create', pageId: 't1', operationId: 'create-t1', kind: 'note', role: 'template', content: pageContent('Agenda', 'Template body'), properties: {} });
  await accepted({ method: 'page.create', pageId: 't2', operationId: 'create-t2', kind: 'note', role: 'template', content: pageContent('Alternate', 'Alternate body'), properties: {} });
  await accepted({ method: 'folder.update', folderId: berries.folderId, operationId: 'default-berries', expectedRevision: berries.revision, patch: { defaultTemplateId: 't1' } });
  await accepted({ method: 'page.metadata.update', pageId: 't1', operationId: 'icon-t1', expectedRevision: 1, patch: { icon: { type: 'emoji', emoji: '🍊' } } });
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'default-template', initialPageId: 'a', windowId: 'default-template-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc, win = ui.dom.window;
  const pane = name => doc.querySelector(`section[aria-label="Folder pane: ${name}"]`);
  const menuItem = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim().includes(label));
  const dialog = () => doc.querySelector('[role="dialog"]');
  const folderNow = async () => (await accepted({ method: 'folder.list', area: 'notes' })).folders.find(folder => folder.folderId === fruit.folderId);
  const settled = async (check, what) => { for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 30)); } assert.fail(what); };
  await ui.wait(() => doc.querySelector('.ProseMirror') && [...doc.querySelectorAll('.folder__title')].some(node => node.textContent === 'Fruit'));
  [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit').click();
  await ui.wait(() => pane('Fruit'));
  const caret = () => pane('Fruit').querySelector('button[aria-label="Add options"]');
  caret().click();
  await ui.wait(() => menuItem('Select template'));
  assert.equal(menuItem('Edit template'), undefined, 'no default yet: no Edit or Remove');
  const labels = () => [...doc.querySelectorAll('.menu [role="menuitem"]')].map(node => node.textContent.trim());
  assert.deepEqual(labels().slice(0, 3), ['Empty note', 'New folder', 'From template']);
  assert.equal(menuItem('Empty note').getAttribute('aria-disabled'), null);
  menuItem('Select template').click();
  await ui.wait(dialog);
  const search = () => dialog().querySelector('input');
  const type = text => { Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(search(), text); search().dispatchEvent(new win.Event('input', { bubbles: true })); };
  await ui.wait(() => dialog().textContent.includes('Agenda'));
  const pick = () => [...dialog().querySelectorAll('.picker-list *')].filter(node => node.textContent.includes('Agenda') && node.tagName !== 'INPUT').at(-1);
  // Nothing is highlighted on open; searching highlights the first result, and only that one row.
  assert.equal(dialog().querySelectorAll('.entry-force-hover').length, 0, 'no row is highlighted on open');
  type('Agenda');
  await ui.wait(() => dialog().querySelectorAll('.entry-force-hover').length === 1);
  type('');
  await ui.wait(() => dialog().querySelectorAll('.entry-force-hover').length === 0);
  // The picker anchors under the caret (end aligned); Escape and Dismiss step back to the Create menu, as every menu picker does.
  doc.querySelector('[role="dialog"]').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !dialog() && menuItem('Select template'));
  menuItem('Select template').click();
  await ui.wait(() => dialog());
  dialog().querySelector('button[aria-label="Dismiss"]').click();
  await ui.wait(() => !dialog() && menuItem('Select template'));
  menuItem('Select template').click();
  await ui.wait(() => dialog() && dialog().textContent.includes('Agenda'));
  pick().click();
  await settled(async () => (await folderNow()).defaultTemplateId === 't1', 'the default template was saved on the folder');
  // The menu now shows the default with a Default pill, plus Edit template and Remove.
  await ui.wait(() => !dialog());
  caret().click();
  await ui.wait(() => menuItem('Agenda'));
  assert.ok(!menuItem('Agenda').textContent.includes('Change'));
  assert.ok(menuItem('Agenda').textContent.includes('🍊'), 'the row shows the template\'s own page icon, not the generic template icon');
  assert.ok(menuItem('Edit template') && menuItem('Remove'));
  doc.querySelector('.menu').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !doc.querySelector('.menu'));
  // The plus now makes a note from it, in the folder.
  pane('Fruit').querySelector('button[aria-label="New note"]').click();
  await settled(async () => (await accepted({ method: 'page.metadata.list' })).metadata.some(item => item.role === 'note' && item.parentFolderId === fruit.folderId), 'a note was made in the folder');
  await ui.wait(() => doc.querySelector('.ProseMirror')?.textContent.includes('Template body'), 5000);
  // The sidebar plus uses the same ordinary creation path and Core default.
  const folderRow = doc.querySelector('[data-drag-id="' + fruit.folderId + '"]');
  folderRow.querySelector('button[aria-label="New note"]').click();
  await settled(async () => (await accepted({ method: 'page.metadata.list' })).metadata.filter(item => item.role === 'note' && item.parentFolderId === fruit.folderId).length === 2, 'sidebar plus made a second note');
  await ui.wait(() => doc.querySelector('.ProseMirror')?.textContent.includes('Template body'));
  for (const item of (await accepted({ method: 'page.metadata.list' })).metadata.filter(item => item.parentFolderId === fruit.folderId))
    assert.equal((await accepted({ method: 'page.read', pageId: item.pageId })).title, 'Agenda');
  // Explicit blank bypasses the current default without clearing it.
  [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit').click();
  await ui.wait(() => pane('Fruit'));
  caret().click();
  await ui.wait(() => menuItem('Empty note'));
  menuItem('Empty note').click();
  await settled(async () => (await accepted({ method: 'page.metadata.list' })).metadata.filter(item => item.role === 'note' && item.parentFolderId === fruit.folderId).length === 3, 'blank note was created');
  await ui.wait(() => doc.querySelector('.ProseMirror') && !doc.querySelector('.ProseMirror').textContent.includes('Template body'));
  assert.equal((await folderNow()).defaultTemplateId, 't1');
  // The same two explicit actions work from folder rows, Favorites and subfolder cards.
  const tree = () => doc.querySelector('[data-drag-id="' + fruit.folderId + '"]');
  const favorite = () => [...doc.querySelectorAll('.section-header__title')].find(node => node.textContent === 'Favorites')?.closest('.section')?.querySelector('.folder__title')?.closest('.entry');
  const card = () => pane('Fruit')?.querySelector('ul.card-grid[aria-label^="Subfolders in"] .card');
  const openFruit = async () => { tree().click(); await ui.wait(() => pane('Fruit') && card()); };
  const openMenu = async (getNode, context) => {
    await openFruit(); await ui.wait(getNode);
    if (context) getNode().dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 25, clientY: 25 }));
    else getNode().querySelector('button[aria-label="More actions"]').click();
    await ui.wait(() => menuItem('Empty note'));
    assert.deepEqual(labels().slice(0, 3), ['Empty note', 'New subfolder', 'From template']);
    assert.equal(menuItem('Empty note').getAttribute('aria-disabled'), null);
    assert.equal(menuItem('From template').getAttribute('aria-disabled'), null);
  };
  const saved = async () => (await accepted({ method: 'page.metadata.list' })).metadata;
  const verifyCreation = async (parentFolderId, action, expectedTitle, body) => {
    const before = new Set((await saved()).map(item => item.pageId));
    await action();
    let created;
    await settled(async () => Boolean(created = (await saved()).find(item => !before.has(item.pageId) && item.role === 'note' && item.parentFolderId === parentFolderId)), 'the selected destination received a note');
    const read = await accepted({ method: 'page.read', pageId: created.pageId });
    assert.equal(read.title, expectedTitle);
    await ui.wait(() => ui.active()?.closest('.editor-pane')?.getAttribute('data-page') === created.pageId && (body ? ui.active().textContent.includes(body) : !ui.active().textContent.includes('Template body')));
  };
  for (const [getNode, context, destination] of [[tree, false, fruit.folderId], [favorite, false, fruit.folderId], [card, true, berries.folderId]]) {
    await openMenu(getNode, context);
    await verifyCreation(destination, async () => menuItem('Empty note').click(), '');
    await openMenu(getNode, context);
    await verifyCreation(destination, async () => {
      menuItem('From template').click();
      await ui.wait(() => dialog()?.textContent.includes('Alternate'));
      // The existing template picker is reused; its template leaf is chosen explicitly.
      const choice = [...dialog().querySelectorAll('.picker-list *')].filter(node => node.textContent.trim() === 'Alternate' && node.tagName !== 'INPUT').at(-1);
      assert.ok(choice); choice.click();
    }, 'Alternate', 'Alternate body');
  }
  assert.equal((await folderNow()).defaultTemplateId, 't1');
  assert.equal((await accepted({ method: 'folder.list', area: 'notes' })).folders.find(folder => folder.folderId === berries.folderId).defaultTemplateId, 't1');
  // Remove clears it.
  [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Fruit').click();
  await ui.wait(() => pane('Fruit'));
  caret().click();
  await ui.wait(() => menuItem('Remove'));
  menuItem('Remove').click();
  await settled(async () => (await folderNow()).defaultTemplateId === undefined, 'the default was cleared');
  await openFruit();
  caret().click();
  await ui.wait(() => menuItem('Empty note'));
  assert.deepEqual(labels().slice(0, 3), ['Empty note', 'New folder', 'From template']);
  await verifyCreation(fruit.folderId, async () => menuItem('Empty note').click(), '');
  await openFruit();
  await verifyCreation(fruit.folderId, async () => pane('Fruit').querySelector('button[aria-label="New note"]').click(), '');
  assert.equal((await folderNow()).defaultTemplateId, undefined);
});

test('bundled Templates page: the top level and its folders are collection pages; items move within Templates and never into the sidebar tree', async t => {
  // Real emitted application, SQLite and Core; only the host transport is injected.
  const { ProfileSpaces, isProfileCommand } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const directory = join(realpathSync(base), 'templates-page');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Templates page'), { spaceId } = space;
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const principal = { spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const layout = new WindowStateStore(directory);
  const route = input => isProfileCommand(input) ? core.execute(input, principal) : service.execute(input, principal);
  const accepted = async input => {
    const reply = JSON.parse(JSON.stringify(await route({ apiVersion: 1, spaceId, ...input })));
    assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value;
  };
  const fruit = await accepted({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'fruit' });
  const meetings = await accepted({ method: 'folder.create', area: 'templates', parentFolderId: null, name: 'Meetings', operationId: 'meetings' });
  await accepted({ method: 'page.create', pageId: 'a', operationId: 'create-a', kind: 'note', content: pageContent('Apricot', 'Body'), properties: {} });
  for (const [pageId, title] of [['t1', 'Agenda'], ['t2', 'Retro']])
    await accepted({ method: 'page.create', pageId, operationId: 'create-' + pageId, kind: 'note', role: 'template', content: pageContent(title, 'Body'), properties: {} });
  const info = async id => (await accepted({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === id);
  const settled = async (check, what) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await check()) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.fail(what);
  };
  const request = async (address, options) => {
    const path = new URL(address).pathname, input = JSON.parse(options.body);
    if (path === '/window-events') return new Response(JSON.stringify({ type: 'connected' }) + '\n');
    if (path === '/workspace') return Response.json({ ok: true, value: space });
    if (path === '/view-state') { const { spaceId: target, ...record } = input; return Response.json({ ok: true, value: layout.execute(record, target) }); }
    assert.equal(path, '/api'); return Response.json(await route(input));
  };
  const ui = renderBundledBrowser({ url: 'http://127.0.0.1:12345', spaceId: null, initialSpaceId: spaceId, token: 'test-ui',
    bootNonce: 'templates-page', initialPageId: 'a', windowId: 'templates-page-ui' }, { request });
  t.after(() => { ui.dom.window.close(); profile.close(); });
  const doc = ui.doc, win = ui.dom.window;
  const pane = name => doc.querySelector(`section[aria-label="Folder pane: ${name}"]`);
  const rows = name => [...pane(name).querySelectorAll('[role="table"] [role="rowgroup"] [role="row"]')];
  const titles = name => rows(name).map(row => row.querySelector('.table-name__title').textContent);
  const cards = name => [...pane(name).querySelectorAll('ul.card-grid[aria-label^="Subfolders in"] > li > .card')];
  const menuItem = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  const treeTitles = () => [...doc.querySelectorAll('.folder__title')].map(node => node.textContent);

  await ui.wait(() => doc.querySelector('.ProseMirror') && treeTitles().includes('Fruit'));
  // Template folders and template notes are not in the Notes tree.
  assert.ok(!treeTitles().includes('Meetings') && !treeTitles().includes('Agenda') && !treeTitles().includes('Retro'), treeTitles().join());

  // The Templates shortcut carries a count of template notes (the two templates, not the Meetings folder), shown on hover like the Inbox's.
  const templatesEntry = [...doc.querySelectorAll('.entry')].find(node => node.textContent.trim().startsWith('Templates'));
  assert.equal(templatesEntry.querySelector('.count-badge')?.textContent, '2', 'the badge counts template notes, not folders');
  assert.ok(templatesEntry.querySelector('.count-badge').className.includes('count-badge--on-sidebar-hover'));
  // A favorite template and a favorite template folder show in the sidebar Favorites (still not in the Notes tree).
  const t1 = await info('t1');
  await accepted({ method: 'page.metadata.update', pageId: 't1', operationId: 'fav-t1', expectedRevision: t1.revision, patch: { favorite: true } });
  await accepted({ method: 'folder.update', folderId: meetings.folderId, operationId: 'fav-meetings', expectedRevision: meetings.revision, patch: { favorite: true } });
  const favoriteTitles = () => /Favorites(.*?)(?:Recents|Folders)/s.exec(doc.body.textContent)?.[1] ?? '';
  await ui.wait(() => favoriteTitles().includes('Agenda') && favoriteTitles().includes('Meetings'), 8000);
  assert.ok(!favoriteTitles().includes('Retro'), 'an unfavorited template is not listed');
  // The favorite template folder's sidebar menu runs the same actions as its Templates page: none is left unavailable.
  const favoriteRow = [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Meetings').closest('.entry');
  favoriteRow.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
  await ui.wait(() => menuItem('New subfolder'));
  for (const label of ['Empty template', 'New subfolder', 'From template', 'Move to…', 'Sort by', 'Duplicate'])
    assert.notEqual(menuItem(label)?.getAttribute('aria-disabled'), 'true', label + ' is available on a template folder in the sidebar');
  doc.querySelector('.menu').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !doc.querySelector('.menu'));
  // The Templates shortcut opens the page for the top level: its subfolders as cards, its template notes as rows.
  [...doc.querySelectorAll('.entry')].find(node => node.textContent.trim().startsWith('Templates')).click();
  await ui.wait(() => pane('Templates') && rows('Templates').length === 2);
  assert.equal(pane('Templates').getAttribute('data-view'), 'templates');
  assert.deepEqual(titles('Templates').sort(), ['Agenda', 'Retro']);
  assert.deepEqual(cards('Templates').map(card => card.querySelector('.card__title').textContent), ['Meetings']);
  assert.ok(!titles('Templates').includes('Apricot'), 'a regular note is not a template');
  const slot = pane('Templates').querySelector('.page-title-section__actions');
  assert.ok(slot.querySelector('button[aria-label="New template"]'), 'the Create button makes a template');
  // Template creation has three actions, always without a default template group.
  slot.querySelector('button[aria-label="Add options"]').click();
  await ui.wait(() => menuItem('New folder'));
  assert.deepEqual([...doc.querySelectorAll('.menu [role="menuitem"]')].map(node => node.textContent.trim()), ['Empty template', 'New folder', 'From template']);
  assert.equal(menuItem('From template').getAttribute('aria-disabled'), null);
  assert.equal(menuItem('Empty template').getAttribute('aria-disabled'), null);
  assert.equal(menuItem('Select template'), undefined, 'a Templates page has no default template');
  assert.ok(![...doc.querySelectorAll('.menu__group-title')].some(node => node.textContent === 'Default template'));
  doc.querySelector('.menu').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !doc.querySelector('.menu'));

  // Layout, Properties and Sort by are the folder page's: the choice is saved for Templates, apart from Notes.
  slot.querySelector('[role="group"][aria-label="Preferences"] button').click();
  await ui.wait(() => menuItem('Gallery'));
  assert.deepEqual(['Table', 'Gallery', 'List'].map(label => menuItem(label).getAttribute('aria-disabled')), [null, null, null]);
  menuItem('Gallery').click();
  await settled(async () => (await accepted({ method: 'collection.view.list', area: 'templates' })).views.some(view => view.parentFolderId === null && view.layout === 'gallery'), 'Gallery saved for Templates');
  assert.deepEqual((await accepted({ method: 'collection.view.list', area: 'notes' })).views.filter(view => view.layout), [], 'the Notes views are untouched');
  await ui.wait(() => pane('Templates').querySelector('.card-grid:not([aria-label^="Subfolders"])'));

  // A template card or row: Move to lists Templates only (its top level and folders), never the Notes folders.
  const contextMenu = node => node.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 }));
  const noteCards = () => [...pane('Templates').querySelectorAll('.card-grid:not([aria-label^="Subfolders"]) .card')];
  contextMenu(noteCards().find(card => card.querySelector('.card__title').textContent === 'Agenda'));
  await ui.wait(() => menuItem('Edit'));
  [...doc.querySelectorAll('.menu [role="menuitem"]')].find(node => node.textContent.startsWith('Move to')).click();
  await ui.wait(() => doc.querySelector('[role="dialog"]')?.textContent.includes('Meetings'));
  const dialog = doc.querySelector('[role="dialog"]').textContent;
  assert.ok(!dialog.includes('Fruit'), 'the picker offers no Notes folder: ' + dialog);
  doc.querySelector('[role="dialog"]').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !doc.querySelector('[role="dialog"]'));

  mockCollectionHitTest(doc);
  // Dragging a template: the Meetings card is a target, the sidebar tree is not.
  for (const name of ['setPointerCapture', 'releasePointerCapture']) win.Element.prototype[name] = () => {};
  win.Element.prototype.hasPointerCapture = () => false;
  const pointer = (target, type, x, y) => {
    const event = new win.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true });
    target.dispatchEvent(event);
  };
  const tree = doc.querySelector('[data-folder-drop-root]');
  [...tree.querySelectorAll('[data-drag-id]')].forEach((row, index) => { row.getBoundingClientRect = () => ({ left: 0, top: 500 + index * 30, right: 200, bottom: 530 + index * 30, width: 200, height: 30, x: 0, y: 500 + index * 30 }); });
  const agenda = () => noteCards().find(card => card.querySelector('.card__title').textContent === 'Agenda');
  pointer(agenda(), 'pointerdown', 10, 300);
  pointer(doc, 'pointermove', 100, 502);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(doc.querySelector('[data-drop-feedback]'), null, 'the sidebar tree is not a target for a template');
  pointer(doc, 'pointerup', 100, 502);
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal((await info('t1')).parentFolderId, null, 'nothing moved');
  const meetingsCard = cards('Templates')[0];
  meetingsCard.getBoundingClientRect = () => ({ left: 100, top: 100, right: 300, bottom: 164, width: 200, height: 64, x: 100, y: 100 });
  pointer(agenda(), 'pointerdown', 10, 300);
  pointer(doc, 'pointermove', 150, 130);
  await ui.wait(() => doc.querySelector('[data-drop-feedback="inside"]'));
  pointer(doc, 'pointerup', 150, 130);
  await settled(async () => (await info('t1')).parentFolderId === meetings.folderId, 'the template moved into Meetings');
  assert.equal((await info('t1')).role, 'template');

  // A Templates folder is a page of its own: its path starts at Templates and it shows what is in it.
  meetingsCard.click();
  await ui.wait(() => pane('Meetings'));
  // The breadcrumb shows the path inline, starting at the Templates page.
  const templatesCrumb = () => [...doc.querySelectorAll('button.page-breadcrumb')].find(node => node.textContent === 'Templates');
  await ui.wait(templatesCrumb);
  templatesCrumb().click();
  await ui.wait(() => pane('Templates') && !pane('Meetings'));
  cards('Templates')[0].click();
  await ui.wait(() => pane('Meetings') && pane('Meetings').textContent.includes('Agenda'));
  assert.ok(!pane('Meetings').textContent.includes('Retro'));
  assert.equal(treeTitles().filter(title => title === 'Meetings').length, 1, 'Meetings is only the Favorites row, not in the Folders tree: ' + treeTitles().join());

  // From inside a Templates folder the picker offers the Space's top level as "Move to <Space> templates", so it is clear that it
  // stays in Templates, and any Space's Templates folders; never a Notes folder.
  contextMenu(rows('Meetings')[0]);
  await ui.wait(() => menuItem('Edit'));
  [...doc.querySelectorAll('.menu [role="menuitem"]')].find(node => node.textContent.startsWith('Move to')).click();
  await ui.wait(() => doc.querySelector('[role="dialog"]')?.textContent.includes('Move to Templates page templates'));
  assert.ok(!doc.querySelector('[role="dialog"]').textContent.includes('Fruit'));
  doc.querySelector('[role="dialog"]').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await ui.wait(() => !doc.querySelector('[role="dialog"]'));

  // New folder on a Templates page makes a Templates folder: at the top level, and inside a Templates folder (a subfolder).
  const fill = (input, text) => {
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  const newFolder = async (name, paneName) => {
    pane(paneName).querySelector('button[aria-label="Add options"]').click();
    await ui.wait(() => menuItem('New folder'));
    menuItem('New folder').click();
    const dialog = () => doc.querySelector('[role="dialog"][aria-label="New folder"]');
    await ui.wait(dialog);
    fill(dialog().querySelector('input[aria-label="Folder name"]'), name);
    dialog().querySelector('button[type="submit"]').click();
    await ui.wait(() => !dialog());
  };
  const listed = async () => (await accepted({ method: 'folder.list', area: 'templates' })).folders;
  await newFolder('Standups', 'Meetings');
  await settled(async () => (await listed()).some(folder => folder.name === 'Standups'), 'the subfolder was created');
  const standups = (await listed()).find(folder => folder.name === 'Standups');
  assert.deepEqual([standups.area, standups.parentFolderId], ['templates', meetings.folderId]);
  await ui.wait(() => pane('Standups'), 5000);
  // From the top level: back to Templates through the breadcrumb path, then New folder.
  templatesCrumb().click();
  await ui.wait(() => pane('Templates'));
  await newFolder('Reviews', 'Templates');
  await settled(async () => (await listed()).some(folder => folder.name === 'Reviews'), 'the top level folder was created');
  assert.equal((await listed()).find(folder => folder.name === 'Reviews').parentFolderId, null);
  assert.deepEqual((await accepted({ method: 'folder.list', area: 'notes' })).folders.map(folder => folder.name), ['Fruit'], 'no Notes folder was made');
  assert.ok(!treeTitles().includes('Standups') && !treeTitles().includes('Reviews'), 'still not in the Notes tree');
  // Templates root and subfolder both create template-role pages, with explicit empty and from-template actions.
  const all = async () => (await accepted({ method: 'page.metadata.list' })).metadata;
  const openTemplates = async () => {
    [...doc.querySelectorAll('.entry')].find(node => node.textContent.trim().startsWith('Templates')).click();
    await ui.wait(() => pane('Templates'));
  };
  const openMeetings = async () => {
    await openTemplates();
    cards('Templates').find(card => card.querySelector('.card__title').textContent === 'Meetings').click();
    await ui.wait(() => pane('Meetings'));
  };
  const verifyNewTemplate = async (destination, action, title) => {
    const before = new Set((await all()).map(item => item.pageId));
    await action();
    let made;
    await settled(async () => Boolean(made = (await all()).find(item => !before.has(item.pageId) && item.role === 'template' && item.parentFolderId === destination)), 'new template in the selected Templates destination');
    const read = await accepted({ method: 'page.read', pageId: made.pageId });
    assert.equal(read.title, title);
    await ui.wait(() => ui.active()?.closest('.editor-pane')?.getAttribute('data-page') === made.pageId);
  };
  const chooseExisting = async () => {
    menuItem('From template').click();
    await ui.wait(() => doc.querySelector('[role="dialog"]')?.textContent.includes('Retro'));
    const leaf = [...doc.querySelectorAll('[role="dialog"] .picker-list *')].filter(node => node.textContent.trim() === 'Retro' && node.tagName !== 'INPUT').at(-1);
    assert.ok(leaf); leaf.click();
  };
  for (const [openPane, name, destination] of [[openTemplates, 'Templates', null], [openMeetings, 'Meetings', meetings.folderId]]) {
    const openCreate = async () => {
      await openPane();
      pane(name).querySelector('button[aria-label="Add options"]').click();
      await ui.wait(() => menuItem('Empty template'));
      assert.deepEqual([...doc.querySelectorAll('.menu [role="menuitem"]')].map(node => node.textContent.trim()), ['Empty template', 'New folder', 'From template']);
    };
    await openCreate();
    await verifyNewTemplate(destination, async () => menuItem('Empty template').click(), '');
    await openCreate();
    await verifyNewTemplate(destination, chooseExisting, 'Retro');
  }
  // A favorite template folder and the same subfolder card use the same area-aware actions, without a default group.
  for (const fromCard of [false, true]) {
    const openActions = async () => {
      await openTemplates();
      const target = fromCard ? cards('Templates').find(card => card.querySelector('.card__title').textContent === 'Meetings')
        : [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === 'Meetings').closest('.entry');
      if (fromCard) contextMenu(target);
      else target.querySelector('button[aria-label="More actions"]').click();
      await ui.wait(() => menuItem('Empty template'));
      assert.deepEqual([...doc.querySelectorAll('.menu [role="menuitem"]')].slice(0, 3).map(node => node.textContent.trim()), ['Empty template', 'New subfolder', 'From template']);
      assert.equal(menuItem('Select template'), undefined);
    };
    await openActions();
    await verifyNewTemplate(meetings.folderId, async () => menuItem('Empty template').click(), '');
    await openActions();
    await verifyNewTemplate(meetings.folderId, chooseExisting, 'Retro');
  }
  assert.ok((await listed()).every(folder => folder.defaultTemplateId === undefined));
  assert.equal((await all()).filter(item => item.role === 'note').length, 1, 'none of the Templates creation actions created a Notes note');

});


test('bundled selected-note task creation settles retained edits before guarded atomic append', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'selected-task-profile') });
  sessions.push(dir);
  const m = readSession(dir, resources), owner = JSON.parse((await run(dir)).out);
  const rpc = async input => {
    const result = await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }));
    return JSON.parse(result.out);
  };
  const space = (await rpc({ method: 'space.create', name: 'Task destination', operationId: 'task-space' })).value;
  const spaceId = space.spaceId;
  const created = (await rpc({ method: 'page.create', spaceId, pageId: 'brief', kind: 'note', operationId: 'task-brief',
    content: pageContent('Brief', 'Original body'), properties: {} })).value;
  const ui = renderBundledBrowser({ url: owner.url, spaceId: m.spaceId, initialSpaceId: spaceId,
    token: m.tokens.ui, windowId: 'task-destination-window', bootNonce: 'selected-task', initialPageId: 'brief' });
  t.after(() => ui.dom.window.close());
  await ui.wait(() => ui.active()?.querySelector('p')?.textContent === 'Original body' && ui.events.some(e => e.event === 'ready'));
  const retained = ui.active();
  await control(dir, { failSaves: true, failProtection: true });
  await ui.type('Retained local body');
  const command = { method: 'page.create', spaceId, pageId: 'selected-task', kind: 'task', operationId: 'selected-task',
    content: pageContent('Review', 'Task body'), properties: {},
    inNote: { noteId: 'brief', expectedHead: created.head, blockId: 'task-slot' } };
  const refused = await rpc(command);
  assert.equal(refused.ok, false); assert.equal(refused.error.code, 'SAVE_REQUIRED');
  assert.equal((await rpc({ method: 'page.read', spaceId, pageId: 'selected-task' })).error.code, 'NOT_FOUND');
  await ui.wait(() => retained.getAttribute('contenteditable') === 'true');
  assert.equal(retained.querySelector('p').textContent, 'Retained local body');
  await control(dir, { failSaves: false, failProtection: false });
  const stale = await rpc(command);
  assert.equal(stale.ok, false); assert.equal(stale.error.code, 'CONFLICT', 'settlement saved the dirty note, so the captured head is stale');
  const savedNote = (await rpc({ method: 'page.read', spaceId, pageId: 'brief' })).value;
  assert.equal(savedNote.content.value.content[1].content[0].text, 'Retained local body');
  const fresh = { ...command, inNote: { ...command.inNote, expectedHead: savedNote.head } };
  const accepted = await rpc(fresh); assert.equal(accepted.ok, true, JSON.stringify(accepted));
  assert.deepEqual(await rpc(fresh), accepted);
  await ui.wait(() => retained.querySelector('[data-task-id="selected-task"]') && retained.getAttribute('contenteditable') === 'true');
  assert.equal(ui.active(), retained); assert.equal(retained.querySelector('p').textContent, 'Retained local body');
  const task = (await rpc({ method: 'page.read', spaceId, pageId: 'selected-task' })).value;
  assert.equal(task.task.noteId, 'brief'); assert.equal(task.task.pageEnabled, true);
  assert.equal(task.content.value.content[1].content[0].text, 'Task body');
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.deepEqual(ui.errors, []);
});

test('bundled task moves settle both Spaces, retain an open Inbox page and release only transferred task views', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'task-move-profile') });
  sessions.push(dir);
  const m = readSession(dir, resources), owner = JSON.parse((await run(dir)).out);
  const rpc = async input => JSON.parse((await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }))).out);
  const command = async input => { const result = await rpc(input); assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
  const source = await command({ method: 'space.create', name: 'Move source', operationId: 'source' });
  const target = await command({ method: 'space.create', name: 'Move target', operationId: 'target' });
  const note = await command({ method: 'page.create', spaceId: source.spaceId, pageId: 'source-note', kind: 'note', operationId: 'note', content: pageContent('Source note', 'Original source'), properties: {} });
  const destination = await command({ method: 'page.create', spaceId: target.spaceId, pageId: 'target-note', kind: 'note', operationId: 'note', content: pageContent('Target note', 'Original target'), properties: {} });
  await command({ method: 'page.create', spaceId: source.spaceId, pageId: 'moving-task', kind: 'task', operationId: 'task', content: pageContent('Review', 'Original task'), properties: {},
    inNote: { noteId: note.pageId, expectedHead: note.head, blockId: 'slot' } });
  const config = { url: owner.url, spaceId: m.spaceId, token: m.tokens.ui, bootNonce: 'task-move' };
  const a = renderBundledBrowser({ ...config, initialSpaceId: source.spaceId, initialPageId: note.pageId, windowId: 'task-move-source' });
  const b = renderBundledBrowser({ ...config, initialSpaceId: target.spaceId, initialPageId: destination.pageId, windowId: 'task-move-target' });
  const taskView = renderBundledBrowser({ ...config, initialSpaceId: source.spaceId, initialPageId: 'moving-task', windowId: 'task-move-page' });
  t.after(async () => { await control(dir, { failSaves: false, failProtection: false }); a.dom.window.close(); b.dom.window.close(); taskView.dom.window.close(); });
  for (const view of [a, b, taskView]) await view.wait(() => view.active()?.querySelector('p') && view.events.some(e => e.event === 'ready'));
  const taskDOM = taskView.active(), sourceDOM = a.active(), targetDOM = b.active();
  const read = (pageId, spaceId = source.spaceId) => command({ method: 'page.read', spaceId, pageId });
  const task = await read('moving-task'), initialNote = await read(note.pageId);
  const inbox = { method: 'task.move', spaceId: source.spaceId, pageId: task.pageId, expectedHead: task.head, operationId: 'to-inbox',
    fromNote: { noteId: note.pageId, expectedHead: initialNote.head }, destinationSpaceId: source.spaceId, inNote: null };
  await control(dir, { failSaves: true, failProtection: true });
  await a.type('Pending source body'); await b.type('Pending target body'); await taskView.type('Pending task body');
  assert.equal((await rpc(inbox)).error.code, 'SAVE_REQUIRED');
  assert.equal(taskDOM.querySelector('p').textContent, 'Pending task body');
  await control(dir, { failSaves: false, failProtection: false });
  assert.equal((await rpc(inbox)).error.code, 'CONFLICT');
  const savedTask = await read(task.pageId), savedNote = await read(note.pageId);
  assert.equal(savedTask.content.value.content[1].content[0].text, 'Pending task body');
  assert.equal(savedNote.content.value.content[1].content[0].text, 'Pending source body');
  const acceptedInbox = { ...inbox, expectedHead: savedTask.head, fromNote: { noteId: note.pageId, expectedHead: savedNote.head } };
  const receipt = await command(acceptedInbox); assert.deepEqual(await command(acceptedInbox), receipt);
  await taskView.wait(() => taskView.active() === taskDOM && taskDOM.getAttribute('contenteditable') === 'true');
  await taskView.wait(() => ![...taskView.doc.querySelectorAll('nav[aria-label="Breadcrumb"] .page-breadcrumb__title')].some(node => node.textContent === 'Source note'));
  const meta = (await command({ method: 'page.metadata.list', spaceId: source.spaceId })).metadata.find(page => page.pageId === note.pageId);
  await command({ method: 'page.trash', spaceId: source.spaceId, pageId: note.pageId, expectedRevision: meta.revision, operationId: 'trash-former-owner' });
  await a.wait(() => a.doc.querySelector('.page-banner'));
  await taskView.wait(() => taskDOM.getAttribute('contenteditable') === 'true');
  assert.equal(taskView.active(), taskDOM, 'moving within the Space retains the open task page');
  const inInbox = await read(task.pageId);
  const move = { ...inbox, operationId: 'cross-note', expectedHead: inInbox.head, fromNote: null, destinationSpaceId: target.spaceId,
    inNote: { noteId: destination.pageId, expectedHead: destination.head, blockId: 'target-slot' } };
  assert.equal((await rpc(move)).error.code, 'CONFLICT');
  const savedTarget = await read(destination.pageId, target.spaceId);
  assert.equal(savedTarget.content.value.content[1].content[0].text, 'Pending target body');
  const fresh = { ...move, inNote: { ...move.inNote, expectedHead: savedTarget.head } };
  const moved = await command(fresh); assert.deepEqual(await command(fresh), moved);
  await b.wait(() => targetDOM.querySelector('[data-task-id="moving-task"]') && targetDOM.getAttribute('contenteditable') === 'true');
  await taskView.wait(() => !taskView.doc.querySelector('.editor-pane[data-page="moving-task"]'));
  assert.equal(a.active(), sourceDOM); assert.equal(b.active(), targetDOM);
  assert.equal(sourceDOM.querySelector('p').textContent, 'Pending source body');
  assert.equal(targetDOM.querySelector('p').textContent, 'Pending target body');
  assert.equal((await read(task.pageId, target.spaceId)).content.value.content[1].content[0].text, 'Pending task body');
  assert.equal((await rpc({ method: 'page.read', spaceId: source.spaceId, pageId: task.pageId })).error.code, 'NOT_FOUND');
  for (const view of [a, b, taskView]) assert.deepEqual(view.errors, []);
});

test('bundled task queries follow due and repeat updates while retained body edits preserve the fixed instant and original zone', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'task-due-profile') });
  sessions.push(dir);
  const m = readSession(dir, resources), owner = JSON.parse((await run(dir)).out);
  const rpc = async input => JSON.parse((await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }))).out);
  const command = async input => { const result = await rpc(input); assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
  const space = await command({ method: 'space.create', name: 'Due tasks', operationId: 'space' }), spaceId = space.spaceId;
  await command({ method: 'page.create', spaceId, pageId: 'dated-task', kind: 'task', operationId: 'create', content: pageContent('Review', 'Original body'),
    properties: {}, due: { type: 'date', date: '2100-01-31' }, repeat: { frequency: 'monthly', interval: 1 } });
  const ui = renderBundledBrowser({ url: owner.url, spaceId: m.spaceId, initialSpaceId: spaceId, initialPageId: 'dated-task',
    windowId: 'due-task-window', bootNonce: 'due-task', token: m.tokens.ui });
  t.after(async () => { await control(dir, { failSaves: false, failProtection: false }); ui.dom.window.close(); });
  await ui.wait(() => ui.active()?.querySelector('p')?.textContent === 'Original body' && ui.events.some(e => e.event === 'ready'));
  const retained = ui.active();
  await control(dir, { failSaves: true, failProtection: true });
  await ui.type('Pending body kept');
  const read = () => command({ method: 'page.read', spaceId, pageId: 'dated-task' });
  const initial = await read(), due = { type: 'time', at: '2100-01-31T03:30:00.000Z', timeZone: 'Asia/Kolkata' };
  const update = { method: 'task.update', spaceId, pageId: 'dated-task', expectedHead: initial.head, operationId: 'peer-due', due };
  const accepted = await command(update); assert.deepEqual(await command(update), accepted);
  assert.equal(retained.querySelector('p').textContent, 'Pending body kept');
  const completion = { method: 'task.update', spaceId, pageId: 'dated-task', expectedHead: accepted.head, operationId: 'peer-complete', completed: true };
  const advanced = await command(completion); assert.deepEqual(await command(completion), advanced);
  const nextDue = { ...due, at: '2100-02-28T03:30:00.000Z' };
  assert.deepEqual((await read()).task.due, nextDue);
  const query = await command({ method: 'task.list', spaceId, filter: { type: 'day', day: '2100-02-28' }, now: '2100-02-28T00:00:00.000Z', timeZone: 'Asia/Kolkata' });
  assert.deepEqual(query.tasks.map(row => row.pageId), ['dated-task']); assert.equal(query.tasks[0].head, advanced.head);
  assert.equal(query.tasks[0].dueToday, true); assert.equal(query.tasks[0].overdue, false);
  assert.deepEqual(query.tasks[0].task.due, nextDue); assert.equal(query.tasks[0].content, undefined);

  await control(dir, { failSaves: false, failProtection: false });
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  await ui.dom.window.clutterWindow.resume();
  const saved = await read(); assert.deepEqual(saved.task.due, nextDue); assert.equal(saved.task.completed, false); assert.equal(saved.content.value.content[1].content[0].text, 'Pending body kept');
  assert.equal(ui.active(), retained);
  await command({ method: 'task.update', spaceId, pageId: 'dated-task', expectedHead: saved.head, operationId: 'clear', due: null });
  assert.equal((await read()).task.due, undefined); assert.equal((await read()).task.repeat, undefined);
  await ui.wait(() => retained.getAttribute('contenteditable') === 'true');
  assert.deepEqual(ui.errors, []);
});

test('bundled task sidebar reads Core, opens the same page and advances repeat while retaining body edits', async t => {
  const dir = await createSession(resources, { profileDir: join(realpathSync(base), 'task-sidebar-profile') });
  sessions.push(dir);
  const m = readSession(dir, resources), owner = JSON.parse((await run(dir)).out);
  const rpc = async input => JSON.parse((await run(dir, [], JSON.stringify({ apiVersion: 1, ...input }))).out);
  const command = async input => { const reply = await rpc(input); assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value; };
  const { spaceId } = await command({ method: 'space.create', name: 'Sidebar', operationId: 'space' });
  const note = await command({ method: 'page.create', spaceId, kind: 'note', pageId: 'note', operationId: 'note', content: pageContent('Product review', 'Note body'), properties: {} });
  await command({ method: 'page.create', spaceId, kind: 'task', pageId: 'task', operationId: 'task', content: pageContent('Review navigation', 'Task body'), properties: {},
    inNote: { noteId: note.pageId, expectedHead: note.head, blockId: 'slot' },
    due: { type: 'date', date: '2000-01-12' }, repeat: { frequency: 'monthly', interval: 1 } });
  await command({ method: 'page.create', spaceId, kind: 'task', pageId: 'undated', operationId: 'undated', content: pageContent('Undated Inbox', '') });
  const ui = renderBundledBrowser({ url: owner.url, spaceId: m.spaceId, token: m.tokens.ui, bootNonce: 'task-sidebar', initialSpaceId: spaceId, initialPageId: note.pageId, windowId: 'task-sidebar' });
  t.after(async () => { await control(dir, { failSaves: false, failProtection: false }); ui.dom.window.close(); });
  await ui.wait(() => ui.active()?.querySelector('p')?.textContent === 'Note body' && ui.events.some(e => e.event === 'ready'));
  ui.doc.querySelector('[role="tab"][aria-label="Tasks"]').click();
  const rows = () => ui.doc.querySelectorAll('.sidebar [data-task-id="task"]');
  await ui.wait(() => ui.doc.querySelector('[data-note-id="note"]'));
  ui.doc.querySelector('[data-note-id="note"] button[aria-label="Expand Product review"]').click();
  await ui.wait(() => rows().length === 2);
  assert.equal(ui.doc.querySelector('[data-task-section="focus"] [data-task-id="undated"]'), null);
  assert.equal([...ui.doc.querySelectorAll('.sidebar__navigation .entry__content')].map(node => node.textContent).join('|'), 'New task|Inbox|Today|Week|Tasks');
  const noteRow = () => ui.doc.querySelector('[data-note-tasks="note"] [data-task-id="task"]');
  noteRow().querySelector('.entry').click();
  await ui.wait(() => ui.active()?.querySelector('p')?.textContent === 'Task body');
  const retained = ui.active();
  await ui.wait(() => rows().length === 2);
  await control(dir, { failSaves: true, failProtection: true });
  await ui.type('Pending task body');
  noteRow().querySelector('[role="checkbox"]').click();
  await ui.wait(() => ui.doc.querySelector('.sidebar [role="alert"]'));
  assert.equal(retained.querySelector('p').textContent, 'Pending task body');
  assert.equal((await command({ method: 'page.read', spaceId, pageId: 'task' })).task.due.date, '2000-01-12');
  await control(dir, { failSaves: false, failProtection: false });
  noteRow().querySelector('[role="checkbox"]').click();
  await ui.wait(() => ui.doc.querySelectorAll('[data-task-section="focus"] [data-task-id="task"]').length === 0);
  const saved = await command({ method: 'page.read', spaceId, pageId: 'task' });
  assert.equal(saved.task.completed, false); assert.notEqual(saved.task.due.date, '2000-01-12');
  assert.equal(saved.task.noteId, note.pageId); assert.equal(saved.content.value.content[1].content[0].text, 'Pending task body');
  assert.equal(ui.active(), retained); assert.equal(rows().length, 1);
  assert.equal(ui.doc.querySelector('[data-note-id="note"] .sidebar__note-title')?.textContent, 'Product review');
  assert.equal((await ui.dom.window.clutterWindow.prepareClose()).safe, true);
  assert.deepEqual(ui.errors, []);
});
