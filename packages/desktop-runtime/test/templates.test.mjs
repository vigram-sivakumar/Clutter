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
  return { spaceId, other, client, run, runIn, note, folder, meta, move };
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
