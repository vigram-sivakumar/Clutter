import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, readFileSync, statSync, existsSync, writeFileSync, symlinkSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { pack, manifest } from '../../../apps/desktop/pack.mjs';
import { profileConnection, readSession, readAccess, profileRoot } from '../src/host/session.mjs';
import { screenshotPng } from './fixtures/image-data.mjs';
import { pageContent } from '../../editor/src/schema.mjs';

const base = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-cli-'));
const resources = join(base, 'Resources');
const roots = [];
before(async () => { await pack(resources, process.execPath); manifest(resources); });
after(async () => {
  for (const root of roots) {
    try {
      const m = readSession(join(root, 'connection'), resources);
      await fetch(`http://127.0.0.1:${m.port}/control`, { method: 'POST',
        headers: { authorization: 'Bearer ' + m.tokens.admin, 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'stop' }), signal: AbortSignal.timeout(2000) });
    } catch {}
  }
  rmSync(base, { recursive: true, force: true });
});
function fixture() {
  const root = join(base, 'profile-' + roots.length); roots.push(root);
  return { root, env: { ...process.env, CLUTTER_PROFILE_ROOT: root } };
}
async function run(fixture, args, input = '', executable = join(resources, 'bin/clutter')) {
  const child = spawn(executable, args, { cwd: tmpdir(), env: fixture.env, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', b => out += b); child.stderr.on('data', b => err += b);
  child.stdin.end(input);
  const timer = setTimeout(() => child.kill('SIGKILL'), 20000);
  const [code, signal] = await once(child, 'exit'); clearTimeout(timer);
  return { code, signal, out, err };
}
async function json(fixture, args, expected = 0) {
  const r = await run(fixture, [...args, '--json']);
  assert.equal(r.code, expected, r.err + r.out);
  return JSON.parse(r.out);
}
async function mcp(t, fixture) {
  const client = new Client({ name: 'clutter-integration-test', version: '1.0.0' });
  const transport = new StdioClientTransport({ command: join(resources, 'bin/clutter'), args: ['mcp'], env: fixture.env });
  await client.connect(transport);
  t.after(() => client.close());
  return client;
}
const value = result => JSON.parse(result.content[0].text);

test('installed CLI help and MCP discovery work offline without creating a profile', async t => {
  const f = fixture();
  for (const args of [['--help'], ['spaces', '--help'], ['spaces', 'delete', '--help'], ['mcp', '--help'], ['--help-json']]) {
    const r = await run(f, args); assert.equal(r.code, 0, r.err);
    if (args[0] === '--help-json') assert.ok(JSON.parse(r.out).commands.includes('space.list'));
    else assert.match(r.out, /Usage: clutter/);
  }
  const client = await mcp(t, f);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 7);
  assert.ok(tools.find(tool => tool.name === 'clutter_space_delete').annotations.destructiveHint);
  assert.deepEqual(tools.find(tool => tool.name === 'clutter_space_delete').inputSchema.required,
    ['spaceId', 'operationId', 'confirmationName']);
  assert.equal(existsSync(f.root), false);
  assert.equal(profileRoot({ CLUTTER_PROFILE_ROOT: f.root }), f.root);
});

test('installed CLI and named MCP share one owner, guarded Space writes, avatars and replay', async t => {
  const f = fixture();
  const parallel = await Promise.all(Array.from({ length: 4 }, () => json(f, ['spaces', 'list'])));
  assert.deepEqual(parallel, Array.from({ length: 4 }, () => ({ spaces: [] })));
  const directory = join(f.root, 'connection'), m = readSession(directory, resources);
  assert.equal(statSync(directory).mode & 0o077, 0);
  assert.equal(statSync(join(directory, 'session.json')).mode & 0o077, 0);
  assert.equal(statSync(join(directory, 'access.json')).mode & 0o077, 0);
  const status = async () => (await fetch(`http://127.0.0.1:${m.port}/status`, {
    headers: { authorization: 'Bearer ' + m.tokens.ui } })).json();
  const first = await status();
  const name = 'Work "ideas" 🍊';
  const created = await json(f, ['spaces', 'create', name, '--emoji', '🍊', '--operation-id', 'create-from-cli']);
  assert.equal(new Date(created.createdAt).toISOString(), created.createdAt);
  const humanList = await run(f, ['spaces', 'list']);
  assert.match(humanList.out, /CREATED AT/);
  assert.ok(humanList.out.includes(created.createdAt));
  assert.deepEqual(created.avatar, { type: 'emoji', emoji: '🍊' });
  const client = await mcp(t, f);
  const replay = value(await client.callTool({ name: 'clutter_space_create', arguments: {
    name, avatar: { type: 'emoji', emoji: '🍊' }, operationId: 'create-from-cli',
  } }));
  assert.deepEqual(replay.value, created);
  assert.deepEqual(value(await client.callTool({ name: 'clutter_space_list', arguments: {} })).value,
    await json(f, ['spaces', 'list']));
  const renamed = value(await client.callTool({ name: 'clutter_space_rename', arguments: {
    spaceId: created.spaceId, name: 'Studio', operationId: 'rename-from-mcp',
  } }));
  assert.equal(renamed.value.displayName, 'Studio');
  assert.equal(renamed.value.createdAt, created.createdAt);
  const png = join(base, 'avatar.png'); writeFileSync(png, screenshotPng(3, 2));
  const avatar = await json(f, ['spaces', 'avatar', created.spaceId, '--file', png]);
  assert.equal(avatar.createdAt, created.createdAt);
  const read = value(await client.callTool({ name: 'clutter_space_avatar_read', arguments: {
    spaceId: created.spaceId, hash: avatar.avatar.hash,
  } }));
  assert.deepEqual(Buffer.from(read.value.payload, 'base64'), readFileSync(png));
  await json(f, ['spaces', 'avatar', created.spaceId, '--clear']);
  await json(f, ['spaces', 'create', 'Duplicate']);
  await json(f, ['spaces', 'create', 'Duplicate']);
  const ambiguous = await json(f, ['spaces', 'rename', 'Duplicate', 'Bad', '--no-input'], 1);
  assert.equal(ambiguous.error.code, 'AMBIGUOUS_SPACE');
  const missing = await json(f, ['spaces', 'create', '--no-input'], 1);
  assert.equal(missing.error.code, 'INPUT_REQUIRED');
  const unconfirmed = await json(f, ['spaces', 'delete', created.spaceId, '--no-input'], 1);
  assert.equal(unconfirmed.error.code, 'INPUT_REQUIRED');
  const wrong = await json(f, ['spaces', 'delete', created.spaceId, '--confirm-name', 'Wrong'], 1);
  assert.equal(wrong.error.code, 'SPACE_NAME_MISMATCH');
  const deleted = await json(f, ['spaces', 'delete', created.spaceId, '--confirm-name', 'Studio', '--operation-id', 'delete-from-cli', '--no-input']);
  assert.equal(deleted.deleted, true);
  assert.deepEqual(value(await client.callTool({ name: 'clutter_space_delete', arguments: {
    spaceId: created.spaceId, confirmationName: 'Studio', operationId: 'delete-from-cli',
  } })).value, deleted);
  assert.equal((await status()).instanceId, first.instanceId);
  assert.equal((await json(f, ['spaces', 'list'])).spaces.length, 2);
});

test('installed access revocation and read-only grants apply to already connected MCP and CLI', async t => {
  const f = fixture();
  await json(f, ['spaces', 'create', 'Keep']);
  const client = await mcp(t, f);
  assert.equal(value(await client.callTool({ name: 'clutter_space_list', arguments: {} })).ok, true);
  await json(f, ['access', 'revoke']);
  const revoked = await client.callTool({ name: 'clutter_space_create', arguments: { name: 'Denied', operationId: 'denied-revoked' } });
  assert.equal(revoked.isError, true);
  assert.equal((await json(f, ['spaces', 'list'], 1)).error.code, 'ACCESS_REVOKED');
  await json(f, ['access', 'enable', '--read-only']);
  assert.equal((await json(f, ['spaces', 'list'])).spaces.length, 1);
  const denied = await json(f, ['spaces', 'create', 'Denied'], 1);
  assert.equal(denied.error.code, 'FORBIDDEN');
  const readClient = await mcp(t, f);
  assert.equal((await readClient.callTool({ name: 'clutter_space_create', arguments: { name: 'Denied', operationId: 'denied-readonly' } })).isError, true);
  await json(f, ['access', 'enable']);
  assert.equal((await json(f, ['spaces', 'list'])).spaces.length, 1);
  assert.equal(readAccess(join(f.root, 'connection')).scopes.length, 2);
});

test('installed command wrapper runs outside the checkout and refuses overwrites and unsafe profiles', async () => {
  const f = fixture(), bin = join(base, 'terminal commands');
  const installed = await json(f, ['cli', 'install', '--directory', bin]);
  const r = await run(f, ['spaces', 'list', '--json'], '', installed.executable);
  assert.equal(r.code, 0, r.err); assert.deepEqual(JSON.parse(r.out), { spaces: [] });
  await json(f, ['cli', 'install', '--directory', bin], 1);
  const unsafe = fixture();
  const actual = join(base, 'actual-private'); mkdirSync(actual, { mode: 0o700 });
  symlinkSync(actual, unsafe.root);
  await assert.rejects(profileConnection(resources, unsafe.root), /PRIVATE_DIRECTORY_REQUIRED/);
});

test('installed MCP negotiates supported versions and named tools reject injected command fields', async t => {
  const f = fixture();
  for (const protocolVersion of ['2025-06-18', '2025-11-25']) {
    const input = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion, capabilities: {}, clientInfo: { name: 'compatibility', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    ].map(JSON.stringify).join('\n') + '\n';
    const response = await run(f, ['mcp'], input);
    assert.equal(response.code, 0, response.err);
    const rows = response.out.trim().split('\n').map(JSON.parse);
    assert.equal(rows.find(row => row.id === 1).result.protocolVersion, protocolVersion);
    assert.equal(rows.find(row => row.id === 2).result.tools.length, 7);
  }
  const client = await mcp(t, f);
  const denied = await client.callTool({ name: 'clutter_space_list', arguments: { method: 'space.delete' } });
  assert.equal(denied.isError, true);
  assert.equal(value(denied).error.code, 'INVALID_REQUEST');
  assert.equal(existsSync(f.root), false);
});

test('installed native startup shares the CLI profile and preserves its primary window identity', async () => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Studio']);
  const start = async () => {
    const r = await run(f, [join(resources, 'native-start.mjs'), resources], '', join(resources, 'runtime/node'));
    assert.equal(r.code, 0, r.err);
    return JSON.parse(readFileSync(r.out.trim(), 'utf8'));
  };
  const first = await start();
  assert.equal(first.development, undefined);
  assert.match(first.script, /__clutterHost/);
  const headers = { authorization: 'Bearer ' + first.token, 'content-type': 'application/json' };
  const response = await fetch(first.url + 'workspace', { method: 'POST', headers,
    body: JSON.stringify({ action: 'read', windowId: first.windowId, initialSpaceId: null }) });
  assert.equal((await response.json()).value.spaceId, space.spaceId);
  const abort = new AbortController();
  const stream = await fetch(first.url + 'window-events', { method: 'POST', headers, signal: abort.signal,
    body: JSON.stringify({ windowId: first.windowId, spaceId: space.spaceId }) });
  const reader = stream.body.getReader(); await reader.read();
  const second = await start();
  assert.notEqual(second.windowId, first.windowId);
  abort.abort();
  try { await reader.read(); } catch {}
  // Request/response after disconnect gives the runtime a chance to release it.
  await json(f, ['spaces', 'list']);
  const reopened = await start();
  assert.equal(reopened.windowId, first.windowId);
});

test('installed connection refuses unrelated endpoints without creating a database', async () => {
  const f = fixture();
  const directory = await profileConnection(resources, f.root);
  const m = readSession(directory, resources);
  const blocker = createServer((req, res) => { res.writeHead(403); res.end(); });
  await new Promise(resolve => blocker.listen(m.port, '127.0.0.1', resolve));
  try {
    const result = await json(f, ['spaces', 'create', 'Never created'], 1);
    assert.match(result.error.message, /OWNER_UNAVAILABLE_NO_FALLBACK/);
    assert.equal(existsSync(join(f.root, 'profile')), false);
  } finally { await new Promise(resolve => blocker.close(resolve)); }
});

test('installed build handover replaces only an idle owner and preserves the profile', async () => {
  const f = fixture();
  await json(f, ['spaces', 'create', 'Preserved']);
  const m = readSession(join(f.root, 'connection'), resources);
  const url = `http://127.0.0.1:${m.port}`;
  const headers = { authorization: 'Bearer ' + m.tokens.ui, 'content-type': 'application/json' };
  const status = async () => (await fetch(url + '/status', { headers })).json();
  const original = await status();
  const path = join(resources, 'owner.mjs'), source = readFileSync(path);
  let stream;
  try {
    writeFileSync(path, Buffer.concat([source, Buffer.from('\n// synthetic build two\n')])); manifest(resources);
    assert.equal((await json(f, ['spaces', 'list'])).spaces[0].displayName, 'Preserved');
    const second = await status();
    assert.notEqual(second.instanceId, original.instanceId);
    const abort = new AbortController();
    stream = abort;
    const response = await fetch(url + '/window-events', { method: 'POST', headers, signal: abort.signal,
      body: JSON.stringify({ windowId: 'live-build-window', spaceId: null }) });
    await response.body.getReader().read();
    writeFileSync(path, Buffer.concat([source, Buffer.from('\n// synthetic build three\n')])); manifest(resources);
    const refused = await json(f, ['spaces', 'list'], 1);
    assert.match(refused.error.message, /Close the Clutter windows/);
    assert.equal((await status()).instanceId, second.instanceId);
    abort.abort();
    // Wait on the old owner's own idle gate, without stopping an active view.
    for (let attempt = 0; attempt < 30; attempt++) {
      const result = await run(f, ['spaces', 'list', '--json']);
      if (result.code === 0) {
        assert.equal(JSON.parse(result.out).spaces[0].displayName, 'Preserved');
        assert.notEqual((await status()).instanceId, second.instanceId);
        return;
      }
    }
    assert.fail('Owner did not become available after the window disconnected');
  } finally { stream?.abort(); writeFileSync(path, source); manifest(resources); }
});

test('installed page commands preserve explicit Space routing and Core pagination', async () => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Pages']);
  for (const pageId of ['page-a', 'page-b', 'page-c']) {
    await json(f, ['command', JSON.stringify({ apiVersion: 1, method: 'page.create',
      spaceId: space.spaceId, pageId, operationId: 'create-' + pageId,
      kind: 'note', content: pageContent(pageId, 'Saved body'), properties: {},
    })]);
  }
  const first = await json(f, ['pages', 'list', '--space', space.spaceId, '--limit', '1']);
  const second = await json(f, ['pages', 'list', '--space', space.spaceId, '--limit', '1', '--after', first.next]);
  assert.equal(first.pages[0].pageId, 'page-a');
  assert.equal(second.pages[0].pageId, 'page-b');
  const read = await json(f, ['pages', 'read', 'page-a', '--space', space.spaceId]);
  assert.equal(read.pageId, 'page-a');
  assert.equal((await json(f, ['pages', 'list', '--limit', '1', '--no-input'], 1)).error.code, 'SPACE_REQUIRED');
});
