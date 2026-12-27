import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CoreClient, ProfileSpaces, SpaceService, isProfileCommand, toBase64 } from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { pageContent } from '../../editor/src/schema.mjs';
import { SqliteProfile } from '../src/sqlite-store.ts';
import { screenshotPng } from './fixtures/image-data.mjs';
const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r.value; };
const code = (r, expected) => { assert.equal(r.ok, false); assert.equal(r.error.code, expected); };
function setup(t, hooks = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-task-move-'));
  let profile = SqliteProfile.create(join(directory, 'profile'), hooks), services = new Map(), core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const source = profile.createSpace('Source').spaceId, target = profile.createSpace('Target').spaceId;
  const actor = { peerId: 'task-move-peer', scopes: ['read', 'write'] };
  const client = new CoreClient(c => {
    if (isProfileCommand(c)) return core.execute(c, actor);
    if (!services.has(c.spaceId)) services.set(c.spaceId, new SpaceService(profile.space(c.spaceId), qualifiedEngine));
    return services.get(c.spaceId).execute(c, { ...actor, spaceId: c.spaceId });
  });
  const run = (input, spaceId = source) => client.execute({ apiVersion: 1, spaceId, ...input });
  const note = (pageId, spaceId = source) => run({ method: 'page.create', kind: 'note', pageId, operationId: 'create-' + pageId, content: pageContent(pageId, 'Keep ' + pageId), properties: {} }, spaceId);
  const read = (pageId, spaceId = source, extra = {}) => run({ method: 'page.read', pageId, ...extra }, spaceId);
  t.after(() => { profile.close(); rmSync(directory, { recursive: true, force: true }); });
  return { source, target, client, run, note, read, actor,
    get profile() { return profile; }, get core() { return core; },
    reopen() { profile.close(); profile = SqliteProfile.reopen(join(directory, 'profile'), hooks); services = new Map(); core = new ProfileSpaces(profile, undefined, qualifiedEngine); } };
}

test('task moves retain one page, guarded placement, historical body and media across Spaces and reopen', async t => {
  const x = setup(t), a = ok(await x.note('a')), b = ok(await x.note('b')), c = ok(await x.note('c', x.target));
  ok(await x.run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'task', content: pageContent('Review', 'Task body'), properties: {},
    inNote: { noteId: 'a', expectedHead: a.head, blockId: 'slot-a' } }));
  const image = screenshotPng(2, 2);
  let task = ok(await x.read('task'));
  ok(await x.run({ method: 'media.import', pageId: 'task', operationId: 'media', expectedHead: task.head,
    attachmentId: 'reference', role: 'body', name: 'reference.png', mime: 'image/png', payload: toBase64(image) }));
  task = ok(await x.read('task'));
  const initial = task, currentA = ok(await x.read('a'));
  const inbox = { method: 'task.move', pageId: 'task', expectedHead: task.head, operationId: 'to-inbox',
    fromNote: { noteId: 'a', expectedHead: currentA.head }, destinationSpaceId: x.source, inNote: null };
  const movedInbox = ok(await x.run(inbox));
  assert.deepEqual(ok(await x.run(inbox)), movedInbox);
  task = ok(await x.read('task')); assert.equal(task.task.noteId, null); assert.equal(task.task.pageEnabled, true);
  assert.equal(ok(await x.read('a')).content.value.content.some(block => block.type === 'task_block'), false);
  const toB = { ...inbox, operationId: 'to-b', expectedHead: task.head, fromNote: null,
    inNote: { noteId: 'b', expectedHead: b.head, blockId: 'slot-b' } };
  ok(await x.run(toB)); task = ok(await x.read('task'));
  const sourceB = ok(await x.read('b'));
  const transfer = { ...toB, operationId: 'cross-space', expectedHead: task.head,
    fromNote: { noteId: 'b', expectedHead: sourceB.head }, destinationSpaceId: x.target,
    inNote: { noteId: 'c', expectedHead: c.head, blockId: 'slot-c' } };
  const result = ok(await x.run(transfer));
  assert.equal(result.destinationSpaceId, x.target);
  code(await x.read('task'), 'NOT_FOUND');
  task = ok(await x.read('task', x.target));
  assert.equal(task.task.noteId, 'c'); assert.deepEqual(task.content, initial.content);
  assert.equal(ok(await x.read('b')).content.value.content.some(block => block.type === 'task_block'), false);
  assert.equal(ok(await x.read('c', x.target)).content.value.content.at(-1).attrs.taskId, 'task');
  assert.deepEqual(ok(await x.run(transfer)), result);
  assert.deepEqual(ok(await x.read('task', x.target, { atHead: initial.head })).content, initial.content);
  const media = ok(await x.run({ method: 'media.read', pageId: 'task', attachmentId: 'reference' }, x.target));
  assert.equal(media.payload, toBase64(image));
  code(await x.run({ ...transfer, inNote: null }), 'OPERATION_ID_REUSED');
  x.reopen(); assert.deepEqual(ok(await x.run(transfer)), result);
  assert.equal(ok(await x.read('task', x.target)).head, task.head);
  ok(await x.run({ method: 'space.delete', confirmationName: 'Source', operationId: 'delete-source' }));
  assert.deepEqual(ok(await x.read('task', x.target, { atHead: initial.head })).content, initial.content);
  assert.equal(ok(await x.run({ method: 'media.read', pageId: 'task', attachmentId: 'reference' }, x.target)).payload, toBase64(image));
  x.reopen(); assert.equal(ok(await x.read('task', x.target)).head, task.head);
});


test('task move refuses stale scope and destination conflicts and rolls both Spaces back on failure', async t => {
  let fail = false;
  const x = setup(t, { beforeCommit(c) { if (fail && c.method === 'task.move' && c.spaceId === x.target) throw Error('injected'); } });
  const a = ok(await x.note('a')), b = ok(await x.note('b', x.target));
  ok(await x.run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'task',
    inNote: { noteId: 'a', expectedHead: a.head, blockId: 'source-slot' } }));
  const task = ok(await x.read('task')), source = ok(await x.read('a'));
  const move = { method: 'task.move', pageId: 'task', expectedHead: task.head, operationId: 'move',
    fromNote: { noteId: 'a', expectedHead: source.head }, destinationSpaceId: x.target,
    inNote: { noteId: 'b', expectedHead: b.head, blockId: 'target-slot' } };
  for (const [patch, expected] of [
    [{ expectedHead: 'a'.repeat(64) }, 'CONFLICT'], [{ fromNote: null }, 'TASK_PLACEMENT_CONFLICT'],
    [{ fromNote: { noteId: 'a', expectedHead: a.head } }, 'CONFLICT'],
    [{ inNote: { ...move.inNote, expectedHead: 'a'.repeat(64) } }, 'CONFLICT'],
    [{ inNote: { ...move.inNote, noteId: 'missing' } }, 'NOT_FOUND'],
    [{ inNote: { ...move.inNote, blockId: ok(await x.read('b', x.target)).content.value.content[1].attrs.blockId } }, 'INVALID_CONTENT'],
  ]) {
    code(await x.run({ ...move, ...patch }), expected);
    assert.equal(ok(await x.read('task')).head, task.head);
    assert.equal(ok(await x.read('a')).head, source.head);
    assert.equal(ok(await x.read('b', x.target)).head, b.head);
  }
  code(await x.core.execute({ apiVersion: 1, spaceId: x.source, ...move }, { ...x.actor, scopes: ['read'] }), 'FORBIDDEN');
  fail = true; code(await x.run(move), 'INTERNAL_ERROR');
  assert.equal(ok(await x.read('a')).head, source.head);
  assert.equal(ok(await x.read('b', x.target)).head, b.head);
  assert.equal(ok(await x.read('task')).head, task.head);
  code(await x.read('task', x.target), 'NOT_FOUND');
  fail = false;
  ok(await x.run(move));
  x.reopen(); assert.equal(ok(await x.read('task', x.target)).task.noteId, 'b');
});

test('moving the final task block uses the shared deletion transform and preserves inline presentation until Inbox', async t => {
  const x = setup(t), content = pageContent('Only task', '');
  content.value.content[1] = { type: 'task_block', attrs: { blockId: 'only', taskId: 'inline', indent: 0, parentId: null } };
  ok(await x.run({ method: 'page.create', kind: 'note', pageId: 'note', operationId: 'note', content, properties: {} }));
  const initial = ok(await x.read('inline')), note = ok(await x.read('note'));
  assert.equal(initial.task.pageEnabled, false);
  const command = { method: 'task.move', pageId: 'inline', expectedHead: initial.head, operationId: 'last-task',
    fromNote: { noteId: 'note', expectedHead: note.head }, destinationSpaceId: x.source, inNote: null };
  ok(await x.run(command));
  const after = ok(await x.read('note'));
  assert.equal(after.content.value.content[0].content[0].text, 'Only task');
  assert.equal(after.content.value.content.length, 2);
  assert.equal(after.content.value.content[1].type, 'paragraph');
  assert.ok(after.content.value.content[1].attrs.blockId);
  assert.equal(ok(await x.read('inline')).task.pageEnabled, true);
});


test('task move preserves completion and inline state, refuses task destinations and inherited Trash, and keeps same-note placement stable', async t => {
  const x = setup(t), folder = ok(await x.run({ method: 'folder.create', area: 'templates', name: 'Templates', parentFolderId: null, operationId: 'folder' }, x.target));
  const sourceContent = pageContent('Source', 'Body');
  sourceContent.value.content.push({ type: 'task_block', attrs: { blockId: 'slot', taskId: 'task', indent: 0, parentId: null } });
  ok(await x.run({ method: 'page.create', kind: 'note', pageId: 'a', operationId: 'a', content: sourceContent, properties: {} }));
  const destination = ok(await x.run({ method: 'page.create', kind: 'note', pageId: 'template', operationId: 'template', role: 'template', parentFolderId: folder.folderId }, x.target));
  let task = ok(await x.read('task'));
  ok(await x.run({ method: 'task.update', pageId: 'task', expectedHead: task.head, operationId: 'complete', completed: true }));
  task = ok(await x.read('task'));
  const a = ok(await x.read('a'));
  const command = { method: 'task.move', pageId: 'task', expectedHead: task.head, operationId: 'move-template',
    fromNote: { noteId: 'a', expectedHead: a.head }, destinationSpaceId: x.target,
    inNote: { noteId: 'template', expectedHead: destination.head, blockId: 'template-task' } };
  const same = { ...command, operationId: 'same', destinationSpaceId: x.source,
    inNote: { noteId: 'a', expectedHead: a.head, blockId: 'unused' } };
  ok(await x.run(same));
  assert.equal(ok(await x.read('a')).head, a.head); assert.equal(ok(await x.read('task')).task.blockId, 'slot');
  const trash = ok(await x.run({ method: 'folder.trash', folderId: folder.folderId, expectedRevision: folder.revision, operationId: 'trash' }, x.target));
  code(await x.run(command), 'PAGE_TRASHED');
  ok(await x.run({ method: 'folder.restore', folderId: folder.folderId, expectedRevision: trash.revision, operationId: 'restore' }, x.target));
  code(await x.run({ ...command, destinationSpaceId: x.source, inNote: { noteId: 'task', expectedHead: task.head, blockId: 'nested' } }), 'NOTE_REQUIRED');
  ok(await x.run(command)); task = ok(await x.read('task', x.target));
  assert.equal(task.task.pageEnabled, false); assert.equal(task.task.completed, true);
  const template = ok(await x.read('template', x.target));
  assert.equal(template.content.value.content.at(-1).attrs.taskId, 'task');
  assert.equal(ok(await x.run({ method: 'page.metadata.list' }, x.target)).metadata.find(page => page.pageId === 'template').role, 'template');
  const inbox = { ...command, spaceId: x.target, operationId: 'cross-inbox', expectedHead: task.head,
    fromNote: { noteId: 'template', expectedHead: template.head }, destinationSpaceId: x.source, inNote: null };
  ok(await x.client.execute({ apiVersion: 1, ...inbox }));
  const after = ok(await x.read('task')); assert.equal(after.task.pageEnabled, true); assert.equal(after.task.completed, true);
});

test('task move refuses target task-ID and current media-identity collisions without changing either Space', async t => {
  for (const collision of ['page', 'media']) {
    const x = setup(t), destination = ok(await x.note('destination', x.target));
    ok(await x.run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'task' }));
    if (collision === 'page') ok(await x.run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'other-task' }, x.target));
    else for (const [pageId, spaceId] of [['task', x.source], ['destination', x.target]]) {
      const page = ok(await x.read(pageId, spaceId));
      ok(await x.run({ method: 'media.import', pageId, expectedHead: page.head, operationId: 'media', attachmentId: 'shared-attachment',
        role: 'body', name: 'image.png', mime: 'image/png', payload: toBase64(screenshotPng(2, 2)) }, spaceId));
    }
    const task = ok(await x.read('task')), note = ok(await x.read('destination', x.target));
    const command = { method: 'task.move', pageId: 'task', expectedHead: task.head, operationId: 'collision', fromNote: null,
      destinationSpaceId: x.target, inNote: { noteId: 'destination', expectedHead: note.head, blockId: 'slot' } };
    code(await x.run(command), collision === 'page' ? 'PAGE_ID_CONFLICT' : 'IMAGE_ATTACHMENT_CONFLICT');
    assert.equal(ok(await x.read('task')).head, task.head); assert.equal(ok(await x.read('destination', x.target)).head, note.head);
    x.reopen(); assert.equal(ok(await x.read('task')).head, task.head);
  }
});

test('task move resolves a lost commit acknowledgement after reopen and validates scoped client replies', async t => {
  let lose = true;
  const x = setup(t, { afterCommit(c) { if (lose && c.method === 'task.move') throw Error('lost'); } });
  ok(await x.run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: 'task' }));
  const task = ok(await x.read('task'));
  const command = { apiVersion: 1, spaceId: x.source, method: 'task.move', pageId: 'task', expectedHead: task.head,
    operationId: 'uncertain', fromNote: null, destinationSpaceId: x.target, inNote: null };
  code(await x.client.execute(command), 'OUTCOME_UNKNOWN');
  lose = false; x.reopen();
  const receipt = ok(await x.client.execute(command));
  assert.deepEqual(ok(await x.client.execute(command)), receipt);
  assert.equal(ok(await x.read('task', x.target)).head, receipt.head);
  for (const patch of [{ destinationSpaceId: x.source }, { head: 'a'.repeat(64) },
    { changes: [...receipt.changes, receipt.changes[0]] }, { changes: receipt.changes.map(c => ({ ...c, spaceId: x.source })) }]) {
    const malformed = new CoreClient(async () => ({ ok: true, value: { ...receipt, ...patch } }));
    code(await malformed.execute(command), 'OUTCOME_UNKNOWN');
  }
});
