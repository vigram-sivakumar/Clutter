import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Core from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { browserCodec } from '../../editor/src/browser-codec.mjs';
import { pageContent } from '../../editor/src/schema.mjs';
import { decode } from '../../editor/src/page-codec.mjs';
import * as Y from 'yjs';
import { SqliteProfile } from '../src/sqlite-store.ts';
const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r.value; };
const code = (r, expected) => { assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.error.code, expected); };
const date = { type: 'date', date: '2026-12-27' };
const timed = { type: 'time', at: '2026-12-27T03:30:00.000Z', timeZone: 'Asia/Kolkata' };
function setup(t, hooks = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-task-dates-'));
  let profile = SqliteProfile.create(join(directory, 'profile'), hooks), services = new Map();
  const spaceId = profile.createSpace('Task dates').spaceId;
  let core = new Core.ProfileSpaces(profile, undefined, qualifiedEngine);
  const actor = { peerId: 'date-peer', scopes: ['read', 'write'] };
  const client = new Core.CoreClient(c => Core.isProfileCommand(c) ? core.execute(c, actor)
    : service(c.spaceId).execute(c, { ...actor, spaceId: c.spaceId }));
  function service(id = spaceId) {
    if (!services.has(id)) services.set(id, new Core.SpaceService(profile.space(id), qualifiedEngine, { newGrant: () => crypto.randomUUID() }));
    return services.get(id);
  }
  const run = input => client.execute({ apiVersion: 1, spaceId, ...input });
  const read = (pageId = 'task', extra = {}) => run({ method: 'page.read', pageId, ...extra });
  const create = extra => run({ method: 'page.create', pageId: 'task', kind: 'task', operationId: 'create', content: pageContent('Review', 'Keep this body'), properties: {}, ...extra });
  t.after(() => { profile.close(); rmSync(directory, { recursive: true, force: true }); });
  return { client, spaceId, actor, run, read, create, service, get profile() { return profile; },
    reopen() { profile.close(); profile = SqliteProfile.reopen(join(directory, 'profile'), hooks); services = new Map(); core = new Core.ProfileSpaces(profile, undefined, qualifiedEngine); } };
}

test('Core task due classification uses explicit local days and fixed instants, with no clock or stored overdue flag', () => {
  assert.equal(typeof Core.taskDueStatus, 'function');
  const task = { ...Core.initialInboxTaskState(), due: date };
  const status = (now, timeZone = 'Asia/Kolkata', changes = {}) => Core.taskDueStatus({ ...task, ...changes }, { now, timeZone });
  assert.deepEqual(status('2026-12-27T18:29:59.999Z'), { dueToday: true, overdue: false });
  assert.deepEqual(status('2026-12-27T18:30:00.000Z'), { dueToday: false, overdue: true });
  assert.deepEqual(status('2026-12-28T00:00:00.000Z', 'Asia/Kolkata', { due: undefined }), { dueToday: false, overdue: false });
  assert.equal(status('2026-12-28T00:00:00.000Z', 'Asia/Kolkata', { completed: true }).overdue, false);
  assert.deepEqual(status('2026-12-28T00:00:00.000Z', 'Asia/Kolkata', { noteId: 'note', blockId: 'slot', active: false }), { dueToday: false, overdue: false });
  assert.equal(status(timed.at, 'Asia/Kolkata', { due: timed }).overdue, false);
  for (const timeZone of ['Asia/Kolkata', 'Asia/Dubai', 'America/New_York']) {
    assert.equal(status('2026-12-27T03:29:59.999Z', timeZone, { due: timed }).overdue, false);
    assert.equal(status('2026-12-27T03:30:00.001Z', timeZone, { due: timed }).overdue, true);
  }
  assert.equal(status('2026-12-27T03:00:00.000Z', 'America/New_York', { due: timed }).dueToday, true);
  assert.equal(status('2027-01-01T00:00:00.000Z', 'UTC', { due: { type: 'date', date: '2026-12-31' } }).overdue, true);
  assert.equal(status('2026-03-08T06:59:59.999Z', 'America/New_York', { due: { type: 'date', date: '2026-03-08' } }).overdue, false);
  assert.equal(status('2026-03-09T04:00:00.000Z', 'America/New_York', { due: { type: 'date', date: '2026-03-08' } }).overdue, true);
  assert.throws(() => status('not-a-time'), { code: 'INVALID_REQUEST' });
  assert.throws(() => status('2026-12-27T00:00:00.000Z', 'Unknown/Zone'), { code: 'INVALID_REQUEST' });
});

test('task due create, update and clear preserve body and exact history/receipts through rollback and reopen', async t => {
  let fail = false, lose = false;
  const x = setup(t, {
    beforeCommit(c) { if (fail && c.operationId === 'set-time') throw Error('injected'); },
    afterCommit(c) { if (lose && c.operationId === 'set-time') throw Error('lost receipt'); },
  });
  const created = ok(await x.create({ due: date }));
  const initial = ok(await x.read()); assert.deepEqual({ ...initial.task.due }, date);
  const command = { method: 'task.update', pageId: 'task', expectedHead: initial.head, operationId: 'set-time', due: timed };
  fail = true; code(await x.run(command), 'INTERNAL_ERROR'); assert.deepEqual(ok(await x.read()), initial);
  fail = false; lose = true; code(await x.run(command), 'OUTCOME_UNKNOWN'); lose = false;
  const receipt = ok(await x.run(command)); assert.deepEqual(ok(await x.run(command)), receipt);
  const scheduled = ok(await x.read()); assert.deepEqual({ ...scheduled.task.due }, timed); assert.deepEqual(scheduled.content, initial.content);
  const completed = ok(await x.run({ method: 'task.update', pageId: 'task', expectedHead: scheduled.head, operationId: 'complete', completed: true }));
  assert.deepEqual({ ...ok(await x.read()).task.due }, timed);
  ok(await x.run({ method: 'task.update', pageId: 'task', expectedHead: completed.head, operationId: 'clear', due: null }));
  assert.equal(ok(await x.read()).task.due, undefined); assert.deepEqual(ok(await x.run(command)), receipt);
  assert.deepEqual(ok(await x.read('task', { atHead: scheduled.head })), scheduled);
  assert.deepEqual(ok(await x.create({ due: date })), created);
  code(await x.run({ ...command, due: date }), 'OPERATION_ID_REUSED');
  code(await x.run({ ...command, operationId: 'stale' }), 'CONFLICT');
  x.reopen(); assert.deepEqual(ok(await x.run(command)), receipt); assert.equal(ok(await x.read()).task.due, undefined);
  assert.deepEqual({ ...ok(await x.read('task', { atHead: scheduled.head })).task.due }, timed);
});


test('due survives selected-note creation, conversion, duplication and cross-Space movement without becoming a second body owner', async t => {
  const x = setup(t);
  const note = ok(await x.run({ method: 'page.create', pageId: 'note', kind: 'note', operationId: 'note' }));
  ok(await x.create({ due: timed, inNote: { noteId: 'note', expectedHead: note.head, blockId: 'slot' } }));
  let task = ok(await x.read()); assert.deepEqual({ ...task.task.due }, timed);
  const currentNote = ok(await x.read('note'));
  const metadata = ok(await x.run({ method: 'page.metadata.list' })).metadata.find(page => page.pageId === 'note');
  const copy = ok(await x.run({ method: 'page.duplicate', pageId: 'note', expectedRevision: metadata.revision, expectedHead: currentNote.head, operationId: 'copy' }));
  const copiedTaskId = copy.pages.find(page => page.sourceId === 'task').resourceId;
  assert.deepEqual({ ...ok(await x.read(copiedTaskId)).task.due }, timed);
  const target = x.profile.createSpace('Target').spaceId;
  ok(await x.run({ method: 'task.move', pageId: 'task', expectedHead: task.head, operationId: 'move',
    fromNote: { noteId: 'note', expectedHead: currentNote.head }, destinationSpaceId: target, inNote: null }));
  task = ok(await x.client.execute({ apiVersion: 1, method: 'page.read', spaceId: target, pageId: 'task' }));
  assert.deepEqual({ ...task.task.due }, timed); assert.equal(task.task.noteId, null);
  const doc = browserCodec.read({ ...x.profile.space(target).load('task'), payload: Core.toBase64(x.profile.space(target).load('task').bytes) });
  try { assert.deepEqual({ ...browserCodec.projection(doc, 'tasks').task.due }, timed); } finally { doc.destroy(); }
  const inline = pageContent('Inline', '');
  inline.value.content.push({ type: 'task_block', attrs: { taskId: 'inline-task', blockId: 'inline-slot', indent: 0, parentId: null } });
  ok(await x.run({ method: 'page.create', pageId: 'inline-note', kind: 'note', operationId: 'inline-note', content: inline, properties: {} }));
  const initial = ok(await x.read('inline-task'));
  ok(await x.run({ method: 'task.update', pageId: 'inline-task', expectedHead: initial.head, operationId: 'inline-due', due: date }));
  const dated = ok(await x.read('inline-task'));
  const converted = ok(await x.run({ method: 'task.update', pageId: 'inline-task', expectedHead: dated.head, operationId: 'convert', convert: 'page' }));
  assert.deepEqual({ ...ok(await x.read('inline-task')).task.due }, date);
  ok(await x.run({ method: 'task.update', pageId: 'inline-task', expectedHead: converted.head, operationId: 'undo-convert', restoreFrom: converted.head }));
  const restored = ok(await x.read('inline-task')); assert.equal(restored.task.pageEnabled, false); assert.deepEqual({ ...restored.task.due }, date);
});

test('due validation rejects invalid and mixed values, task-only scope, stale and read-only writes', async t => {
  const x = setup(t); ok(await x.create()); const task = ok(await x.read());
  const command = { apiVersion: 1, spaceId: x.spaceId, method: 'task.update', pageId: 'task', expectedHead: task.head, operationId: 'due', due: date };
  for (const due of [
    { type: 'date', date: '2026-02-29' }, { type: 'date', date: '2026-12-27', timeZone: 'UTC' },
    { ...timed, at: '2026-12-27T09:00:00.000+05:30' }, { ...timed, at: '2026-02-30T03:30:00.000Z' },
    { ...timed, timeZone: 'Unknown/Zone' }, { ...timed, timeZone: '+05:30' },
    { type: 'time', at: timed.at }, { ...timed, date: date.date },
  ]) assert.throws(() => Core.parseCommand({ ...command, due }), { code: 'INVALID_REQUEST' });
  assert.throws(() => Core.parseCommand({ ...command, due: {} }), { code: 'INVALID_REQUEST' });
  const reader = new Core.CoreClient(c => x.service().execute(c, { ...x.actor, spaceId: x.spaceId, scopes: ['read'] }));
  code(await reader.execute(command), 'FORBIDDEN');
  code(await x.run({ method: 'page.create', pageId: 'note', kind: 'note', operationId: 'note-due', due: date }), 'INVALID_REQUEST');
  code(await x.read('note'), 'NOT_FOUND');
  const malformed = new Core.CoreClient(async () => ({ ok: true, value: { ...task, task: { ...task.task, due: { ...timed, timeZone: 'Wrong/Zone' } } } }));
  code(await malformed.execute({ apiVersion: 1, spaceId: x.spaceId, method: 'page.read', pageId: 'task' }), 'TRANSPORT_UNAVAILABLE');
  assert.equal(ok(await x.read()).head, task.head);
});

test('due updates obey inherited Trash and editor updates cannot forge semantic due state', async t => {
  const x = setup(t);
  const folder = ok(await x.run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Projects', operationId: 'folder' }));
  const note = ok(await x.run({ method: 'page.create', kind: 'note', pageId: 'note', operationId: 'note', parentFolderId: folder.folderId }));
  ok(await x.create({ due: date, inNote: { noteId: 'note', expectedHead: note.head, blockId: 'slot' } }));
  const task = ok(await x.read());
  const context = { pageId: 'task', contextId: 'due-context' };
  const checkout = ok(await x.run({ ...context, method: 'editor.open' }));
  const draft = decode({ pageId: 'task', kind: 'tasks', bytes: Core.fromBase64(checkout.payload), hash: checkout.head });
  try {
    const vector = Y.encodeStateVector(draft);
    draft.getMap('page').set('task', { ...task.task, due: timed });
    code(await x.run({ ...context, method: 'editor.apply', operationId: 'forge-due', grant: checkout.grant, baseHead: checkout.head,
      generation: 1, update: Core.toBase64(Y.encodeStateAsUpdate(draft, vector)) }), 'EDITOR_SCOPE_VIOLATION');
  } finally { draft.destroy(); }
  ok(await x.run({ method: 'folder.trash', folderId: folder.folderId, expectedRevision: folder.revision, operationId: 'trash' }));
  code(await x.run({ method: 'task.update', pageId: 'task', expectedHead: task.head, operationId: 'trashed-due', due: timed }), 'PAGE_TRASHED');
  assert.equal(ok(await x.read()).head, task.head);
});
