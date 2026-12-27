import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Core from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { browserCodec } from '../../editor/src/browser-codec.mjs';
import { decode } from '../../editor/src/page-codec.mjs';
import { pageContent } from '../../editor/src/schema.mjs';
import { SqliteProfile } from '../src/sqlite-store.ts';
import * as Y from 'yjs';
const ok = reply => { assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value; };
const code = (reply, expected) => { assert.equal(reply.ok, false, JSON.stringify(reply)); assert.equal(reply.error.code, expected); };
const plain = value => JSON.parse(JSON.stringify(value));
const date = date => ({ type: 'date', date });
const monthly = { frequency: 'monthly', interval: 1 };
function setup(t, hooks = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-repeat-'));
  let profile = SqliteProfile.create(join(directory, 'profile'), hooks), services = new Map();
  const spaceId = profile.createSpace('Repeat').spaceId;
  let now = '2027-01-31T03:30:00.000Z', timeZone = 'Asia/Kolkata';
  let profiles = new Core.ProfileSpaces(profile, () => now, qualifiedEngine);
  const actor = { peerId: 'repeat-peer', scopes: ['read', 'write'] };
  const service = id => {
    if (!services.has(id)) services.set(id, new Core.SpaceService(profile.space(id), qualifiedEngine,
      { now: () => now, timeZone: () => timeZone, newGrant: () => crypto.randomUUID() }));
    return services.get(id);
  };
  const client = new Core.CoreClient(c => Core.isProfileCommand(c) ? profiles.execute(c, actor) : service(c.spaceId).execute(c, { ...actor, spaceId: c.spaceId }));
  const run = input => client.execute({ apiVersion: 1, spaceId, ...input });
  const read = (pageId = 'task', extra = {}) => run({ method: 'page.read', pageId, ...extra });
  const create = extra => run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'create',
    due: date('2027-01-31'), repeat: monthly, content: pageContent('Review', 'Retain this body'), properties: {}, ...extra });
  const update = async patch => run({ method: 'task.update', pageId: 'task', expectedHead: ok(await read()).head, ...patch });
  t.after(() => { profile.close(); rmSync(directory, { recursive: true, force: true }); });
  return { spaceId, actor, client, run, read, create, update, service, get profile() { return profile; },
    setContext(at, zone = timeZone) { now = at; timeZone = zone; },
    reopen() { profile.close(); profile = SqliteProfile.reopen(join(directory, 'profile'), hooks); services = new Map(); profiles = new Core.ProfileSpaces(profile, () => now, qualifiedEngine); } };
}

test('repeat completion advances the same body and original anchor through short months and missed periods', async t => {
  const x = setup(t); ok(await x.create()); const initial = ok(await x.read());
  assert.equal(initial.task.repeat.rule.invalidDate, 'previous');
  const feb = ok(await x.update({ completed: true, operationId: 'feb' }));
  let task = ok(await x.read()); assert.deepEqual(plain(task.task.due), date('2027-02-28')); assert.equal(task.task.completed, false);
  assert.deepEqual(task.content, initial.content); assert.deepEqual(plain(task.task.repeat.anchor), date('2027-01-31'));
  ok(await x.update({ repeat: { ...monthly, interval: 1 }, operationId: 'edit-rule' }));
  assert.deepEqual(plain(ok(await x.read()).task.repeat.anchor), date('2027-01-31'));
  x.setContext('2027-02-28T03:30:00.000Z'); ok(await x.update({ completed: true, operationId: 'mar' }));
  task = ok(await x.read()); assert.deepEqual(plain(task.task.due), date('2027-03-31'));
  assert.equal(task.task.completions, undefined); assert.equal(task.task.completedAt, undefined);
  assert.deepEqual(ok(await x.read('task', { atHead: initial.head })), initial);
  assert.deepEqual(plain(ok(await x.read('task', { atHead: feb.head })).task.due), date('2027-02-28'));
  ok(await x.update({ due: date('2027-01-12'), operationId: 'twelve' }));
  x.setContext('2027-03-15T03:30:00.000Z'); ok(await x.update({ completed: true, operationId: 'skip' }));
  task = ok(await x.read()); assert.deepEqual(plain(task.task.due), date('2027-04-12')); assert.deepEqual(task.content, initial.content);
  assert.deepEqual(plain(task.task.repeat.anchor), date('2027-01-12'));
  x.reopen(); assert.deepEqual(ok(await x.read()), task);
});

test('repeat completion keeps root and receipt atomic through rollback, lost acknowledgement, retry and reopen', async t => {
  let fail = false, lose = false;
  const x = setup(t, { beforeCommit(c) { if (fail && c.operationId === 'complete') throw Error('rollback'); },
    afterCommit(c) { if (lose && c.operationId === 'complete') throw Error('lost reply'); } });
  ok(await x.create()); const initial = ok(await x.read());
  const command = { method: 'task.update', pageId: 'task', expectedHead: initial.head, completed: true, operationId: 'complete' };
  fail = true; code(await x.run(command), 'INTERNAL_ERROR'); assert.deepEqual(ok(await x.read()), initial);
  fail = false; lose = true; code(await x.run(command), 'OUTCOME_UNKNOWN'); lose = false;
  x.setContext('2028-06-01T00:00:00.000Z'); const receipt = ok(await x.run(command));
  assert.deepEqual(ok(await x.run(command)), receipt); assert.deepEqual(plain(ok(await x.read()).task.due), date('2027-02-28'));
  x.reopen(); assert.deepEqual(ok(await x.run(command)), receipt);
  code(await x.run({ ...command, operationId: 'stale' }), 'CONFLICT');
  code(await x.run({ ...command, completed: false }), 'OPERATION_ID_REUSED');
});

test('repeat configuration is task-only, requires a due date and clears or re-anchors through guarded updates', async t => {
  const x = setup(t);
  code(await x.create({ due: undefined }), 'TASK_DUE_REQUIRED'); code(await x.read(), 'NOT_FOUND');
  code(await x.create({ kind: 'note' }), 'INVALID_REQUEST');
  ok(await x.create()); const initial = ok(await x.read());
  code(await x.update({ completed: true, repeat: monthly, operationId: 'mixed' }), 'INVALID_REQUEST');
  code(await x.update({ repeat: { ...monthly, invalidDate: 'omit' }, operationId: 'omit' }), 'INVALID_REQUEST');
  code(await x.update({ repeat: { frequency: 'hourly', interval: 1 }, operationId: 'hourly-date' }), 'INVALID_REQUEST');
  assert.equal(ok(await x.read()).head, initial.head);
  ok(await x.update({ due: date('2027-02-15'), operationId: 'edit' }));
  assert.deepEqual(plain(ok(await x.read()).task.repeat.anchor), date('2027-02-15'));
  ok(await x.update({ repeat: null, operationId: 'stop' }));
  let task = ok(await x.read()); assert.equal(task.task.repeat, undefined); assert.deepEqual(plain(task.task.due), date('2027-02-15'));
  ok(await x.update({ repeat: monthly, operationId: 'resume' }));
  ok(await x.update({ due: null, operationId: 'clear-date' }));
  task = ok(await x.read()); assert.equal(task.task.due, undefined); assert.equal(task.task.repeat, undefined);
  ok(await x.update({ completed: true, operationId: 'ordinary' })); assert.equal(ok(await x.read()).task.completed, true);
});

test('repeat completion uses the Core local day, fixed instants, early completion and finite end without a second clock', async t => {
  const x = setup(t); ok(await x.create({ due: date('2027-01-12') }));
  x.setContext('2027-03-11T20:00:00.000Z', 'Asia/Kolkata'); // Already 12 March in India.
  ok(await x.update({ completed: true, operationId: 'local' }));
  assert.deepEqual(plain(ok(await x.read()).task.due), date('2027-04-12'));
  ok(await x.update({ due: { type: 'time', at: '2027-01-12T03:30:00.000Z', timeZone: 'Asia/Kolkata' }, operationId: 'timed' }));
  x.setContext('2027-01-11T00:00:00.000Z', 'America/New_York');
  ok(await x.update({ completed: true, operationId: 'early' }));
  assert.deepEqual(plain(ok(await x.read()).task.due), { type: 'time', at: '2027-02-12T03:30:00.000Z', timeZone: 'Asia/Kolkata' });
  ok(await x.update({ repeat: { ...monthly, end: { type: 'count', count: 1 } }, operationId: 'finite' }));
  const final = ok(await x.read()); ok(await x.update({ completed: true, operationId: 'end' }));
  const task = ok(await x.read()); assert.equal(task.task.completed, true); assert.deepEqual(task.task.due, final.task.due);
  assert.deepEqual(task.content, final.content);
});

test('repeat fields survive note placement, duplication and cross-Space moves through both codecs', async t => {
  const x = setup(t), note = ok(await x.run({ method: 'page.create', pageId: 'note', kind: 'note', operationId: 'note' }));
  ok(await x.create({ inNote: { noteId: 'note', expectedHead: note.head, blockId: 'slot' } }));
  const task = ok(await x.read()), currentNote = ok(await x.read('note'));
  const metadata = ok(await x.run({ method: 'page.metadata.list' })).metadata.find(row => row.pageId === 'note');
  const copy = ok(await x.run({ method: 'page.duplicate', pageId: 'note', expectedRevision: metadata.revision, expectedHead: currentNote.head, operationId: 'copy' }));
  assert.deepEqual(ok(await x.read(copy.pages.find(row => row.sourceId === 'task').resourceId)).task.repeat, task.task.repeat);
  const target = x.profile.createSpace('Target').spaceId;
  ok(await x.run({ method: 'task.move', pageId: 'task', expectedHead: task.head, operationId: 'move',
    fromNote: { noteId: 'note', expectedHead: currentNote.head }, destinationSpaceId: target, inNote: null }));
  const moved = ok(await x.run({ method: 'page.read', spaceId: target, pageId: 'task' })); assert.deepEqual(moved.task.repeat, task.task.repeat);
  const root = x.profile.space(target).load('task'), doc = browserCodec.read({ ...root, payload: Core.toBase64(root.bytes) });
  try { assert.deepEqual(plain(browserCodec.projection(doc, 'tasks').task.repeat), plain(task.task.repeat)); } finally { doc.destroy(); }
});

test('repeat writes obey read-only and inherited Trash; body updates cannot forge recurrence fields', async t => {
  const x = setup(t), folder = ok(await x.run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Work', operationId: 'folder' }));
  const note = ok(await x.run({ method: 'page.create', pageId: 'note', kind: 'note', parentFolderId: folder.folderId, operationId: 'note' }));
  ok(await x.create({ inNote: { noteId: 'note', expectedHead: note.head, blockId: 'slot' } })); const task = ok(await x.read());
  const command = { apiVersion: 1, method: 'task.update', spaceId: x.spaceId, pageId: 'task', expectedHead: task.head, completed: true, operationId: 'done' };
  code(await x.service(x.spaceId).execute(command, { ...x.actor, spaceId: x.spaceId, scopes: ['read'] }), 'FORBIDDEN');
  const checkout = ok(await x.run({ method: 'editor.open', pageId: 'task', contextId: 'forge' }));
  const doc = decode({ pageId: 'task', kind: 'tasks', bytes: Core.fromBase64(checkout.payload), hash: checkout.head });
  try {
    const vector = Y.encodeStateVector(doc); doc.getMap('page').set('task', { ...task.task, repeat: { ...task.task.repeat, rule: { ...monthly, interval: 2 } } });
    code(await x.run({ method: 'editor.apply', pageId: 'task', contextId: 'forge', grant: checkout.grant, baseHead: checkout.head,
      operationId: 'forge', generation: 1, update: Core.toBase64(Y.encodeStateAsUpdate(doc, vector)) }), 'EDITOR_SCOPE_VIOLATION');
  } finally { doc.destroy(); }
  ok(await x.run({ method: 'folder.trash', folderId: folder.folderId, expectedRevision: folder.revision, operationId: 'trash' }));
  code(await x.run(command), 'PAGE_TRASHED'); assert.equal(ok(await x.read()).head, task.head);
});
