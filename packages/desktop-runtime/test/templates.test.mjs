import { pageContent } from '../../editor/src/schema.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SpaceService, CoreClient, ProfileSpaces, isProfileCommand } from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { SqliteProfile } from '../src/sqlite-store.ts';

const ok = reply => { assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value; };
const code = (reply, expected) => { assert.equal(reply.ok, false, 'expected ' + expected); assert.equal(reply.error.code, expected); };

function setup(t) {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-templates-'));
  const profile = SqliteProfile.create(join(directory, 'profile'));
  t.after(() => { try { profile.close(); } catch (error) { if (error.code !== 'ERR_INVALID_STATE') throw error; } rmSync(directory, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Templates');
  const other = profile.createSpace('Other').spaceId;
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine);
  const metadata = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const principal = { spaceId, peerId: 'template-peer', scopes: ['read', 'write'] };
  const client = new CoreClient(c => isProfileCommand(c) ? metadata.execute(c, principal) : service.execute(c, principal));
  const run = input => client.execute({ apiVersion: 1, spaceId, ...input });
  const note = (pageId, extra = {}) => ({ method: 'page.create', operationId: 'create-' + pageId, pageId, kind: 'note',
    content: pageContent(pageId, ''), properties: {}, ...extra });
  const folder = (name, area, parentFolderId = null) => run({ method: 'folder.create', operationId: 'folder-' + name, name, area, parentFolderId });
  const meta = async pageId => ok(await run({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === pageId);
  const move = async (pageId, parentFolderId) => {
    const item = await meta(pageId);
    const head = ok(await run({ method: 'page.read', pageId })).head;
    return run({ method: 'page.move', pageId, operationId: 'move-' + pageId + '-' + String(parentFolderId), expectedRevision: item.revision,
      expectedHead: head, destinationSpaceId: spaceId, parentFolderId });
  };
  const runIn = (target, input) => client.execute({ apiVersion: 1, spaceId: target, ...input });
  return { profile, spaceId, other, client, run, runIn, note, folder, meta, move, metadata, principal };
}

test('a template lives in Templates: the top level or a Templates folder, never a Notes folder', async t => {
  const x = setup(t);
  const notes = ok(await x.folder('Projects', 'notes'));
  const templates = ok(await x.folder('Meetings', 'templates'));
  ok(await x.run(x.note('top', { role: 'template' })));
  ok(await x.run(x.note('inside', { role: 'template', parentFolderId: templates.folderId })));
  code(await x.run(x.note('wrong', { role: 'template', parentFolderId: notes.folderId })), 'FOLDER_PARENT_NOT_FOUND');
  code(await x.run(x.note('plain', { parentFolderId: templates.folderId })), 'FOLDER_PARENT_NOT_FOUND');
  ok(await x.run(x.note('plain-ok', { parentFolderId: notes.folderId })));
  const top = await x.meta('top'), inside = await x.meta('inside');
  assert.deepEqual([top.role, top.parentFolderId], ['template', null]);
  assert.deepEqual([inside.role, inside.parentFolderId], ['template', templates.folderId]);
  assert.equal((await x.meta('plain-ok')).role, 'note');
  // A task is never a template, and a Daily Note is never one.
  code(await x.run(x.note('task', { kind: 'task', role: 'template' })), 'INVALID_REQUEST');
});

test('a template moves only within Templates and a note never moves into Templates', async t => {
  const x = setup(t);
  const notes = ok(await x.folder('Projects', 'notes'));
  const first = ok(await x.folder('First', 'templates'));
  const second = ok(await x.folder('Second', 'templates'));
  ok(await x.run(x.note('template', { role: 'template', parentFolderId: first.folderId })));
  ok(await x.run(x.note('plain', { parentFolderId: notes.folderId })));
  ok(await x.move('template', second.folderId));
  assert.equal((await x.meta('template')).parentFolderId, second.folderId);
  ok(await x.move('template', null));
  assert.equal((await x.meta('template')).parentFolderId, null);
  code(await x.move('template', notes.folderId), 'FOLDER_PARENT_NOT_FOUND');
  code(await x.move('plain', first.folderId), 'FOLDER_PARENT_NOT_FOUND');
  // A Templates folder moves only within Templates.
  const inner = ok(await x.folder('Inner', 'templates', first.folderId));
  const moveFolder = (folder, parentFolderId, name) => x.run({ method: 'folder.move', operationId: name, folderId: folder.folderId,
    expectedRevision: folder.revision, destinationSpaceId: x.spaceId, parentFolderId });
  ok(await moveFolder(inner, second.folderId, 'move-inner'));
  code(await moveFolder(second, notes.folderId, 'move-second-to-notes'), 'FOLDER_PARENT_NOT_FOUND');
});

test('a template and its Templates folder go to Trash and come back', async t => {
  const x = setup(t);
  const folder = ok(await x.folder('Meetings', 'templates'));
  ok(await x.run(x.note('inside', { role: 'template', parentFolderId: folder.folderId })));
  ok(await x.run({ method: 'folder.trash', operationId: 'trash-folder', folderId: folder.folderId, expectedRevision: folder.revision }));
  const trashed = await x.meta('inside');
  assert.equal(trashed.status, 'trashed');
  assert.equal(trashed.role, 'template');
  const listed = ok(await x.run({ method: 'folder.list', area: 'templates', status: 'all' })).folders.find(item => item.folderId === folder.folderId);
  ok(await x.run({ method: 'folder.restore', operationId: 'restore-folder', folderId: folder.folderId, expectedRevision: listed.revision }));
  const restored = await x.meta('inside');
  assert.notEqual(restored.status, 'trashed');
  assert.equal(restored.parentFolderId, folder.folderId);
});

test('a Templates folder keeps its own saved view and the Notes view is untouched', async t => {
  const x = setup(t);
  const folder = ok(await x.folder('Meetings', 'templates'));
  ok(await x.run(x.note('inside', { role: 'template', parentFolderId: folder.folderId })));
  const page = (await x.meta('inside'));
  const update = ok(await x.run({ method: 'collection.view.update', operationId: 'view', area: 'templates', parentFolderId: folder.folderId,
    expectedRevision: 0, sort: { key: 'manual', descending: false }, manualOrder: [{ resourceType: 'page', resourceId: page.pageId }], layout: 'gallery' }));
  assert.equal(update.layout, 'gallery');
  assert.deepEqual(ok(await x.run({ method: 'collection.view.list', area: 'templates' })).views.map(view => view.parentFolderId), [folder.folderId]);
  assert.deepEqual(ok(await x.run({ method: 'collection.view.list', area: 'notes' })).views, []);
});

test('a template moves to another Space: to its top level or a Templates folder, never a Notes folder', async t => {
  const x = setup(t);
  const theirTemplates = ok(await x.runIn(x.other, { method: 'folder.create', operationId: 'their-templates', name: 'Theirs', area: 'templates', parentFolderId: null }));
  const theirNotes = ok(await x.runIn(x.other, { method: 'folder.create', operationId: 'their-notes', name: 'Notes folder', area: 'notes', parentFolderId: null }));
  ok(await x.run(x.note('one', { role: 'template' })));
  ok(await x.run(x.note('two', { role: 'template' })));
  const send = async (pageId, parentFolderId) => {
    const item = await x.meta(pageId);
    const head = ok(await x.run({ method: 'page.read', pageId })).head;
    return x.run({ method: 'page.move', pageId, operationId: 'send-' + pageId + String(parentFolderId), expectedRevision: item.revision,
      expectedHead: head, destinationSpaceId: x.other, parentFolderId });
  };
  code(await send('one', theirNotes.folderId), 'FOLDER_PARENT_NOT_FOUND');
  ok(await send('one', theirTemplates.folderId));
  ok(await send('two', null));
  const theirs = ok(await x.runIn(x.other, { method: 'page.metadata.list' })).metadata;
  assert.deepEqual(theirs.map(item => [item.pageId, item.role, item.parentFolderId]).sort(),
    [['one', 'template', theirTemplates.folderId], ['two', 'template', null]]);
  assert.deepEqual(ok(await x.run({ method: 'page.metadata.list' })).metadata, []);
});

test('a Templates folder moves to another Space with its templates and subfolders', async t => {
  const x = setup(t);
  const outer = ok(await x.folder('Outer', 'templates'));
  const inner = ok(await x.folder('Inner', 'templates', outer.folderId));
  ok(await x.run(x.note('deep', { role: 'template', parentFolderId: inner.folderId })));
  ok(await x.run(x.note('shallow', { role: 'template', parentFolderId: outer.folderId })));
  ok(await x.run({ method: 'folder.move', operationId: 'send-outer', folderId: outer.folderId, expectedRevision: outer.revision,
    destinationSpaceId: x.other, parentFolderId: null }));
  const folders = ok(await x.runIn(x.other, { method: 'folder.list', area: 'templates' })).folders;
  assert.deepEqual(folders.map(folder => folder.name).sort(), ['Inner', 'Outer']);
  const pages = ok(await x.runIn(x.other, { method: 'page.metadata.list' })).metadata;
  assert.deepEqual(pages.map(item => [item.pageId, item.role]).sort(), [['deep', 'template'], ['shallow', 'template']]);
  assert.deepEqual(ok(await x.run({ method: 'folder.list', area: 'templates' })).folders, []);
});

test('duplicating a template or a Templates folder keeps the copies templates, in Templates', async t => {
  const x = setup(t);
  const folder = ok(await x.folder('Meetings', 'templates'));
  ok(await x.run(x.note('agenda', { role: 'template', parentFolderId: folder.folderId })));
  ok(await x.run(x.note('top', { role: 'template' })));
  const duplicate = async pageId => {
    const item = await x.meta(pageId);
    const head = ok(await x.run({ method: 'page.read', pageId })).head;
    return ok(await x.run({ method: 'page.duplicate', pageId, operationId: 'copy-' + pageId, expectedRevision: item.revision, expectedHead: head }));
  };
  const copy = await duplicate('agenda'), topCopy = await duplicate('top');
  const agenda = await x.meta(copy.resourceId), top = await x.meta(topCopy.resourceId);
  assert.deepEqual([agenda.role, agenda.parentFolderId], ['template', folder.folderId]);
  assert.deepEqual([top.role, top.parentFolderId], ['template', null]);
  const folderCopy = ok(await x.run({ method: 'folder.duplicate', operationId: 'copy-folder', folderId: folder.folderId, expectedRevision: folder.revision }));
  const copiedPages = (await x.run({ method: 'page.metadata.list' })).value.metadata.filter(item => folderCopy.pages.some(page => page.resourceId === item.pageId));
  assert.ok(copiedPages.length >= 1 && copiedPages.every(item => item.role === 'template'), JSON.stringify(copiedPages));
  assert.equal(ok(await x.run({ method: 'folder.list', area: 'templates' })).folders.length, 2);
});

test('a new note from a template is an ordinary copy in a Notes folder, and the template is untouched', async t => {
  const x = setup(t);
  const notes = ok(await x.folder('Projects', 'notes'));
  const templates = ok(await x.folder('Meetings', 'templates'));
  ok(await x.run(x.note('agenda', { role: 'template', parentFolderId: templates.folderId, content: pageContent('Weekly meeting', 'Agenda body') })));
  ok(await x.run(x.note('plain', { content: pageContent('Plain', '') })));
  const fromTemplate = async (pageId, parentFolderId, operation = 'from-' + pageId + String(parentFolderId)) => {
    const item = await x.meta(pageId);
    const head = ok(await x.run({ method: 'page.read', pageId })).head;
    return x.run({ method: 'page.duplicate', pageId, operationId: operation, expectedRevision: item.revision, expectedHead: head, fromTemplate: { parentFolderId } });
  };
  const made = ok(await fromTemplate('agenda', notes.folderId));
  const note = await x.meta(made.resourceId);
  assert.deepEqual([note.role, note.parentFolderId, note.favorite], ['note', notes.folderId, false]);
  const read = ok(await x.run({ method: 'page.read', pageId: made.resourceId }));
  assert.equal(read.title, 'Weekly meeting', 'the title is the template\'s, with no Copy of');
  assert.deepEqual([(await x.meta('agenda')).role, (await x.meta('agenda')).parentFolderId], ['template', templates.folderId]);
  // At the top level of Notes too.
  assert.equal((await x.meta(ok(await fromTemplate('agenda', null)).resourceId)).parentFolderId, null);
  // Only a template is a source, and the destination is a Notes folder.
  code(await fromTemplate('plain', null), 'NOT_A_TEMPLATE');
  code(await fromTemplate('agenda', templates.folderId, 'into-templates'), 'FOLDER_PARENT_NOT_FOUND');
  // An exact retry returns the same note.
  assert.equal(ok(await fromTemplate('agenda', notes.folderId)).resourceId, made.resourceId);
});

test('From template creates another template in Templates root or subfolder, never a Notes note', async t => {
  const x = setup(t);
  const notes = ok(await x.folder('Projects', 'notes'));
  const templates = ok(await x.folder('Meetings', 'templates'));
  ok(await x.run(x.note('agenda', { role: 'template', content: pageContent('Weekly meeting', 'Agenda body') })));
  const source = ok(await x.run({ method: 'page.read', pageId: 'agenda' }));
  const meta = await x.meta('agenda');
  const request = (parentFolderId, operationId, role = 'template') => ({
    method: 'page.duplicate', pageId: 'agenda', operationId, expectedHead: source.head,
    expectedRevision: meta.revision, fromTemplate: { parentFolderId, role },
  });
  for (const [parent, operation] of [[null, 'root-template'], [templates.folderId, 'folder-template']]) {
    const command = request(parent, operation);
    const made = ok(await x.run(command));
    const copied = await x.meta(made.resourceId);
    assert.deepEqual([copied.role, copied.parentFolderId, copied.favorite], ['template', parent, false]);
    const read = ok(await x.run({ method: 'page.read', pageId: made.resourceId }));
    assert.equal(read.title, source.title);
    assert.notEqual(read.head, source.head);
    assert.deepEqual(ok(await x.run(command)), made);
    code(await x.run({ ...command, fromTemplate: { parentFolderId: parent, role: 'note' } }), 'OPERATION_ID_REUSED');
  }
  code(await x.run(request(notes.folderId, 'wrong-area')), 'FOLDER_PARENT_NOT_FOUND');
  assert.deepEqual(await x.meta('agenda'), meta);
  assert.equal(ok(await x.run({ method: 'page.read', pageId: 'agenda' })).head, source.head);
});

test('a distinct template destination cannot retry the unresolved creation of another note', async () => {
  const { WindowWorkspace } = await import('../../ui/src/window-workspace.mjs');
  const target = 'from-template:page:agenda';
  const input = { method: 'page.duplicate', apiVersion: 1, spaceId: 's', pageId: 'agenda', expectedHead: 'a'.repeat(64),
    expectedRevision: 2, fromTemplate: { parentFolderId: 'folder-a' } };
  const entry = { input, command: { ...input, operationId: 'copy-a' }, uncertain: true };
  const calls = [];
  const model = {
    frozen: false, preparing: new Set(), resourceWrites: new Map([[target, entry]]),
    submitResourceChange: async (...args) => { calls.push(args); return { resourceId: 'created-a' }; },
    nextId: () => 'copy-b',
    spaceId: 's',
    prepareNoteEdit: async () => ({ page: { head: 'b'.repeat(64) }, revision: 3 }),
    duplicateResource: WindowWorkspace.prototype.duplicateResource,
  };
  await assert.rejects(model.duplicateResource('page', 'agenda', undefined, { fromTemplate: { parentFolderId: 'folder-b' } }), /previous template creation/i);
  await assert.rejects(model.duplicateResource('page', 'agenda', undefined, { fromTemplate: { parentFolderId: 'folder-a', role: 'template' } }), /previous template creation/i);
  assert.deepEqual(calls, []);
  assert.equal(model.resourceWrites.get(target), entry);
  assert.equal((await model.duplicateResource('page', 'agenda', undefined, { fromTemplate: { parentFolderId: 'folder-a' } })).resourceId, 'created-a');
  assert.deepEqual(calls[0], [target, input, 'copy-a'], 'retry preserves the exact operation and destination');
  model.resourceWrites.clear();
  await model.duplicateResource('page', 'agenda', undefined, { fromTemplate: { parentFolderId: 'folder-b' } });
  assert.equal(calls[1][1].fromTemplate.parentFolderId, 'folder-b');
  assert.equal(calls[1][2], 'copy-b');
});

test('the CLI makes a note from a template through the same Core command', async t => {
  const { runHumanCli } = await import('../src/cli.mjs');
  const x = setup(t);
  const notes = ok(await x.folder('Projects', 'notes'));
  ok(await x.run(x.note('agenda', { role: 'template', content: pageContent('Weekly meeting', 'Body') })));
  const template = await x.meta('agenda');
  const head = ok(await x.run({ method: 'page.read', pageId: 'agenda' })).head;
  let out = '', err = '';
  const result = await runHumanCli(['pages', 'from-template', 'agenda', '--folder', notes.folderId, '--revision', String(template.revision), '--head', head, '--space', x.spaceId, '--json'], {
    connect: async () => x.client, input: { isTTY: false },
    output: { write: value => { out += value; } }, errorOutput: { write: value => { err += value; } },
  });
  assert.equal(result.ok, true, err + out);
  const made = await x.meta(JSON.parse(out).resourceId);
  assert.deepEqual([made.role, made.parentFolderId], ['note', notes.folderId]);
  const templates = ok(await x.folder('Meetings', 'templates'));
  out = ''; err = '';
  const copied = await runHumanCli(['pages', 'from-template', 'agenda', '--template', '--folder', templates.folderId, '--revision', String(template.revision), '--head', head, '--space', x.spaceId, '--json'], {
    connect: async () => x.client, input: { isTTY: false },
    output: { write: value => { out += value; } }, errorOutput: { write: value => { err += value; } },
  });
  assert.equal(copied.ok, true, err + out);
  const madeTemplate = await x.meta(JSON.parse(out).resourceId);
  assert.deepEqual([madeTemplate.role, madeTemplate.parentFolderId], ['template', templates.folderId]);
});

test('a Notes folder has a default template: one live template, cleared with null, never on a Templates folder', async t => {
  const x = setup(t);
  const notes = ok(await x.folder('Projects', 'notes'));
  const templates = ok(await x.folder('Meetings', 'templates'));
  ok(await x.run(x.note('agenda', { role: 'template' })));
  ok(await x.run(x.note('plain')));
  const update = (folder, defaultTemplateId, operationId) => x.run({ method: 'folder.update', folderId: folder.folderId, operationId,
    expectedRevision: folder.revision, patch: { defaultTemplateId } });
  code(await update(notes, 'plain', 'not-a-template'), 'NOT_A_TEMPLATE');
  code(await update(templates, 'agenda', 'on-templates'), 'FOLDER_HAS_NO_DEFAULT_TEMPLATE');
  const set = ok(await update(notes, 'agenda', 'set'));
  assert.equal(set.defaultTemplateId, 'agenda');
  assert.equal(ok(await x.run({ method: 'folder.list', area: 'notes' })).folders.find(item => item.folderId === notes.folderId).defaultTemplateId, 'agenda');
  const cleared = ok(await update(set, null, 'clear'));
  assert.equal(cleared.defaultTemplateId, undefined);
});

test('schema 27 adds the default template column to an existing schema 26 store', async t => {
  const { DatabaseSync } = await import('node:sqlite');
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-default-template-upgrade-'));
  const path = join(directory, 'profile');
  let profile = SqliteProfile.create(path);
  t.after(() => { try { profile.close(); } catch {} rmSync(directory, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Upgrade');
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine), principal = { scopes: ['read', 'write'], peerId: 'upgrade' };
  const folder = ok(await core.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'folder.create', parentFolderId: null, name: 'Fruit', operationId: 'f' }, principal));
  profile.close();
  const legacy = new DatabaseSync(join(path, 'clutter.sqlite'));
  legacy.exec('ALTER TABLE folders DROP COLUMN default_template_id; PRAGMA user_version=26;');
  legacy.close();
  profile = SqliteProfile.reopen(path);
  const listed = ok(await new ProfileSpaces(profile, undefined, qualifiedEngine).execute({ apiVersion: 1, spaceId, area: 'notes', method: 'folder.list' }, principal));
  assert.equal(listed.folders[0].folderId, folder.folderId);
  profile.close();
  const check = new DatabaseSync(join(path, 'clutter.sqlite'));
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 28);
  assert.equal(check.prepare('PRAGMA table_info(folders)').all().some(row => row.name === 'default_template_id'), true);
  check.close();
  profile = SqliteProfile.reopen(path);
});

test('The Inbox keeps its own saved view, apart from the Notes top level, and has no parent folder', async t => {
  const x = setup(t);
  const fruit = ok(await x.folder('Fruit', 'notes'));
  const update = (area, parentFolderId, expectedRevision, key, operationId) => x.run({ method: 'collection.view.update', area, parentFolderId, expectedRevision,
    sort: { key, descending: false }, operationId });
  ok(await update('notes', null, 0, 'name', 'notes-root'));
  const unsorted = ok(await update('unsorted', null, 0, 'created', 'unsorted-root'));
  assert.equal(unsorted.area, 'unsorted');
  ok(await x.run({ method: 'collection.view.update', area: 'unsorted', parentFolderId: null, expectedRevision: 1, layout: 'gallery', operationId: 'unsorted-layout' }));
  const read = async area => ok(await x.run({ method: 'collection.view.list', area })).views;
  assert.deepEqual((await read('notes')).map(view => [view.parentFolderId, view.sort.key, view.layout ?? null]), [[null, 'name', null]]);
  assert.deepEqual((await read('unsorted')).map(view => [view.parentFolderId, view.sort.key, view.layout]), [[null, 'created', 'gallery']]);
  // A folder is never in the unsorted area, so its view cannot be there either.
  code(await update('unsorted', fruit.folderId, 0, 'name', 'unsorted-folder'), 'FOLDER_PARENT_NOT_FOUND');
});

test('manual order has exactly the active typed siblings of Inbox, Notes and Templates', async t => {
  const x = setup(t);
  const group = ok(await x.folder('Group', 'notes'));
  const first = ok(await x.folder('First', 'templates'));
  const second = ok(await x.folder('Second', 'templates'));
  await Promise.all([
    x.run(x.note('loose')), x.run(x.note('loose-two')),
    x.run(x.note('template', { role: 'template' })),
    x.run(x.note('filed', { parentFolderId: group.folderId })),
    x.run(x.note('inside', { role: 'template', parentFolderId: first.folderId })),
    x.run(x.note('day', { role: 'daily-note', day: '2030-01-05', content: pageContent() })),
    x.run(x.note('task', { kind: 'task' })),
  ].map(async promise => ok(await promise)));
  const page = resourceId => ({ resourceType: 'page', resourceId });
  const folder = resourceId => ({ resourceType: 'folder', resourceId });
  const command = (area, parentFolderId, expectedRevision, manualOrder, operationId) =>
    ({ method: 'collection.view.update', area, parentFolderId, expectedRevision,
      sort: { key: 'manual', descending: false }, manualOrder, operationId });
  const update = (...args) => x.run(command(...args));
  const read = async area => (ok(await x.run({ method: 'collection.view.list', area })).views).find(view => view.parentFolderId === null);
  const notesRoot = ok(await update('notes', null, 0, [folder(group.folderId)], 'notes-order'));
  for (const [i, item] of [page('loose'), page('template'), page('day'), page('task')].entries())
    code(await update('notes', null, 1, [item], 'bad-notes-' + i), 'INVALID_ORDER');
  for (const [i, item] of [folder(group.folderId), page('filed'), page('template'), page('day'), page('task')].entries())
    code(await update('unsorted', null, 0, [item], 'bad-inbox-' + i), 'INVALID_ORDER');
  const inboxInput = command('unsorted', null, 0, [page('loose-two'), page('loose')], 'inbox-order');
  const inbox = ok(await x.run(inboxInput));
  assert.deepEqual(ok(await x.run(inboxInput)), inbox);
  for (const [i, item] of [page('loose'), page('inside'), folder(group.folderId)].entries())
    code(await update('templates', null, 0, [item], 'bad-templates-' + i), 'INVALID_ORDER');
  const templateOrder = ok(await update('templates', null, 0, [folder(first.folderId), page('template'), folder(second.folderId)], 'template-order'));
  assert.equal(templateOrder.manualOrder[1].resourceId, 'template');
  // Moving a template folder position at root must not erase root template pages.
  ok(await x.run({ method: 'folder.move', folderId: second.folderId, expectedRevision: second.revision, destinationSpaceId: x.spaceId,
    parentFolderId: null, operationId: 'position-template-folder', position: { anchorFolderId: first.folderId, edge: 'before', expectedViewRevision: 1 } }));
  assert.ok((await read('templates')).manualOrder.some(ref => ref.resourceId === 'template'));
  // Moving an unfiled note must prune Inbox, not the Notes tree.
  ok(await x.move('loose', group.folderId));
  assert.deepEqual((await read('unsorted')).manualOrder.map(item => item.resourceId), ['loose-two']);
  assert.equal((await read('notes')).revision, notesRoot.revision);
  assert.deepEqual((await read('notes')).manualOrder, notesRoot.manualOrder);
  // The original exact receipt is still available despite changed membership.
  assert.deepEqual(ok(await x.run(inboxInput)), inbox);
  ok(await x.move('template', first.folderId));
  assert.ok((await read('templates')).manualOrder.every(ref => ref.resourceId !== 'template'));
  const remaining = await x.meta('loose-two');
  ok(await x.run({ method: 'page.trash', pageId: 'loose-two', expectedRevision: remaining.revision, operationId: 'trash-loose' }));
  code(await update('unsorted', null, 2, [page('loose-two')], 'order-trashed'), 'INVALID_ORDER');
  const trashed = await x.meta('loose-two');
  ok(await x.run({ method: 'page.restore', pageId: 'loose-two', expectedRevision: trashed.revision, operationId: 'restore-loose' }));
  assert.deepEqual((await read('unsorted')).manualOrder.map(item => item.resourceId), ['loose-two'], 'restore retains saved placement');
  const { runHumanCli } = await import('../src/cli.mjs');
  let out = '', err = '';
  const result = await runHumanCli(['folders', 'order', '--area', 'unsorted', '--items', 'page:loose-two', '--revision', '2',
    '--operation-id', 'inbox-cli-order', '--space', x.spaceId, '--json'], {
    connect: async () => x.client, input: { isTTY: false },
    output: { write: value => { out += value; } }, errorOutput: { write: value => { err += value; } },
  });
  assert.equal(result.ok, true, err + out);
  assert.equal(JSON.parse(out).manualOrder[0].resourceId, 'loose-two');
  assert.equal((await read('unsorted')).revision, 3);
});

test('schema 28 lets an existing store keep its saved views and add the Inbox one', async t => {
  const { DatabaseSync } = await import('node:sqlite');
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-unsorted-upgrade-'));
  const path = join(directory, 'profile');
  let profile = SqliteProfile.create(path);
  t.after(() => { try { profile.close(); } catch {} rmSync(directory, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Upgrade');
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine), principal = { scopes: ['read', 'write'], peerId: 'upgrade' };
  ok(await core.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'collection.view.update', parentFolderId: null, expectedRevision: 0,
    sort: { key: 'name', descending: false }, operationId: 'kept' }, principal));
  profile.close();
  // The older table did not allow the unsorted area.
  const legacy = new DatabaseSync(join(path, 'clutter.sqlite'));
  legacy.exec('PRAGMA legacy_alter_table=ON');
  const sql = legacy.prepare("SELECT sql FROM sqlite_master WHERE name='collection_views'").get().sql.replace(",'unsorted'", '');
  legacy.exec('ALTER TABLE collection_views RENAME TO collection_views_old; ' + sql + '; INSERT INTO collection_views SELECT * FROM collection_views_old; DROP TABLE collection_views_old; PRAGMA user_version=27;');
  legacy.close();
  profile = SqliteProfile.reopen(path);
  const again = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const kept = ok(await again.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'collection.view.list' }, principal)).views;
  assert.equal(kept[0].sort.key, 'name');
  ok(await again.execute({ apiVersion: 1, spaceId, area: 'unsorted', method: 'collection.view.update', parentFolderId: null, expectedRevision: 0,
    sort: { key: 'updated', descending: true }, operationId: 'new' }, principal));
  profile.close();
  const check = new DatabaseSync(join(path, 'clutter.sqlite'));
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 28);
  check.close();
  profile = SqliteProfile.reopen(path);
});

test('ordinary page.create uses a folder default, explicit content bypasses it, and exact receipts survive default changes', async t => {
  const x = setup(t);
  const folder = ok(await x.folder('Defaulted', 'notes'));
  const template = x.note('meeting', { role: 'template', content: pageContent('Meeting notes', 'Agenda'), properties: { priority: { type: 'text', value: 'high' } } });
  template.content.value.content.push({ type: 'task_block', attrs: { blockId: 'meeting-task', indent: 0, parentId: null, taskId: 'meeting-owned' } });
  const created = ok(await x.run(template));
  const owned = ok(await x.run({ method: 'page.read', pageId: 'meeting-owned' }));
  ok(await x.run({ method: 'task.update', pageId: 'meeting-owned', expectedHead: owned.head, operationId: 'complete-meeting-task', completed: true }));
  ok(await x.run({ method: 'page.update', pageId: 'meeting', expectedHead: created.head, operationId: 'cover-meeting', patch: { cover: { provider: 'link', src: 'https://example.com/meeting.png' } } }));
  const m = await x.meta('meeting');
  ok(await x.run({ method: 'page.metadata.update', pageId: 'meeting', expectedRevision: m.revision, operationId: 'describe-tmpl', patch: { description: 'Recurring meeting', favorite: true } }));
  const updated = ok(await x.run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: folder.revision, operationId: 'default-set', patch: { defaultTemplateId: 'meeting' } }));
  const normal = { method: 'page.create', pageId: 'normal', operationId: 'normal-create', kind: 'note', parentFolderId: folder.folderId };
  assert.deepEqual(x.metadata.creationPageIds({ ...normal, apiVersion: 1, spaceId: x.spaceId }, x.principal).sort(), ['meeting', 'meeting-owned']);
  const saved = ok(await x.run(normal));
  const read = ok(await x.run({ method: 'page.read', pageId: saved.pageId }));
  assert.equal(read.title, 'Meeting notes');
  assert.equal(read.content.value.content[1].content[0].text, 'Agenda');
  assert.deepEqual(read.properties, template.properties);
  assert.deepEqual({...read.cover}, { provider: 'link', src: 'https://example.com/meeting.png' });
  const copiedTaskId = read.content.value.content.find(block => block.type === 'task_block').attrs.taskId;
  assert.notEqual(copiedTaskId, 'meeting-owned');
  const copiedTask = ok(await x.run({ method: 'page.read', pageId: copiedTaskId }));
  assert.equal(copiedTask.task.noteId, 'normal');
  assert.equal(copiedTask.task.completed, true);
  assert.equal(Object.keys(saved.changedHeads).length, 2, 'one creation receipt covers the note and owned task');
  assert.deepEqual(x.metadata.creationPageIds({ ...normal, apiVersion: 1, spaceId: x.spaceId }, x.principal), []);
  assert.equal((await x.meta('normal')).description, 'Recurring meeting');
  assert.equal((await x.meta('normal')).favorite, false);
  assert.equal((await x.meta('normal')).parentFolderId, folder.folderId);
  assert.equal((await x.meta('normal')).role, 'note');
  const explicit = ok(await x.run(x.note('explicit', { parentFolderId: folder.folderId, content: pageContent('Explicit', 'Own body') })));
  assert.equal(ok(await x.run({ method: 'page.read', pageId: explicit.pageId })).title, 'Explicit');
  const blank = ok(await x.run({ ...normal, pageId: 'blank', operationId: 'blank-create', content: pageContent() }));
  assert.equal(ok(await x.run({ method: 'page.read', pageId: blank.pageId })).title, '');
  const { runHumanCli } = await import('../src/cli.mjs');
  async function cli(extra) {
    let out = '', err = '';
    const result = await runHumanCli(['pages', 'create', '--folder', folder.folderId, '--space', x.spaceId, '--json', ...extra], {
      connect: async () => x.client, input: { isTTY: false },
      output: { write: v => { out += v; } }, errorOutput: { write: v => { err += v; } },
    });
    assert.equal(result.ok, true, err);
    return JSON.parse(out);
  }
  const cliNormal = await cli(['--operation-id', 'cli-normal']);
  assert.equal(ok(await x.run({ method: 'page.read', pageId: cliNormal.pageId })).title, 'Meeting notes');
  const cliBlank = await cli(['--blank', '--operation-id', 'cli-blank']);
  assert.equal(ok(await x.run({ method: 'page.read', pageId: cliBlank.pageId })).title, '');
  const current = await x.meta('meeting');
  ok(await x.run({ method: 'page.trash', pageId: 'meeting', expectedRevision: current.revision, operationId: 'trash-meeting' }));
  const staleDefault = ok(await x.run({ ...normal, pageId: 'stale', operationId: 'stale-create' }));
  assert.equal(ok(await x.run({ method: 'page.read', pageId: staleDefault.pageId })).title, '', 'an unavailable default does not copy a trashed template');
  ok(await x.run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: updated.revision, operationId: 'default-clear', patch: { defaultTemplateId: null } }));
  assert.deepEqual(ok(await x.run(normal)), saved, 'same intent replays the original receipt, not the new default');
  const noDefault = ok(await x.run({ ...normal, pageId: 'none', operationId: 'none-create' }));
  assert.equal(ok(await x.run({ method: 'page.read', pageId: noDefault.pageId })).title, '');
});


test('selected-note task creation inherits Trash guards and purge retires its creation receipt', async t => {
  const x = setup(t);
  const folder = ok(await x.folder('Destination', 'notes'));
  const destination = ok(await x.run(x.note('destination', { parentFolderId: folder.folderId })));
  const input = { method: 'page.create', pageId: 'selected-task', kind: 'task', operationId: 'create-selected',
    inNote: { noteId: 'destination', expectedHead: destination.head, blockId: 'task-slot' } };
  const wire = { apiVersion: 1, spaceId: x.spaceId, ...input };
  assert.deepEqual(x.metadata.creationPageIds(wire, x.principal), ['destination']);
  const trashed = ok(await x.run({ method: 'folder.trash', folderId: folder.folderId,
    expectedRevision: folder.revision, operationId: 'trash-destination' }));
  code(await x.run(input), 'PAGE_TRASHED');
  code(await x.run({ method: 'page.read', pageId: 'selected-task' }), 'NOT_FOUND');
  ok(await x.run({ method: 'folder.restore', folderId: folder.folderId, expectedRevision: trashed.revision, operationId: 'restore-destination' }));
  const saved = ok(await x.run(input));
  assert.deepEqual(x.metadata.creationPageIds(wire, x.principal), []);
  const meta = await x.meta('destination');
  const trash = ok(await x.run({ method: 'page.trash', pageId: 'destination', expectedRevision: meta.revision, operationId: 'trash-note' }));
  assert.deepEqual(ok(await x.run(input)), saved);
  ok(await x.run({ method: 'page.delete', pageId: 'destination', expectedRevision: trash.revision, expectedHead: saved.changedHeads.destination, confirm: true, operationId: 'purge-note' }));
  code(await x.run(input), 'PAGE_DELETED');
  assert.throws(() => x.metadata.creationPageIds(wire, x.principal), { code: 'PAGE_DELETED' });
  code(await x.run({ ...input, pageId: 'other-task', operationId: 'after-purge' }), 'NOT_FOUND');
  code(await x.run({ method: 'page.read', pageId: 'other-task' }), 'NOT_FOUND');
});


test('selected-note creation uses the explicit Space and retains existing note-role eligibility', async t => {
  const x = setup(t);
  const foreign = new SpaceService(x.profile.space(x.other), qualifiedEngine);
  ok(await foreign.execute({ apiVersion: 1, spaceId: x.other, ...x.note('foreign-note') }, { ...x.principal, spaceId: x.other }));
  code(await x.run({ method: 'page.create', kind: 'task', pageId: 'foreign-task', operationId: 'foreign-task',
    inNote: { noteId: 'foreign-note', expectedHead: 'a'.repeat(64), blockId: 'foreign-slot' } }), 'NOT_FOUND');
  code(await x.run({ method: 'page.read', pageId: 'foreign-task' }), 'NOT_FOUND');
  for (const [pageId, extra] of [['template', { role: 'template' }],
    ['daily', { role: 'daily-note', day: '2026-12-27', content: pageContent('', '') }]]) {
    const note = ok(await x.run(x.note(pageId, extra)));
    ok(await x.run({ method: 'page.create', kind: 'task', pageId: pageId + '-task', operationId: pageId + '-task',
      inNote: { noteId: pageId, expectedHead: note.head, blockId: pageId + '-slot' } }));
    assert.equal((await x.meta(pageId)).role, extra.role);
    assert.equal(ok(await x.run({ method: 'page.read', pageId: pageId + '-task' })).task.noteId, pageId);
  }
});
