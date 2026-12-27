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

test('installed recurrence query shares the packaged Core through raw CLI and named and generic MCP', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Recurrence']);
  const note = await json(f, ['pages', 'create', 'Keep unchanged', '--space', space.spaceId]);
  const request = { apiVersion: 1, method: 'recurrence.next', anchor: { type: 'date', date: '2027-01-31' },
    rule: { frequency: 'monthly', interval: 1, invalidDate: 'previous' }, after: '2027-02-28' };
  const expected = { next: { type: 'date', date: '2027-03-31' } };
  assert.deepEqual(await json(f, ['command', JSON.stringify(request)]), expected);
  const client = await mcp(t, f);
  const { tools } = await client.listTools();
  assert.equal(tools.find(tool => tool.name === 'clutter_recurrence_next').annotations.readOnlyHint, true);
  const { apiVersion, method, ...fields } = request;
  assert.deepEqual(value(await client.callTool({ name: 'clutter_recurrence_next', arguments: fields })).value, expected);
  assert.deepEqual(value(await client.callTool({ name: 'clutter_command', arguments: request })).value, expected);
  const bad = value(await client.callTool({ name: 'clutter_recurrence_next', arguments: { ...fields, rule: { ...fields.rule, interval: 0 } } }));
  assert.equal(bad.error.code, 'INVALID_REQUEST');
  const ended = { ...fields, rule: { ...fields.rule, end: { type: 'count', count: 2 } } };
  assert.deepEqual(value(await client.callTool({ name: 'clutter_recurrence_next', arguments: ended })).value, { next: null });
  assert.equal((await json(f, ['pages', 'read', note.pageId, '--space', space.spaceId])).head, note.head);
  await json(f, ['access', 'enable', '--read-only']);
  const reader = await mcp(t, f);
  assert.deepEqual(value(await reader.callTool({ name: 'clutter_recurrence_next', arguments: fields })).value, expected);
});

test('installed CLI help and MCP discovery work offline without creating a profile', async t => {
  const f = fixture();
  for (const args of [['--help'], ['spaces', '--help'], ['spaces', 'delete', '--help'], ['pages', 'create', '--help'], ['pages', 'rename', '--help'], ['pages', 'edit', '--help'], ['pages', 'favorite', '--help'], ['pages', 'unfavorite', '--help'], ['tasks', 'create', '--help'], ['tasks', 'complete', '--help'], ['tasks', 'reopen', '--help'], ['tasks', 'move', '--help'], ['tasks', 'due', '--help'], ['mcp', '--help'], ['--help-json']]) {
    const r = await run(f, args); assert.equal(r.code, 0, r.err);
    if (args[0] === '--help-json') assert.ok(JSON.parse(r.out).commands.includes('space.list'));
    else assert.match(r.out, /Usage: clutter/);
  }
  const client = await mcp(t, f);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 38);
  assert.ok(tools.find(tool => tool.name === 'clutter_space_delete').annotations.destructiveHint);
  assert.deepEqual(tools.find(tool => tool.name === 'clutter_space_delete').inputSchema.required,
    ['spaceId', 'operationId', 'confirmationName']);
  assert.ok(tools.find(tool => tool.name === 'clutter_page_create'));
  assert.ok(tools.find(tool => tool.name === 'clutter_task_update'));
  assert.ok(tools.find(tool => tool.name === 'clutter_page_read').annotations.readOnlyHint);
  assert.ok(tools.find(tool => tool.name === 'clutter_page_update').annotations.destructiveHint);
  assert.equal(tools.find(tool => tool.name === 'clutter_page_duplicate').annotations.readOnlyHint, false);
  assert.equal(tools.find(tool => tool.name === 'clutter_folder_duplicate').annotations.readOnlyHint, false);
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

test('installed folder CLI and MCP share hierarchy, scoped icons and exact retry', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Folder Studio']);
  const other = await json(f, ['spaces', 'create', 'Other Studio']);
  const png = join(base, 'folder-icon.png');
  writeFileSync(png, screenshotPng(3, 2));
  const root = await json(f, ['folders', 'create', 'Projects', '--space', space.spaceId, '--file', png]);
  assert.equal(root.parentFolderId, null);
  const client = await mcp(t, f);
  const call = async (name, args) => value(await client.callTool({ name, arguments: args }));
  const request = { spaceId: space.spaceId, parentFolderId: root.folderId, area: 'notes',
    name: 'Research', operationId: 'research', description: 'Client work' };
  const nested = (await call('clutter_folder_create', request)).value;
  assert.equal(nested.parentFolderId, root.folderId);
  assert.deepEqual((await call('clutter_folder_create', request)).value, nested);
  assert.equal((await call('clutter_folder_create', { ...request, name: 'Different' })).error.code, 'OPERATION_ID_REUSED');
  assert.deepEqual((await json(f, ['folders', 'list', '--space', space.spaceId, '--parent', root.folderId])).folders,
    [Object.fromEntries(Object.entries(nested).filter(([key]) => key !== 'operationId'))]);
  assert.equal((await json(f, ['folders', 'list', '--space', space.spaceId, '--root'])).folders.length, 1);
  const sameName = await json(f, ['folders', 'create', ' projects ', '--space', space.spaceId]);
  assert.notEqual(sameName.folderId, root.folderId);
  assert.equal((await call('clutter_folder_create', { ...request, spaceId: other.spaceId })).error.code, 'FOLDER_PARENT_NOT_FOUND');
  assert.equal((await call('clutter_folder_create', { ...request, area: 'assets', operationId: 'wrong-area' })).error.code, 'FOLDER_PARENT_NOT_FOUND');
  const icon = { folderId: root.folderId, hash: root.icon.hash, spaceId: space.spaceId };
  assert.equal((await call('clutter_folder_icon_read', icon)).value.payload, readFileSync(png).toString('base64'));
  assert.equal((await call('clutter_folder_icon_read', { ...icon, spaceId: other.spaceId })).error.code, 'FOLDER_ICON_NOT_FOUND');
  const listed = (await call('clutter_folder_list', { spaceId: space.spaceId, area: 'notes' })).value;
  assert.equal(listed.folders.length, 3);
  assert.deepEqual(listed, await json(f, ['folders', 'list', '--space', space.spaceId]));
  await json(f, ['spaces', 'delete', space.spaceId, '--confirm-name', 'Folder Studio']);
  assert.equal((await call('clutter_folder_list', { spaceId: space.spaceId, area: 'notes' })).error.code, 'SPACE_NOT_FOUND');
});

test('folder rename and icon changes preserve identity, guard revisions and replay across CLI and MCP', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Folder edits']);
  const folder = await json(f, ['folders', 'create', 'Projects', '--space', space.spaceId, '--description', 'Keep this']);
  const child = await json(f, ['folders', 'create', 'Research', '--space', space.spaceId, '--parent', folder.folderId]);
  const taken = await json(f, ['folders', 'create', 'Taken', '--space', space.spaceId]);
  const client = await mcp(t, f);
  const call = async (name, args) => value(await client.callTool({ name, arguments: args }));
  const renameArgs = ['folders', 'rename', folder.folderId, 'Client projects', '--space', space.spaceId,
    '--revision', '1', '--operation-id', 'rename-folder'];
  const renamed = await json(f, renameArgs);
  assert.equal(renamed.revision, 2);
  assert.equal(renamed.createdAt, folder.createdAt);
  assert.equal(renamed.folderId, folder.folderId);
  assert.equal(renamed.description, 'Keep this');
  const sameName = await json(f, ['folders', 'rename', taken.folderId, ' client projects ', '--space', space.spaceId,
    '--revision', '1']);
  assert.equal(sameName.name, 'client projects');
  const request = { spaceId: space.spaceId, folderId: folder.folderId, expectedRevision: 2,
    operationId: 'folder-emoji', patch: { icon: { type: 'emoji', emoji: '🍊' } } };
  assert.equal((await call('clutter_folder_update', { ...request, operationId: folder.operationId })).error.code, 'OPERATION_ID_REUSED');
  const emoji = (await call('clutter_folder_update', request)).value;
  assert.equal(emoji.revision, 3);
  assert.equal((await call('clutter_folder_create', { spaceId: space.spaceId, area: 'notes',
    parentFolderId: null, name: 'Reused', operationId: request.operationId })).error.code, 'OPERATION_ID_REUSED');

  assert.equal(emoji.name, renamed.name);
  assert.deepEqual(emoji.icon, request.patch.icon);
  assert.deepEqual((await call('clutter_folder_update', request)).value, emoji);
  assert.equal((await call('clutter_folder_update', { ...request, patch: { icon: null } })).error.code, 'OPERATION_ID_REUSED');
  assert.equal((await call('clutter_folder_rename', { spaceId: space.spaceId, folderId: folder.folderId,
    name: 'Stale', expectedRevision: 2, operationId: 'stale-folder' })).error.code, 'CONFLICT');
  assert.deepEqual(await json(f, renameArgs), renamed);
  const png = join(base, 'edited-folder-icon.png'); writeFileSync(png, screenshotPng(4, 3));
  const image = await json(f, ['folders', 'icon', folder.folderId, '--space', space.spaceId, '--revision', '3', '--file', png]);
  assert.equal(image.revision, 4);
  const readArgs = { spaceId: space.spaceId, folderId: folder.folderId, hash: image.icon.hash };
  assert.equal((await call('clutter_folder_icon_read', readArgs)).value.payload, readFileSync(png).toString('base64'));
  const removed = await json(f, ['folders', 'icon', folder.folderId, '--space', space.spaceId, '--revision', '4', '--clear']);
  assert.equal(removed.revision, 5);
  assert.equal(removed.icon, undefined);
  assert.equal(removed.createdAt, folder.createdAt);
  assert.equal((await call('clutter_folder_icon_read', readArgs)).error.code, 'FOLDER_ICON_NOT_FOUND');
  const listed = (await json(f, ['folders', 'list', '--space', space.spaceId])).folders;
  assert.equal(listed.find(item => item.folderId === child.folderId).parentFolderId, folder.folderId);
  assert.equal(listed.find(item => item.folderId === taken.folderId).name, sameName.name);
  await json(f, ['access', 'enable', '--read-only']);
  const reader = await mcp(t, f);
  const denied = value(await reader.callTool({ name: 'clutter_folder_rename', arguments: {
    spaceId: space.spaceId, folderId: folder.folderId, expectedRevision: 5, name: 'Denied', operationId: 'read-only-rename',
  } }));
  assert.equal(denied.error.code, 'FORBIDDEN');
});

test('combined and independent folder edits share one guarded patch across installed CLI and MCP', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Combined edits']);
  const folder = await json(f, ['folders', 'create', 'Original', '--space', space.spaceId, '--description', 'Original description']);
  const common = ['--space', space.spaceId];
  const args = ['folders', 'edit', folder.folderId, ...common, '--revision', '1', '--name', 'Edited',
    '--description', ' Combined description ', '--emoji', '🍋', '--operation-id', 'combined-edit'];
  const edited = await json(f, args);
  assert.equal(edited.revision, 2);
  assert.equal(edited.name, 'Edited');
  assert.equal(edited.description, 'Combined description');
  assert.deepEqual(edited.icon, { type: 'emoji', emoji: '🍋' });
  assert.equal(edited.createdAt, folder.createdAt);
  assert.equal(edited.parentFolderId, folder.parentFolderId);
  assert.deepEqual(await json(f, args), edited);
  const client = await mcp(t, f);
  const tool = (patch, expectedRevision, operationId) => client.callTool({ name: 'clutter_folder_update', arguments: {
    spaceId: space.spaceId, folderId: folder.folderId, patch, expectedRevision, operationId,
  } }).then(value);
  const tools = await client.listTools();
  const patchSchema = tools.tools.find(tool => tool.name === 'clutter_folder_update').inputSchema.properties.patch;
  assert.equal(patchSchema.minProperties, 1);
  assert.deepEqual(Object.keys(patchSchema.properties), ['name', 'favorite', 'defaultTemplateId', 'description', 'icon', 'cover']);
  const description = (await tool({ description: 'Only description' }, 2, 'description')).value;
  assert.equal(description.name, edited.name);
  assert.equal(description.revision, 3);
  assert.deepEqual(description.icon, edited.icon);
  const cleared = await json(f, ['folders', 'description', folder.folderId, ...common, '--revision', '3', '--clear']);
  assert.equal(cleared.revision, 4);
  assert.equal(cleared.description, undefined);
  assert.deepEqual(cleared.icon, edited.icon);
  const restored = await json(f, ['folders', 'description', folder.folderId, 'New description', ...common, '--revision', '4']);
  assert.equal(restored.description, 'New description');
  const iconRemoved = (await tool({ icon: null }, 5, 'clear-icon')).value;
  assert.equal(iconRemoved.revision, 6);
  assert.equal(iconRemoved.icon, undefined);
  assert.equal(iconRemoved.description, restored.description);
  const nameOnly = await json(f, ['folders', 'rename', folder.folderId, 'Name only', ...common, '--revision', '6']);
  assert.equal(nameOnly.description, restored.description);
  assert.equal((await tool({ description: null }, 6, 'stale-description')).error.code, 'CONFLICT');
  assert.deepEqual(await json(f, args), edited, 'replay returns the original combined receipt after later edits');
  assert.equal((await json(f, ['command', JSON.stringify({ apiVersion: 1, method: 'folder.update', spaceId: space.spaceId,
    folderId: folder.folderId, patch: {}, expectedRevision: 7, operationId: 'empty' })], 1)).error.code, 'INVALID_REQUEST');
  for (const invalid of [
    ['edit', folder.folderId],
    ['description', folder.folderId],
    ['edit', folder.folderId, '--description', 'Conflicting', '--clear-description'],
    ['edit', folder.folderId, '--clear-icon', '--emoji', '🍊'],
    ['description', folder.folderId, 'Conflicting', '--clear'],
  ]) assert.equal((await json(f, ['folders', ...invalid, ...common, '--revision', '7'], 1)).ok, false);
  const bothCleared = await json(f, ['folders', 'edit', folder.folderId, ...common, '--revision', '7', '--clear-icon', '--clear-description']);
  assert.equal(bothCleared.revision, 8);
  assert.equal(bothCleared.description, undefined);
  assert.equal(bothCleared.icon, undefined);
  await json(f, ['access', 'enable', '--read-only']);
  const reader = await mcp(t, f);
  const denied = value(await reader.callTool({ name: 'clutter_folder_update', arguments: {
    spaceId: space.spaceId, folderId: folder.folderId, expectedRevision: 8, operationId: 'denied-edit',
    patch: { name: 'Denied', description: 'Denied', icon: { type: 'emoji', emoji: '🍊' } },
  } }));
  assert.equal(denied.error.code, 'FORBIDDEN');
  assert.equal((await json(f, ['folders', 'list', ...common])).folders[0].name, nameOnly.name);
});

test('installed CLI and MCP set, read, replace and clear a folder cover through the same Core as the app', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Covers']);
  const folder = await json(f, ['folders', 'create', 'Fruit', '--space', space.spaceId]);
  const common = ['--space', space.spaceId];
  const png = screenshotPng(10, 6), file = join(base, 'folder-cover.png');
  writeFileSync(file, png);
  const listed = async () => (await json(f, ['folders', 'list', ...common])).folders.find(item => item.folderId === folder.folderId);
  const client = await mcp(t, f);
  const tools = (await client.listTools()).tools;
  assert.equal(tools.find(tool => tool.name === 'clutter_folder_cover_read').annotations.readOnlyHint, true);
  assert.ok(/cover/i.test(tools.find(tool => tool.name === 'clutter_folder_update').description));

  // CLI upload: stored once by hash, listed with its metadata, readable through MCP.
  const uploaded = await json(f, ['folders', 'cover', folder.folderId, ...common, '--revision', '1', '--file', file, '--operation-id', 'cover-file']);
  assert.equal(uploaded.revision, 2);
  assert.equal(uploaded.cover.provider, 'asset');
  assert.equal(uploaded.cover.mime, 'image/png');
  assert.equal(uploaded.cover.bytes, png.length);
  assert.deepEqual((await listed()).cover, uploaded.cover);
  assert.deepEqual(await json(f, ['folders', 'cover', folder.folderId, ...common, '--revision', '1', '--file', file, '--operation-id', 'cover-file']), uploaded, 'replay returns the original receipt');
  const read = value(await client.callTool({ name: 'clutter_folder_cover_read', arguments: { spaceId: space.spaceId, folderId: folder.folderId, hash: uploaded.cover.hash } }));
  assert.equal(read.ok, true);
  assert.deepEqual(Buffer.from(read.value.payload, 'base64'), png);
  assert.equal(value(await client.callTool({ name: 'clutter_folder_cover_read', arguments: { spaceId: space.spaceId, folderId: folder.folderId, hash: 'e'.repeat(64) } })).error.code, 'FOLDER_COVER_NOT_FOUND');

  // MCP sets a link and an Unsplash photo with the same patch; the CLI list shows each.
  const update = (cover, expectedRevision, operationId) => client.callTool({ name: 'clutter_folder_update', arguments: {
    spaceId: space.spaceId, folderId: folder.folderId, patch: { cover }, expectedRevision, operationId } }).then(value);
  const link = { provider: 'link', src: 'https://example.com/fruit.png' };
  assert.deepEqual((await update(link, 2, 'mcp-link')).value.cover, link);
  assert.deepEqual((await listed()).cover, link);
  const photo = { provider: 'unsplash', photoId: 'fruit-photo', src: 'https://images.unsplash.com/photo-1', photographer: 'Ana',
    profile: 'https://unsplash.com/@ana', downloadLocation: 'https://api.unsplash.com/photos/fruit-photo/download?ixid=abc' };
  assert.deepEqual((await update(photo, 3, 'mcp-photo')).value.cover, photo);
  assert.equal((await update(link, 3, 'mcp-stale')).error.code, 'CONFLICT');

  // CLI link and clear; the CLI refuses missing, conflicting and unusable sources before calling Core.
  const urlSet = await json(f, ['folders', 'cover', folder.folderId, ...common, '--revision', '4', '--url', link.src]);
  assert.deepEqual(urlSet.cover, link);
  for (const invalid of [[], ['--file', file, '--url', link.src], ['--clear', '--url', link.src], ['--file', join(base, 'cover.txt')]])
    assert.equal((await json(f, ['folders', 'cover', folder.folderId, ...common, '--revision', '5', ...invalid], 1)).ok, false, invalid.join(' '));
  assert.equal((await json(f, ['folders', 'cover', folder.folderId, ...common, '--revision', '5', '--url', 'ftp://example.com/x.png'], 1)).ok, false);
  const cleared = await json(f, ['folders', 'cover', folder.folderId, ...common, '--revision', '5', '--clear']);
  assert.equal(cleared.cover, undefined);
  assert.equal((await listed()).cover, undefined);

  // A folder in Trash refuses cover edits, and a read-only grant cannot change a cover.
  const trashed = await json(f, ['folders', 'trash', folder.folderId, ...common, '--revision', '6']);
  assert.equal((await update(link, trashed.revision, 'trashed-cover')).ok, false);
  await json(f, ['access', 'enable', '--read-only']);
  const reader = await mcp(t, f);
  const denied = value(await reader.callTool({ name: 'clutter_folder_update', arguments: {
    spaceId: space.spaceId, folderId: folder.folderId, expectedRevision: trashed.revision, operationId: 'denied-cover', patch: { cover: link } } }));
  assert.equal(denied.error.code, 'FORBIDDEN');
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
    assert.equal(rows.find(row => row.id === 2).result.tools.length, 38);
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

test('installed CLI and named MCP move the same folder subtree within and between Spaces', async t => {
  const f = fixture();
  const a = await json(f, ['spaces', 'create', 'Move A']);
  const b = await json(f, ['spaces', 'create', 'Move B']);
  const folder = await json(f, ['folders', 'create', 'Projects', '--space', a.spaceId, '--emoji', '🍊']);
  const child = await json(f, ['folders', 'create', 'Design', '--space', a.spaceId, '--parent', folder.folderId]);
  const parent = await json(f, ['folders', 'create', 'Clients', '--space', b.spaceId]);
  const args = ['folders', 'move', folder.folderId, '--space', a.spaceId, '--to-space', 'Move B',
    '--parent', parent.folderId, '--revision', '1', '--operation-id', 'cli-move'];
  for (const flags of [[], ['--root', '--parent', parent.folderId]]) {
    const rejected = await json(f, ['folders', 'move', folder.folderId, '--space', a.spaceId, '--revision', '1', ...flags], 1);
    assert.equal(rejected.error.code, 'INVALID_ARGUMENT');
  }
  const moved = await json(f, args);
  assert.equal(moved.folderId, folder.folderId); assert.equal(moved.spaceId, b.spaceId);
  assert.equal(moved.parentFolderId, parent.folderId); assert.equal(moved.revision, 2);
  const client = await mcp(t, f);
  const schema = (await client.listTools()).tools.find(tool => tool.name === 'clutter_folder_move');
  assert.deepEqual(schema.inputSchema.required, ['spaceId', 'operationId', 'folderId', 'expectedRevision', 'destinationSpaceId', 'parentFolderId']);
  assert.equal(schema.annotations.readOnlyHint, false);
  const call = args => client.callTool({ name: 'clutter_folder_move', arguments: args }).then(value);
  const receipt = { spaceId: a.spaceId, folderId: folder.folderId, expectedRevision: 1, operationId: 'cli-move',
    destinationSpaceId: b.spaceId, parentFolderId: parent.folderId };
  assert.deepEqual((await call(receipt)).value, moved);
  assert.deepEqual(await json(f, args), moved);
  assert.equal((await json(f, ['folders', 'list', '--space', a.spaceId])).folders.length, 0);
  const targetRows = (await json(f, ['folders', 'list', '--space', b.spaceId])).folders;
  assert.equal(targetRows.find(row => row.folderId === child.folderId).parentFolderId, folder.folderId);
  const rooted = (await call({ ...receipt, spaceId: b.spaceId, operationId: 'mcp-root', expectedRevision: 2, parentFolderId: null })).value;
  assert.equal(rooted.parentFolderId, null); assert.equal(rooted.revision, 3);
  assert.equal((await call({ ...receipt, spaceId: b.spaceId, operationId: 'cycle', expectedRevision: 3,
    parentFolderId: child.folderId })).error.code, 'FOLDER_CYCLE');
  const inverse = await json(f, ['folders', 'move', folder.folderId, '--space', b.spaceId, '--to-space', a.spaceId,
    '--root', '--revision', '3', '--operation-id', 'restore-original-location']);
  assert.equal(inverse.spaceId, a.spaceId); assert.equal(inverse.createdAt, folder.createdAt);
  assert.deepEqual((await call({ ...receipt, spaceId: b.spaceId, expectedRevision: 3,
    operationId: 'restore-original-location', destinationSpaceId: a.spaceId, parentFolderId: null })).value, inverse);
  assert.equal((await json(f, ['folders', 'list', '--space', a.spaceId])).folders.find(item => item.folderId === child.folderId).parentFolderId,
    folder.folderId, 'UI Undo uses this same guarded inverse, including the subtree');
  await json(f, ['access', 'enable', '--read-only']);
  const reader = await mcp(t, f);
  assert.equal(value(await reader.callTool({ name: 'clutter_folder_move', arguments: {
    ...receipt, spaceId: b.spaceId, expectedRevision: 3, operationId: 'denied-move', parentFolderId: null,
  } })).error.code, 'FORBIDDEN');
});

test('installed sorting, manual order and resource dates share guarded Core operations with named MCP', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Sorted']);
  const folder = await json(f, ['folders', 'create', 'Projects', '--space', space.spaceId]);
  const client = await mcp(t, f);
  const call = (name, args) => client.callTool({ name, arguments: args }).then(value);
  const initial = await json(f, ['resources', 'list', '--space', space.spaceId]);
  assert.equal(initial.resources[0].createdAt, folder.createdAt);
  assert.equal(initial.resources[0].lastEditedAt, folder.updatedAt);
  assert.equal(initial.resources[0].lastOpenedAt, null);
  const sortArgs = ['folders', 'sort', '--space', space.spaceId, '--by', 'created', '--revision', '0', '--operation-id', 'sort-created'];
  const sorted = await json(f, sortArgs);
  assert.deepEqual(sorted.sort, { key: 'created', descending: true });
  assert.deepEqual(await json(f, sortArgs), sorted);
  const fromMcp = await call('clutter_collection_view_list', { spaceId: space.spaceId, area: 'notes' });
  assert.equal(fromMcp.value.views[0].sort.key, 'created');
  const manual = (await call('clutter_collection_view_update', { spaceId: space.spaceId, area: 'notes', parentFolderId: null,
    expectedRevision: 1, operationId: 'manual-order', sort: { key: 'manual', descending: false },
    manualOrder: [{ resourceType: 'folder', resourceId: folder.folderId }] })).value;
  const named = await json(f, ['folders', 'sort', '--space', space.spaceId, '--by', 'name', '--descending', '--revision', '2']);
  assert.deepEqual(named.manualOrder, manual.manualOrder);
  const cleared = await json(f, ['folders', 'order', '--space', space.spaceId, '--revision', '3', '--items', '']);
  assert.deepEqual(cleared.manualOrder, []);
  const reordered = await json(f, ['folders', 'order', '--space', space.spaceId, '--revision', '4', '--items', 'folder:' + folder.folderId]);
  assert.equal(reordered.manualOrder[0].resourceId, folder.folderId);
  const viewsBeforeInvalidOrder = await json(f, ['folders', 'sorts', '--space', space.spaceId]);
  await json(f, ['command', JSON.stringify({ apiVersion: 1, method: 'page.create', spaceId: space.spaceId,
    pageId: 'unfiled-note', kind: 'note', operationId: 'create-unfiled', properties: {}, content: pageContent('Unfiled', 'Kept in its Space') })]);
  assert.equal((await json(f, ['folders', 'order', '--space', space.spaceId, '--revision', '5',
    '--items', 'page:unfiled-note'], 1)).error.code, 'INVALID_ORDER');
  for (const parentFolderId of [null, folder.folderId]) {
    const rejected = await call('clutter_collection_view_update', { spaceId: space.spaceId, area: 'notes', parentFolderId,
      expectedRevision: parentFolderId ? 0 : 5, operationId: parentFolderId ? 'mcp-unfiled-child' : 'mcp-unfiled-root',
      sort: { key: 'manual', descending: false }, manualOrder: [{ resourceType: 'page', resourceId: 'unfiled-note' }] });
    assert.equal(rejected.error.code, 'INVALID_ORDER');
  }
  assert.deepEqual(await json(f, ['folders', 'sorts', '--space', space.spaceId]), viewsBeforeInvalidOrder);
  const listed = await json(f, ['command', JSON.stringify({ apiVersion: 1, method: 'page.list', spaceId: space.spaceId })]);
  assert.deepEqual(listed.pages.map(page => page.pageId), ['unfiled-note']);
  const readNote = await call('clutter_command', { apiVersion: 1, method: 'page.read', spaceId: space.spaceId, pageId: 'unfiled-note' });
  assert.equal(readNote.value.title, 'Unfiled');
  assert.equal((await json(f, ['folders', 'sort', '--space', space.spaceId, '--by', 'opened', '--revision', '0'], 1)).error.code, 'CONFLICT');
  const openedArgs = ['resources', 'opened', 'folder', folder.folderId, '--space', space.spaceId, '--operation-id', 'opened-folder'];
  const opened = await json(f, openedArgs);
  assert.ok(opened.lastOpenedAt); assert.equal(opened.lastEditedAt, folder.updatedAt);
  assert.deepEqual(await json(f, openedArgs), opened);
  const metadata = (await call('clutter_resource_metadata_list', { spaceId: space.spaceId })).value;
  assert.equal(metadata.resources[0].lastOpenedAt, opened.lastOpenedAt);
  const folderView = (await call('clutter_collection_view_update', { spaceId: space.spaceId, area: 'notes', parentFolderId: folder.folderId,
    expectedRevision: 0, operationId: 'inside-sort', sort: { key: 'opened', descending: true } })).value;
  assert.equal(folderView.revision, 1);
  assert.equal((await json(f, ['folders', 'sorts', '--space', space.spaceId])).views.length, 2);
  await json(f, ['access', 'enable', '--read-only']);
  const reader = await mcp(t, f);
  const read = await reader.callTool({ name: 'clutter_resource_metadata_list', arguments: { spaceId: space.spaceId } });
  assert.equal(value(read).ok, true);
  assert.equal(value(await reader.callTool({ name: 'clutter_collection_view_update', arguments: {
    spaceId: space.spaceId, area: 'notes', parentFolderId: null, expectedRevision: 5,
    operationId: 'denied-sorting', sort: { key: 'name', descending: false },
  } })).error.code, 'FORBIDDEN');
});

test('installed folder positional Move and named MCP share atomic placement and replay', async t => {
  const f = fixture(), space = await json(f, ['spaces', 'create', 'Drag']);
  const a = await json(f, ['folders', 'create', 'Alpha', '--space', space.spaceId]);
  const b = await json(f, ['folders', 'create', 'Beta', '--space', space.spaceId]);
  const nested = await json(f, ['folders', 'create', 'Nested', '--space', space.spaceId, '--parent', b.folderId]);
  const args = ['folders', 'move', a.folderId, '--space', space.spaceId, '--root', '--revision', '1',
    '--after', b.folderId, '--view-revision', '0', '--operation-id', 'drag-root-order'];
  const placed = await json(f, args);
  assert.equal(placed.revision, 1);
  const client = await mcp(t, f);
  const replay = value(await client.callTool({ name: 'clutter_folder_move', arguments: { spaceId: space.spaceId,
    folderId: a.folderId, expectedRevision: 1, destinationSpaceId: space.spaceId, parentFolderId: null, operationId: 'drag-root-order',
    position: { anchorFolderId: b.folderId, edge: 'after', expectedViewRevision: 0 } } }));
  assert.deepEqual(replay.value, placed);
  assert.deepEqual((await json(f, ['folders', 'sorts', '--space', space.spaceId])).views[0].manualOrder.map(item => item.resourceId), [b.folderId, a.folderId]);
  const moved = value(await client.callTool({ name: 'clutter_folder_move', arguments: { spaceId: space.spaceId,
    folderId: a.folderId, expectedRevision: 1, destinationSpaceId: space.spaceId, parentFolderId: b.folderId, operationId: 'drag-nested',
    position: { anchorFolderId: nested.folderId, edge: 'before', expectedViewRevision: 0 } } }));
  assert.equal(moved.ok, true); assert.equal(moved.value.parentFolderId, b.folderId);
  assert.equal((await json(f, ['folders', 'move', a.folderId, '--space', space.spaceId, '--root', '--revision', '2',
    '--before', b.folderId, '--view-revision', '0'], 1)).error.code, 'CONFLICT');
  assert.equal((await json(f, ['folders', 'list', '--space', space.spaceId])).folders.find(item => item.folderId === a.folderId).parentFolderId, b.folderId);
});

test('installed folder favorite commands and named MCP share the guarded folder patch', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Favorites']);
  const folder = await json(f, ['folders', 'create', 'Oranges', '--space', space.spaceId]);
  assert.equal(folder.favorite, false);
  const args = ['folders', 'favorite', folder.folderId, '--space', space.spaceId, '--revision', '1', '--operation-id', 'cli-favorite'];
  const favorite = await json(f, args);
  assert.equal(favorite.favorite, true); assert.equal(favorite.revision, 2);
  const human = await run(f, ['folders', 'list', '--space', space.spaceId]);
  assert.equal(human.code, 0); assert.match(human.out, /NAME\tFAVORITE/); assert.match(human.out, /Oranges\tYes/);
  const client = await mcp(t, f), tools = await client.listTools();
  const tool = tools.tools.find(tool => tool.name === 'clutter_folder_update');
  assert.equal(tool.inputSchema.properties.patch.properties.favorite.type, 'boolean');
  const call = input => client.callTool({ name: 'clutter_folder_update', arguments: { spaceId: space.spaceId, folderId: folder.folderId, ...input } }).then(value);
  assert.deepEqual((await call({ expectedRevision: 1, operationId: 'cli-favorite', patch: { favorite: true } })).value, favorite);
  const removed = (await call({ expectedRevision: 2, operationId: 'mcp-unfavorite', patch: { favorite: false } })).value;
  assert.equal(removed.favorite, false); assert.equal(removed.revision, 3);
  assert.deepEqual(await json(f, args), favorite);
  assert.equal((await json(f, ['folders', 'list', '--space', space.spaceId])).folders[0].favorite, false);
  const again = await json(f, ['folders', 'favorite', folder.folderId, '--space', space.spaceId, '--revision', '3']);
  const cleared = await json(f, ['folders', 'unfavorite', folder.folderId, '--space', space.spaceId, '--revision', String(again.revision)]);
  assert.equal(cleared.favorite, false);
  await json(f, ['access', 'enable', '--read-only']);
  const reader = await mcp(t, f);
  const denied = value(await reader.callTool({ name: 'clutter_folder_update', arguments: {
    spaceId: space.spaceId, folderId: folder.folderId, expectedRevision: cleared.revision, operationId: 'denied-favorite', patch: { favorite: true },
  } }));
  assert.equal(denied.error.code, 'FORBIDDEN');
});

test('folder Trash restore and permanent deletion share Core across installed CLI and named MCP', async t => {
  const f = fixture(), space = await json(f, ['spaces', 'create', 'Lifecycle']);
  const parent = await json(f, ['folders', 'create', 'Oranges', '--space', space.spaceId]);
  const child = await json(f, ['folders', 'create', 'Peaches', '--space', space.spaceId, '--parent', parent.folderId]);
  const client = await mcp(t, f);
  const call = (method, args) => client.callTool({ name: 'clutter_folder_' + method, arguments: { spaceId: space.spaceId, ...args } }).then(value);
  const tools = await client.listTools();
  assert.equal(tools.tools.find(tool => tool.name === 'clutter_folder_delete').annotations.destructiveHint, true);
  assert.equal(tools.tools.find(tool => tool.name === 'clutter_folder_list').inputSchema.properties.status.oneOf.length, 2);
  assert.equal(tools.tools.some(tool => /archive/i.test(tool.name)), false);
  const args = ['folders', 'trash', parent.folderId, '--space', space.spaceId, '--revision', '1', '--operation-id', 'trash'];
  const trash = await json(f, args);
  assert.equal(trash.status, 'trashed'); assert.equal(new Date(trash.trashedAt).toISOString(), trash.trashedAt);
  assert.deepEqual((await call('trash', { folderId: parent.folderId, expectedRevision: 1, operationId: 'trash' })).value, trash);
  assert.equal((await json(f, ['folders', 'list', '--space', space.spaceId])).folders.length, 0);
  const inactive = (await call('list', { area: 'notes', status: 'trashed' })).value.folders;
  assert.equal(inactive.length, 2); assert.equal(inactive.find(folder => folder.folderId === child.folderId).status, 'trashed');
  const human = await run(f, ['folders', 'list', '--space', space.spaceId, '--status', 'trashed']);
  assert.equal(human.code, 0); assert.ok(human.out.includes('TRASHED AT')); assert.ok(human.out.includes(trash.trashedAt)); assert.ok(!human.out.includes('ARCHIVED'));
  const restored = await json(f, ['folders', 'restore', parent.folderId, '--space', space.spaceId, '--revision', String(trash.revision)]);
  assert.equal(restored.status, 'active'); assert.equal(restored.trashedAt, undefined);
  assert.equal((await call('delete', { folderId: parent.folderId, expectedRevision: restored.revision, confirmationName: 'Oranges', operationId: 'not-trash' })).error.code, 'FOLDER_NOT_TRASHED');
  const trashAgain = await json(f, ['folders', 'trash', parent.folderId, '--space', space.spaceId, '--revision', String(restored.revision)]);
  const purgeArgs = ['folders', 'delete', parent.folderId, '--space', space.spaceId, '--revision', String(trashAgain.revision), '--confirm-name', 'Oranges', '--operation-id', 'purge'];
  const deleted = await json(f, purgeArgs);
  assert.equal(deleted.deletedFolders, 2); assert.deepEqual(await json(f, purgeArgs), deleted);
  assert.deepEqual((await call('delete', { folderId: parent.folderId, expectedRevision: trashAgain.revision, confirmationName: 'Oranges', operationId: 'purge' })).value, deleted);
  assert.equal((await json(f, ['folders', 'list', '--space', space.spaceId, '--status', 'all'])).folders.length, 0);
  assert.equal((await call('create', { area: 'notes', name: 'Oranges', parentFolderId: null, operationId: parent.operationId })).error.code, 'FOLDER_DELETED');
  await json(f, ['access', 'enable', '--read-only']); const reader = await mcp(t, f);
  const denied = value(await reader.callTool({ name: 'clutter_folder_restore', arguments: { spaceId: space.spaceId, folderId: parent.folderId, expectedRevision: 1, operationId: 'denied' } }));
  assert.equal(denied.error.code, 'FORBIDDEN');
});

test('installed Inbox task CLI and named MCP complete and reopen the same task page', async t => {
  const f = fixture(), space = await json(f, ['spaces', 'create', 'Task peers']);
  const flags = ['--space', space.spaceId];
  const createArgs = ['tasks', 'create', 'Review designs', '--body', 'Keep the brief\nKeep the references',
    '--operation-id', 'installed-task-create', ...flags];
  const created = await json(f, createArgs);
  assert.deepEqual(await json(f, createArgs), created);
  const client = await mcp(t, f);
  const call = async (name, args) => value(await client.callTool({ name, arguments: args }));
  const read = { spaceId: space.spaceId, pageId: created.pageId };
  const initial = (await call('clutter_page_read', read)).value;
  assert.equal(initial.task.noteId, null);
  assert.equal(initial.task.pageEnabled, true);
  const completeArgs = ['tasks', 'complete', created.pageId, '--head', initial.head, '--operation-id', 'installed-task-complete', ...flags];
  const complete = await json(f, completeArgs);
  assert.deepEqual((await call('clutter_task_update', { ...read, expectedHead: initial.head,
    operationId: 'installed-task-complete', completed: true })).value, complete);
  const completed = (await call('clutter_page_read', read)).value;
  assert.equal(completed.task.completed, true);
  assert.deepEqual(completed.content, initial.content);
  const reopened = (await call('clutter_task_update', { ...read, expectedHead: complete.head,
    operationId: 'installed-task-reopen', completed: false })).value;
  assert.deepEqual(await json(f, ['tasks', 'reopen', created.pageId, '--head', complete.head,
    '--operation-id', 'installed-task-reopen', ...flags]), reopened);
  assert.deepEqual(await json(f, completeArgs), complete, 'Old completion replays without completing it again');
  const current = await json(f, ['pages', 'read', created.pageId, ...flags]);
  assert.equal(current.head, reopened.head);
  assert.equal(current.task.completed, false);
  assert.deepEqual(current.content, initial.content);
  const stale = await json(f, ['tasks', 'complete', created.pageId, '--head', initial.head, ...flags], 1);
  assert.equal(stale.error.code, 'CONFLICT');
  assert.match(stale.error.message, /current head/);
});

test('installed selected-note task creation shares atomic placement and retry with named MCP', async t => {
  const f = fixture(), space = await json(f, ['spaces', 'create', 'Task destinations']);
  const flags = ['--space', space.spaceId];
  const note = await json(f, ['pages', 'create', 'Brief', '--body', 'Keep this note', ...flags]);
  const createArgs = ['tasks', 'create', 'Review', '--body', 'Independent task body', '--note', note.pageId,
    '--note-head', note.head, '--operation-id', 'selected-task-create', ...flags];
  const created = await json(f, createArgs);
  const client = await mcp(t, f), call = async (name, args) => value(await client.callTool({ name, arguments: args }));
  const destination = await json(f, ['pages', 'read', note.pageId, ...flags]);
  const block = destination.content.value.content.at(-1);
  assert.equal(block.type, 'task_block'); assert.equal(block.attrs.taskId, created.pageId);
  assert.equal(destination.content.value.content[1].content[0].text, 'Keep this note');
  const task = (await call('clutter_page_read', { spaceId: space.spaceId, pageId: created.pageId })).value;
  assert.equal(task.title, 'Review'); assert.equal(task.task.noteId, note.pageId); assert.equal(task.task.pageEnabled, true);
  assert.equal(task.content.value.content[1].content[0].text, 'Independent task body');
  const wire = { spaceId: space.spaceId, pageId: created.pageId, kind: 'task', operationId: 'selected-task-create',
    content: pageContent('Review', 'Independent task body'), properties: {},
    inNote: { noteId: note.pageId, expectedHead: note.head, blockId: block.attrs.blockId } };
  assert.deepEqual((await call('clutter_page_create', wire)).value, created);
  assert.deepEqual(await json(f, createArgs), created);
  const stale = await json(f, ['tasks', 'create', 'Stale', '--note', note.pageId, '--note-head', note.head,
    '--operation-id', 'stale-task-create', ...flags], 1);
  assert.equal(stale.error.code, 'CONFLICT'); assert.match(stale.error.message, /destination note/);
  for (const extra of [['--note', note.pageId], ['--note-head', note.head]])
    assert.equal((await json(f, ['tasks', 'create', 'Invalid', ...extra, ...flags], 1)).error.code, 'INVALID_ARGUMENT');
  const before = await json(f, ['pages', 'list', ...flags]);
  const forbidden = await call('clutter_page_create', { ...wire, pageId: 'nested-task', operationId: 'nested-task-create',
    inNote: { noteId: task.pageId, expectedHead: task.head, blockId: 'nested-slot' } });
  assert.equal(forbidden.error.code, 'NOTE_REQUIRED');
  assert.deepEqual(await json(f, ['pages', 'list', ...flags]), before);
});

test('installed task moves share note and cross-Space Inbox placement with named and generic MCP', async t => {
  const f = fixture(), source = await json(f, ['spaces', 'create', 'Task source']), destination = await json(f, ['spaces', 'create', 'Task target']);
  const a = await json(f, ['pages', 'create', 'Source note', '--space', source.spaceId]);
  const b = await json(f, ['pages', 'create', 'Target note', '--space', destination.spaceId]);
  const created = await json(f, ['tasks', 'create', 'Review', '--body', 'Retain this task body', '--note', a.pageId, '--note-head', a.head, '--space', source.spaceId]);
  const task = await json(f, ['pages', 'read', created.pageId, '--space', source.spaceId]);
  const sourceNote = await json(f, ['pages', 'read', a.pageId, '--space', source.spaceId]);
  const args = ['tasks', 'move', task.pageId, '--head', task.head, '--space', source.spaceId,
    '--from-note', a.pageId, '--from-note-head', sourceNote.head, '--to-space', destination.spaceId,
    '--note', b.pageId, '--note-head', b.head, '--operation-id', 'installed-move'];
  const result = await json(f, args);
  const target = await json(f, ['pages', 'read', b.pageId, '--space', destination.spaceId]);
  const block = target.content.value.content.at(-1);
  assert.equal(block.attrs.taskId, task.pageId);
  const client = await mcp(t, f), call = async (name, arguments_) => value(await client.callTool({ name, arguments: arguments_ }));
  const request = { spaceId: source.spaceId, pageId: task.pageId, expectedHead: task.head, operationId: 'installed-move',
    fromNote: { noteId: a.pageId, expectedHead: sourceNote.head }, destinationSpaceId: destination.spaceId,
    inNote: { noteId: b.pageId, expectedHead: b.head, blockId: block.attrs.blockId } };
  assert.deepEqual((await call('clutter_task_move', request)).value, result);
  assert.deepEqual((await call('clutter_command', { apiVersion: 1, method: 'task.move', ...request })).value, result);
  assert.deepEqual(await json(f, args), result);
  assert.equal((await json(f, ['pages', 'read', task.pageId, '--space', source.spaceId], 1)).error.code, 'NOT_FOUND');
  const moved = await json(f, ['pages', 'read', task.pageId, '--space', destination.spaceId]);
  assert.deepEqual(moved.content, task.content); assert.equal(moved.task.noteId, b.pageId);
  assert.equal((await json(f, ['pages', 'read', a.pageId, '--space', source.spaceId])).content.value.content.some(b => b.type === 'task_block'), false);
  const back = { spaceId: destination.spaceId, pageId: task.pageId, expectedHead: moved.head, operationId: 'back-inbox',
    fromNote: { noteId: b.pageId, expectedHead: target.head }, destinationSpaceId: source.spaceId, inNote: null };
  const returned = (await call('clutter_task_move', back)).value;
  assert.deepEqual(await json(f, ['tasks', 'move', task.pageId, '--space', destination.spaceId, '--head', moved.head,
    '--from-note', b.pageId, '--from-note-head', target.head, '--to-space', source.spaceId, '--inbox', '--operation-id', 'back-inbox']), returned);
  const inbox = await json(f, ['pages', 'read', task.pageId, '--space', source.spaceId]);
  assert.equal(inbox.task.noteId, null); assert.equal(inbox.task.pageEnabled, true); assert.deepEqual(inbox.content, task.content);
  const invalid = await json(f, ['tasks', 'move', task.pageId, '--space', source.spaceId, '--head', inbox.head, '--inbox', '--note', a.pageId, '--note-head', a.head], 1);
  assert.equal(invalid.error.code, 'INVALID_ARGUMENT');
  await json(f, ['access', 'enable', '--read-only']); const reader = await mcp(t, f);
  const denied = value(await reader.callTool({ name: 'clutter_task_move', arguments: { ...back, operationId: 'denied' } }));
  assert.equal(denied.error.code, 'FORBIDDEN');
});

test('installed task queries share Inbox, day, note, Focus, paging and read-only admission across human CLI and MCP', async t => {
  const f = fixture(), space = await json(f, ['spaces', 'create', 'Task queries']), target = await json(f, ['spaces', 'create', 'Empty queries']);
  const flags = ['--space', space.spaceId], now = '2030-03-12T00:00:00.000Z', timeZone = 'Asia/Kolkata';
  const context = ['--now', now, '--time-zone', timeZone];
  const note = await json(f, ['pages', 'create', 'Owner note', ...flags]);
  await json(f, ['tasks', 'create', 'Undated', '--page-id', 'a-inbox', ...flags]);
  await json(f, ['tasks', 'create', 'Due today', '--page-id', 'b-due', '--due', '2030-03-12', ...flags]);
  const client = await mcp(t, f), call = async (name, args) => value(await client.callTool({ name, arguments: args }));
  await call('clutter_page_create', { spaceId: space.spaceId, pageId: 'c-note', kind: 'task', operationId: 'note-task', due: { type: 'date', date: '2030-03-11' },
    inNote: { noteId: note.pageId, expectedHead: note.head, blockId: 'query-slot' } });
  const request = { spaceId: space.spaceId, filter: { type: 'inbox' }, now, timeZone, limit: 1 };
  const first = await json(f, ['tasks', 'list', '--inbox', '--limit', '1', ...context, ...flags]);
  assert.deepEqual(first.tasks.map(row => row.pageId), ['a-inbox']); assert.equal(first.next, 'a-inbox');
  assert.deepEqual((await call('clutter_task_list', request)).value, first);
  assert.deepEqual((await call('clutter_command', { apiVersion: 1, method: 'task.list', ...request })).value, first);
  const last = await json(f, ['tasks', 'list', '--inbox', '--limit', '1', '--after', first.next, ...context, ...flags]);
  assert.deepEqual(last.tasks.map(row => row.pageId), ['b-due']); assert.equal(last.next, undefined);
  const focus = (await call('clutter_task_list', { ...request, limit: 50, filter: { type: 'focus' } })).value;
  assert.deepEqual(focus.tasks.map(row => row.pageId), ['b-due', 'c-note']);
  const human = await run(f, ['tasks', 'list', '--focus', ...context, ...flags]); assert.equal(human.code, 0, human.err);
  assert.match(human.out, /TASK ID\tCOMPLETED/); assert.match(human.out, /Due today/);
  const noteTasks = await json(f, ['tasks', 'list', '--note', note.pageId, ...context, ...flags]);
  assert.deepEqual(noteTasks.tasks.map(row => row.pageId), ['c-note']);
  assert.deepEqual((await json(f, ['tasks', 'list', '--day', '2030-03-12', ...context, ...flags])).tasks.map(row => row.pageId), ['b-due']);
  const complete = await call('clutter_task_update', { spaceId: space.spaceId, pageId: 'c-note', expectedHead: noteTasks.tasks[0].head, completed: true, operationId: 'done' });
  assert.equal(complete.ok, true);
  assert.deepEqual((await call('clutter_task_list', { ...request, limit: 50, filter: { type: 'focus' } })).value.tasks.map(row => row.pageId), ['b-due']);
  const metadata = (await call('clutter_page_metadata_list', { spaceId: space.spaceId })).value.metadata.find(row => row.pageId === note.pageId);
  const trashed = (await call('clutter_page_trash', { spaceId: space.spaceId, pageId: note.pageId, expectedRevision: metadata.revision, operationId: 'trash-note' })).value;
  assert.deepEqual((await call('clutter_task_list', { ...request, limit: 50, filter: { type: 'all' } })).value.tasks.map(row => row.pageId), ['a-inbox', 'b-due']);
  await call('clutter_page_restore', { spaceId: space.spaceId, pageId: note.pageId, expectedRevision: trashed.revision, operationId: 'restore-note' });
  assert.deepEqual((await call('clutter_task_list', { ...request, limit: 50, filter: { type: 'note', noteId: note.pageId }, completed: true })).value.tasks.map(row => row.pageId), ['c-note']);
  assert.deepEqual((await call('clutter_task_list', { ...request, spaceId: target.spaceId, filter: { type: 'all' } })).value.tasks, []);
  assert.equal((await json(f, ['tasks', 'list', '--inbox', '--focus', ...flags], 1)).error.code, 'INVALID_ARGUMENT');
  assert.equal((await call('clutter_task_list', { ...request, filter: { type: 'focus' }, completed: true })).error.code, 'INVALID_REQUEST');
  await json(f, ['access', 'enable', '--read-only']); const reader = await mcp(t, f);
  const tools = (await reader.listTools()).tools; assert.equal(tools.find(row => row.name === 'clutter_task_list').annotations.readOnlyHint, true);
  assert.deepEqual(value(await reader.callTool({ name: 'clutter_task_list', arguments: request })).value, first);
  assert.equal(value(await reader.callTool({ name: 'clutter_task_update', arguments: { spaceId: space.spaceId, pageId: 'a-inbox', expectedHead: first.tasks[0].head, completed: true, operationId: 'denied' } })).error.code, 'FORBIDDEN');
});

test('installed task repeat create, configure, completion and clear share Core with named and generic MCP', async t => {
  const f = fixture(), space = await json(f, ['spaces', 'create', 'Repeating tasks']), flags = ['--space', space.spaceId];
  const rule = { frequency: 'monthly', interval: 1 };
  const create = ['tasks', 'create', 'Review', '--body', 'Preserve this body', '--due', '2100-01-31', '--repeat', JSON.stringify(rule), '--operation-id', 'repeat-create', ...flags];
  const created = await json(f, create); assert.deepEqual(await json(f, create), created);
  const read = () => json(f, ['pages', 'read', created.pageId, ...flags]);
  const before = await read(), client = await mcp(t, f), call = async (name, args) => value(await client.callTool({ name, arguments: args }));
  const request = { spaceId: space.spaceId, pageId: created.pageId, expectedHead: before.head, operationId: 'complete-repeat', completed: true };
  const result = (await call('clutter_task_update', request)).value;
  const complete = ['tasks', 'complete', created.pageId, '--head', before.head, '--operation-id', request.operationId, ...flags];
  assert.deepEqual(await json(f, complete), result);
  assert.deepEqual((await call('clutter_command', { apiVersion: 1, method: 'task.update', ...request })).value, result);
  const next = await read(); assert.deepEqual(next.task.due, { type: 'date', date: '2100-02-28' });
  assert.equal(next.task.completed, false); assert.deepEqual(next.content, before.content);
  assert.deepEqual(next.task.repeat.anchor, before.task.due);
  const configured = await json(f, ['tasks', 'repeat', created.pageId, '--head', next.head, '--rule', JSON.stringify({ ...rule, interval: 3 }), '--operation-id', 'quarterly', ...flags]);
  assert.deepEqual((await call('clutter_task_update', { ...request, completed: undefined, expectedHead: next.head, operationId: 'quarterly', repeat: { ...rule, interval: 3 } })).value, configured);
  const stopped = await json(f, ['tasks', 'repeat', created.pageId, '--head', configured.head, '--clear', '--operation-id', 'stop-repeat', ...flags]);
  assert.equal((await read()).task.repeat, undefined);
  assert.deepEqual((await read()).task.due, next.task.due);
  assert.deepEqual((await call('clutter_task_update', { spaceId: space.spaceId, pageId: created.pageId, expectedHead: configured.head, operationId: 'stop-repeat', repeat: null })).value, stopped);
  assert.deepEqual(await json(f, complete), result); assert.equal((await read()).head, stopped.head);
  const invalid = await json(f, ['tasks', 'repeat', created.pageId, '--head', stopped.head, '--rule', '{}', '--clear', ...flags], 1);
  assert.equal(invalid.error.code, 'INVALID_ARGUMENT');
});

test('installed task due dates share guarded create, update and clear with named and generic MCP', async t => {
  const f = fixture(), space = await json(f, ['spaces', 'create', 'Task dates']), flags = ['--space', space.spaceId];
  const createArgs = ['tasks', 'create', 'Review', '--body', 'Preserve this body', '--due', '2026-12-27', '--operation-id', 'date-create', ...flags];
  const created = await json(f, createArgs); assert.deepEqual(await json(f, createArgs), created);
  const read = async () => json(f, ['pages', 'read', created.pageId, ...flags]);
  const initial = await read(); assert.deepEqual(initial.task.due, { type: 'date', date: '2026-12-27' });
  const client = await mcp(t, f), call = async (name, args) => value(await client.callTool({ name, arguments: args }));
  const due = { type: 'time', at: '2026-12-27T03:30:00.000Z', timeZone: 'Asia/Kolkata' };
  const request = { spaceId: space.spaceId, pageId: created.pageId, expectedHead: initial.head, operationId: 'set-time', due };
  const timed = (await call('clutter_task_update', request)).value;
  const timedArgs = ['tasks', 'due', created.pageId, '--head', initial.head, '--due-at', due.at, '--time-zone', due.timeZone, '--operation-id', 'set-time', ...flags];
  assert.deepEqual(await json(f, timedArgs), timed);
  assert.deepEqual((await call('clutter_command', { apiVersion: 1, method: 'task.update', ...request })).value, timed);
  assert.deepEqual((await read()).task.due, due);
  const completed = await json(f, ['tasks', 'complete', created.pageId, '--head', timed.head, ...flags]);
  assert.deepEqual((await read()).task.due, due);
  const cleared = await json(f, ['tasks', 'due', created.pageId, '--head', completed.head, '--clear', '--operation-id', 'clear-due', ...flags]);
  assert.deepEqual((await call('clutter_task_update', { spaceId: space.spaceId, pageId: created.pageId, expectedHead: completed.head, operationId: 'clear-due', due: null })).value, cleared);
  const current = await read(); assert.equal(current.task.due, undefined); assert.equal(current.task.completed, true); assert.deepEqual(current.content, initial.content);
  assert.deepEqual(await json(f, timedArgs), timed); assert.equal((await read()).head, cleared.head);
  const stale = await json(f, ['tasks', 'due', created.pageId, '--head', initial.head, '--due', '2026-12-28', ...flags], 1);
  assert.equal(stale.error.code, 'CONFLICT');
  for (const extra of [['--due', '2026-12-27', '--clear'], ['--due-at', due.at], ['--due', '2026-12-27', '--time-zone', 'UTC']])
    assert.equal((await json(f, ['tasks', 'due', created.pageId, '--head', cleared.head, ...extra, ...flags], 1)).error.code, 'INVALID_ARGUMENT');
  const malformed = await call('clutter_task_update', { ...request, operationId: 'bad-zone', expectedHead: cleared.head, due: { ...due, timeZone: 'Unknown/Zone' } });
  assert.equal(malformed.error.code, 'INVALID_REQUEST');
  await json(f, ['access', 'enable', '--read-only']); const reader = await mcp(t, f);
  const denied = value(await reader.callTool({ name: 'clutter_task_update', arguments: { ...request, operationId: 'denied', expectedHead: cleared.head } }));
  assert.equal(denied.error.code, 'FORBIDDEN');
});

test('installed page CLI, named MCP and resource dates use one profile owner', async t => {
  const f = fixture(), space = await json(f, ['spaces', 'create', 'Note peers']), flags = ['--space', space.spaceId];
  const createArgs = ['pages', 'create', 'Draft', '--body', 'Paragraph one\nParagraph two', '--operation-id', 'installed-page-create', ...flags];
  const created = await json(f, createArgs);
  assert.deepEqual(await json(f, createArgs), created);
  const client = await mcp(t, f), call = async (name, args) => value(await client.callTool({ name, arguments: args }));
  const readArgs = { spaceId: space.spaceId, pageId: created.pageId };
  const note = (await call('clutter_page_read', readArgs)).value;
  assert.equal(note.title, 'Draft'); assert.equal(note.content.value.content.length, 3);
  const dates = (await json(f, ['resources', 'list', ...flags])).resources[0];
  assert.ok(dates.createdAt); assert.equal(dates.lastOpenedAt, null);
  const content = structuredClone(note.content); content.value.content[0].content = [{ type: 'text', text: 'Edited' }];
  const request = { ...readArgs, expectedHead: created.head, operationId: 'installed-page-edit', patch: { content } };
  const edited = (await call('clutter_page_update', request)).value;
  const editArgs = ['pages', 'edit', created.pageId, '--head', created.head, '--patch', JSON.stringify(request.patch), '--operation-id', request.operationId, ...flags];
  assert.deepEqual(await json(f, editArgs), edited);
  assert.equal((await json(f, ['pages', 'read', created.pageId, ...flags])).title, 'Edited');
  assert.equal((await json(f, ['pages', 'read', created.pageId, '--at-sequence', String(created.sequence), ...flags])).title, 'Draft');
  assert.deepEqual((await call('clutter_page_list', { spaceId: space.spaceId })).value, await json(f, ['pages', 'list', ...flags]));
  assert.deepEqual((await call('clutter_resource_metadata_list', { spaceId: space.spaceId })).value, await json(f, ['resources', 'list', ...flags]));
  const titleArgs = ['pages', 'edit', created.pageId, '--head', edited.head, '--title', 'Retitled', '--operation-id', 'installed-title', ...flags];
  const retitled = await json(f, titleArgs);
  assert.deepEqual(await json(f, titleArgs), retitled);
  const saved = (await call('clutter_page_read', readArgs)).value;
  assert.equal(saved.title, 'Retitled');
  assert.deepEqual(saved.content.value.content.slice(1), note.content.value.content.slice(1));
  assert.deepEqual(saved.content.value.content[0].attrs, note.content.value.content[0].attrs);
  const historical = (await call('clutter_page_read', { ...readArgs, atHead: edited.head })).value;
  assert.equal(historical.title, 'Edited');
  assert.deepEqual(await json(f, ['pages', 'read', created.pageId, '--at-head', edited.head, ...flags]), historical);
  const initialMetadata = await json(f, ['pages', 'metadata', ...flags]);
  assert.deepEqual(initialMetadata.metadata, [{ ...readArgs, revision: 1, parentFolderId: null, description: null, icon: null, favorite: false, role: 'note', day: null }]);
  const descriptionArgs = ['pages', 'description', created.pageId, 'About this note', '--revision', '1', '--operation-id', 'installed-description', ...flags];
  const description = await json(f, descriptionArgs);
  assert.equal(description.revision, 2);
  assert.deepEqual(await json(f, descriptionArgs), description);
  assert.deepEqual((await call('clutter_page_metadata_list', { spaceId: space.spaceId })).value, await json(f, ['pages', 'metadata', ...flags]));
  const cleared = (await call('clutter_page_metadata_update', { ...readArgs, expectedRevision: 2,
    operationId: 'installed-clear', patch: { description: null } })).value;
  assert.equal(cleared.description, null);
  assert.equal(cleared.revision, 3);
  const icon = await json(f, ['pages', 'icon', created.pageId, '--emoji', '🍋', '--revision', '3', ...flags, '--operation-id', 'installed-note-icon']);
  assert.equal(icon.icon.emoji, '🍋');
  assert.equal(icon.description, null);
  assert.equal(icon.revision, 4);
  assert.deepEqual((await call('clutter_page_metadata_list', { spaceId: space.spaceId })).value, await json(f, ['pages', 'metadata', ...flags]));
  const png = join(base, 'note-icon.png'); writeFileSync(png, screenshotPng(4, 3));
  const upload = await json(f, ['pages', 'icon', created.pageId, '--file', png, '--revision', '4', ...flags, '--operation-id', 'installed-note-upload']);
  assert.equal((await call('clutter_page_icon_read', { ...readArgs, hash: upload.icon.hash })).value.payload, readFileSync(png).toString('base64'));
  const clearIcon = (await call('clutter_page_metadata_update', { ...readArgs, expectedRevision: 5,
    operationId: 'installed-clear-icon', patch: { icon: null, description: 'From MCP' } })).value;
  assert.equal(clearIcon.icon, null);
  assert.equal(clearIcon.description, 'From MCP');
  assert.equal(clearIcon.revision, 6);
  const favoriteArgs = ['pages','favorite',created.pageId,'--revision','6','--operation-id','favorite-note',...flags];
  const favorite = await json(f,favoriteArgs);
  assert.equal(favorite.favorite,true); assert.equal(favorite.revision,7);
  assert.equal(favorite.description,'From MCP');
  assert.deepEqual(await json(f,favoriteArgs),favorite);
  const unfavorite = (await call('clutter_page_metadata_update', {...readArgs, expectedRevision:7, operationId:'unfavorite-note', patch:{favorite:false}})).value;
  assert.equal(unfavorite.favorite,false); assert.equal(unfavorite.revision,8);
  assert.deepEqual(await json(f,['pages','unfavorite',created.pageId,'--revision','7','--operation-id','unfavorite-note',...flags]),unfavorite);
  assert.deepEqual((await call('clutter_page_metadata_list',{spaceId:space.spaceId})).value, await json(f,['pages','metadata',...flags]));
  assert.deepEqual((await call('clutter_page_read', readArgs)).value, saved);
  const linked = { provider: 'link', src: 'https://example.test/installed-cover.png' };
  const coverRequest = { ...readArgs, expectedHead: saved.head, operationId: 'installed-linked-cover', patch: { cover: linked } };
  const coverSaved = (await call('clutter_page_update', coverRequest)).value;
  assert.deepEqual(await json(f, ['pages', 'edit', created.pageId, '--head', saved.head, '--patch', JSON.stringify(coverRequest.patch), '--operation-id', coverRequest.operationId, ...flags]), coverSaved);
  const coverRead = await json(f, ['pages', 'read', created.pageId, ...flags]);
  assert.deepEqual(coverRead, (await call('clutter_page_read', readArgs)).value);
  assert.deepEqual(coverRead.cover, linked);
  // The page list carries the cover too, the same through the installed CLI and MCP.
  const listed = (pages) => pages.pages.find((page) => page.pageId === created.pageId).cover;
  assert.deepEqual(listed(await json(f, ['pages', 'list', ...flags])), linked);
  assert.deepEqual(listed((await call('clutter_page_list', { spaceId: space.spaceId })).value), linked);
  assert.deepEqual(coverRead.content, saved.content);
  assert.equal((await call('clutter_page_read', { ...readArgs, atHead: saved.head })).value.cover, undefined);
  const rename = await json(f, ['pages', 'rename', created.pageId, 'New name', '--head', coverSaved.head, '--operation-id', 'installed-rename', ...flags]);
  const combinedArgs = ['pages', 'edit', created.pageId, '--head', rename.head, '--title', 'Combined', '--description', 'Combined description', '--emoji', '🍋', '--revision', '8', '--operation-id', 'installed-combined-edit', ...flags];
  const combined = await json(f, combinedArgs);
  assert.equal(combined.metadata.revision, 9);
  assert.deepEqual((await call('clutter_page_update', { ...readArgs, expectedHead: rename.head, operationId: 'installed-combined-edit', patch: { title: 'Combined' }, metadata: { expectedRevision: 8, patch: { description: 'Combined description', icon: { type: 'emoji', emoji: '🍋' } } } })).value, combined);
  assert.deepEqual(await json(f, combinedArgs), combined);
  const final = (await call('clutter_page_read', readArgs)).value;
  assert.deepEqual(final.cover, linked); assert.deepEqual(final.content.value.content.slice(1), saved.content.value.content.slice(1));
  await json(f, ['access', 'enable', '--read-only']); const reader = await mcp(t, f);
  const denied = value(await reader.callTool({ name: 'clutter_page_update', arguments: { ...request, expectedHead: retitled.head, operationId: 'denied' } }));
  assert.equal(denied.error.code, 'FORBIDDEN');
  assert.equal((await json(f, ['pages', 'create', 'Denied', ...flags], 1)).error.code, 'FORBIDDEN');
});

test('installed CLI and MCP show, hide, reset and report folder properties through the same Core as the app', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Properties']);
  const folder = await json(f, ['folders', 'create', 'Fruit', '--space', space.spaceId]);
  const common = ['--space', space.spaceId, '--parent', folder.folderId];
  const client = await mcp(t, f);
  const tools = (await client.listTools()).tools;
  assert.ok(/properties/i.test(tools.find(tool => tool.name === 'clutter_collection_view_update').description));
  const viewOf = async () => (await json(f, ['folders', 'sorts', '--space', space.spaceId])).views.find(item => item.parentFolderId === folder.folderId);

  // Nothing saved: the report is the folder default (Name locked; Description, Last edited and Cover image on).
  const initial = await json(f, ['folders', 'properties', ...common]);
  assert.deepEqual(initial.visible, ['name', 'description', 'updated', 'cover']);
  assert.deepEqual(initial.locked, ['name']);
  assert.deepEqual(initial.available, ['name', 'description', 'created', 'updated', 'opened', 'cover']);
  assert.deepEqual(initial.sortable, ['name', 'created', 'updated', 'opened']);
  assert.equal(initial.revision, 0);

  // The CLI turns Last opened on and Cover image off for every layout; the saved choice holds only what differs from the default.
  const shown = await json(f, ['folders', 'set-properties', ...common, '--revision', '0', '--show', 'opened', '--hide', 'cover', '--operation-id', 'cli-properties']);
  assert.deepEqual(shown.properties, { visibility: { opened: true, cover: false } });
  assert.equal(shown.revision, 1);
  assert.deepEqual(await json(f, ['folders', 'set-properties', ...common, '--revision', '0', '--show', 'opened', '--hide', 'cover', '--operation-id', 'cli-properties']), shown, 'replay returns the original receipt');
  assert.deepEqual((await viewOf()).properties, shown.properties);
  assert.deepEqual((await json(f, ['folders', 'properties', ...common])).visible, ['name', 'description', 'updated', 'opened']);
  // Turning something back to its default removes the entry. Name cannot be hidden.
  const back = await json(f, ['folders', 'set-properties', ...common, '--revision', '1', '--show', 'cover', '--hide', 'name', '--operation-id', 'cli-back']);
  assert.deepEqual(back.properties, { visibility: { opened: true } });

  // MCP reads the same choice and changes it with the same command; the CLI report follows.
  const listed = value(await client.callTool({ name: 'clutter_collection_view_list', arguments: { spaceId: space.spaceId, area: 'notes' } })).value.views;
  assert.deepEqual(listed.find(item => item.parentFolderId === folder.folderId).properties, { visibility: { opened: true } });
  const viaMcp = value(await client.callTool({ name: 'clutter_collection_view_update', arguments: { spaceId: space.spaceId, area: 'notes', parentFolderId: folder.folderId,
    expectedRevision: 2, operationId: 'mcp-properties', properties: { visibility: { description: false }, order: ['cover', 'name'] } } })).value;
  assert.deepEqual(viaMcp.properties, { visibility: { description: false }, order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] });
  assert.equal(viaMcp.sort.key, 'updated', 'a properties-only change leaves the sort alone');
  const viaCli = await json(f, ['folders', 'properties', ...common]);
  assert.deepEqual(viaCli.available, ['cover', 'name', 'description', 'created', 'updated', 'opened']);
  assert.deepEqual(viaCli.visible, ['cover', 'name', 'updated']);
  // Unknown ids and the old per-layout shape are refused by the CLI and by Core.
  assert.equal((await json(f, ['folders', 'set-properties', ...common, '--revision', '3', '--show', 'size'], 1)).error.code, 'INVALID_ARGUMENT');
  for (const properties of [{ visibility: { size: true } }, { table: { opened: true } }])
    assert.equal(value(await client.callTool({ name: 'clutter_collection_view_update', arguments: { spaceId: space.spaceId, area: 'notes', parentFolderId: folder.folderId,
      expectedRevision: 3, operationId: 'mcp-bad', properties } })).error.code, 'INVALID_REQUEST');

  // Reset clears the properties and the order; a sort change through the CLI keeps the choices.
  const reset = await json(f, ['folders', 'set-properties', ...common, '--revision', '3', '--reset', '--operation-id', 'cli-reset']);
  assert.equal(reset.properties, undefined);
  const sorted = await json(f, ['folders', 'sort', ...common, '--revision', '4', '--by', 'name', '--operation-id', 'cli-sort']);
  assert.equal(sorted.properties, undefined);
  assert.equal(sorted.sort.key, 'name');

  // --order arranges the properties: the saved order is the whole resolved order, it is reported with the properties, and a
  // reset clears it.
  const ordered = await json(f, ['folders', 'set-properties', ...common, '--revision', '5', '--order', 'cover,updated', '--operation-id', 'cli-order']);
  assert.deepEqual(ordered.properties, { order: ['cover', 'updated', 'name', 'description', 'created', 'opened'] });
  const report = await json(f, ['folders', 'properties', ...common]);
  assert.deepEqual(report.available, ['cover', 'updated', 'name', 'description', 'created', 'opened']);
  assert.deepEqual(report.visible, ['cover', 'updated', 'name', 'description']);
  assert.deepEqual(report.sortable, ['name', 'created', 'updated', 'opened'], 'Sort by keeps the registry order');
  assert.equal((await json(f, ['folders', 'set-properties', ...common, '--revision', '6', '--order', 'size'], 1)).error.code, 'INVALID_ARGUMENT');
  assert.equal((await json(f, ['folders', 'set-properties', ...common, '--revision', '6', '--order', 'cover', '--reset'], 1)).error.code, 'INVALID_ARGUMENT');
  const cleared = await json(f, ['folders', 'set-properties', ...common, '--revision', '6', '--reset', '--operation-id', 'cli-order-reset']);
  assert.equal(cleared.properties, undefined);
});

test('installed CLI and MCP read, choose and clear a folder layout through the same Core as the app', async t => {
  const f = fixture();
  const space = await json(f, ['spaces', 'create', 'Layout']);
  const folder = await json(f, ['folders', 'create', 'Fruit', '--space', space.spaceId]);
  const common = ['--space', space.spaceId, '--parent', folder.folderId];
  const client = await mcp(t, f);
  assert.ok(/layout/i.test((await client.listTools()).tools.find(tool => tool.name === 'clutter_collection_view_update').description));

  // Nothing saved: the folder opens as a table and offers list, table and card.
  const initial = await json(f, ['folders', 'layout', ...common]);
  assert.deepEqual([initial.layout, initial.saved, initial.default, initial.offered, initial.revision], ['table', null, 'table', ['table', 'gallery', 'list'], 0]);

  const chosen = await json(f, ['folders', 'set-layout', ...common, '--revision', '0', '--layout', 'list', '--operation-id', 'cli-layout']);
  assert.equal(chosen.layout, 'list'); assert.equal(chosen.revision, 1);
  assert.deepEqual(await json(f, ['folders', 'set-layout', ...common, '--revision', '0', '--layout', 'list', '--operation-id', 'cli-layout']), chosen, 'replay returns the original receipt');
  const read = await json(f, ['folders', 'layout', ...common]);
  assert.deepEqual([read.layout, read.saved, read.revision], ['list', 'list', 1]);

  // MCP reads the same choice and returns to the default with the same command.
  const listed = value(await client.callTool({ name: 'clutter_collection_view_list', arguments: { spaceId: space.spaceId, area: 'notes' } })).value.views;
  assert.equal(listed.find(item => item.parentFolderId === folder.folderId).layout, 'list');
  const viaMcp = value(await client.callTool({ name: 'clutter_collection_view_update', arguments: { spaceId: space.spaceId, area: 'notes', parentFolderId: folder.folderId,
    expectedRevision: 1, operationId: 'mcp-layout', layout: null } })).value;
  assert.equal(viaMcp.layout, undefined);
  assert.deepEqual((await json(f, ['folders', 'layout', ...common])).saved, null);

  // A layout a folder does not offer is refused by the CLI, and by Core as well.
  assert.equal((await json(f, ['folders', 'set-layout', ...common, '--revision', '2', '--layout', 'board'], 1)).error.code, 'INVALID_ARGUMENT');
  assert.equal((await json(f, ['folders', 'set-layout', ...common, '--revision', '2'], 1)).error.code, 'INVALID_ARGUMENT');
  assert.equal(value(await client.callTool({ name: 'clutter_collection_view_update', arguments: { spaceId: space.spaceId, area: 'notes', parentFolderId: folder.folderId,
    expectedRevision: 2, operationId: 'mcp-bad', layout: 'board' } })).error.code, 'INVALID_REQUEST');
});
