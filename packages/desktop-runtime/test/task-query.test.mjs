import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import * as Core from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { pageContent } from '../../editor/src/schema.mjs';
import { SqliteProfile } from '../src/sqlite-store.ts';
const now = '2027-03-12T00:00:00.000Z', timeZone = 'Asia/Kolkata';
const date = date => ({ type: 'date', date });
const ok = reply => { assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value; };
const code = (reply, expected) => { assert.equal(reply.ok, false, JSON.stringify(reply)); assert.equal(reply.error.code, expected); };
const ids = result => result.tasks.map(row => row.pageId);
const plain = value => JSON.parse(JSON.stringify(value));
function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-task-query-'));
  let profile = SqliteProfile.create(join(directory, 'profile')), services = new Map(), at = now;
  const spaceId = profile.createSpace('Query').spaceId, actor = { scopes: ['read', 'write'], peerId: 'query' };
  let profiles = new Core.ProfileSpaces(profile, () => at, qualifiedEngine);
  const service = id => {
    if (!services.has(id)) services.set(id, new Core.SpaceService(profile.space(id), qualifiedEngine,
      { now: () => at, timeZone: () => timeZone, newGrant: () => crypto.randomUUID() }));
    return services.get(id);
  };
  const client = new Core.CoreClient(c => Core.isProfileCommand(c) ? profiles.execute(c, actor) : service(c.spaceId).execute(c, { ...actor, spaceId: c.spaceId }));
  const run = input => client.execute({ apiVersion: 1, spaceId, ...input });
  const query = extra => run({ method: 'task.list', ...extra });
  const read = pageId => run({ method: 'page.read', pageId });
  const create = async (pageId, extra = {}) => {
    if (extra.noteId) {
      const { noteId, ...rest } = extra;
      return run({ method: 'page.create', pageId, kind: 'task', operationId: 'create-' + pageId,
        content: pageContent(pageId, 'Body ' + pageId), properties: {}, ...rest,
        inNote: { noteId, expectedHead: ok(await read(noteId)).head, blockId: 'slot-' + pageId } });
    }
    return run({ method: 'page.create', pageId, kind: 'task', operationId: 'create-' + pageId, content: pageContent(pageId, 'Body ' + pageId), properties: {}, ...extra });
  };
  const update = async (pageId, patch) => run({ method: 'task.update', pageId, expectedHead: ok(await read(pageId)).head, operationId: crypto.randomUUID(), ...patch });
  t.after(() => { profile.close(); rmSync(directory, { recursive: true, force: true }); });
  return { run, query, read, create, update, client, spaceId, actor, service, get profile() { return profile; },
    setNow(value) { at = value; }, reopen() { profile.close(); profile = SqliteProfile.reopen(join(directory, 'profile')); services = new Map(); profiles = new Core.ProfileSpaces(profile, () => at, qualifiedEngine); } };
}
async function seed(x) {
  const folder = ok(await x.run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Work', operationId: 'folder' }));
  const child = ok(await x.run({ method: 'folder.create', area: 'notes', parentFolderId: folder.folderId, name: 'Child', operationId: 'child-folder' }));
  ok(await x.run({ method: 'page.create', pageId: 'note-a', kind: 'note', parentFolderId: child.folderId, operationId: 'note-a' }));
  ok(await x.run({ method: 'page.create', pageId: 'note-b', kind: 'note', operationId: 'note-b' }));
  ok(await x.create('a-undated'));
  ok(await x.create('b-today', { due: date('2027-03-12') }));
  ok(await x.create('c-overdue', { noteId: 'note-a', due: date('2027-03-11') }));
  ok(await x.create('d-done', { noteId: 'note-a', due: date('2027-03-12') })); ok(await x.update('d-done', { completed: true }));
  ok(await x.create('e-time', { noteId: 'note-a', due: { type: 'time', at: '2027-03-12T03:30:00.000Z', timeZone } }));
  ok(await x.create('f-future', { due: date('2027-03-13') }));
  ok(await x.create('g-local', { due: { type: 'time', at: '2027-03-11T20:00:00.000Z', timeZone } }));
  ok(await x.create('h-note', { noteId: 'note-b' }));
  ok(await x.create('i-inactive', { noteId: 'note-a' }));
  const note = ok(await x.read('note-a')), content = plain(note.content);
  content.value.content = content.value.content.filter(block => block.attrs?.taskId !== 'i-inactive');
  ok(await x.run({ method: 'page.update', pageId: 'note-a', expectedHead: note.head, operationId: 'remove-task', patch: { content } }));
  return folder;
}

test('task queries project accepted all, Inbox, note, day and Focus with one date policy and no body copies', async t => {
  const x = setup(t); await seed(x);
  const all = ok(await x.query()); assert.deepEqual(ids(all), ['a-undated', 'b-today', 'c-overdue', 'd-done', 'e-time', 'f-future', 'g-local', 'h-note']);
  assert.deepEqual(plain(all.context), { now, timeZone });
  assert.deepEqual(ids(ok(await x.query({ filter: { type: 'inbox' } }))), ['a-undated', 'b-today', 'f-future', 'g-local']);
  assert.deepEqual(ids(ok(await x.query({ filter: { type: 'note', noteId: 'note-a' } }))), ['c-overdue', 'd-done', 'e-time']);
  assert.deepEqual(ids(ok(await x.query({ filter: { type: 'day', day: '2027-03-12' } }))), ['b-today', 'd-done', 'e-time', 'g-local']);
  assert.deepEqual(ids(ok(await x.query({ filter: { type: 'focus' } }))), ['b-today', 'c-overdue', 'e-time', 'g-local']);
  assert.deepEqual(ids(ok(await x.query({ completed: true }))), ['d-done']);
  for (const row of all.tasks) {
    const page = ok(await x.read(row.pageId));
    assert.equal(row.head, page.head); assert.equal(row.sequence, page.sequence); assert.equal(row.title, page.title); assert.deepEqual(row.task, page.task);
    assert.equal(row.content, undefined); assert.equal(row.properties, undefined);
    assert.deepEqual(Core.taskDueStatus(row.task, all.context), { dueToday: row.dueToday, overdue: row.overdue });
  }
  const local = all.tasks.find(row => row.pageId === 'g-local'); assert.equal(local.dueToday, true); assert.equal(local.overdue, true);
  const us = ok(await x.query({ filter: { type: 'day', day: '2027-03-11' }, timeZone: 'America/New_York' }));
  assert.deepEqual(ids(us), ['c-overdue', 'e-time', 'g-local']);
  const before = ok(await x.read('b-today')); let hints = 0;
  const stop = x.service(x.spaceId).subscribe(() => hints++);
  ok(await x.query()); ok(await x.query({ filter: { type: 'focus' } })); stop();
  assert.equal(hints, 0); assert.deepEqual(ok(await x.read('b-today')), before);
});

test('task queries inherit note and folder Trash, restore independently, and refuse broken owner reads', async t => {
  const x = setup(t), folder = await seed(x);
  const trash = ok(await x.run({ method: 'folder.trash', folderId: folder.folderId, expectedRevision: folder.revision, operationId: 'trash' }));
  assert.deepEqual(ids(ok(await x.query())), ['a-undated', 'b-today', 'f-future', 'g-local', 'h-note']);
  assert.deepEqual(ids(ok(await x.query({ filter: { type: 'note', noteId: 'note-a' } }))), []);
  ok(await x.run({ method: 'folder.restore', folderId: folder.folderId, expectedRevision: trash.revision, operationId: 'restore' }));
  const meta = ok(await x.run({ method: 'page.metadata.list' })).metadata.find(row => row.pageId === 'note-a');
  const noteTrash = ok(await x.run({ method: 'page.trash', pageId: 'note-a', expectedRevision: meta.revision, operationId: 'note-trash' }));
  assert.equal(ids(ok(await x.query())).includes('e-time'), false);
  x.reopen(); assert.equal(ids(ok(await x.query())).includes('e-time'), false);
  ok(await x.run({ method: 'page.restore', pageId: 'note-a', expectedRevision: noteTrash.revision, operationId: 'note-restore' }));
  assert.equal(ids(ok(await x.query())).includes('e-time'), true);
  t.mock.method(x.profile.space(x.spaceId), 'noteStatus', () => { throw new Core.Fault('BROKEN_STORE'); });
  code(await x.query(), 'BROKEN_STORE');
});

test('task queries refresh title, completion, placement and repeating due from accepted heads and preserve Space isolation', async t => {
  const x = setup(t); await seed(x);
  const task = ok(await x.read('a-undated'));
  ok(await x.run({ method: 'page.update', pageId: task.pageId, expectedHead: task.head, operationId: 'title', patch: { title: 'Changed title' } }));
  assert.equal(ok(await x.query()).tasks[0].title, 'Changed title');
  ok(await x.update('b-today', { repeat: { frequency: 'monthly', interval: 1 } }));
  x.setNow('2027-04-15T00:00:00.000Z'); ok(await x.update('b-today', { completed: true }));
  assert.equal(ids(ok(await x.query({ filter: { type: 'focus' } }))).includes('b-today'), false);
  const advanced = ok(await x.query({ filter: { type: 'day', day: '2027-05-12' } })); assert.deepEqual(ids(advanced), ['b-today']);
  assert.equal(advanced.tasks[0].task.completed, false);
  const a = ok(await x.read('a-undated')), note = ok(await x.read('note-b'));
  ok(await x.run({ method: 'task.move', pageId: a.pageId, expectedHead: a.head, operationId: 'into-note', fromNote: null,
    destinationSpaceId: x.spaceId, inNote: { noteId: note.pageId, expectedHead: note.head, blockId: 'moved-slot' } }));
  assert.equal(ids(ok(await x.query({ filter: { type: 'inbox' } }))).includes(a.pageId), false);
  const target = x.profile.createSpace('Target').spaceId, noteHead = ok(await x.read('note-b'));
  const meta = ok(await x.run({ method: 'page.metadata.list' })).metadata.find(row => row.pageId === 'note-b');
  ok(await x.run({ method: 'page.move', pageId: note.pageId, expectedHead: noteHead.head, expectedRevision: meta.revision,
    destinationSpaceId: target, parentFolderId: null, operationId: 'move-note' }));
  assert.equal(ids(ok(await x.query())).includes(a.pageId), false);
  assert.deepEqual(ids(ok(await x.run({ method: 'task.list', spaceId: target }))), ['a-undated', 'h-note']);
  code(await x.service(x.spaceId).execute({ apiVersion: 1, method: 'task.list', spaceId: target }, { ...x.actor, spaceId: target }), 'FORBIDDEN');
});

test('task identity pagination crosses filtered roots without duplicates and keeps its explicit date context', async t => {
  const x = setup(t);
  for (let i = 0; i < 105; i++) ok(await x.run({ method: 'page.create', pageId: 'note-' + String(i).padStart(3, '0'), kind: 'note', operationId: 'note-' + i }));
  for (const pageId of ['task-a', 'task-b', 'task-c']) ok(await x.create(pageId, { due: date('2027-03-12') }));
  const first = ok(await x.query({ limit: 2, filter: { type: 'focus' } })); assert.deepEqual(ids(first), ['task-a', 'task-b']); assert.equal(first.next, 'task-b');
  x.setNow('2027-03-13T00:00:00.000Z');
  const last = ok(await x.query({ limit: 2, afterId: first.next, filter: { type: 'focus' }, ...first.context }));
  assert.deepEqual(ids(last), ['task-c']); assert.equal(last.next, undefined); assert.deepEqual(last.context, first.context);
  assert.equal(last.tasks[0].overdue, false);
});

test('task query validation and read admission reject malformed input, wrong note kind and forged projections', async t => {
  const x = setup(t); await seed(x);
  const request = { apiVersion: 1, spaceId: x.spaceId, method: 'task.list', now, timeZone };
  const reader = new Core.CoreClient(c => x.service(x.spaceId).execute(c, { ...x.actor, spaceId: x.spaceId, scopes: ['read'] }));
  assert.equal(ok(await reader.execute(request)).tasks.length, 8);
  code(await x.service(x.spaceId).execute(request, { ...x.actor, spaceId: x.spaceId, scopes: [] }), 'FORBIDDEN');
  code(await x.query({ filter: { type: 'note', noteId: 'absent' } }), 'NOT_FOUND');
  code(await x.query({ filter: { type: 'note', noteId: 'a-undated' } }), 'NOTE_REQUIRED');
  code(await x.query({ filter: { type: 'focus' }, completed: true }), 'INVALID_REQUEST');
  for (const patch of [{ limit: 0 }, { limit: 101 }, { now: '2027-03-12' }, { timeZone: 'Wrong/Zone' },
    { filter: { type: 'day', day: '2027-02-30' } }, { filter: { type: 'inbox', noteId: 'note-a' } }])
    assert.throws(() => Core.parseCommand({ ...request, ...patch }), { code: 'INVALID_REQUEST' });
  const valid = plain(ok(await x.query({ now, timeZone })));
  const forged = async (change, command = request) => {
    const result = structuredClone(valid); change(result);
    const client = new Core.CoreClient(async () => ({ ok: true, value: result }));
    code(await client.execute(command), 'TRANSPORT_UNAVAILABLE');
  };
  await forged(result => result.tasks[0].overdue = true);
  await forged(result => result.tasks[0].task.active = false);
  await forged(result => result.tasks[0].kind = 'note');
  await forged(result => result.tasks.push(result.tasks[0]));
  await forged(result => result.context.now = '2027-03-13T00:00:00.000Z');
  await forged(result => result.next = 'not-the-last-task');
  await forged(() => {}, { ...request, filter: { type: 'inbox' } });
});

test('template tasks stay out of every discovery query while Daily Notes, live copies and older Inbox roots remain eligible', async t => {
  const x = setup(t);
  ok(await x.run({ method: 'page.create', pageId: 'template', kind: 'note', role: 'template', operationId: 'template' }));
  ok(await x.run({ method: 'page.create', pageId: 'daily', kind: 'note', role: 'daily-note', day: '2027-03-12', operationId: 'daily' }));
  ok(await x.create('template-task', { noteId: 'template', due: date('2027-03-12') })); ok(await x.create('daily-task', { noteId: 'daily' }));
  const root = qualifiedEngine.create('legacy', 'task', { content: pageContent('Legacy', 'Unchanged'), properties: {} });
  const command = { apiVersion: 1, method: 'page.create', kind: 'task', pageId: 'legacy', operationId: 'legacy', spaceId: x.spaceId };
  await x.profile.space(x.spaceId).commit(command, [{ root, expectedHead: null }], { timestamp: now });
  const prior = x.profile.space(x.spaceId).load('legacy');
  assert.deepEqual(ids(ok(await x.query())), ['daily-task', 'legacy']);
  assert.deepEqual(ids(ok(await x.query({ filter: { type: 'note', noteId: 'daily' } }))), ['daily-task']);
  assert.deepEqual(ids(ok(await x.query({ filter: { type: 'inbox' } }))), ['legacy']);
  assert.deepEqual(x.profile.space(x.spaceId).load('legacy'), prior);
  for (const filter of [{ type: 'all' }, { type: 'note', noteId: 'template' }, { type: 'day', day: '2027-03-12' }, { type: 'focus' }, { type: 'inbox' }]) {
    assert.equal(ids(ok(await x.query({ filter }))).includes('template-task'), false);
  }
  const pageList = () => x.run({ method: 'page.list', limit: 100 });
  assert.equal(ok(await pageList()).pages.some(page => page.pageId === 'template-task'), false, 'generic page discovery uses the same rule');
  const blueprint = ok(await x.read('template-task'));
  assert.equal(blueprint.task.active, true, 'template content keeps its placement and remains editable');
  const template = ok(await x.read('template'));
  const metadata = ok(await x.run({ method: 'page.metadata.list' })).metadata.find(note => note.pageId === 'template');
  const copy = ok(await x.run({ method: 'page.duplicate', pageId: 'template', expectedHead: template.head,
    expectedRevision: metadata.revision, operationId: 'use-template', fromTemplate: { parentFolderId: null } }));
  const copiedTask = copy.pages.find(page => page.sourceId === 'template-task').resourceId;
  assert.equal(ids(ok(await x.query())).includes(copiedTask), true, 'copies in ordinary notes become live tasks');
  assert.equal(ok(await pageList()).pages.some(page => page.pageId === copiedTask), true);
  ok(await x.update('template-task', { completed: true }));
  assert.deepEqual(ids(ok(await x.query({ completed: true }))), [], 'completed template tasks are excluded too');
  assert.equal(ok(await x.read('template-task')).task.completed, true, 'authoring is not blocked by discovery rules');
  x.reopen();
  assert.equal(ids(ok(await x.query())).includes('template-task'), false);
  assert.equal(ids(ok(await x.query())).includes(copiedTask), true);
  assert.equal(ok(await pageList()).pages.some(page => page.pageId === 'template-task'), false);
});

test('built browser Core task client consumes the accepted query without platform dependencies', async t => {
  const x = setup(t); await seed(x);
  const result = await build({ entryPoints: ['packages/core/src/index.ts'], bundle: true, write: false, platform: 'browser',
    format: 'iife', globalName: 'ClutterCore', target: 'safari17', metafile: true });
  for (const input of Object.values(result.metafile.inputs)) for (const dependency of input.imports) assert.doesNotMatch(dependency.path, /^node:/);
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  try {
    dom.window.eval(result.outputFiles[0].text + ';globalThis.core = ClutterCore;');
    const client = new dom.window.core.CoreClient(command => x.client.execute(plain(command)));
    const query = { apiVersion: 1, method: 'task.list', spaceId: x.spaceId, filter: { type: 'focus' }, now, timeZone };
    assert.deepEqual(plain(ok(await client.execute(query))), plain(ok(await x.client.execute(query))));
  } finally { dom.window.close(); }
});
