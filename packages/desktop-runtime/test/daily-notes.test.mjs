import { pageContent } from '../../editor/src/schema.mjs';
import { hasSubstantiveBodyContent } from '../../core/src/page-content.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { runHumanCli } from '../src/cli.mjs';
import { SpaceService, CoreClient, ProfileSpaces, isProfileCommand, stable } from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { SqliteProfile } from '../src/sqlite-store.ts';
import { buildPageMenu, buildResourceMenu } from '../../ui/src/features/resource-actions/buildResourceMenu.ts';
import { WindowWorkspace } from '../../ui/src/window-workspace.mjs';

const ok = reply => { assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value; };
const code = (reply, expected) => { assert.equal(reply.ok, false); assert.equal(reply.error.code, expected); };
// The client parser throws a malformed request before it reaches Core; Core returns the rest as a reply.
const rejects = async (promise, expected) => { try { code(await promise, expected); } catch (error) { if (error.code !== expected) throw error; } };

function setup(t, name = 'daily-notes') {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-' + name + '-'));
  const profile = SqliteProfile.create(join(directory, 'profile'));
  t.after(() => { try { profile.close(); } catch (error) { if (error.code !== 'ERR_INVALID_STATE') throw error; } rmSync(directory, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Daily');
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine);
  const metadata = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const principal = { spaceId, peerId: 'daily-peer', scopes: ['read', 'write'] };
  const client = new CoreClient(c => isProfileCommand(c) ? metadata.execute(c, principal) : service.execute(c, principal));
  const run = input => client.execute({ apiVersion: 1, spaceId, ...input });
  const route = { execute: (command, who) => isProfileCommand(command) ? metadata.execute(command, who) : service.execute(command, who) };
  const note = (pageId, extra = {}) => ({ method: 'page.create', operationId: 'create-' + pageId, pageId, kind: 'note',
    content: pageContent('', ''), properties: {}, ...extra });
  const daily = (pageId, day, extra = {}) => note(pageId, { role: 'daily-note', day, ...extra });
  const meta = async pageId => ok(await run({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === pageId);
  return { directory, profile, spaceId, run, note, daily, meta, client, route, principal };
}

test('a stored role, not the title, tells a Note from a Daily Note', async t => {
  const x = setup(t);
  ok(await x.run(x.note('plain', { content: pageContent('2026-12-22', '') })));
  ok(await x.run(x.daily('today', '2026-12-22')));
  const plain = await x.meta('plain'), today = await x.meta('today');
  assert.equal(plain.role, 'note'); assert.equal(plain.day, null);
  assert.equal(today.role, 'daily-note'); assert.equal(today.day, '2026-12-22');
  // A page titled like a date never becomes the Daily Note for that day.
  assert.equal(ok(await x.run({ method: 'page.read', pageId: 'plain' })).title, '2026-12-22');
  assert.equal(ok(await x.run({ method: 'page.read', pageId: 'today' })).metadata?.day ?? '2026-12-22', '2026-12-22');
});

test('one active Daily Note per day; Trash frees the day and Restore refuses a taken one', async t => {
  const x = setup(t);
  ok(await x.run(x.daily('first', '2026-12-22')));
  code(await x.run(x.daily('second', '2026-12-22')), 'DAILY_NOTE_EXISTS');
  ok(await x.run(x.daily('other', '2026-12-23')));
  // Exact retry of the accepted create replays the same receipt.
  assert.equal(stable(ok(await x.run(x.daily('first', '2026-12-22')))), stable(ok(await x.run(x.daily('first', '2026-12-22')))));
  const first = await x.meta('first');
  ok(await x.run({ method: 'page.trash', pageId: 'first', expectedRevision: first.revision, operationId: 'trash-first' }));
  const trashed = await x.meta('first');
  assert.equal(trashed.role, 'daily-note'); assert.equal(trashed.day, '2026-12-22');
  ok(await x.run(x.daily('replacement', '2026-12-22')));
  code(await x.run({ method: 'page.restore', pageId: 'first', expectedRevision: trashed.revision, operationId: 'restore-first' }), 'DAILY_NOTE_EXISTS');
  const replacement = await x.meta('replacement');
  ok(await x.run({ method: 'page.trash', pageId: 'replacement', expectedRevision: replacement.revision, operationId: 'trash-replacement' }));
  ok(await x.run({ method: 'page.restore', pageId: 'first', expectedRevision: trashed.revision, operationId: 'restore-first-2' }));
  assert.equal((await x.meta('first')).day, '2026-12-22');
});

test('invalid creation requests are rejected before anything is saved', async t => {
  const x = setup(t);
  for (const [index, extra] of [
    { role: 'daily-note' },
    { day: '2026-12-22' },
    { role: 'note', day: '2026-12-22' },
    { role: 'daily-note', day: '2026-02-30' },
    { role: 'daily-note', day: '2026-1-2' },
    { role: 'daily-note', day: '2026-12-22', parentFolderId: 'folder' },
    { kind: 'task', role: 'daily-note', day: '2026-12-22' },
  ].entries()) await rejects(x.run(x.note('bad' + index, extra)), 'INVALID_REQUEST');
  // A template is a note with its own role (it lives in Templates, see templates.test.mjs); a task cannot be one.
  await rejects(x.run(x.note('task-template', { kind: 'task', role: 'template' })), 'INVALID_REQUEST');
  assert.equal(ok(await x.run({ method: 'page.metadata.list' })).metadata.length, 0);
});

test('a Daily Note keeps its title, cannot move or be duplicated, and its role and day cannot be edited', async t => {
  const x = setup(t);
  const created = ok(await x.run(x.daily('today', '2026-12-22')));
  code(await x.run({ method: 'page.update', pageId: 'today', operationId: 'rename', expectedHead: created.head, patch: { title: 'Renamed' } }), 'DAILY_NOTE_TITLE_READ_ONLY');
  const withTitle = pageContent('Renamed', 'Body');
  code(await x.run({ method: 'page.update', pageId: 'today', operationId: 'content-title', expectedHead: created.head, patch: { content: withTitle } }), 'DAILY_NOTE_TITLE_READ_ONLY');
  const read = ok(await x.run({ method: 'page.read', pageId: 'today' }));
  assert.equal(read.title, '');
  const meta = await x.meta('today');
  code(await x.run({ method: 'page.move', pageId: 'today', operationId: 'move', expectedRevision: meta.revision, expectedHead: created.head,
    destinationSpaceId: x.spaceId, parentFolderId: null }), 'DAILY_NOTE_NOT_MOVABLE');
  code(await x.run({ method: 'page.duplicate', pageId: 'today', operationId: 'copy', expectedRevision: meta.revision, expectedHead: created.head }), 'DAILY_NOTE_NOT_DUPLICABLE');
  for (const patch of [{ role: 'note' }, { day: '2026-12-24' }, { role: 'daily-note', day: '2026-12-24' }])
    await rejects(x.run({ method: 'page.metadata.update', pageId: 'today', operationId: 'edit' + JSON.stringify(patch).length, expectedRevision: meta.revision, patch }), 'INVALID_REQUEST');
  // A body edit that leaves the title alone is allowed.
  ok(await x.run({ method: 'page.update', pageId: 'today', operationId: 'body', expectedHead: created.head, patch: { content: pageContent('', 'Wrote something') } }));
  assert.deepEqual([(await x.meta('today')).role, (await x.meta('today')).day], ['daily-note', '2026-12-22']);
});

test('Core refuses a titled Daily Note before creation, including rich content', async t => {
  const x = setup(t);
  const rich = pageContent('', '');
  rich.value.content[0].content = [{ type: 'date', attrs: { value: '2030-01-05' } }];
  for (const [i, content] of [pageContent('Arbitrary title', ''), rich].entries())
    code(await x.run(x.daily('bad-title-' + i, '2030-01-05', { content })), 'DAILY_NOTE_TITLE_READ_ONLY');
  assert.deepEqual(ok(await x.run({ method: 'page.list' })).pages, []);
  assert.deepEqual(ok(await x.run({ method: 'page.metadata.list' })).metadata, []);
  const valid = x.daily('good-title', '2030-01-05', { content: pageContent('', 'Body') });
  const result = ok(await x.run(valid));
  assert.deepEqual(ok(await x.run(valid)), result, 'the valid exact operation still replays');
});

test('both Daily Note mutation paths reject favorite without changing accepted state', async t => {
  const x = setup(t);
  const created = ok(await x.run(x.daily('today', '2030-01-05')));
  const previous = await x.meta('today');
  const metadata = { expectedRevision: previous.revision, patch: { favorite: true, description: 'Must not be saved' } };
  code(await x.run({ method: 'page.metadata.update', pageId: 'today', operationId: 'forbidden-favorite', ...metadata }), 'DAILY_NOTE_NOT_FAVORITABLE');
  code(await x.run({ method: 'page.update', pageId: 'today', operationId: 'forbidden-combined', expectedHead: created.head,
    patch: { content: pageContent('', 'Must not be saved') }, metadata }), 'DAILY_NOTE_NOT_FAVORITABLE');
  assert.deepEqual(await x.meta('today'), previous);
  assert.equal(ok(await x.run({ method: 'page.read', pageId: 'today' })).head, created.head);
  const allowed = { method: 'page.metadata.update', pageId: 'today', operationId: 'legal-description', expectedRevision: previous.revision,
    patch: { favorite: false, description: 'Planning' } };
  const saved = ok(await x.run(allowed));
  assert.equal(saved.favorite, false);
  assert.equal(saved.description, 'Planning');
  assert.deepEqual(ok(await x.run(allowed)), saved);
  ok(await x.run(x.note('ordinary')));
  assert.equal(ok(await x.run({ method: 'page.metadata.update', pageId: 'ordinary', operationId: 'legal-favorite',
    expectedRevision: (await x.meta('ordinary')).revision, patch: { favorite: true } })).favorite, true);
});

test('a Daily Note title node identity cannot be replaced by a complete content patch', async t => {
  const x = setup(t);
  const created = ok(await x.run(x.daily('today', '2030-01-05')));
  const changed = pageContent('', 'Body');
  changed.value.content[0].attrs.blockId = 'replacement-title';
  code(await x.run({ method: 'page.update', pageId: 'today', operationId: 'replace-title-node',
    expectedHead: created.head, patch: { content: changed } }), 'DAILY_NOTE_TITLE_READ_ONLY');
  assert.equal(ok(await x.run({ method: 'page.read', pageId: 'today' })).head, created.head);
});

test('the database itself refuses a day on a note, a Daily Note without a day, and a second active day', async t => {
  const x = setup(t);
  ok(await x.run(x.note('plain')));
  ok(await x.run(x.daily('today', '2026-12-22')));
  const file = join(x.directory, 'profile', 'clutter.sqlite');
  x.profile.close();
  const db = new DatabaseSync(file);
  try {
    assert.throws(() => db.prepare("UPDATE page_metadata SET daily_date='2026-12-25' WHERE page_id='plain'").run(), /CHECK/);
    assert.throws(() => db.prepare("UPDATE page_metadata SET role='daily-note' WHERE page_id='plain'").run(), /CHECK/);
    assert.throws(() => db.prepare("UPDATE page_metadata SET role='template' WHERE page_id='today'").run(), /CHECK/);
    assert.throws(() => db.prepare("UPDATE page_metadata SET role='daily-note',daily_date='2026-12-22' WHERE page_id='plain'").run(), /UNIQUE/);
  } finally { db.close(); }
});

test('a schema 22 profile upgrades with every existing page as a plain note', async t => {
  const x = setup(t);
  ok(await x.run(x.note('old')));
  const file = join(x.directory, 'profile', 'clutter.sqlite');
  x.profile.close();
  const db = new DatabaseSync(file);
  db.exec('DROP INDEX page_metadata_daily_day; ALTER TABLE page_metadata DROP COLUMN daily_date; ALTER TABLE page_metadata DROP COLUMN role; PRAGMA user_version=22;');
  db.close();
  const reopened = SqliteProfile.reopen(join(x.directory, 'profile'));
  t.after(() => reopened.close());
  const metadata = new ProfileSpaces(reopened, undefined, qualifiedEngine);
  const service = new SpaceService(reopened.space(x.spaceId), qualifiedEngine);
  const principal = { spaceId: x.spaceId, peerId: 'daily-peer', scopes: ['read', 'write'] };
  const client = new CoreClient(c => isProfileCommand(c) ? metadata.execute(c, principal) : service.execute(c, principal));
  const run = input => client.execute({ apiVersion: 1, spaceId: x.spaceId, ...input });
  const old = ok(await run({ method: 'page.metadata.list' })).metadata[0];
  assert.deepEqual([old.pageId, old.role, old.day], ['old', 'note', null]);
  ok(await run(x.daily('new', '2026-12-22')));
});

async function human(x, args, success = true) {
  let out = '', err = '';
  const result = await runHumanCli([...args, '--space', x.spaceId, '--json'], {
    connect: async () => x.client, input: { isTTY: false },
    output: { write: value => { out += value; } }, errorOutput: { write: value => { err += value; } },
  });
  assert.equal(result.ok, success, err + out);
  return success ? JSON.parse(out) : err + out;
}

test('CLI creates, finds and lists a Daily Note through the same Core command', async t => {
  const x = setup(t, 'daily-cli');
  const created = await human(x, ['pages', 'daily', '2030-01-05']);
  assert.equal(created.created, true); assert.equal(created.day, '2030-01-05');
  const again = await human(x, ['pages', 'daily', '2030-01-05']);
  assert.deepEqual(again, { pageId: created.pageId, day: '2030-01-05', created: false });
  const listed = (await human(x, ['pages', 'metadata'])).metadata.find(item => item.pageId === created.pageId);
  assert.deepEqual([listed.role, listed.day], ['daily-note', '2030-01-05']);
  // Today resolves to the user's local day and is created once.
  const today = await human(x, ['pages', 'daily']);
  assert.match(today.day, /^\d{4}-\d{2}-\d{2}$/); assert.equal(today.created, true);
  assert.equal((await human(x, ['pages', 'daily'])).pageId, today.pageId);
  // pages create --day is the explicit form and shares the one-per-day rule and its message.
  const clash = await human(x, ['pages', 'create', '--day', '2030-01-05'], false);
  assert.match(clash, /already has a Daily Note/);
  const rejectedTitle = await human(x, ['pages', 'create', 'Title', '--day', '2030-01-06'], false);
  assert.match(rejectedTitle, /DAILY_NOTE_TITLE_READ_ONLY/);
  assert.match(rejectedTitle, /no title/);
  assert.match(await human(x, ['pages', 'favorite', created.pageId, '--revision', String(listed.revision)], false), /DAILY_NOTE_NOT_FAVORITABLE/);
  assert.match(await human(x, ['pages', 'daily', '2026-02-30'], false), /real day/);
  const explicit = await human(x, ['pages', 'create', '--day', '2030-01-07']);
  assert.equal((await x.meta(explicit.pageId)).day, '2030-01-07');
  // A trashed Daily Note frees its day; the CLI then makes a new one.
  const first = await x.meta(created.pageId);
  ok(await x.run({ method: 'page.trash', pageId: created.pageId, expectedRevision: first.revision, operationId: 'trash-cli' }));
  const replacement = await human(x, ['pages', 'daily', '2030-01-05']);
  assert.equal(replacement.created, true); assert.notEqual(replacement.pageId, created.pageId);
  const rename = await human(x, ['pages', 'rename', replacement.pageId, 'New name', '--head', ok(await x.run({ method: 'page.read', pageId: replacement.pageId })).head], false);
  assert.match(rename, /title is its date/);
});

test('named MCP tools carry role and day and enforce the same rules', async t => {
  const x = setup(t, 'daily-mcp');
  const entry = fileURLToPath(new URL('./fixtures/stdio-entry.mjs', import.meta.url));
  async function mcp(name, args) {
    const frames = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'daily', version: '1' }, capabilities: {} } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } },
    ];
    const child = spawn(process.execPath, [entry, 'mcp'], { stdio: ['pipe', 'pipe', 'pipe', 'ipc'] });
    let out = '', err = '';
    child.stdout.on('data', chunk => (out += chunk)); child.stderr.on('data', chunk => (err += chunk));
    child.on('message', async message => child.send({ id: message.id, reply: await x.route.execute(message.command, x.principal) }));
    child.stdin.end(frames.map(JSON.stringify).join('\n') + '\n');
    const [exit] = await once(child, 'exit');
    assert.equal(exit, 0, err);
    const rows = out.trim().split('\n').map(JSON.parse);
    return { tools: rows.find(row => row.id === 2).result.tools, call: rows.find(row => row.id === 3).result };
  }
  const input = { spaceId: x.spaceId, ...x.daily('mcp-day', '2026-12-22') };
  delete input.method;
  const created = await mcp('clutter_page_create', input);
  const create = created.tools.find(tool => tool.name === 'clutter_page_create');
  assert.deepEqual(create.inputSchema.properties.role.oneOf?.map(item => item.const) ?? create.inputSchema.properties.role.enum, ['note', 'daily-note', 'template']);
  assert.ok(create.inputSchema.properties.day);
  assert.match(create.description, /Daily Note/);
  assert.notEqual(created.call.isError, true);
  assert.equal((await x.meta('mcp-day')).day, '2026-12-22');
  const clash = await mcp('clutter_page_create', { ...input, pageId: 'mcp-day-2', operationId: 'create-mcp-day-2' });
  assert.equal(clash.call.isError, true);
  assert.match(JSON.stringify(clash.call), /DAILY_NOTE_EXISTS/);
  const titled = await mcp('clutter_page_create', { ...input, pageId: 'mcp-titled', operationId: 'create-mcp-titled', day: '2030-01-05', content: pageContent('Named title', '') });
  assert.equal(titled.call.isError, true);
  assert.match(JSON.stringify(titled.call), /DAILY_NOTE_TITLE_READ_ONLY/);
  const saved = await x.meta('mcp-day');
  const favorite = await mcp('clutter_page_metadata_update', { spaceId: x.spaceId, pageId: 'mcp-day', operationId: 'mcp-favorite', expectedRevision: saved.revision, patch: { favorite: true } });
  assert.equal(favorite.call.isError, true);
  assert.match(JSON.stringify(favorite.call), /DAILY_NOTE_NOT_FAVORITABLE/);
  assert.deepEqual(await x.meta('mcp-day'), saved);
});

test('Daily Note substantive activity excludes blank text structures, but includes inline objects and atoms', () => {
  const doc = (...body) => ({ type: 'doc', content: [{ type: 'title' }, ...body] });
  for (const type of ['paragraph', 'heading', 'list_item']) {
    assert.equal(hasSubstantiveBodyContent(doc({ type })), false);
    assert.equal(hasSubstantiveBodyContent(doc({ type, content: [{ type: 'text', text: '  ' }] })), false);
    assert.equal(hasSubstantiveBodyContent(doc({ type, content: [{ type: 'text', text: 'Words' }] })), true);
  }
  for (const type of ['separator', 'task_block', 'image_block', 'table', 'note_reference', 'date']) {
    assert.equal(hasSubstantiveBodyContent(doc({ type })), true);
  }
});

test('a Daily Note is listed only after it has content, and stays listed once it has had some', async t => {
  const x = setup(t, 'daily-content');
  const head = async id => ok(await x.run({ method: 'page.read', pageId: id })).head;
  const listed = async id => (await x.meta(id)).hasContent;
  const edit = async (id, content, operationId) => ok(await x.run({ method: 'page.update', pageId: id, operationId, expectedHead: await head(id), patch: { content } }));
  ok(await x.run(x.daily('d1', '2030-02-01')));
  assert.equal(await listed('d1'), false);
  await edit('d1', pageContent('', '   '), 'spaces');
  assert.equal(await listed('d1'), false, 'blank text is not content');
  await edit('d1', pageContent('', 'Wrote something'), 'text');
  assert.equal(await listed('d1'), true);
  await edit('d1', pageContent('', ''), 'emptied');
  assert.equal(await listed('d1'), true, 'an emptied note stays listed');
  // A separator is a block with no text, and still counts.
  ok(await x.run(x.daily('d2', '2030-02-02')));
  const withRule = pageContent('', '');
  withRule.value.content.push({ type: 'separator', attrs: { blockId: 'rule', indent: 0, parentId: null } });
  await edit('d2', withRule, 'separator');
  assert.equal(await listed('d2'), true);
  // An icon or a description alone is enough, and remains after it is cleared.
  ok(await x.run(x.daily('d3', '2030-02-03')));
  const m3 = await x.meta('d3');
  const saved = ok(await x.run({ method: 'page.metadata.update', pageId: 'd3', operationId: 'describe', expectedRevision: m3.revision, patch: { description: 'About today' } }));
  assert.equal(saved.hasContent, true);
  ok(await x.run({ method: 'page.metadata.update', pageId: 'd3', operationId: 'clear', expectedRevision: saved.revision, patch: { description: null } }));
  assert.equal(await listed('d3'), true);
  ok(await x.run(x.daily('d4', '2030-02-04')));
  const m4 = await x.meta('d4');
  ok(await x.run({ method: 'page.metadata.update', pageId: 'd4', operationId: 'icon', expectedRevision: m4.revision, patch: { icon: { type: 'emoji', emoji: '🍋' } } }));
  assert.equal(await listed('d4'), true);
  // A plain note carries no flag; only Daily Notes are listed by it.
  ok(await x.run(x.note('plain', { content: pageContent('Title', 'Body') })));
  assert.equal('hasContent' in (await x.meta('plain')), false);
});

test('a schema 23 profile without the has-content column upgrades in place', async t => {
  const x = setup(t, 'daily-flag');
  ok(await x.run(x.daily('before', '2030-03-01')));
  const file = join(x.directory, 'profile', 'clutter.sqlite');
  x.profile.close();
  const db = new DatabaseSync(file);
  db.exec('ALTER TABLE page_metadata DROP COLUMN has_content;');
  db.close();
  const reopened = SqliteProfile.reopen(join(x.directory, 'profile'));
  t.after(() => reopened.close());
  const row = reopened.listPageMetadata(x.spaceId).find(item => item.pageId === 'before');
  assert.deepEqual([row.role, row.day, row.hasContent], ['daily-note', '2030-03-01', false]);
});

test('the window opens or creates a day through Core and recovers when another client made it first', async t => {
  const x = setup(t, 'daily-window');
  const creates = [];
  const client = new CoreClient(async command => {
    if (command.method === 'page.create') creates.push(command);
    return x.route.execute(command, x.principal);
  });
  let serial = 0;
  const win = new WindowWorkspace({ client, spaceId: x.spaceId, spaceName: 'Daily', windowId: 'w', nextId: () => 'w-' + ++serial });
  // Navigation needs a mounted editor; record which page the window asks to open instead.
  const opened = [];
  win.navigate = async step => { step({ open: pageId => opened.push(pageId) }); };
  await win.refreshPageMetadata();
  assert.equal(win.dailyNoteFor('2030-04-01'), undefined);
  await win.openDailyNote('2030-04-01');
  assert.equal(creates.length, 1);
  assert.equal(creates[0].role, 'daily-note'); assert.equal(creates[0].day, '2030-04-01');
  await win.refreshPageMetadata();
  const made = win.dailyNoteFor('2030-04-01');
  assert.equal(made.role, 'daily-note');
  assert.deepEqual(opened, [made.pageId]);
  // A second open of the same day finds the note and writes nothing.
  await win.openDailyNote('2030-04-01');
  assert.equal(creates.length, 1);
  assert.deepEqual(opened, [made.pageId, made.pageId]);
  // A trashed day is not "the" note any more.
  ok(await x.run({ method: 'page.trash', pageId: made.pageId, expectedRevision: made.revision, operationId: 'trash-made' }));
  await win.refreshPageMetadata();
  assert.equal(win.dailyNoteFor('2030-04-01'), undefined);
  // Race: another client takes the day after this window last looked.
  ok(await x.run(x.daily('rival', '2030-04-02')));
  await win.openDailyNote('2030-04-02');
  assert.equal(opened.at(-1), 'rival');
  assert.equal(win.pendingCreate, null);
  assert.equal(creates.at(-1).day, '2030-04-02');
});

test('the window creates each kind of page the New tab page offers, and an unconfirmed one is never retried as another kind', async t => {
  const x = setup(t, 'create-choices');
  const creates = [];
  let lose = false;
  const client = new CoreClient(async command => {
    const reply = await x.route.execute(command, x.principal);
    if (command.method !== 'page.create') return reply;
    creates.push(command);
    return lose ? { ok: false, error: { code: 'OUTCOME_UNKNOWN', message: 'lost' } } : reply;
  });
  let serial = 0;
  const win = new WindowWorkspace({ client, spaceId: x.spaceId, spaceName: 'Daily', windowId: 'w', nextId: () => 'c-' + ++serial });
  const opened = [];
  win.navigate = async step => { step({ open: pageId => opened.push(pageId) }); };
  await win.create();
  await win.create(null, undefined, undefined, '', { kind: 'task' });
  await win.create(null, undefined, 'template');
  assert.deepEqual(creates.map(c => [c.kind, c.role]), [['note', undefined], ['task', undefined], ['note', 'template']]);
  assert.deepEqual(opened, creates.map(c => c.pageId), 'each one opens');
  assert.equal(ok(await x.run({ method: 'page.read', pageId: opened[1] })).kind, 'task');
  assert.equal(win.pages.find(page => page.pageId === opened[1]).kind, 'task');
  // The reply is lost: only the same kind may retry, with the same command.
  lose = true;
  await win.create(null, undefined, undefined, '', { kind: 'task' });
  assert.equal(win.creationState, 'uncertain');
  await assert.rejects(win.create(), /Retry the original/);
  lose = false;
  await win.create(null, undefined, undefined, '', { kind: 'task' });
  assert.equal(creates.at(-1).operationId, creates.at(-2).operationId);
  assert.equal(win.pendingCreate, null);
});

test('the Daily Note menu offers only what a Daily Note supports, in both Trash states', () => {
  const all = { 'change-icon': () => {}, 'create-template': () => {}, 'copy-path': () => {}, trash: () => {}, restore: () => {}, 'delete-permanently': () => {},
    rename: () => {}, duplicate: () => {}, 'move-to': () => {}, 'toggle-favorite': () => {} };
  const ids = target => buildResourceMenu(target, all).items.map(item => item.id);
  const active = ids({ kind: 'daily-note', id: 'd', status: 'active' });
  for (const refused of ['rename', 'duplicate', 'move-to', 'toggle-favorite']) assert.equal(active.includes(refused), false, refused);
  assert.ok(active.includes('trash') && active.includes('change-icon'));
  assert.deepEqual(ids({ kind: 'daily-note', id: 'd', status: 'trashed' }), ['restore', 'delete-permanently']);
});

test('the page top bar menu drops what the page edits in place, and keeps Trash states', () => {
  const all = Object.fromEntries(['rename', 'edit', 'change-icon', 'toggle-favorite', 'duplicate', 'move-to', 'create-template', 'copy-path', 'trash', 'restore', 'delete-permanently'].map(id => [id, () => {}]));
  const ids = target => buildPageMenu(target, all).items.map(item => item.id);
  assert.deepEqual(ids({ kind: 'note', id: 'n', status: 'active' }), ['duplicate', 'move-to', 'create-template', 'copy-path', 'trash']);
  assert.deepEqual(ids({ kind: 'daily-note', id: 'd', status: 'active' }), ['create-template', 'copy-path', 'trash']);
  assert.deepEqual(ids({ kind: 'note', id: 'n', status: 'trashed' }), ['restore', 'delete-permanently']);
  // The sidebar's list has Edit as its one identity action: no Rename.
  const sidebarIds = buildResourceMenu({ kind: 'note', id: 'n' }, all).items.map(item => item.id);
  assert.ok(sidebarIds.includes('edit') && !sidebarIds.includes('rename'));
});
