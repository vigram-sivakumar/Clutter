import { screenshotPng, gifImage } from './fixtures/image-data.mjs';
import { pageContent } from '../../editor/src/schema.mjs';
import ts from 'typescript';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdtempSync,
  mkdirSync,
  unlinkSync,
  symlinkSync,
  rmSync,
  existsSync,
  renameSync,
  realpathSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { WindowStateStore } from '../src/host/view-state.mjs';
import { SqliteProfile, SqliteStore } from '../src/sqlite-store.ts';
import {
  SpaceService,
  ProfileSpaces,
  CoreClient,
  parseCommand,
  isProfileCommand,
  commandSchema,
  catalogue,
  stable,
  MAX_COMMAND_FRAME_BYTES,
  MAX_ASSET_BYTES,
  toBase64,
  fromBase64,
  mediaReferencePath,
  parseMediaReferencePath,
  mediaReadCommand,
  mediaReplyMatches,
} from '../../core/src/index.ts';
import { qualifiedEngine } from '../../editor/src/engine.mjs';
import { decode } from '../../editor/src/page-codec.mjs';
import * as Y from 'yjs';
const here = dirname(fileURLToPath(import.meta.url)),
  root = join(here, '../../..');
const body = (text = 'initial', title = 'Page') =>
  pageContent(title, text, { title: 'title', body: 'b' });
const create = (spaceId, over = {}) => ({
  apiVersion: 1,
  spaceId,
  method: 'page.create',
  pageId: 'p',
  operationId: 'create',
  kind: 'note',
  content: body(),
  properties: {},
  ...over,
});
const update = (spaceId, head, over = {}) => ({
  apiVersion: 1,
  spaceId,
  method: 'page.update',
  pageId: 'p',
  operationId: 'edit',
  expectedHead: head,
  patch: { content: body('initial', 'Edited') },
  ...over,
});
function setup(t, hooks = {}) {
  const v = SqliteStore.createDisposable(hooks),
    s = new SpaceService(v, qualifiedEngine),
    principal = { spaceId: v.spaceId, scopes: ['read', 'write'] };
  t.after(() => {
    try {
      v.close();
    } catch {}
    rmSync(v.directory, { recursive: true, force: true });
  });
  return {
    v,
    s,
    principal,
    run: (c) => s.execute(c, principal),
    client: new CoreClient((c) => s.execute(c, principal)),
  };
}
async function seeded(t, hooks) {
  const x = setup(t, hooks);
  const r = await x.run(create(x.v.spaceId));
  assert.equal(r.ok, true);
  return { ...x, head: r.value.head };
}
const ok = (r) => {
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.value;
};
const code = (r, c) => {
  assert.equal(r.ok, false);
  assert.equal(r.error.code, c);
};
function read(x, extra = {}) {
  return x.run({
    apiVersion: 1,
    spaceId: x.v.spaceId,
    method: 'page.read',
    pageId: 'p',
    ...extra,
  });
}
async function processRun(args, input, service, principal) {
  const p = spawn(process.execPath, args, {
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
  });
  let out = '',
    err = '';
  p.stdout.on('data', (c) => (out += c));
  p.stderr.on('data', (c) => (err += c));
  if (service)
    p.on('message', async (m) => {
      const reply = await service.execute(m.command, principal);
      p.send({ id: m.id, reply });
    });
  p.stdin.end(input);
  const [exit, signal] = await once(p, 'exit');
  return { out, err, exit, signal };
}
test('catalogue generates strict schemas and inferred commands from the same fields', () => {
  assert.equal(commandSchema.oneOf.length, Object.keys(catalogue).length);
  assert.deepEqual(
    Object.keys(catalogue).filter((k) => k.startsWith('page.')),
    ['page.duplicate','page.trash','page.restore','page.move','page.delete','page.metadata.list', 'page.metadata.update', 'page.icon.read', 'page.list', 'page.create', 'page.read', 'page.update']
  );
  const c = create('s');
  assert.equal(parseCommand(c).method, 'page.create');
  for (const v of [
    { ...c, principal: 'admin' },
    { ...c, apiVersion: 2 },
    { ...c, spaceId: 'bad/path' },
    { ...c, content: { ...c.content, extra: 1 } },
    { ...c, properties: { x: { type: 'number', value: 'wrong' } } },
  ])
    assert.throws(() => parseCommand(v), /INVALID_REQUEST/);
  let nested = {};
  for (let i = 0; i < 34; i++) nested = { nested };
  assert.throws(
    () => parseCommand({ ...c, content: { ...c.content, value: nested } }),
    /INVALID_REQUEST/
  );
  assert.throws(
    () =>
      parseCommand(
        JSON.parse(
          JSON.stringify(c).replace(
            '"properties":{}',
            '"properties":{"__proto__":{"type":"text","value":"x"}}'
          )
        )
      ),
    /INVALID_REQUEST/
  );
});
test('media references share one path codec and map to their existing scoped Core read', () => {
  const hash = 'a'.repeat(64);
  const references = [
    { kind: 'page-icon', spaceId: 's1', pageId: 'p1', hash },
    { kind: 'folder-icon', spaceId: 's1', folderId: 'f1', hash },
    { kind: 'folder-cover', spaceId: 's1', folderId: 'f1', hash },
    { kind: 'space-avatar', spaceId: 's1', hash },
    { kind: 'page-attachment', spaceId: 's1', pageId: 'p1', attachmentId: 'a_1-x', hash },
  ];
  const methods = ['page.icon.read', 'folder.icon.read', 'folder.cover.read', 'space.avatar.read', 'media.read'];
  references.forEach((reference, index) => {
    const path = mediaReferencePath(reference);
    assert.ok(path.startsWith('/media/v1/' + reference.kind + '/'));
    assert.ok(path.endsWith('/' + hash), 'content identity is the final segment');
    assert.deepEqual(parseMediaReferencePath(path), reference);
    for (const payload of [true, false]) {
      // The mapped command is a valid catalogue command; only payload mode differs.
      const command = parseCommand(mediaReadCommand(reference, { payload }));
      assert.equal(command.method, methods[index]);
      assert.equal(command.spaceId, 's1');
      assert.equal(command.payload, payload ? undefined : false);
    }
  });
  assert.equal(mediaReadCommand(references[4], { payload: true }).attachmentId, 'a_1-x');
  for (const invalid of [
    '/media/v2/page-icon/s1/p1/' + hash, '/media/v1/page-icon/s1/' + hash, '/media/v1/page-icon/s1/p1/x/' + hash,
    '/media/v1/page-icon/s1/p1/' + hash.toUpperCase(), '/media/v1/other/s1/' + hash, '/media/v1/page-icon/s%201/p1/' + hash,
    '/media/v1/page-icon//p1/' + hash, '/api',
  ]) assert.equal(parseMediaReferencePath(invalid), null, invalid);
  assert.throws(() => mediaReferencePath({ kind: 'page-icon', spaceId: '../x', pageId: 'p', hash }), /INVALID_MEDIA_REFERENCE/);
  assert.throws(() => mediaReferencePath({ kind: 'space-avatar', spaceId: 's', hash: 'nothex' }), /INVALID_MEDIA_REFERENCE/);
  assert.equal(mediaReplyMatches(references[4], { hash, mime: 'image/png' }), true);
  assert.equal(mediaReplyMatches(references[3], { hash: 'b'.repeat(64), mime: 'image/png' }), false);
  assert.equal(mediaReplyMatches(references[3], { hash, mime: 'application/pdf' }), false, 'display URLs serve images only');
});
test('real Y root persists once; note and task share the same page operations', async (t) => {
  const x = await seeded(t);
  const task = ok(
    await x.run(
      create(x.v.spaceId, {
        pageId: 'task',
        operationId: 'task',
        kind: 'task',
        content: body('task body'),
        properties: { due: { type: 'date', value: '2026-11-15' } },
      })
    )
  );
  const p = ok(await read(x));
  assert.equal(p.kind, 'note');
  assert.equal(p.title, 'Page');
  const tp = ok(
    await x.run({
      apiVersion: 1,
      spaceId: x.v.spaceId,
      method: 'page.read',
      pageId: 'task',
    })
  );
  assert.equal(tp.content.value.content[1].content[0].text, 'task body');
  ok(
    await x.run(
      update(x.v.spaceId, task.head, {
        pageId: 'task',
        operationId: 'task-edit',
        patch: { content: body('task body', 'Task page') },
      })
    )
  );
  const db = new DatabaseSync(join(x.v.directory, 'space.sqlite'), {
    readOnly: true,
  });
  t.after(() => db.close());
  // Same connection holds exclusive lock; inspecting via another connection is intentionally refused.
  assert.throws(() => db.prepare('SELECT * FROM roots').all(), /locked/);
  const r = x.v.load('p');
  assert.ok(Buffer.from(r.bytes).includes(Buffer.from('clutter-page-y-v2')));
  assert.equal(x.v.load('p').head, x.head);
});
test('one running writer and durable identity survive service restart', async (t) => {
  const x = await seeded(t);
  assert.throws(
    () => new SpaceService(x.v, qualifiedEngine),
    /SERVICE_ALREADY_BOUND/
  );
  assert.throws(() => SqliteStore.reopenDisposable(x.v.directory), /locked/);
  const { directory, spaceId } = x.v;
  x.v.close();
  const next = SqliteStore.reopenDisposable(directory);
  t.after(() => next.close());
  assert.equal(next.spaceId, spaceId);
  const s = new SpaceService(next, qualifiedEngine);
  assert.equal(ok(await s.execute(create(spaceId), x.principal)).sequence, 1);
});
test('two Spaces share an app database and reopen with isolated pages, history and media', async (t) => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-profile-test-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => {
    profile.close();
    rmSync(fixture, { recursive: true, force: true });
  });
  assert.deepEqual(profile.listSpaces(), []);
  assert.throws(() => profile.createSpace('   '), /INVALID_SPACE_NAME/);
  const personal = profile.createSpace('  Personal  ');
  const work = profile.createSpace('Work');
  assert.notEqual(personal.spaceId, work.spaceId);
  assert.equal(personal.displayName, 'Personal');
  assert.throws(() => SqliteProfile.create(directory), /EEXIST/);
  assert.throws(() => SqliteProfile.reopen(directory), /locked/);

  const client = (spaceId) => {
    const store = profile.space(spaceId);
    const service = new SpaceService(store, qualifiedEngine);
    const principal = { spaceId, scopes: ['read', 'write'] };
    return {
      store,
      run: (command) => service.execute({ apiVersion: 1, spaceId, ...command }, principal),
    };
  };
  let a = client(personal.spaceId);
  let b = client(work.spaceId);
  const createPersonal = create(personal.spaceId, { content: body('personal', 'Personal note') });
  const createWork = create(work.spaceId, { content: body('work', 'Work note') });
  const [first, second] = (await Promise.all([a.run(createPersonal), b.run(createWork)])).map(ok);
  assert.equal(first.sequence, 1);
  // New allocations are profile-wide, while the same explicit page ID and
  // operation ID in different Spaces still address independent content.
  assert.equal(second.sequence, 2);
  assert.notEqual(first.head, second.head);
  code(await a.run({ method: 'page.read', pageId: 'p', spaceId: work.spaceId }), 'FORBIDDEN');

  const payload = toBase64(screenshotPng(4, 3));
  const photo = {
    method: 'media.import', pageId: 'p', operationId: 'photo', expectedHead: first.head,
    attachmentId: 'picture', name: 'personal.png', mime: 'image/png', role: 'body',
    payload,
  };
  assert.equal(ok(await a.run(photo)).sequence, 3);
  const current = { method: 'page.read', pageId: 'p' };
  const media = { method: 'media.read', pageId: 'p', attachmentId: 'picture' };
  const hash = ok(await a.run(media)).hash;
  code(await b.run(media), 'ATTACHMENT_NOT_FOUND');
  const mediaMeta = ok(await a.run({ ...media, payload: false }));
  assert.equal(mediaMeta.hash, hash);
  assert.equal(mediaMeta.mime, 'image/png');
  assert.equal('payload' in mediaMeta, false);
  code(await b.run({ ...media, payload: false }), 'ATTACHMENT_NOT_FOUND');
  assert.throws(() => b.store.readAsset(hash), /ASSET_NOT_FOUND/);
  code(await b.run({ ...photo, expectedHead: first.head }), 'CONFLICT');
  assert.equal(ok(await b.run({ ...photo, expectedHead: second.head, name: 'work.png' })).sequence, 4);
  assert.equal(ok(await b.run(media)).name, 'work.png');
  assert.equal(ok(await a.run(media)).name, 'personal.png');
  profile.close();

  profile = SqliteProfile.reopen(directory);
  assert.deepEqual(profile.listSpaces(), [personal, work]);
  a = client(personal.spaceId);
  b = client(work.spaceId);
  assert.deepEqual(ok(await a.run(createPersonal)), first);
  assert.deepEqual(ok(await b.run(createWork)), second);
  assert.equal(ok(await a.run({ ...current, atSequence: 1 })).head, first.head);
  assert.equal(ok(await b.run({ ...current, atSequence: second.sequence })).head, second.head);
  assert.deepEqual(ok(await a.run({ method: 'page.list' })).pages.map(({ title }) => title), ['Personal note']);
  assert.deepEqual(ok(await b.run({ method: 'page.list' })).pages.map(({ title }) => title), ['Work note']);
  assert.equal(ok(await a.run(media)).payload, payload);
  assert.equal(ok(await b.run(media)).name, 'work.png');
  profile.close();

  const file = join(directory, 'clutter.sqlite');
  const db = new DatabaseSync(file);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM asset_objects').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM space_assets').get().n, 2);
  db.close();
  renameSync(file, file + '.backup');
  assert.throws(() => SqliteProfile.reopen(directory), /ENOENT/);
  assert.equal(existsSync(file), false);
});
test('schema 4 profile upgrades preserve the saved Space and its note', async (t) => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-profile-upgrade-test-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => {
    profile.close();
    rmSync(fixture, { recursive: true, force: true });
  });
  const saved = profile.createSpace('Saved Space');
  const principal = { spaceId: saved.spaceId, scopes: ['read', 'write'] };
  const service = new SpaceService(profile.space(saved.spaceId), qualifiedEngine);
  const first = ok(await service.execute(create(saved.spaceId), principal));
  profile.close();

  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  removeCreationTimeColumns(legacy);
  legacy.exec('DROP TABLE deleted_space_assets; DROP TABLE space_deletions; DROP TABLE retired_space_creations; DROP TABLE space_operations; DROP TABLE profile_journal; DROP TABLE space_avatars; DROP TABLE space_updates; DROP TABLE profile_workspace; DROP TABLE space_creations; PRAGMA user_version=4;');
  legacy.close();

  profile = SqliteProfile.reopen(directory);
  assert.deepEqual(profile.listSpaces(), [saved]);
  assert.deepEqual(profile.startupSpace(), saved);
  const reopened = new SpaceService(profile.space(saved.spaceId), qualifiedEngine);
  assert.deepEqual(ok(await reopened.execute(create(saved.spaceId), principal)), first);
  profile.createSpace('Alphabetically first', { id: 'test-create', actorId: 'automation' });
  assert.deepEqual(profile.startupSpace(), saved);
});
test('schema 5 profile upgrades keep earlier creation receipts and add Space avatars', (t) => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-profile-avatar-upgrade-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => {
    profile.close();
    rmSync(fixture, { recursive: true, force: true });
  });
  const operation = { id: 'old-operation', actorId: 'automation' };
  const original = profile.createSpace('Home', operation);
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  removeCreationTimeColumns(legacy);
  legacy.exec('DROP TABLE deleted_space_assets; DROP TABLE space_deletions; DROP TABLE retired_space_creations; DROP TABLE space_operations; DROP TABLE profile_journal; DROP TABLE space_avatars; DROP TABLE space_updates; ALTER TABLE space_creations DROP COLUMN avatar; PRAGMA user_version=5;');
  legacy.close();

  profile = SqliteProfile.reopen(directory);
  assert.deepEqual(profile.createSpace('Home', operation), original);
  const avatar = { type: 'emoji', emoji: '📚' };
  const update = { id: 'new-avatar', actorId: 'automation' };
  assert.deepEqual(profile.updateSpaceAvatar(original.spaceId, avatar, update), { ...original, avatar });
  profile.updateSpaceAvatar(original.spaceId, null, { ...update, id: 'remove-avatar' });
  assert.deepEqual(profile.updateSpaceAvatar(original.spaceId, avatar, update), { ...original, avatar });
  assert.deepEqual(profile.startupSpace(), original);
});

test('all adapters receive the same conflict/outcome semantics; operation IDs are immutable', async (t) => {
  const x = await seeded(t);
  const c = update(x.v.spaceId, x.head);
  const receipt = ok(await x.run(c));
  assert.deepEqual(ok(await x.client.execute(c)), receipt);
  code(
    await x.run({ ...c, patch: { content: body('initial', 'different') } }),
    'OPERATION_ID_REUSED'
  );
  code(await x.run({ ...c, operationId: 'stale' }), 'CONFLICT');
  assert.equal(ok(await read(x)).title, 'Edited');
});
test('permission checks precede receipt lookup and cannot be supplied in a command', async (t) => {
  const x = await seeded(t);
  const c = create(x.v.spaceId);
  code(await x.s.execute(c, { ...x.principal, scopes: ['read'] }), 'FORBIDDEN');
  code(
    await x.s.execute(c, { spaceId: 'other', scopes: ['read', 'write'] }),
    'FORBIDDEN'
  );
  code(await x.run({ ...c, scopes: ['read', 'write'] }), 'INVALID_REQUEST');
});
test('queued request is snapshotted; later caller mutation cannot change admitted writes', async (t) => {
  const x = setup(t),
    c = create(x.v.spaceId);
  const p = x.run(c);
  c.content.value.content[0].content[0].text = 'mutated';
  ok(await p);
  assert.equal(ok(await read(x)).title, 'Page');
});
test('unknown fields/schema/content refuse without overwriting the current root', async (t) => {
  const x = await seeded(t);
  const invalids = [
    { ...body(), schemaVersion: 999 },
    { ...body(), value: { type: 'doc', content: [{ type: 'unknown' }] } },
    { ...body(), value: { ...body().value, unknown: true } },
    {
      ...body(),
      value: {
        type: 'doc',
        content: [
          {
            type: 'task_slot',
            attrs: { taskId: 'foreign', blockId: 'slot-foreign' },
          },
        ],
      },
    },
  ];
  for (const [i, b] of invalids.entries()) {
    const r = await x.run(
      update(x.v.spaceId, x.head, {
        operationId: 'bad' + i,
        patch: { content: b },
      })
    );
    assert.equal(r.ok, false);
  }
  assert.equal(ok(await read(x)).head, x.head);
  code(
    await x.run(
      update(x.v.spaceId, x.head, {
        patch: { properties: { due: { type: 'date', value: '2026-02-30' } } },
      })
    ),
    'INVALID_CONTENT'
  );
});
test('after-COMMIT fault freezes unrelated writes until exact operation resolves', async (t) => {
  let lose = false;
  const x = await seeded(t, {
    afterCommit: () => {
      if (lose) {
        lose = false;
        throw Error('lost commit');
      }
    },
  });
  lose = true;
  const c = update(x.v.spaceId, x.head);
  code(await x.run(c), 'OUTCOME_UNKNOWN');
  code(
    await x.run(create(x.v.spaceId, { pageId: 'q', operationId: 'other' })),
    'UNRESOLVED_OPERATION'
  );
  const r = ok(await x.run(c));
  assert.equal(r.sequence, 2);
  ok(await x.run(create(x.v.spaceId, { pageId: 'q', operationId: 'other' })));
});
test('pre-COMMIT fault rolls back root/head/outcome and exact retry succeeds', async (t) => {
  let fail = false;
  const x = await seeded(t, {
    beforeCommit: () => {
      if (fail) throw Error('failed');
    },
  });
  fail = true;
  const c = update(x.v.spaceId, x.head);
  code(await x.run(c), 'INTERNAL_ERROR');
  assert.equal(ok(await read(x)).head, x.head);
  fail = false;
  assert.equal(ok(await x.run(c)).sequence, 2);
});
test('disposable restrictions refuse arbitrary directories, symlink aliases and missing stores', async (t) => {
  const p = mkdtempSync(join(tmpdir(), 'not-clutter-'));
  t.after(() => rmSync(p, { recursive: true, force: true }));
  assert.throws(() => SqliteStore.reopenDisposable(p));
  const x = await seeded(t);
  x.v.close();
  const link = join(p, 'alias');
  symlinkSync(x.v.directory, link);
  assert.throws(() => SqliteStore.reopenDisposable(link), /NOT_DISPOSABLE/);
  const db = join(x.v.directory, 'space.sqlite');
  renameSync(db, db + '.bak');
  assert.throws(() => SqliteStore.reopenDisposable(x.v.directory));
  assert.equal(existsSync(db), false);
});
test('unknown store version, identity mismatch and corrupt roots are refused without repair', async (t) => {
  for (const change of [
    (db) => db.exec('PRAGMA user_version=999'),
    (db) => db.exec("UPDATE identity SET profile_id='other'"),
    (db) => db.exec("UPDATE roots SET payload=x'00'"),
  ]) {
    const x = await seeded(t);
    x.v.close();
    const file = join(x.v.directory, 'space.sqlite'),
      db = new DatabaseSync(file);
    change(db);
    db.close();
    const before = readFileSync(file);
    assert.throws(() => SqliteStore.reopenDisposable(x.v.directory));
    assert.deepEqual(readFileSync(file), before);
  }
});
test('real CLI and MCP processes use the same running Core and exact receipt', async (t) => {
  const x = setup(t),
    entry = join(
      root,
      'packages/desktop-runtime/test/fixtures/stdio-entry.mjs'
    ),
    c = create(x.v.spaceId);
  const cli = await processRun(
    [entry, 'cli'],
    JSON.stringify(c),
    x.s,
    x.principal
  );
  assert.equal(cli.exit, 0, cli.err);
  const receipt = ok(JSON.parse(cli.out));
  const messages = [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        clientInfo: { name: 'test', version: '1' },
        capabilities: {},
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'clutter_command', arguments: c },
    },
  ];
  const mcp = await processRun(
    [entry, 'mcp'],
    messages.map(JSON.stringify).join('\n') + '\n',
    x.s,
    x.principal
  );
  assert.equal(mcp.exit, 0, mcp.err);
  const replies = mcp.out.trim().split('\n').map(JSON.parse);
  assert.deepEqual(replies[1].result.tools[0].inputSchema, commandSchema);
  assert.deepEqual(ok(JSON.parse(replies[2].result.content[0].text)), receipt);
  assert.deepEqual(ok(await x.client.execute(c)), receipt);
  assert.equal(ok(await read(x)).sequence, 1);
  const help = await processRun(
    [entry, 'cli', '--help-json'],
    '',
    x.s,
    x.principal
  );
  assert.deepEqual(JSON.parse(help.out).commands, Object.keys(catalogue));
});
test('inline task placement is atomic, single-location and shared by CLI and MCP', async (t) => {
  let fail = false;
  let loseReceipt = false;
  const x = await seeded(t, {
    beforeCommit(command) {
      if (fail && command.operationId === 'place') throw Error('injected');
    },
    afterCommit(command) {
      if (loseReceipt && command.operationId === 'place') throw Error('injected');
    },
  });
  const entry = join(here, 'fixtures/stdio-entry.mjs');
  const taskId = 'inline-task';
  const taskBlock = {
    type: 'task_block',
    attrs: { blockId: 'slot', indent: 0, parentId: null, taskId },
  };
  const content = body();
  content.value.content.push(taskBlock);
  const place = update(x.v.spaceId, x.head, {
    operationId: 'place',
    patch: { content },
  });
  const runCli = async (command) => {
    const r = await processRun([entry, 'cli'], JSON.stringify(command), x.s, x.principal);
    return JSON.parse(r.out);
  };
  const base = { apiVersion: 1, spaceId: x.v.spaceId, pageId: taskId };
  const readTask = (extra = {}) => x.client.execute({
    ...base, method: 'page.read', ...extra,
  });

  fail = true;
  code(await runCli(place), 'INTERNAL_ERROR');
  assert.equal(ok(await read(x)).head, x.head);
  code(await readTask(), 'NOT_FOUND');

  fail = false;
  loseReceipt = true;
  code(await runCli(place), 'OUTCOME_UNKNOWN');
  loseReceipt = false;
  const receipt = ok(await runCli(place));
  assert.equal(receipt.pageId, 'p');
  assert.deepEqual(Object.keys(receipt.changedHeads).sort(), [taskId, 'p']);
  const task = ok(await readTask());
  assert.equal(task.sequence, receipt.sequence);
  assert.equal(task.title, '');
  assert.deepEqual({ ...task.task }, {
    noteId: 'p', blockId: 'slot', active: true, completed: false, pageEnabled: false,
  });
  assert.equal(ok(await read(x)).sequence, task.sequence);
  assert.deepEqual(ok(await runCli(place)), receipt);
  const list = { apiVersion: 1, spaceId: x.v.spaceId, method: 'page.list' };
  assert.equal(ok(await x.client.execute(list)).pages[0].pageEnabled, false);

  // A second owning note or a second placement within the same note cannot claim it.
  code(await x.run(create(x.v.spaceId, {
    pageId: 'other', operationId: 'copy', content,
  })), 'TASK_PLACEMENT_CONFLICT');
  const duplicate = structuredClone(content);
  duplicate.value.content.push({
    ...taskBlock, attrs: { ...taskBlock.attrs, blockId: 'duplicate' },
  });
  code(await x.run(update(x.v.spaceId, receipt.head, {
    operationId: 'duplicate', patch: { content: duplicate },
  })), 'DUPLICATE_TASK_PLACEMENT');

  const renamed = ok(await x.client.execute(update(x.v.spaceId, task.head, {
    pageId: taskId, operationId: 'rename', patch: { content: body('Details', 'Ship it') },
  })));
  const toggle = {
    ...base, method: 'task.update', operationId: 'convert',
    expectedHead: renamed.head, completed: true, convert: 'page',
  };
  const frames = [
    {
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-11-25', clientInfo: { name: 'test', version: '1' }, capabilities: {} },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'clutter_command', arguments: toggle } },
  ];
  const mcp = await processRun(
    [entry, 'mcp'], frames.map(JSON.stringify).join('\n') + '\n', x.s, x.principal
  );
  assert.equal(mcp.exit, 0, mcp.err);
  const converted = ok(JSON.parse(JSON.parse(mcp.out.trim().split('\n').at(-1)).result.content[0].text));
  assert.equal(converted.pageId, taskId);
  assert.equal(ok(await readTask()).title, 'Ship it');
  assert.equal(ok(await readTask()).task.pageEnabled, true);
  assert.equal(ok(await readTask()).task.completed, true);
  assert.equal(ok(await x.client.execute(list)).pages[0].pageEnabled, true);
  assert.equal(ok(await read(x)).head, receipt.head);

  const removed = ok(await x.run(update(x.v.spaceId, receipt.head, {
    operationId: 'remove', patch: { content: body() },
  })));
  assert.deepEqual(Object.keys(removed.changedHeads), ['p', taskId]);
  code(await readTask(), 'NOT_FOUND');
  assert.equal(ok(await readTask({ atSequence: converted.sequence })).title, 'Ship it');
  const listed = ok(await x.client.execute({ ...list, limit: 1 }));
  assert.deepEqual(listed.pages.map(({ pageId }) => pageId), ['p']);
  assert.equal(listed.next, undefined);

  const restored = ok(await x.run(update(x.v.spaceId, removed.head, {
    operationId: 'restore', patch: { content },
  })));
  assert.equal(ok(await readTask()).head, restored.changedHeads[taskId]);
  assert.equal(ok(await readTask()).title, 'Ship it');
  assert.equal(ok(await readTask()).task.completed, true);
  assert.equal(ok(await readTask()).task.pageEnabled, true);
});
test('Inbox tasks share canonical state, guarded completion, rollback and durable replay', async t => {
  let fail = false, loseReceipt = false;
  const x = setup(t, {
    beforeCommit(command) { if (fail && command.operationId === 'inbox-complete') throw Error('injected'); },
    afterCommit(command) { if (loseReceipt && command.operationId === 'inbox-complete') throw Error('injected'); },
  });
  const creation = create(x.v.spaceId, { pageId: 'inbox-task', kind: 'task',
    content: body('Keep the task body', 'Inbox work'), properties: { priority: { type: 'text', value: 'high' } } });
  const created = ok(await x.client.execute(creation));
  const request = { apiVersion: 1, spaceId: x.v.spaceId, pageId: creation.pageId };
  const readTask = extra => x.client.execute({ ...request, method: 'page.read', ...extra });
  const initial = ok(await readTask());
  assert.deepEqual({ ...initial.task }, { noteId: null, blockId: null, active: true, completed: false, pageEnabled: true });
  const saved = decode({ ...x.v.load(creation.pageId), hash: created.head, kind: 'tasks' });
  try { assert.equal(saved.getMap('page').has('task'), true, 'New creation persists state, not just a read default'); }
  finally { saved.destroy(); }
  const media = ok(await x.client.execute({ ...request, method: 'media.import', operationId: 'inbox-media', expectedHead: initial.head,
    attachmentId: 'reference', role: 'body', name: 'reference.png', mime: 'image/png', payload: toBase64(screenshotPng(2, 2)) }));
  const covered = ok(await x.client.execute({ ...request, method: 'page.update', operationId: 'inbox-cover', expectedHead: media.head,
    patch: { cover: { provider: 'link', src: 'https://example.com/task.png' } } }));
  const before = ok(await readTask());
  const beforeMedia = ok(await x.client.execute({ ...request, method: 'media.list' }));
  const command = { ...request, method: 'task.update', operationId: 'inbox-complete', expectedHead: covered.head, completed: true };
  fail = true;
  code(await x.client.execute(command), 'INTERNAL_ERROR');
  assert.deepEqual(ok(await readTask()), before);
  fail = false; loseReceipt = true;
  code(await x.client.execute(command), 'OUTCOME_UNKNOWN');
  loseReceipt = false;
  const complete = ok(await x.client.execute(command));
  assert.deepEqual(ok(await x.client.execute(command)), complete);
  assert.deepEqual(Object.keys(complete.changedHeads), [creation.pageId]);
  const completed = ok(await readTask());
  assert.equal(completed.task.completed, true);
  assert.equal(completed.task.pageEnabled, true);
  for (const key of ['content', 'properties', 'cover']) assert.deepEqual(completed[key], before[key]);
  assert.deepEqual(ok(await x.client.execute({ ...request, method: 'media.list' })).assets, beforeMedia.assets);
  code(await x.client.execute({ ...command, operationId: 'stale', completed: false }), 'CONFLICT');
  code(await x.s.execute({ ...command, operationId: 'denied', expectedHead: completed.head },
    { ...x.principal, scopes: ['read'] }), 'FORBIDDEN');
  code(await x.client.execute({ ...command, completed: false }), 'OPERATION_ID_REUSED');
  const reopened = ok(await x.client.execute({ ...command, operationId: 'reopen', expectedHead: completed.head, completed: false }));
  assert.equal(ok(await readTask()).task.completed, false);
  assert.deepEqual(ok(await readTask({ atHead: completed.head })), completed);
  code(await x.client.execute({ ...request, method: 'task.update', operationId: 'no-inline-inbox',
    expectedHead: reopened.head, restoreFrom: completed.head }), 'TASK_CONVERSION_CONFLICT');
  assert.deepEqual(ok(await x.client.execute(creation)), created);
  x.v.close();
  const store = SqliteStore.reopenDisposable(x.v.directory);
  t.after(() => store.close());
  const newService = new SpaceService(store, qualifiedEngine);
  const client = new CoreClient(c => newService.execute(c, x.principal));
  assert.deepEqual(ok(await client.execute(command)), complete);
  const current = ok(await client.execute({ ...request, method: 'page.read' }));
  assert.equal(current.head, reopened.head);
  assert.equal(current.task.completed, false);
  assert.deepEqual(current.content, before.content);
});

test('selected-note task creation atomically appends one block and retains its own page through retry and reopen', async t => {
  let fail = false, loseReceipt = false;
  const x = await seeded(t, {
    beforeCommit(c) { if (fail && c.operationId === 'create-in-note') throw Error('injected'); },
    afterCommit(c) { if (loseReceipt && c.operationId === 'create-in-note') throw Error('injected'); },
  });
  ok(await x.run(update(x.v.spaceId, x.head, { operationId: 'note-details', patch: {
    properties: { topic: { type: 'text', value: 'Design' } }, cover: { provider: 'link', src: 'https://example.com/note.png' } } })));
  const before = ok(await read(x));
  const command = create(x.v.spaceId, { pageId: 'selected-task', kind: 'task', operationId: 'create-in-note',
    content: body('Independent task body', 'Review'), properties: { priority: { type: 'text', value: 'high' } },
    inNote: { noteId: 'p', expectedHead: before.head, blockId: 'new-task-slot' } });
  const readTask = () => read(x, { pageId: command.pageId });
  fail = true;
  code(await x.client.execute(command), 'INTERNAL_ERROR');
  assert.deepEqual(ok(await read(x)), before);
  code(await readTask(), 'NOT_FOUND');
  fail = false; loseReceipt = true;
  code(await x.client.execute(command), 'OUTCOME_UNKNOWN');
  loseReceipt = false;
  const receipt = ok(await x.client.execute(command));
  assert.equal(receipt.pageId, command.pageId);
  assert.deepEqual(Object.keys(receipt.changedHeads).sort(), ['p', 'selected-task']);
  const note = ok(await read(x)), task = ok(await readTask());
  assert.equal(note.sequence, task.sequence);
  assert.equal(task.head, receipt.head);
  assert.deepEqual(note.content.value.content.slice(0, -1), before.content.value.content);
  assert.equal(stable(note.content.value.content.at(-1)), stable({ type: 'task_block', attrs: {
    blockId: 'new-task-slot', taskId: 'selected-task', indent: 0, parentId: null } }));
  assert.deepEqual(note.properties, before.properties);
  assert.deepEqual(note.cover, before.cover);
  const expected = qualifiedEngine.project(qualifiedEngine.create('expected', 'task', { content: command.content, properties: command.properties }));
  assert.deepEqual(task.content, expected.content);
  assert.deepEqual(task.properties, command.properties);
  assert.deepEqual({ ...task.task }, { noteId: 'p', blockId: 'new-task-slot', active: true, completed: false, pageEnabled: true });
  assert.deepEqual(ok(await read(x, { atHead: before.head })), before);
  const changed = structuredClone(note.content);
  changed.value.content[0].content = [{ type: 'text', text: 'Later note title' }];
  const later = ok(await x.run(update(x.v.spaceId, note.head, { operationId: 'later-note', patch: { content: changed } })));
  assert.deepEqual(ok(await x.client.execute(command)), receipt, 'old destination head does not block exact receipt replay');
  assert.equal(ok(await read(x)).head, later.head);
  assert.equal(ok(await read(x)).content.value.content.filter(b => b.type === 'task_block').length, 1);
  code(await x.client.execute({ ...command, inNote: { ...command.inNote, blockId: 'different' } }), 'OPERATION_ID_REUSED');
  x.v.close();
  const reopened = SqliteStore.reopenDisposable(x.v.directory); t.after(() => reopened.close());
  const service = new SpaceService(reopened, qualifiedEngine);
  assert.deepEqual(ok(await service.execute(command, x.principal)), receipt);
  assert.equal(ok(await service.execute({ apiVersion: 1, spaceId: x.v.spaceId, method: 'page.read', pageId: 'p' }, x.principal)).head, later.head);
});

test('selected-note task creation refuses stale, invalid and duplicate destinations without creating an Inbox fallback', async t => {
  const x = await seeded(t);
  const original = ok(await read(x));
  ok(await x.run(create(x.v.spaceId, { pageId: 'inbox', operationId: 'inbox', kind: 'task' })));
  const inbox = ok(await read(x, { pageId: 'inbox' }));
  const command = create(x.v.spaceId, { pageId: 'selected-task', kind: 'task', operationId: 'destination',
    inNote: { noteId: 'p', expectedHead: original.head, blockId: 'new-slot' } });
  for (const [patch, expected] of [
    [{ inNote: { ...command.inNote, noteId: 'missing' } }, 'NOT_FOUND'],
    [{ inNote: { ...command.inNote, noteId: 'inbox', expectedHead: inbox.head } }, 'NOTE_REQUIRED'],
    [{ inNote: { ...command.inNote, expectedHead: 'a'.repeat(64) } }, 'CONFLICT'],
    [{ inNote: { ...command.inNote, blockId: 'b' } }, 'INVALID_CONTENT'],
    [{ kind: 'note' }, 'INVALID_REQUEST'],
  ]) {
    code(await x.client.execute({ ...command, ...patch }), expected);
    code(await read(x, { pageId: command.pageId }), 'NOT_FOUND');
    assert.deepEqual(ok(await read(x)), original);
  }
  code(await x.s.execute(command, { ...x.principal, scopes: ['read'] }), 'FORBIDDEN');
  code(await read(x, { pageId: command.pageId }), 'NOT_FOUND');
  const created = ok(await x.client.execute(command));
  code(await x.client.execute({ ...command, operationId: 'another-create' }), 'ALREADY_EXISTS');
  assert.deepEqual(ok(await x.client.execute(command)), created);
});

test('older standalone task roots gain read-only Inbox defaults without rewriting history', async t => {
  const x = setup(t);
  const creation = create(x.v.spaceId, { pageId: 'older-task', kind: 'task', content: body('Original body', 'Older task') });
  // The earlier writer created this valid root without a task field. Keep those bytes and its receipt intact.
  const root = qualifiedEngine.create(creation.pageId, 'task', { content: creation.content, properties: {} });
  const receipt = await x.v.commit(creation, [{ root, expectedHead: null }], { timestamp: '2026-12-26T00:00:00.000Z' });
  const doc = decode({ ...root, hash: root.head, kind: 'tasks' });
  assert.equal(doc.getMap('page').has('task'), false);
  doc.destroy();
  const original = Buffer.from(root.bytes);
  const request = { apiVersion: 1, spaceId: x.v.spaceId, pageId: creation.pageId };
  const readTask = extra => x.client.execute({ ...request, method: 'page.read', ...extra });
  const read = ok(await readTask());
  assert.deepEqual({ ...read.task }, { noteId: null, blockId: null, active: true, completed: false, pageEnabled: true });
  assert.equal(read.head, root.head);
  assert.deepEqual(Buffer.from(x.v.load(creation.pageId).bytes), original);
  assert.deepEqual(ok(await x.client.execute(creation)), receipt);
  const { browserCodec } = await import('../../editor/src/browser-codec.mjs');
  const browser = browserCodec.read({ ...root, payload: toBase64(root.bytes) });
  try { assert.deepEqual(browserCodec.projection(browser, 'tasks').task, read.task); }
  finally { browser.destroy(); }
  const complete = ok(await x.client.execute({ ...request, method: 'task.update', operationId: 'complete-older',
    expectedHead: root.head, completed: true }));
  assert.equal(ok(await readTask()).task.completed, true);
  assert.deepEqual(ok(await readTask()).content, read.content);
  assert.deepEqual(ok(await readTask({ atHead: root.head })), read);
  assert.deepEqual(Buffer.from(x.v.findRoot(creation.pageId, root.head).bytes), original);
  assert.notEqual(complete.head, root.head);
  x.v.close();
  const reopened = SqliteStore.reopenDisposable(x.v.directory);
  t.after(() => reopened.close());
  const service = new SpaceService(reopened, qualifiedEngine);
  assert.deepEqual(ok(await service.execute(creation, x.principal)), receipt);
  assert.deepEqual(ok(await service.execute({ ...request, method: 'page.read', atHead: root.head }, x.principal)), read);
  assert.deepEqual(Buffer.from(reopened.findRoot(creation.pageId, root.head).bytes), original);
});

test('task state rejects mixed Inbox placement and non-task completion through the shared client', async t => {
  const x = await seeded(t);
  code(await x.client.execute({ apiVersion: 1, spaceId: x.v.spaceId, method: 'task.update', pageId: 'p',
    expectedHead: x.head, operationId: 'not-a-task', completed: true }), 'TASK_REQUIRED');
  const creation = create(x.v.spaceId, { kind: 'task', pageId: 'inbox', operationId: 'inbox' });
  ok(await x.client.execute(creation));
  const request = { apiVersion: 1, spaceId: x.v.spaceId, method: 'page.read', pageId: 'inbox' };
  const current = ok(await x.client.execute(request));
  for (const patch of [{ blockId: 'slot' }, { noteId: 'p' }, { pageEnabled: false }, { active: false }]) {
    const malformed = new CoreClient(async () => ({ ok: true, value: { ...current, task: { ...current.task, ...patch } } }));
    code(await malformed.execute(request), 'TRANSPORT_UNAVAILABLE');
  }
  code(await new CoreClient(async () => ({ ok: true, value: { ...current, task: undefined } })).execute(request), 'TRANSPORT_UNAVAILABLE');
});

test('Inbox task human CLI and named MCP share completion, body and exact replay after reopen', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-task-peer-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Task peers');
  let service, profiles;
  const actor = { scopes: ['read', 'write'], peerId: 'task-peer' };
  const route = { execute(command, principal = actor) {
    return isProfileCommand(command) ? profiles.execute(command, principal)
      : service.execute(command, { ...principal, spaceId: space.spaceId });
  } };
  const attach = () => {
    service = new SpaceService(profile.space(space.spaceId), qualifiedEngine);
    profiles = new ProfileSpaces(profile);
  };
  attach();
  const client = new CoreClient(command => route.execute(command));
  const { runHumanCli } = await import('../src/cli.mjs');
  async function human(args, success = true, peer = client) {
    let out = '', err = '';
    const result = await runHumanCli([...args, '--space', space.spaceId, '--json'], {
      connect: async () => peer, input: { isTTY: false }, output: { write: text => { out += text; } },
      errorOutput: { write: text => { err += text; } },
    });
    assert.equal(result.ok, success, err + out);
    return JSON.parse(out);
  }
  const createArgs = ['tasks', 'create', 'Review designs', '--body', 'Keep this context\nAnd references', '--operation-id', 'peer-task-create'];
  const created = await human(createArgs);
  assert.match(created.pageId, /^task-[a-f0-9]{64}$/);
  assert.deepEqual(await human(createArgs), created);
  const readArgs = ['pages', 'read', created.pageId];
  const initial = await human(readArgs);
  assert.equal(initial.task.pageEnabled, true);
  assert.equal(initial.task.noteId, null);
  const command = { spaceId: space.spaceId, pageId: created.pageId, expectedHead: initial.head,
    operationId: 'peer-task-complete', completed: true };
  const frames = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'task-peer', version: '1' }, capabilities: {} } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'clutter_task_update', arguments: command } },
  ];
  const response = await processRun([join(here, 'fixtures/stdio-entry.mjs'), 'mcp'], frames.map(JSON.stringify).join('\n') + '\n', route, actor);
  assert.equal(response.exit, 0, response.err);
  const rows = response.out.trim().split('\n').map(JSON.parse);
  const tool = rows.find(row => row.id === 2).result.tools.find(item => item.name === 'clutter_task_update');
  assert.ok(tool);
  const schema = catalogue['task.update'].json;
  assert.deepEqual(tool.inputSchema.properties, Object.fromEntries(Object.entries(schema.properties).filter(([key]) => !['method', 'apiVersion'].includes(key))));
  assert.deepEqual(tool.inputSchema.required, schema.required.filter(key => !['method', 'apiVersion'].includes(key)));
  const complete = ok(JSON.parse(rows.find(row => row.id === 3).result.content[0].text));
  const completeArgs = ['tasks', 'complete', created.pageId, '--head', initial.head, '--operation-id', command.operationId];
  assert.deepEqual(await human(completeArgs), complete);
  const completed = await human(readArgs);
  assert.equal(completed.task.completed, true);
  assert.deepEqual(completed.content, initial.content);
  const readOnly = new CoreClient(command => route.execute(command, { ...actor, scopes: ['read'] }));
  assert.equal((await human(['tasks', 'reopen', created.pageId, '--head', complete.head], false, readOnly)).error.code, 'FORBIDDEN');
  assert.equal((await human(['tasks', 'reopen', created.pageId, '--head', initial.head], false)).error.code, 'CONFLICT');
  const lost = new CoreClient(async command => {
    const result = await route.execute(command);
    if (command.method === 'task.update') throw Error('lost acknowledgement');
    return result;
  });
  const reopenArgs = ['tasks', 'reopen', created.pageId, '--head', complete.head, '--operation-id', 'peer-reopen'];
  assert.equal((await human(reopenArgs, false, lost)).error.code, 'OUTCOME_UNKNOWN');
  const reopened = await human(reopenArgs);
  assert.equal((await human(readArgs)).task.completed, false);
  profile.close(); profile = SqliteProfile.reopen(directory); attach();
  assert.deepEqual(await human(createArgs), created);
  assert.deepEqual(await human(completeArgs), complete);
  assert.deepEqual(await human(reopenArgs), reopened);
  assert.equal((await human(readArgs)).head, reopened.head);
});

test('real process death before/after COMMIT yields old/new complete state, exact retry once', async (t) => {
  for (const phase of ['beforeCommit', 'afterCommit']) {
    const x = await seeded(t),
      c = update(x.v.spaceId, x.head);
    x.v.close();
    const result = await processRun(
      [join(here, 'crash-worker.mjs'), x.v.directory, phase, JSON.stringify(c)],
      ''
    );
    assert.equal(result.signal, 'SIGKILL', result.err);
    const v = SqliteStore.reopenDisposable(x.v.directory),
      s = new SpaceService(v, qualifiedEngine);
    t.after(() => v.close());
    const run = (c) => s.execute(c, x.principal);
    const p = ok(
      await run({
        apiVersion: 1,
        spaceId: v.spaceId,
        method: 'page.read',
        pageId: 'p',
      })
    );
    assert.equal(p.title, phase === 'beforeCommit' ? 'Page' : 'Edited');
    assert.equal(ok(await run(c)).sequence, 2);
    assert.equal(ok(await run(c)).sequence, 2);
  }
});
test('module boundary: Core imports no platform/SQL/DOM code and legacy app is removed', () => {
  function files(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory()
        ? [
            'node_modules',
            'target',
            'dist',
            'out',
            'artifacts',
            'coverage',
            '.git',
          ].includes(d.name)
          ? []
          : files(join(dir, d.name))
        : [join(dir, d.name)]
    );
  }
  const src = join(root, 'packages/core/src');
  const seen = new Set();
  function portable(file) {
    if (seen.has(file)) return;
    seen.add(file);
    assert.ok(file.startsWith(src));
    assert.doesNotMatch(file, /sqlite-vault|stdio|mcp-framing/);
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /from ['"]node:|\bdocument\.|\bwindow\./);
    const ast = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.mjs') ? ts.ScriptKind.JS : ts.ScriptKind.TS
    );
    for (const node of ast.statements)
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const spec = node.moduleSpecifier.text;
        assert.ok(spec.startsWith('.'), spec);
        portable(resolve(dirname(file), spec));
      }
  }
  portable(join(src, 'index.ts'));
  for (const file of files(src).filter((p) => p.endsWith('.ts'))) {
    const s = readFileSync(file, 'utf8');
    assert.equal(s.includes('docs/foundation/experiments'), false);
    if (
      !file.endsWith('sqlite-store.ts') &&
      !file.endsWith('stdio.ts') &&
      !file.endsWith('mcp-framing.ts')
    )
      assert.doesNotMatch(s, /from ['"]node:|\bdocument\.|\bwindow\./, file);
  }
  for (const retired of ['apps/app', 'packages/foundation-runtime']) {
    const directory = join(root, retired);
    if (existsSync(directory))
      assert.equal(
        files(directory).some(
          (p) =>
            /\.(ts|tsx|js|jsx|mjs|mts|rs|swift)$/.test(p) ||
            p.endsWith('/package.json')
        ),
        false
      );
  }
});

test('malformed mutation replies remain unknown and malformed read replies are unavailable', async (t) => {
  const x = await seeded(t);
  for (const value of [
    null,
    { ok: true, value: {} },
    {
      ok: true,
      value: { pageId: 'p', head: x.head, sequence: 2, operationId: 'wrong' },
    },
  ]) {
    const client = new CoreClient(async () => value);
    code(await client.execute(update(x.v.spaceId, x.head)), 'OUTCOME_UNKNOWN');
  }
  const client = new CoreClient(async () => ({
    ok: true,
    value: { ...ok(await read(x)), content: { format: 'other' } },
  }));
  code(
    await client.execute({
      apiVersion: 1,
      spaceId: x.v.spaceId,
      method: 'page.read',
      pageId: 'p',
    }),
    'TRANSPORT_UNAVAILABLE'
  );
});
test('MCP requires initialization and rejects malformed, oversized and truncated frames', async (t) => {
  const x = setup(t),
    entry = join(
      root,
      'packages/desktop-runtime/test/fixtures/stdio-entry.mjs'
    );
  const input = [
    '{bad}',
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    '{',
  ].join('\n');
  const result = await processRun([entry, 'mcp'], input, x.s, x.principal);
  const r = result.out.trim().split('\n').map(JSON.parse);
  assert.deepEqual(
    r.map((v) => v.error.code),
    [-32700, -32000, -32700]
  );
  const large = await processRun(
    [entry, 'mcp'],
    ' '.repeat(MAX_COMMAND_FRAME_BYTES + 1),
    x.s,
    x.principal
  );
  assert.equal(large.exit, 1);
  assert.match(large.err, /FRAME_LIMIT/);
});

test('SpaceStore port atomically guards and commits several page roots in one Space sequence', async (t) => {
  let fail = false;
  const x = await seeded(t, {
    beforeCommit: () => {
      if (fail) throw Error('multi failure');
    },
  });
  ok(await x.run(create(x.v.spaceId, { pageId: 'q', operationId: 'q' })));
  const p = x.v.load('p'),
    q = x.v.load('q');
  const changes = [
    {
      root: qualifiedEngine.update(p, {
        ...qualifiedEngine.project(p),
        content: body('initial', 'P new'),
      }),
      expectedHead: p.head,
    },
    {
      root: qualifiedEngine.update(q, {
        ...qualifiedEngine.project(q),
        content: body('initial', 'Q new'),
      }),
      expectedHead: q.head,
    },
  ];
  const command = update(x.v.spaceId, p.head, {
    operationId: 'multi',
    patch: { content: body('initial', 'P new') },
  });
  await assert.rejects(
    x.v.commit(command, [
      changes[0],
      { ...changes[1], expectedHead: '0'.repeat(64) },
    ]),
    /CONFLICT/
  );
  assert.equal(x.v.load('p').head, p.head);
  assert.equal(x.v.load('q').head, q.head);
  fail = true;
  await assert.rejects(x.v.commit(command, changes), /multi failure/);
  assert.equal(x.v.load('p').head, p.head);
  assert.equal(x.v.load('q').head, q.head);
  fail = false;
  const receipt = await x.v.commit(command, changes);
  assert.equal(receipt.sequence, 3);
  assert.deepEqual(Object.keys(receipt.changedHeads), ['p', 'q']);
  assert.equal(x.v.load('p').sequence, 3);
  assert.equal(x.v.load('q').sequence, 3);
  assert.equal(x.v.load('q', 2).head, q.head);
  x.v.close();
  const reopened = SqliteStore.reopenDisposable(x.v.directory);
  t.after(() => reopened.close());
  assert.deepEqual(
    reopened.outcome(command),
    JSON.parse(JSON.stringify(receipt))
  );
  assert.equal(reopened.load('p').head, changes[0].root.head);
  assert.equal(reopened.load('q').head, changes[1].root.head);
});

test('3A one structured write contract refuses rich-title flattening and old schema; semantic title projection is derived', async (t) => {
  const x = await seeded(t),
    content = body('kept', 'Title ');
  content.value.content[0].content.push(
    { type: 'note_reference', attrs: { pageId: 'another', label: 'Other' } },
    { type: 'date', attrs: { value: '2026-11-17' } },
    {
      type: 'text',
      text: ' link',
      marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
    }
  );
  const accepted = ok(
    await x.run(update(x.v.spaceId, x.head, { patch: { content } }))
  );
  const page = ok(await read(x));
  assert.equal(page.title, 'Title @Other2026-11-17 link');
  code(
    await x.run(
      update(x.v.spaceId, accepted.head, {
        operationId: 'scalar',
        patch: { title: 'duplicate owner' },
      })
    ),
    'RICH_TITLE'
  );
  code(
    await x.run({
      ...create(x.v.spaceId, { pageId: 'old', operationId: 'old' }),
      title: 'old',
      body: {
        format: 'clutter.pm-json',
        schemaVersion: 1,
        value: { type: 'doc' },
      },
    }),
    'INVALID_REQUEST'
  );
  for (const [i, mutate] of [
    (c) => (c.value.content[1].attrs.parentId = 'missing'),
    (c) => (c.value.content[1].attrs.indent = -1),
    (c) => (c.value.content[1].attrs.blockId = 'title'),
    (c) => (c.value.content[0].attrs.extra = true),
    (c) =>
      (c.value.content[0].content[0].marks = [
        { type: 'link', attrs: { href: 'javascript:evil()' } },
      ]),
    (c) =>
      c.value.content[0].content.push({
        type: 'unknown',
        text: 'silently discarded',
      }),
    (c) => (c.value.content[0].content[0].text = 'line\nbreak'),
  ].entries()) {
    const bad = structuredClone(content);
    mutate(bad);
    const result = await x.run(
      update(x.v.spaceId, accepted.head, {
        operationId: 'invalid-doc-' + i,
        patch: { content: bad },
      })
    );
    assert.equal(result.ok, false, 'invalid structured document refused');
  }
  assert.equal(ok(await read(x)).head, accepted.head);
});

test('61 heading levels and leaf separator fields validate before any root is committed', async (t) => {
  const x = await seeded(t);
  for (const [i, mutate] of [
    (c) => {
      c.value.content[1].type = 'heading';
      c.value.content[1].attrs.level = 7;
    },
    (c) => {
      c.value.content[1].type = 'heading';
      c.value.content[1].attrs.level = '1';
    },
    (c) => {
      c.value.content[1].type = 'separator';
    },
    (c) => {
      c.value.content[1].attrs.extra = 'unknown';
    },
  ].entries()) {
    const content = body();
    mutate(content);
    const r = await x.run(
      update(x.v.spaceId, x.head, {
        operationId: 'invalid-block-' + i,
        patch: { content },
      })
    );
    assert.equal(r.ok, false);
    assert.equal(ok(await read(x)).head, x.head);
  }
});

test('64 list schema rejects invalid style/parentage and title line breaks without overwriting roots', async (t) => {
  const x = await seeded(t);
  for (const [i, mutate] of [
    (c) => {
      c.value.content[1].attrs.listStyle = 'checkbox';
    },
    (c) => {
      c.value.content[1].attrs.parentId = 'missing';
    },
    (c) => {
      c.value.content[1].attrs.parentId = 'b';
    },
    (c) => {
      c.value.content[0].content = [{ type: 'hard_break' }];
    },
    (c) => {
      c.value.content[1].content = [
        { type: 'hard_break', attrs: { hidden: 'ignored' } },
      ];
    },
  ].entries()) {
    const content = body();
    content.value.content[1].type = 'list_item';
    content.value.content[1].attrs.listStyle = 'ordered';
    mutate(content);
    const result = await x.run(
      update(x.v.spaceId, x.head, {
        operationId: 'bad-list-' + i,
        patch: { content },
      })
    );
    assert.equal(result.ok, false);
    assert.equal(ok(await read(x)).head, x.head);
  }
});

test('image preparation and atomic block association work through real CLI and MCP peer clients', async (t) => {
  let fail = false;
  let lose = false;
  const x = await seeded(t, {
    beforeCommit(c) { if (fail && c.operationId === 'place-image') throw Error('injected'); },
    afterCommit(c) { if (lose && c.operationId === 'place-image') throw Error('injected'); },
  });
  const entry = join(here, 'fixtures/stdio-entry.mjs');
  const runCli = async (command) => {
    const r = await processRun([entry, 'cli'], JSON.stringify(command), x.s, x.principal);
    return JSON.parse(r.out);
  };
  const common = { apiVersion: 1, spaceId: x.v.spaceId, pageId: 'p' };
  const list = () => x.client.execute({ ...common, method: 'media.list' });
  const file = screenshotPng();
  assert.ok(file.length > 1024 * 1024);
  const prepare = {
    ...common, method: 'media.prepare', operationId: 'prepare-image',
    mime: 'image/png', payload: file.toString('base64'),
  };
  const receipt = ok(await runCli(prepare));
  assert.match(receipt.preparedAsset, /^[a-f0-9]{64}$/);
  assert.deepEqual(receipt.changedHeads, {});
  assert.deepEqual(ok(await runCli(prepare)), receipt);
  assert.equal(ok(await read(x)).head, x.head);
  assert.deepEqual(ok(await list()).assets, {});
  const content = body();
  const attrs = {
    blockId: 'img', attachmentId: 'img-a', hash: receipt.preparedAsset,
    name: 'fixture.png', parentId: null, indent: 0,
  };
  content.value.content.push({ type: 'image_block', attrs });
  const place = update(x.v.spaceId, x.head, {
    operationId: 'place-image', patch: { content },
  });
  fail = true;
  code(await runCli(place), 'INTERNAL_ERROR');
  assert.equal(ok(await read(x)).head, x.head);
  assert.deepEqual(ok(await list()).assets, {});
  fail = false;
  lose = true;
  code(await runCli(place), 'OUTCOME_UNKNOWN');
  lose = false;
  const inserted = ok(await runCli(place));
  const media = ok(await list());
  assert.equal(media.head, inserted.head);
  assert.equal(media.sequence, inserted.sequence);
  assert.equal(media.assets['img-a'].role, 'image');
  assert.deepEqual({ ...ok(await read(x)).content.value.content.at(-1).attrs }, attrs);
  code(await x.run({
    ...common, method: 'media.remove', attachmentId: 'img-a',
    expectedHead: inserted.head, operationId: 'bad-remove',
  }), 'IMAGE_BLOCK_OWNS_ATTACHMENT');
  code(await x.run(create(x.v.spaceId, {
    operationId: 'steal-image', pageId: 'other', content,
  })), 'IMAGE_ATTACHMENT_CONFLICT');
  const removal = ok(await x.run(update(x.v.spaceId, inserted.head, {
    operationId: 'delete-image', patch: { content: body() },
  })));
  assert.deepEqual(ok(await list()).assets, {});
  code(await x.run(create(x.v.spaceId, {
    operationId: 'steal-archived-image', pageId: 'other', content,
  })), 'IMAGE_ATTACHMENT_CONFLICT');
  // MCP restores the original immutable reference using the same page API.
  const restore = update(x.v.spaceId, removal.head, {
    operationId: 'restore-image', patch: { content },
  });
  const frames = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2025-11-25', clientInfo: { name: 'test', version: '1' }, capabilities: {},
    } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'clutter_command', arguments: restore } },
  ];
  const mcp = await processRun([entry, 'mcp'], frames.map(JSON.stringify).join('\n') + '\n', x.s, x.principal);
  assert.equal(mcp.exit, 0, mcp.err);
  const restored = ok(JSON.parse(JSON.parse(mcp.out.trim().split('\n').at(-1)).result.content[0].text));
  assert.equal(restored.head, ok(await list()).head);
  x.v.close();
  const reopened = SqliteStore.reopenDisposable(x.v.directory);
  try {
    const service = new SpaceService(reopened, qualifiedEngine);
    const mediaRead = ok(await service.execute({
      ...common, method: 'media.read', attachmentId: 'img-a',
    }, x.principal));
    assert.deepEqual(Buffer.from(mediaRead.payload, 'base64'), file);
    assert.equal(mediaRead.head, restored.head);
    assert.deepEqual(ok(await service.execute(prepare, x.principal)), receipt);
  } finally { reopened.close(); }
});

test('all image MIME types retain original bytes across CLI import, MCP prepare/read and reopen', async (t) => {
  const x = await seeded(t);
  const entry = join(here, 'fixtures/stdio-entry.mjs');
  const runCli = async (command) => {
    const result = await processRun([entry, 'cli'], JSON.stringify(command), x.s, x.principal);
    return JSON.parse(result.out);
  };
  const runMcp = async (command) => {
    const frames = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {
        protocolVersion: '2025-11-25', clientInfo: { name: 'formats-test', version: '1' }, capabilities: {},
      } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'clutter_command', arguments: command } },
    ];
    const result = await processRun([entry, 'mcp'], frames.map(JSON.stringify).join('\n') + '\n', x.s, x.principal);
    assert.equal(result.exit, 0, result.err);
    return JSON.parse(JSON.parse(result.out.trim().split('\n').at(-1)).result.content[0].text);
  };
  const common = { apiVersion: 1, spaceId: x.v.spaceId, pageId: 'p' };
  const variants = [
    ['image/gif', gifImage],
    ['image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="12000" height="8000"/>')],
    ['image/tiff', Buffer.from('TIFF opaque original')],
    ['image/heic', Buffer.from('HEIC opaque original')],
    ['image/vnd.test', Buffer.from('unknown image codec original')],
  ];
  let serial = 0;
  for (const [mime, bytes] of variants) {
    const attachmentId = 'original-' + ++serial;
    const command = { ...common, method: 'media.prepare',
      operationId: 'prepare-' + attachmentId, mime, payload: bytes.toString('base64') };
    const prepared = ok(await runMcp(command));
    const page = ok(await read(x));
    const content = structuredClone(page.content);
    content.value.content.push({ type: 'image_block', attrs: {
      blockId: attachmentId, attachmentId, hash: prepared.preparedAsset,
      name: attachmentId, indent: 0, parentId: null,
    } });
    ok(await runCli(update(x.v.spaceId, page.head, {
      operationId: 'place-' + attachmentId, patch: { content },
    })));
    const media = ok(await runMcp({ ...common, method: 'media.read', attachmentId }));
    assert.equal(media.mime, mime);
    assert.deepEqual(Buffer.from(media.payload, 'base64'), bytes);
  }
  x.v.close();
  const reopened = SqliteStore.reopenDisposable(x.v.directory);
  try {
    const service = new SpaceService(reopened, qualifiedEngine);
    for (let i = 0; i < variants.length; i++) {
      const restored = ok(await service.execute({
        ...common, method: 'media.read', attachmentId: 'original-' + (i + 1),
      }, x.principal));
      assert.equal(restored.mime, variants[i][0]);
      assert.deepEqual(Buffer.from(restored.payload, 'base64'), variants[i][1]);
    }
  } finally { reopened.close(); }
});

test('20 MiB media payloads roundtrip canonically without widening editor update limits', () => {
  const bytes = Buffer.alloc(MAX_ASSET_BYTES, 0xa5);
  const encoded = toBase64(bytes);
  assert.equal(encoded, bytes.toString('base64'));
  assert.deepEqual(Buffer.from(fromBase64(encoded)), bytes);
  assert.throws(() => fromBase64('Zh=='), /INVALID_BINARY/);
  assert.throws(() => fromBase64('Zm9='), /INVALID_BINARY/);
  assert.throws(() => fromBase64('AAA\n'), /INVALID_REQUEST/);
  assert.throws(() => parseCommand({
    apiVersion: 1, method: 'media.prepare', spaceId: 's', pageId: 'p',
    operationId: 'mime-newline', mime: 'image/png\n', payload: 'AA==',
  }), /INVALID_REQUEST/);
  assert.throws(() => parseCommand({
    apiVersion: 1, method: 'editor.apply', spaceId: 's', pageId: 'p',
    contextId: 'c', grant: 'g', baseHead: 'a'.repeat(64),
    operationId: 'o', generation: 1, update: encoded,
  }), /INVALID_REQUEST/);
});

test('table presets and append transforms validate through real CLI/MCP and survive reopen', async (t) => {
  const { noteSchema } = await import('../../editor/src/schema.mjs');
  const { tableContent } = await import('../../editor/src/table-model.mjs');
  const { appendTableAxis } = await import('../../editor/src/table-interactions.mjs');
  const { EditorState } = await import('prosemirror-state');
  const x = await seeded(t);
  let serial = 0;
  const next = () => 'table-id-' + ++serial;
  const entry = join(here, 'fixtures/stdio-entry.mjs');
  const cli = async (command) => {
    const result = await processRun([entry, 'cli'], JSON.stringify(command), x.s, x.principal);
    return JSON.parse(result.out);
  };
  const mcp = async (command) => {
    const frames = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {
        protocolVersion: '2025-11-25', clientInfo: { name: 'table-test', version: '1' }, capabilities: {},
      } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'clutter_command', arguments: command } },
    ];
    const result = await processRun([entry, 'mcp'], frames.map(JSON.stringify).join('\n') + '\n', x.s, x.principal);
    return JSON.parse(JSON.parse(result.out.trim().split('\n').at(-1)).result.content[0].text);
  };
  let head = x.head;
  for (const size of [2, 3, 4]) {
    const content = body('Keep surrounding content');
    const table = noteSchema.nodes.table.create(
      { blockId: next(), indent: 0, parentId: null },
      tableContent(noteSchema, next, size, size)
    );
    content.value.content.push(table.toJSON());
    let receipt = ok(await cli(update(x.v.spaceId, head, {
      operationId: next(), patch: { content },
    })));
    let state = EditorState.create({ schema: noteSchema, doc: noteSchema.nodeFromJSON(content.value) });
    const pos = state.doc.firstChild.nodeSize + state.doc.child(1).nodeSize;
    state = state.apply(appendTableAxis(state, pos, 'row', next));
    state = state.apply(appendTableAxis(state, pos, 'column', next));
    receipt = ok(await mcp(update(x.v.spaceId, receipt.head, {
      operationId: next(), patch: { content: { ...content, value: state.doc.toJSON() } },
    })));
    const accepted = ok(await read(x));
    assert.equal(accepted.content.value.content[2].content.length, size + 1);
    assert.equal(accepted.content.value.content[2].content[0].content.length, size + 1);
    assert.equal(accepted.content.value.content[1].content[0].text, 'Keep surrounding content');
    const invalid = structuredClone(accepted.content);
    invalid.value.content[2].content[0].content.pop();
    code(await cli(update(x.v.spaceId, receipt.head, {
      operationId: next(), patch: { content: invalid },
    })), 'INVALID_CONTENT');
    const duplicate = structuredClone(accepted.content);
    duplicate.value.content[2].content[0].content[0].attrs.blockId = 'b';
    code(await mcp(update(x.v.spaceId, receipt.head, {
      operationId: next(), patch: { content: duplicate },
    })), 'INVALID_CONTENT');
    for (const [field, value] of [['colspan', 2], ['rowspan', 2], ['colwidth', [100]]]) {
      const unsupported = structuredClone(accepted.content);
      unsupported.value.content[2].content[0].content[0].attrs[field] = value;
      code(await mcp(update(x.v.spaceId, receipt.head, {
        operationId: next(), patch: { content: unsupported },
      })), 'INVALID_CONTENT');
    }
    assert.equal(ok(await read(x)).head, receipt.head);
    head = receipt.head;
  }
  x.v.close();
  const store = SqliteStore.reopenDisposable(x.v.directory);
  try {
    const service = new SpaceService(store, qualifiedEngine);
    const page = ok(await service.execute({
      apiVersion: 1, spaceId: store.spaceId, pageId: 'p', method: 'page.read',
    }, x.principal));
    assert.equal(page.head, head);
    assert.equal(page.content.value.content[2].content.length, 5);
  } finally { store.close(); }
});

test('permanent Space deletion validates confirmation, purges scoped data and replays without resurrection', async (t) => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-profile-delete-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const createOperation = { id: 'original-create', actorId: 'automation' };
  const original = profile.createSpace('Studio', createOperation);
  const second = profile.createSpace('Home');
  const originalStore = profile.space(original.spaceId);
  const service = new SpaceService(originalStore, qualifiedEngine, { newGrant: () => 'deletion-audit-grant' });
  const dataPrincipal = { spaceId: original.spaceId, scopes: ['read', 'write'], peerId: 'automation' };
  const data = command => service.execute({ apiVersion: 1, spaceId: original.spaceId, ...command }, dataPrincipal);
  let saved = ok(await data(create(original.spaceId)));
  ok(await data(create(original.spaceId, {
    pageId: 'second-note', operationId: 'second-note', content: body('Second note data'),
  })));
  ok(await data(create(original.spaceId, {
    pageId: 'task-page', operationId: 'task-page', kind: 'task', content: body('Task data'),
  })));
  const associatedAssets = [];
  for (const [attachmentId, mime, bytes] of [
    ['note-image', 'image/png', screenshotPng(6, 5)],
    ['note-document', 'application/pdf', readFileSync(new URL('./fixtures/tiny.pdf', import.meta.url))],
  ]) {
    saved = ok(await data({
      method: 'media.import', pageId: 'p', operationId: attachmentId, expectedHead: saved.head,
      attachmentId, name: attachmentId, mime, role: 'body', payload: toBase64(bytes),
    }));
    associatedAssets.push(ok(await data({ method: 'media.read', pageId: 'p', attachmentId })).hash);
  }
  const opened = ok(await data({ method: 'editor.open', pageId: 'p', contextId: 'delete-protection' }));
  const draft = decode({ pageId: 'p', kind: 'notes', bytes: fromBase64(opened.payload), hash: opened.head });
  const vector = Y.encodeStateVector(draft);
  draft.getMap('page').get('content').toArray()[1].toArray()[0].insert(0, 'Protected draft data ');
  const protectionUpdate = toBase64(Y.encodeStateAsUpdate(draft, vector));
  draft.destroy();
  ok(await data({
    method: 'editor.protect', pageId: 'p', contextId: 'delete-protection', operationId: 'delete-protection',
    grant: opened.grant, baseHead: opened.head, generation: 1, update: protectionUpdate,
  }));
  assert.ok(originalStore.recovery('p', 'delete-protection', 'automation'));
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  removeCreationTimeColumns(legacy);
  for (const table of ['roots', 'commits', 'revisions', 'protections', 'asset_refs', 'space_assets'])
    assert.ok(legacy.prepare('SELECT count(*) AS count FROM ' + table + ' WHERE space_id=?').get(original.spaceId).count > 0, table);
  legacy.exec('DROP TABLE deleted_space_assets; DROP TABLE space_deletions; DROP TABLE retired_space_creations; DROP TABLE space_operations; DROP TABLE profile_journal; ALTER TABLE space_updates DROP COLUMN result; PRAGMA user_version=6;');
  legacy.close();
  profile = SqliteProfile.reopen(directory);
  let core = new ProfileSpaces(profile);
  const principal = { scopes: ['read', 'write'], peerId: 'automation' };
  const client = new CoreClient(command => core.execute(command, principal));
  const avatarUpdate = { apiVersion: 1, method: 'space.update', spaceId: original.spaceId,
    operationId: 'avatar-before-rename', patch: { avatar: { type: 'emoji', emoji: '🍊' } } };
  const avatarReceipt = ok(await client.execute(avatarUpdate));
  const rename = { apiVersion: 1, method: 'space.rename', spaceId: original.spaceId, operationId: 'rename', name: '  Design  ' };
  const renamed = ok(await client.execute(rename));
  assert.equal(renamed.spaceId, original.spaceId);
  assert.equal(renamed.displayName, 'Design');
  assert.equal(stable(ok(await client.execute(avatarUpdate))), stable(avatarReceipt));
  assert.equal(stable(ok(await client.execute(rename))), stable(renamed));
  assert.equal((await client.execute({ ...rename, name: 'Conflict' })).error.code, 'OPERATION_ID_REUSED');

  const shared = await profile.publishAvatarImage('image/png', screenshotPng(4, 3));
  profile.updateSpaceAvatar(original.spaceId, shared, { id: 'shared-original', actorId: 'automation' });
  profile.updateSpaceAvatar(second.spaceId, shared, { id: 'shared-other', actorId: 'automation' });
  const unique = await profile.publishAvatarImage('image/png', screenshotPng(5, 4));
  profile.updateSpaceAvatar(original.spaceId, unique, { id: 'unique-original', actorId: 'automation' });
  const state = new WindowStateStore(directory);
  state.selectSpace('one', original.spaceId);
  state.execute({ action: 'write', windowId: 'one', revision: 1, value: 'deleted-view-state' });
  state.execute({ action: 'write', windowId: 'two', revision: 1, value: 'retained-view-state' }, second.spaceId);
  const retainedState = readFileSync(state.stateFile('view:' + second.spaceId + ':two'));
  mkdirSync(join(directory, 'pending'));
  writeFileSync(join(directory, 'pending', 'draft.json'), 'deleted-recovery-payload');

  const deletion = { apiVersion: 1, method: 'space.delete', spaceId: original.spaceId,
    operationId: 'delete', confirmationName: 'Design' };
  assert.equal((await core.execute(deletion, { scopes: ['read'], peerId: 'automation' })).error.code, 'FORBIDDEN');
  assert.equal((await client.execute({ ...deletion, confirmationName: 'Studio' })).error.code, 'SPACE_NAME_MISMATCH');
  assert.equal(profile.space(original.spaceId).load(saved.pageId).head, saved.head);
  const deleted = ok(await client.execute(deletion));
  assert.deepEqual(deleted, { spaceId: original.spaceId, operationId: 'delete', deleted: true });
  assert.equal(stable(ok(await client.execute(deletion))), stable(deleted));
  assert.equal((await core.execute(deletion, { ...principal, peerId: 'other' })).error.code, 'OPERATION_NOT_OWNED');
  assert.equal((await client.execute({ ...deletion, confirmationName: 'Other' })).error.code, 'OPERATION_ID_REUSED');
  assert.equal(stable(profile.listSpaces()), stable([{ ...second, avatar: shared }]));
  assert.equal(profile.startupSpace().spaceId, second.spaceId);
  assert.throws(() => profile.space(original.spaceId), /SPACE_NOT_FOUND/);
  assert.equal(existsSync(join(directory, 'media/objects', unique.hash)), false);
  for (const hash of associatedAssets)
    assert.equal(existsSync(join(directory, 'media/objects', hash)), false);
  assert.equal(existsSync(join(directory, 'media/objects', shared.hash)), true);
  assert.equal(profile.readAvatarImage(second.spaceId, shared.hash).bytes.length, shared.bytes);
  assert.equal(existsSync(join(directory, 'pending')), false);
  assert.equal(existsSync(state.stateFile('one')), false);
  assert.equal(state.selectedSpace('one'), undefined);
  assert.deepEqual(readFileSync(state.stateFile('view:' + second.spaceId + ':two')), retainedState);
  assert.equal((await client.execute({ apiVersion: 1, method: 'space.create', name: 'Studio',
    operationId: createOperation.id })).error.code, 'SPACE_DELETED');
  assert.throws(() => parseCommand({ ...deletion, method: 'space.restore' }), /INVALID_REQUEST/);

  profile.close();
  const scopedAudit = new DatabaseSync(join(directory, 'clutter.sqlite'));
  for (const table of ['spaces', 'space_creations', 'space_updates', 'space_avatars', 'roots', 'commits',
    'heads', 'revisions', 'protections', 'asset_refs', 'space_assets'])
    assert.equal(scopedAudit.prepare('SELECT count(*) AS count FROM ' + table + ' WHERE space_id=?')
      .get(original.spaceId).count, 0, table);
  assert.equal(scopedAudit.prepare("SELECT count(*) AS count FROM space_operations WHERE json_extract(request,'$.spaceId')=?")
    .get(original.spaceId).count, 0);
  assert.equal(scopedAudit.prepare('SELECT count(*) AS count FROM spaces WHERE space_id=?').get(second.spaceId).count, 1);
  scopedAudit.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile);
  ok(await client.execute({ ...deletion, spaceId: second.spaceId, confirmationName: 'Home', operationId: 'delete-home' }));
  assert.equal(existsSync(join(directory, 'media/objects', shared.hash)), false);
  assert.deepEqual(profile.listSpaces(), []);
  profile.close();
  const database = new DatabaseSync(join(directory, 'clutter.sqlite'));
  for (const table of ['spaces', 'space_creations', 'space_updates', 'space_avatars', 'space_operations',
    'roots', 'commits', 'heads', 'revisions', 'protections', 'asset_refs', 'space_assets', 'asset_objects'])
    assert.equal(database.prepare('SELECT count(*) AS count FROM ' + table).get().count, 0, table);
  assert.equal(database.prepare('SELECT count(*) AS count FROM deleted_space_assets').get().count, 0);
  database.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile);
  assert.deepEqual(profile.listSpaces(), []);
  assert.equal(profile.startupSpace(), undefined);
  assert.equal(stable(ok(await client.execute(deletion))), stable(deleted));
  assert.ok(profile.createSpace('New after deletion').spaceId);
});

test('interrupted permanent deletion resumes file cleanup on reopen without following unsafe journals', async (t) => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-delete-resume-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Studio');
  const external = join(fixture, 'outside');
  mkdirSync(external);
  writeFileSync(join(external, 'keep.txt'), 'Other data');
  symlinkSync(external, join(directory, 'pending'), 'dir');
  const operation = { id: 'delete-interrupted', actorId: 'automation' };
  assert.throws(() => profile.deleteSpace(space.spaceId, 'Studio', operation), /OUTCOME_UNKNOWN/);
  assert.equal(profile.findSpace(space.spaceId), undefined);
  assert.equal(readFileSync(join(external, 'keep.txt'), 'utf8'), 'Other data');
  profile.close();
  unlinkSync(join(directory, 'pending'));
  profile = SqliteProfile.reopen(directory);
  assert.equal(profile.deleteSpace(space.spaceId, 'Studio', operation).deleted, true);
  assert.equal(readFileSync(join(external, 'keep.txt'), 'utf8'), 'Other data');
});

test('schema 7 avatar receipts preserve their original names after rename', (t) => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-avatar-receipt-upgrade-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const original = profile.createSpace('Studio');
  const operation = { id: 'old-avatar-change', actorId: 'automation' };
  const avatar = { type: 'emoji', emoji: '🍊' };
  const receipt = profile.updateSpaceAvatar(original.spaceId, avatar, operation);
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  removeCreationTimeColumns(legacy);
  legacy.exec(`DROP TABLE deleted_space_assets; DROP TABLE space_deletions; DROP TABLE retired_space_creations;
    CREATE TABLE removed_spaces (space_id TEXT PRIMARY KEY REFERENCES spaces(space_id));
    ALTER TABLE space_updates DROP COLUMN result; PRAGMA user_version=7;`);
  legacy.close();
  profile = SqliteProfile.reopen(directory);
  profile.renameSpace(original.spaceId, 'Design', { id: 'rename-after-upgrade', actorId: 'automation' });
  assert.equal(stable(profile.updateSpaceAvatar(original.spaceId, avatar, operation)), stable(receipt));
  assert.equal(profile.findSpace(original.spaceId).displayName, 'Design');
});

test('schema 8 retained removals return to the list without deleting unconfirmed content', (t) => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-delete-upgrade-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Previously removed');
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  removeCreationTimeColumns(legacy);
  legacy.exec(`DROP TABLE deleted_space_assets; DROP TABLE space_deletions; DROP TABLE retired_space_creations;
    CREATE TABLE removed_spaces (space_id TEXT PRIMARY KEY REFERENCES spaces(space_id));
    DELETE FROM profile_workspace; PRAGMA user_version=8;`);
  legacy.prepare('INSERT INTO removed_spaces VALUES (?)').run(space.spaceId);
  legacy.close();
  profile = SqliteProfile.reopen(directory);
  assert.deepEqual(profile.listSpaces(), [space]);
  assert.equal(profile.startupSpace().spaceId, space.spaceId);
});


// Reconstruct the actual older schema before exercising its upgrade path.
function removeCreationTimeColumns(db) {
  db.exec(`DROP TABLE folder_operations; DROP TABLE folder_creations; DROP TABLE folders;
    ALTER TABLE spaces DROP COLUMN created_at;
    ALTER TABLE space_creations DROP COLUMN created_at;
    UPDATE space_updates SET result=json_remove(result,'$.createdAt');
    UPDATE space_operations SET result=json_remove(result,'$.createdAt');`);
}

test('Core assigns immutable Space creation time across retries, updates and reopen', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-space-created-at-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  let now = '2026-12-18T10:11:12.345Z';
  let core = new ProfileSpaces(profile, () => now);
  const principal = { peerId: 'automation', scopes: ['read', 'write'] };
  const create = { apiVersion: 1, method: 'space.create', name: 'Studio', operationId: 'creation-time' };
  const created = ok(await core.execute(create, principal));
  assert.equal(created.createdAt, now);
  now = '2027-01-01T00:00:00.000Z';
  assert.deepEqual(ok(await core.execute(create, principal)), created);
  const renamed = ok(await core.execute({ apiVersion: 1, method: 'space.rename',
    spaceId: created.spaceId, name: 'Design', operationId: 'time-rename' }, principal));
  assert.equal(renamed.createdAt, created.createdAt);
  const updated = ok(await core.execute({ apiVersion: 1, method: 'space.update',
    spaceId: created.spaceId, operationId: 'time-avatar', patch: { avatar: { type: 'emoji', emoji: '🍊' } } }, principal));
  assert.equal(updated.createdAt, created.createdAt);
  assert.equal((await core.execute({ ...create, operationId: 'forged-time', createdAt: now }, principal)).error.code, 'INVALID_REQUEST');
  assert.equal((await core.execute({ apiVersion: 1, method: 'space.update', spaceId: created.spaceId,
    operationId: 'overwrite-time', patch: { createdAt: now } }, principal)).error.code, 'INVALID_REQUEST');
  profile.close(); profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, () => now);
  assert.equal(ok(await core.execute({ apiVersion: 1, method: 'space.list' }, principal)).spaces[0].createdAt, created.createdAt);
  assert.deepEqual(ok(await core.execute(create, principal)), created);
  const { parseSpace } = await import('../../core/src/contracts.ts');
  for (const invalid of ['not-a-date', '2026-02-30T00:00:00.000Z', '2026-12-18T10:11:12.345+00:00', 123])
    assert.throws(() => parseSpace({ spaceId: created.spaceId, displayName: 'Design', createdAt: invalid }), /INVALID_REQUEST/);
});

test('combined folder metadata rolls back as one transaction and retries after reopen', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-atomic-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Atomic edits');
  const principal = { peerId: 'ui', scopes: ['read', 'write'] };
  const execute = command => new CoreClient(value => new ProfileSpaces(profile).execute(value, principal)).execute(command);
  const folder = ok(await execute({ apiVersion: 1, method: 'folder.create', spaceId: space.spaceId, area: 'notes',
    parentFolderId: null, name: 'Original', description: 'Keep description', icon: { type: 'emoji', emoji: '🍊' }, operationId: 'create' }));
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec("CREATE TRIGGER reject_folder_icon BEFORE UPDATE OF icon ON folders BEGIN SELECT RAISE(ABORT,'injected failure'); END");
  db.close();
  profile = SqliteProfile.reopen(directory);
  const command = { apiVersion: 1, method: 'folder.update', spaceId: space.spaceId, folderId: folder.folderId,
    expectedRevision: 1, operationId: 'combined', patch: { name: 'Edited', description: 'New description', icon: { type: 'emoji', emoji: '🍋' } } };
  assert.equal((await execute(command)).ok, false);
  const { operationId: _, ...original } = folder;
  assert.equal(stable(profile.listFolders(space.spaceId, 'notes')), stable([original]));
  profile.close();
  const repair = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(repair.prepare('SELECT count(*) AS count FROM folder_operations').get().count, 0);
  repair.exec('DROP TRIGGER reject_folder_icon'); repair.close();
  profile = SqliteProfile.reopen(directory);
  const saved = ok(await execute(command));
  assert.equal(saved.revision, 2);
  assert.equal(saved.description, 'New description');
  assert.equal(saved.name, 'Edited');
  assert.equal(stable(saved.icon), stable(command.patch.icon));
  assert.equal(saved.createdAt, original.createdAt);
  profile.close(); profile = SqliteProfile.reopen(directory);
  assert.deepEqual(ok(await execute(command)), saved);
  const { operationId: __, ...persisted } = saved;
  assert.equal(stable(profile.listFolders(space.spaceId, 'notes')), stable([persisted]));
  const cleared = ok(await execute({ ...command, expectedRevision: 2, operationId: 'clear-description', patch: { description: null } }));
  assert.equal(cleared.revision, 3);
  assert.equal(cleared.description, undefined);
  assert.equal(cleared.name, saved.name);
  assert.deepEqual(cleared.icon, saved.icon);
});

test('schema 11 folder edit migration retains existing hierarchy and guarded metadata after reopen', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-edits-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Folders');
  const principal = { peerId: 'automation', scopes: ['read', 'write'] };
  const folder = ok(await new ProfileSpaces(profile).execute({ apiVersion: 1, method: 'folder.create',
    spaceId: space.spaceId, area: 'notes', parentFolderId: null, name: 'Original', operationId: 'create-folder' }, principal));
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  legacy.exec('DROP TABLE folder_operations; ALTER TABLE folders DROP COLUMN favorite; PRAGMA user_version=11;'); legacy.close();
  profile = SqliteProfile.reopen(directory);
  const command = { apiVersion: 1, method: 'folder.rename', spaceId: space.spaceId, folderId: folder.folderId,
    expectedRevision: 1, operationId: 'rename', name: 'Renamed' };
  const renamed = ok(await new ProfileSpaces(profile).execute(command, principal));
  assert.equal(renamed.createdAt, folder.createdAt);
  assert.equal(renamed.revision, 2);
  profile.close(); profile = SqliteProfile.reopen(directory);
  assert.equal(profile.listFolders(space.spaceId, 'notes')[0].name, 'Renamed');
  assert.deepEqual(ok(await new ProfileSpaces(profile).execute(command, principal)), renamed);
});

test('schema 10 upgrades to persisted folder hierarchy without changing existing Space records', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-upgrade-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Preserved', undefined, undefined, '2026-12-18T10:11:12.345Z');
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  legacy.exec('DROP TABLE folder_operations; DROP TABLE folder_creations; DROP TABLE folders; PRAGMA user_version=10;');
  legacy.close();
  profile = SqliteProfile.reopen(directory);
  const core = new ProfileSpaces(profile);
  const principal = { peerId: 'ui', scopes: ['read', 'write'] };
  const request = { apiVersion: 1, method: 'folder.create', spaceId: space.spaceId, area: 'notes',
    parentFolderId: null, operationId: 'new-folder', name: 'Projects' };
  const folder = ok(await core.execute(request, principal));
  profile.close();
  profile = SqliteProfile.reopen(directory);
  assert.deepEqual(profile.findSpace(space.spaceId), space);
  assert.equal(profile.listFolders(space.spaceId, 'notes')[0].folderId, folder.folderId);
  assert.deepEqual(ok(await new ProfileSpaces(profile).execute(request, principal)), folder);
});

test('schema 9 creation time migration preserves unknown dates and historical receipts', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-space-time-upgrade-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const operation = { id: 'legacy-create', actorId: 'automation' };
  const original = profile.createSpace('Legacy', operation);
  const avatarOperation = { id: 'legacy-avatar', actorId: 'automation' };
  const avatar = { type: 'emoji', emoji: '🍊' };
  const avatarReceipt = profile.updateSpaceAvatar(original.spaceId, avatar, avatarOperation);
  const renameOperation = { id: 'legacy-rename', actorId: 'automation' };
  const renamed = profile.renameSpace(original.spaceId, 'Renamed', renameOperation);
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  removeCreationTimeColumns(legacy);
  legacy.exec('PRAGMA user_version=9'); legacy.close();
  profile = SqliteProfile.reopen(directory);
  assert.deepEqual(profile.listSpaces(), [renamed]);
  assert.equal(profile.findSpace(original.spaceId).createdAt, null);
  assert.equal(stable(profile.createSpace('Legacy', operation, undefined, '2026-12-18T10:11:12.345Z')), stable(original));
  assert.equal(stable(profile.updateSpaceAvatar(original.spaceId, avatar, avatarOperation)), stable(avatarReceipt));
  assert.equal(stable(profile.renameSpace(original.spaceId, 'Renamed', renameOperation)), stable(renamed));
  const created = ok(await new ProfileSpaces(profile, () => '2026-12-18T10:11:12.345Z').execute({
    apiVersion: 1, method: 'space.create', name: 'New', operationId: 'new-after-upgrade',
  }, { peerId: 'automation', scopes: ['read', 'write'] }));
  assert.equal(created.createdAt, '2026-12-18T10:11:12.345Z');
  profile.close(); profile = SqliteProfile.reopen(directory);
  assert.equal(profile.findSpace(original.spaceId).createdAt, null);
  assert.equal(profile.findSpace(created.spaceId).createdAt, created.createdAt);
});

test('creation timestamp migration rolls back on invalid historical metadata', t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-time-rollback-'));
  const directory = join(fixture, 'profile');
  const profile = SqliteProfile.create(directory);
  const space = profile.createSpace('Preserved');
  profile.renameSpace(space.spaceId, 'Still preserved', { id: 'rename', actorId: 'automation' });
  profile.close();
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  removeCreationTimeColumns(legacy);
  legacy.exec("UPDATE space_operations SET result='{'; PRAGMA user_version=9;");
  legacy.close();
  assert.throws(() => SqliteProfile.reopen(directory), /malformed JSON/);
  const audit = new DatabaseSync(join(directory, 'clutter.sqlite'));
  try {
    assert.equal(audit.prepare('PRAGMA user_version').get().user_version, 9);
    assert.equal(audit.prepare('PRAGMA table_info(spaces)').all().some(column => column.name === 'created_at'), false);
    assert.equal(audit.prepare('PRAGMA table_info(space_creations)').all().some(column => column.name === 'created_at'), false);
    assert.equal(audit.prepare('SELECT display_name FROM spaces WHERE space_id=?').get(space.spaceId).display_name, 'Still preserved');
  } finally { audit.close(); }
});

test('folder moves preserve subtree identity and icons across Spaces with durable exact replay', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-move-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const principal = { scopes: ['read', 'write'], peerId: 'mover' };
  let core = new ProfileSpaces(profile);
  const client = new CoreClient(command => core.execute(command, principal));
  const a = profile.createSpace('A'), b = profile.createSpace('B');
  let serial = 0;
  const create = (spaceId, name, parentFolderId = null, extra = {}) => client.execute({ apiVersion: 1,
    method: 'folder.create', spaceId, name, parentFolderId, area: 'notes', operationId: 'create-' + ++serial, ...extra }).then(ok);
  const source = await create(a.spaceId, 'Projects', null, { description: 'Keep me', icon: { type: 'emoji', emoji: '🍊' } });
  const image = screenshotPng(5, 4);
  const child = await create(a.spaceId, 'Design', source.folderId, { icon: { type: 'image', mime: 'image/png', payload: toBase64(image) } });
  const leaf = await create(a.spaceId, 'Sketches', child.folderId);
  const destination = await create(b.spaceId, 'Clients');
  const move = { apiVersion: 1, method: 'folder.move', spaceId: a.spaceId, folderId: source.folderId,
    expectedRevision: 1, operationId: 'move', destinationSpaceId: b.spaceId, parentFolderId: destination.folderId };
  code(await core.execute(move, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  const moved = ok(await client.execute(move));
  assert.equal(moved.folderId, source.folderId); assert.equal(moved.revision, 2);
  assert.equal(moved.createdAt, source.createdAt); assert.equal(moved.description, source.description);
  assert.deepEqual(moved.icon, source.icon);
  assert.deepEqual(profile.listFolders(a.spaceId, 'notes'), []);
  const rows = profile.listFolders(b.spaceId, 'notes');
  for (const original of [child, leaf]) {
    const saved = rows.find(row => row.folderId === original.folderId);
    assert.equal(saved.parentFolderId, original.parentFolderId);
    assert.equal(saved.spaceId, b.spaceId); assert.equal(saved.revision, 2);
    assert.equal(saved.createdAt, original.createdAt);
  }
  assert.deepEqual(Buffer.from(profile.readFolderIcon(b.spaceId, child.folderId, child.icon.hash).bytes), image);
  assert.throws(() => profile.readFolderIcon(a.spaceId, child.folderId, child.icon.hash), /FOLDER_ICON_NOT_FOUND/);
  ok(await client.execute({ apiVersion: 1, method: 'folder.rename', spaceId: b.spaceId, folderId: source.folderId,
    expectedRevision: 2, name: 'Changed later', operationId: 'rename-later' }));
  assert.deepEqual(ok(await client.execute(move)), moved, 'receipt precedes current location/revision checks');
  code(await client.execute({ ...move, parentFolderId: null }), 'OPERATION_ID_REUSED');
  code(await core.execute(move, { ...principal, peerId: 'other' }), 'OPERATION_NOT_OWNED');
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  assert.deepEqual(ok(await client.execute(move)), moved);
  assert.equal(profile.listFolders(b.spaceId, 'notes').find(row => row.folderId === source.folderId).name, 'Changed later');
  ok(await client.execute({ apiVersion: 1, method: 'space.delete', spaceId: a.spaceId, confirmationName: 'A', operationId: 'delete-source' }));
  assert.deepEqual(Buffer.from(profile.readFolderIcon(b.spaceId, child.folderId, child.icon.hash).bytes), image,
    'deleting the old Space retains moved icon bytes');
});

test('folder moves reject invalid destinations and roll back an entire transfer before replay', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-move-atomic-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const principal = { scopes: ['read', 'write'], peerId: 'mover' };
  let core = new ProfileSpaces(profile);
  const execute = command => core.execute(command, principal);
  const a = profile.createSpace('A'), b = profile.createSpace('B');
  let serial = 0;
  const create = (spaceId, name, parentFolderId = null, extra = {}) => execute({ apiVersion: 1,
    method: 'folder.create', spaceId, name, parentFolderId, area: 'notes', operationId: 'create-' + ++serial, ...extra }).then(ok);
  const source = await create(a.spaceId, 'Projects');
  const child = await create(a.spaceId, 'Child', source.folderId, { icon: { type: 'image', mime: 'image/png', payload: toBase64(screenshotPng(7, 3)) } });
  const target = await create(b.spaceId, 'Target');
  await create(b.spaceId, 'projects', target.folderId);
  const templates = await create(b.spaceId, 'Templates', null, { area: 'templates' });
  const base = { apiVersion: 1, method: 'folder.move', spaceId: a.spaceId, folderId: source.folderId,
    expectedRevision: 1, operationId: 'move', destinationSpaceId: b.spaceId, parentFolderId: null };
  code(await execute({ ...base, expectedRevision: 99 }), 'CONFLICT');
  code(await execute({ ...base, destinationSpaceId: a.spaceId, parentFolderId: source.folderId }), 'FOLDER_CYCLE');
  code(await execute({ ...base, destinationSpaceId: a.spaceId, parentFolderId: child.folderId }), 'FOLDER_CYCLE');
  // Identical sibling names are allowed; invalid destinations remain guarded.
  code(await execute({ ...base, parentFolderId: templates.folderId }), 'FOLDER_PARENT_NOT_FOUND');
  code(await execute({ ...base, parentFolderId: 'missing' }), 'FOLDER_PARENT_NOT_FOUND');
  code(await execute({ ...base, destinationSpaceId: 'missing' }), 'SPACE_NOT_FOUND');
  code(await execute({ ...base, operationId: source.operationId }), 'OPERATION_ID_REUSED');
  const noOp = ok(await execute({ ...base, destinationSpaceId: a.spaceId, operationId: 'noop' }));
  assert.equal(noOp.revision, 1); assert.equal(noOp.updatedAt, source.updatedAt);
  const before = profile.listFolders(a.spaceId, 'notes');
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec("CREATE TRIGGER reject_folder_move BEFORE UPDATE OF space_id ON folders BEGIN SELECT RAISE(ABORT,'injected failure'); END");
  db.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  code(await execute(base), 'INTERNAL_ERROR');
  assert.deepEqual(profile.listFolders(a.spaceId, 'notes'), before);
  profile.close();
  const inspection = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(inspection.prepare('SELECT count(*) AS count FROM folder_operations WHERE operation_id=?').get('move').count, 0);
  assert.equal(inspection.prepare('SELECT count(*) AS count FROM space_assets WHERE space_id=?').get(b.spaceId).count, 0);
  inspection.exec('DROP TRIGGER reject_folder_move'); inspection.close();
  profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  const moved = ok(await execute(base));
  assert.equal(moved.parentFolderId, null); assert.equal(moved.revision, 2);
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  assert.deepEqual(ok(await execute(base)), moved);
  assert.deepEqual(profile.listFolders(a.spaceId, 'notes'), []);
  assert.equal(profile.listFolders(b.spaceId, 'notes').find(row => row.folderId === child.folderId).parentFolderId, source.folderId);
  const sameSpace = { ...base, spaceId: b.spaceId, destinationSpaceId: b.spaceId, parentFolderId: target.folderId,
    operationId: 'same-space', expectedRevision: 2 };
  assert.equal(ok(await execute(sameSpace)).revision, 3);
  const alternate = await create(b.spaceId, 'Alternate');
  assert.equal(ok(await execute({ ...sameSpace, operationId: 'alternate', expectedRevision: 3, parentFolderId: alternate.folderId })).revision, 4);
  assert.equal(profile.listFolders(b.spaceId, 'notes').find(row => row.folderId === child.folderId).revision, 2,
    'same-Space reparent leaves descendants untouched');
});

test('resource dates, personal opened activity and container sorting persist independently with guarded replay', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-resource-dates-'));
  const directory = join(fixture, 'profile');
  let reject = false;
  let profile = SqliteProfile.create(directory, { beforeCommit: () => { if (reject) throw Error('injected'); } });
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  let now = '2026-12-19T01:00:00.000Z';
  const principal = { scopes: ['read', 'write'], peerId: 'metadata-test' };
  let core = new ProfileSpaces(profile, () => now);
  const client = new CoreClient(command => core.execute(command, principal));
  const space = profile.createSpace('Dates'), target = profile.createSpace('Destination');
  const service = new SpaceService(profile.space(space.spaceId), qualifiedEngine, { newGrant: () => 'date-grant', now: () => now });
  const pageCommand = command => service.execute({ apiVersion: 1, spaceId: space.spaceId, ...command }, { ...principal, spaceId: space.spaceId });
  const page = ok(await pageCommand({ method: 'page.create', operationId: 'page-create', pageId: 'note', kind: 'note', content: body('First'), properties: {} }));
  const folder = ok(await client.execute({ apiVersion: 1, method: 'folder.create', spaceId: space.spaceId, area: 'notes', parentFolderId: null,
    name: 'Projects', operationId: 'folder-create' }));
  const metadata = () => client.execute({ apiVersion: 1, method: 'resource.metadata.list', spaceId: space.spaceId }).then(ok);
  const original = (await metadata()).resources;
  assert.equal(original.length, 2);
  for (const resource of original) {
    assert.equal(resource.createdAt, now); assert.equal(resource.lastEditedAt, now); assert.equal(resource.lastOpenedAt, null);
  }
  now = '2026-12-19T02:00:00.000Z';
  ok(await pageCommand({ method: 'page.read', pageId: 'note' }));
  ok(await pageCommand({ method: 'page.list' }));
  ok(await pageCommand({ method: 'editor.open', pageId: 'note', contextId: 'prefetched' }));
  assert.deepEqual((await metadata()).resources, original, 'read/list/editor preparation never counts as opening');
  const openedCommand = { apiVersion: 1, method: 'resource.opened', spaceId: space.spaceId, resourceType: 'page', resourceId: 'note', operationId: 'opened' };
  const opened = ok(await client.execute(openedCommand));
  assert.equal(opened.lastOpenedAt, now); assert.equal(opened.lastEditedAt, original[1].lastEditedAt);
  assert.equal(ok(await pageCommand({ method: 'page.read', pageId: 'note' })).sequence, page.sequence, 'opening never creates a content revision');
  now = '2026-12-19T03:00:00.000Z';
  assert.deepEqual(ok(await client.execute(openedCommand)), opened);
  code(await core.execute(openedCommand, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  code(await client.execute({ ...openedCommand, resourceType: 'folder' }), 'OPERATION_ID_REUSED');
  code(await client.execute({ ...openedCommand, resourceId: 'missing', operationId: 'missing-open' }), 'RESOURCE_NOT_FOUND');
  reject = true;
  const edit = { method: 'page.update', pageId: 'note', operationId: 'edit-dated-page', expectedHead: page.head, patch: { content: body('Edited') } };
  assert.equal((await pageCommand(edit)).ok, false);
  assert.equal((await metadata()).resources.find(item => item.resourceType === 'page').lastEditedAt, original[1].lastEditedAt);
  reject = false;
  ok(await pageCommand(edit));
  const edited = (await metadata()).resources.find(item => item.resourceType === 'page');
  assert.equal(edited.createdAt, original[1].createdAt); assert.equal(edited.lastEditedAt, now); assert.equal(edited.lastOpenedAt, opened.lastOpenedAt);
  const rootView = { apiVersion: 1, method: 'collection.view.update', spaceId: space.spaceId, area: 'notes', parentFolderId: null,
    expectedRevision: 0, operationId: 'manual-view', sort: { key: 'manual', descending: false },
    manualOrder: [{ resourceType: 'folder', resourceId: folder.folderId }] };
  const manual = ok(await client.execute(rootView));
  const named = ok(await client.execute({ ...rootView, expectedRevision: 1, operationId: 'name-view', manualOrder: undefined, sort: { key: 'name', descending: false } }));
  assert.deepEqual(named.manualOrder, manual.manualOrder);
  assert.deepEqual(ok(await client.execute(rootView)), manual);
  code(await client.execute({ ...rootView, operationId: 'stale-view' }), 'CONFLICT');
  code(await client.execute({ ...rootView, operationId: 'invalid-order', expectedRevision: 2,
    manualOrder: [{ resourceType: 'page', resourceId: 'missing' }] }), 'INVALID_ORDER');
  const pageBeforeInvalidOrder = ok(await pageCommand({ method: 'page.read', pageId: 'note' }));
  const viewsBeforeInvalidOrder = ok(await client.execute({ apiVersion: 1, method: 'collection.view.list', spaceId: space.spaceId, area: 'notes' }));
  for (const parentFolderId of [null, folder.folderId]) {
    code(await client.execute({ ...rootView, parentFolderId, expectedRevision: parentFolderId ? 0 : 2,
      operationId: parentFolderId ? 'unfiled-child-order' : 'unfiled-root-order',
      manualOrder: [{ resourceType: 'page', resourceId: 'note' }] }), 'INVALID_ORDER');
  }
  const unchanged = ok(await client.execute({ apiVersion: 1, method: 'collection.view.list', spaceId: space.spaceId, area: 'notes' }));
  assert.deepEqual(unchanged, viewsBeforeInvalidOrder, 'rejected membership never creates or changes a collection view');
  assert.equal(ok(await pageCommand({ method: 'page.list' })).pages[0].pageId, 'note');
  assert.deepEqual(ok(await pageCommand({ method: 'page.read', pageId: 'note' })), pageBeforeInvalidOrder);
  code(await core.execute({ ...rootView, operationId: 'denied-sort', expectedRevision: 2 }, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  const childView = ok(await client.execute({ ...rootView, parentFolderId: folder.folderId, operationId: 'child-view', manualOrder: [],
    sort: { key: 'opened', descending: true } }));
  assert.equal(childView.revision, 1);
  ok(await client.execute({ ...openedCommand, resourceType: 'folder', resourceId: folder.folderId, operationId: 'folder-opened' }));
  const folderDates = (await metadata()).resources.find(item => item.resourceType === 'folder');
  ok(await client.execute({ apiVersion: 1, method: 'folder.move', spaceId: space.spaceId, folderId: folder.folderId, expectedRevision: 1,
    destinationSpaceId: target.spaceId, parentFolderId: null, operationId: 'move-with-view' }));
  const movedDates = ok(await client.execute({ apiVersion: 1, method: 'resource.metadata.list', spaceId: target.spaceId })).resources[0];
  assert.equal(movedDates.createdAt, folderDates.createdAt); assert.equal(movedDates.lastOpenedAt, folderDates.lastOpenedAt);
  const movedViews = ok(await client.execute({ apiVersion: 1, method: 'collection.view.list', spaceId: target.spaceId, area: 'notes' })).views;
  assert.equal(movedViews[0].parentFolderId, folder.folderId); assert.deepEqual(movedViews[0].sort, childView.sort);
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile, () => now);
  assert.deepEqual(ok(await client.execute(openedCommand)), opened);
  assert.deepEqual(ok(await client.execute(rootView)), manual);
  assert.equal((await metadata()).resources[0].lastEditedAt, edited.lastEditedAt);
  ok(await client.execute({ apiVersion: 1, method: 'space.delete', spaceId: space.spaceId, confirmationName: 'Dates', operationId: 'purge-dates' }));
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  for (const table of ['page_metadata', 'resource_activity', 'collection_views', 'resource_operations'])
    assert.equal(db.prepare('SELECT count(*) AS count FROM ' + table + ' WHERE space_id=?').get(space.spaceId).count, 0, table);
  db.close(); profile = SqliteProfile.reopen(directory);
});

test('schema 12 resource metadata migration preserves folder dates and leaves historical page dates unknown', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-resource-upgrade-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Preserved');
  const principal = { scopes: ['read', 'write'], peerId: 'upgrade' };
  const service = new SpaceService(profile.space(space.spaceId), qualifiedEngine);
  ok(await service.execute(create(space.spaceId), { ...principal, spaceId: space.spaceId }));
  const folder = ok(await new ProfileSpaces(profile).execute({ apiVersion: 1, method: 'folder.create', spaceId: space.spaceId,
    parentFolderId: null, area: 'notes', name: 'Preserved folder', operationId: 'folder' }, principal));
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec('ALTER TABLE folders DROP COLUMN favorite; DROP TRIGGER folder_activity_delete; DROP TRIGGER page_activity_delete; DROP TABLE page_metadata; DROP TABLE resource_activity; DROP TABLE collection_views; DROP TABLE resource_operations; PRAGMA user_version=12;');
  db.close(); profile = SqliteProfile.reopen(directory);
  const resources = profile.listResourceMetadata(space.spaceId);
  assert.equal(resources.find(item => item.resourceType === 'folder').createdAt, folder.createdAt);
  const page = resources.find(item => item.resourceType === 'page');
  assert.equal(page.createdAt, null); assert.equal(page.lastEditedAt, null); assert.equal(page.lastOpenedAt, null);
  assert.deepEqual(profile.listCollectionViews(space.spaceId, 'notes'), []);
});

test('schema 16 note metadata upgrade preserves dates, guarded receipts and independent content history', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-description-upgrade-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Metadata'), spaceId = space.spaceId;
  const principal = { spaceId, scopes: ['read', 'write'], peerId: 'metadata' };
  let now = '2026-12-19T01:00:00.000Z';
  let service = new SpaceService(profile.space(spaceId), qualifiedEngine, { now: () => now, newGrant: () => 'description-upgrade' });
  const original = ok(await service.execute(create(spaceId), principal));
  ok(await service.execute(create(spaceId, { pageId: 'task', operationId: 'task', kind: 'task' }), principal));
  const before = profile.listResourceMetadata(spaceId);
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec('DROP INDEX page_metadata_by_parent; ALTER TABLE page_metadata DROP COLUMN parent_folder_id; ALTER TABLE page_metadata DROP COLUMN description; ALTER TABLE page_metadata DROP COLUMN metadata_revision; ALTER TABLE page_metadata DROP COLUMN icon; ALTER TABLE page_metadata DROP COLUMN icon_hash; ALTER TABLE page_metadata DROP COLUMN favorite; PRAGMA user_version=16;');
  db.close();
  profile = SqliteProfile.reopen(directory);
  service = new SpaceService(profile.space(spaceId), qualifiedEngine, { now: () => now, newGrant: () => 'description-upgrade' });
  let core = new ProfileSpaces(profile, () => now);
  assert.deepEqual(profile.listResourceMetadata(spaceId), before);
  assert.deepEqual(profile.listPageMetadata(spaceId).map(item => ({ ...item })), [{ spaceId, pageId: 'p', revision: 1, parentFolderId: null, description: null, icon: null, favorite: false, role: 'note', day: null }]);
  const read = () => service.execute({ apiVersion: 1, method: 'page.read', pageId: 'p', spaceId }, principal);
  const snapshot = ok(await read());
  now = '2026-12-19T02:00:00.000Z';
  const request = { apiVersion: 1, method: 'page.metadata.update', spaceId, pageId: 'p',
    expectedRevision: 1, operationId: 'description', patch: { description: 'Description' } };
  code(await core.execute({ ...request, pageId: 'task' }, principal), 'PAGE_NOT_FOUND');
  const saved = ok(await core.execute(request, principal));
  assert.deepEqual(ok(await read()), snapshot);
  assert.equal(saved.revision, 2);
  code(await core.execute(request, { ...principal, peerId: 'other' }), 'OPERATION_NOT_OWNED');
  code(await core.execute({ ...request, patch: { description: 'Changed request' } }, principal), 'OPERATION_ID_REUSED');
  now = '2026-12-19T03:00:00.000Z';
  const edited = ok(await service.execute(update(spaceId, original.head, { patch: { content: body('new body') } }), principal));
  assert.notEqual(edited.head, original.head);
  assert.deepEqual(profile.listPageMetadata(spaceId).map(item => ({ ...item })), [{ spaceId, pageId: 'p', revision: 2, parentFolderId: null, description: 'Description', icon: null, favorite: false, role: 'note', day: null }]);
  assert.equal(profile.listResourceMetadata(spaceId).find(item => item.resourceId === 'p').lastEditedAt, now);
  profile.close(); profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, () => now);
  assert.deepEqual(ok(await core.execute(request, principal)), saved);
  assert.equal(profile.listPageMetadata(spaceId)[0].description, 'Description');
});

test('shared resource sorts handle all date directions, nulls, typed IDs and retained manual positions', async () => {
  const { sortResources, pickCollectionSort } = await import('../../core/src/index.ts');
  const items = [
    { resourceType: 'page', resourceId: 'same', title: 'Apple', createdAt: null, lastEditedAt: null, lastOpenedAt: null },
    { resourceType: 'folder', resourceId: 'same', title: 'Zebra', createdAt: '2026-12-19T01:00:00.000Z', lastEditedAt: '2026-12-19T01:00:00.000Z', lastOpenedAt: '2026-12-19T01:00:00.000Z' },
    { resourceType: 'folder', resourceId: 'new', title: 'Berry', createdAt: '2026-12-19T02:00:00.000Z', lastEditedAt: '2026-12-19T02:00:00.000Z', lastOpenedAt: '2026-12-19T02:00:00.000Z' },
  ];
  const labels = values => values.map(item => item.title);
  assert.deepEqual(labels(sortResources(items, { key: 'name', descending: false })), ['Apple', 'Berry', 'Zebra']);
  for (const key of ['created', 'updated', 'opened']) {
    assert.deepEqual(labels(sortResources(items, { key, descending: true })), ['Berry', 'Zebra', 'Apple']);
    assert.deepEqual(labels(sortResources(items, { key, descending: false })), ['Zebra', 'Berry', 'Apple']);
    // The default is Last edited, newest first, so choosing it again reverses it; the other date keys start newest first.
    assert.deepEqual(pickCollectionSort(undefined, key), { key, descending: key !== 'updated' });
  }
  const order = [{ resourceType: 'folder', resourceId: 'same' }, { resourceType: 'page', resourceId: 'same' }];
  assert.deepEqual(labels(sortResources(items, { key: 'manual', descending: false }, order)), ['Zebra', 'Apple', 'Berry']);
  assert.deepEqual(labels(sortResources(items, { key: 'name', descending: true }, order)), ['Zebra', 'Berry', 'Apple']);
  assert.deepEqual(pickCollectionSort({ key: 'opened', descending: true }, 'opened'), { key: 'opened', descending: false });
});

test('folder positional moves share atomic ordering, conflicts, rollback and exact replay', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-position-'));
  let profile = SqliteProfile.create(join(fixture, 'profile'));
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  let now = '2026-12-19T10:00:00.000Z';
  let core = new ProfileSpaces(profile, () => now);
  const principal = { scopes: ['read', 'write'], peerId: 'folder-position' };
  const client = new CoreClient(command => core.execute(command, principal));
  const source = profile.createSpace('Source'), destination = profile.createSpace('Destination');
  const create = (name, parentFolderId = null, spaceId = source.spaceId) => client.execute({ apiVersion: 1, method: 'folder.create',
    spaceId, area: 'notes', parentFolderId, name, operationId: 'create-' + name }).then(ok);
  const a = await create('Alpha'), b = await create('Beta'), c = await create('Charlie');
  const child = await create('Child', a.folderId), d = await create('Delta', b.folderId);
  const views = (spaceId = source.spaceId) => client.execute({ apiVersion: 1, method: 'collection.view.list', spaceId, area: 'notes' }).then(ok);
  const folders = (spaceId = source.spaceId) => client.execute({ apiVersion: 1, method: 'folder.list', spaceId, area: 'notes' }).then(ok);
  ok(await client.execute({ apiVersion: 1, method: 'collection.view.update', spaceId: source.spaceId, area: 'notes', parentFolderId: null,
    expectedRevision: 0, operationId: 'name-descending', sort: { key: 'name', descending: true } }));
  now = '2026-12-19T11:00:00.000Z';
  const reorder = { apiVersion: 1, method: 'folder.move', spaceId: source.spaceId, folderId: a.folderId, expectedRevision: 1,
    destinationSpaceId: source.spaceId, parentFolderId: null, operationId: 'place-alpha',
    position: { anchorFolderId: c.folderId, edge: 'before', expectedViewRevision: 1 } };
  const unchanged = ok(await client.execute(reorder));
  assert.equal(unchanged.revision, a.revision); assert.equal(unchanged.updatedAt, a.updatedAt);
  const root = (await views()).views.find(view => view.parentFolderId === null);
  assert.equal(root.sort.key, 'manual'); assert.equal(root.sort.descending, false);
  assert.deepEqual(root.manualOrder.map(item => item.resourceId), [a.folderId, c.folderId, b.folderId]);
  assert.deepEqual(ok(await client.execute(reorder)), unchanged);
  code(await client.execute({ ...reorder, position: { ...reorder.position, edge: 'after' } }), 'OPERATION_ID_REUSED');
  code(await client.execute({ ...reorder, operationId: 'stale-position' }), 'CONFLICT');
  const crossing = { ...reorder, operationId: 'move-and-place', parentFolderId: b.folderId,
    position: { anchorFolderId: d.folderId, edge: 'before', expectedViewRevision: 0 } };
  const before = await views();
  profile.close();
  const injection = new DatabaseSync(join(fixture, 'profile', 'clutter.sqlite'));
  injection.exec("CREATE TRIGGER reject_position BEFORE INSERT ON collection_views BEGIN SELECT RAISE(ABORT,'injected position failure'); END");
  injection.close(); profile = SqliteProfile.reopen(join(fixture, 'profile')); core = new ProfileSpaces(profile, () => now);
  assert.equal((await client.execute(crossing)).ok, false);
  profile.close();
  const removeTrigger = new DatabaseSync(join(fixture, 'profile', 'clutter.sqlite'));
  removeTrigger.exec('DROP TRIGGER reject_position'); removeTrigger.close();
  profile = SqliteProfile.reopen(join(fixture, 'profile')); core = new ProfileSpaces(profile, () => now);
  assert.equal((await folders()).folders.find(item => item.folderId === a.folderId).parentFolderId, null);
  assert.deepEqual(await views(), before, 'rollback leaves source and destination view state unchanged');
  const moved = ok(await client.execute(crossing));
  assert.equal(moved.parentFolderId, b.folderId); assert.equal(moved.revision, 2);
  assert.equal((await folders()).folders.find(item => item.folderId === child.folderId).parentFolderId, a.folderId);
  const nested = (await views()).views.find(view => view.parentFolderId === b.folderId);
  assert.deepEqual(nested.manualOrder.map(item => item.resourceId), [a.folderId, d.folderId]);
  const pruned = (await views()).views.find(view => view.parentFolderId === null);
  assert.deepEqual(pruned.manualOrder.map(item => item.resourceId), [c.folderId, b.folderId]);
  assert.deepEqual(pruned.sort, root.sort);
  code(await client.execute({ ...crossing, operationId: 'invalid-anchor', expectedRevision: 2, parentFolderId: null,
    position: { anchorFolderId: d.folderId, edge: 'after', expectedViewRevision: pruned.revision } }), 'INVALID_ORDER');
  code(await client.execute({ ...crossing, operationId: 'cycle', expectedRevision: 2, parentFolderId: child.folderId }), 'FOLDER_CYCLE');
  const e = await create('Echo', null, destination.spaceId);
  const transferred = ok(await client.execute({ ...reorder, folderId: b.folderId, operationId: 'cross-space-position',
    destinationSpaceId: destination.spaceId, position: { anchorFolderId: e.folderId, edge: 'after', expectedViewRevision: 0 } }));
  assert.equal(transferred.spaceId, destination.spaceId);
  assert.deepEqual((await views(destination.spaceId)).views.find(view => view.parentFolderId === null).manualOrder.map(item => item.resourceId), [e.folderId, b.folderId]);
  assert.ok((await views(destination.spaceId)).views.find(view => view.parentFolderId === b.folderId), 'attached child view follows the subtree');
  code(await core.execute(crossing, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  profile.close(); profile = SqliteProfile.reopen(join(fixture, 'profile')); core = new ProfileSpaces(profile, () => now);
  assert.deepEqual(ok(await client.execute(crossing)), moved, 'replay precedes changed scope/revisions and survives restart');
  assert.equal((await folders(destination.spaceId)).folders.find(item => item.folderId === a.folderId).parentFolderId, b.folderId);
});

test('folder favorites persist, guard edits, replay and follow stable identity across Spaces', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-favorites-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const source = profile.createSpace('Source'), destination = profile.createSpace('Destination');
  const principal = { peerId: 'favorite-writer', scopes: ['read', 'write'] };
  let core = new ProfileSpaces(profile);
  const execute = input => core.execute({ apiVersion: 1, spaceId: source.spaceId, ...input }, principal);
  const folder = ok(await execute({ method: 'folder.create', name: 'Oranges', area: 'notes', parentFolderId: null,
    operationId: 'create', icon: { type: 'emoji', emoji: '🍊' }, description: 'Keep this' }));
  const child = ok(await execute({ method: 'folder.create', name: 'Peaches', area: 'notes', parentFolderId: folder.folderId, operationId: 'child' }));
  assert.equal(folder.favorite, false);
  const input = { method: 'folder.update', folderId: folder.folderId, expectedRevision: 1, operationId: 'favorite', patch: { favorite: true } };
  code(await core.execute({ apiVersion: 1, spaceId: source.spaceId, ...input }, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  code(await execute({ ...input, patch: { favorite: 'yes' } }), 'INVALID_REQUEST');
  code(await execute({ ...input, patch: { favorite: null } }), 'INVALID_REQUEST');
  const favorite = ok(await execute(input));
  assert.equal(favorite.favorite, true); assert.equal(favorite.revision, 2);
  assert.equal(favorite.createdAt, folder.createdAt); assert.equal(favorite.parentFolderId, null);
  assert.deepEqual(favorite.icon, folder.icon); assert.equal(favorite.description, folder.description);
  assert.equal(profile.listFolders(source.spaceId, 'notes').find(row => row.folderId === child.folderId).favorite, false, 'children are independent');
  assert.deepEqual(ok(await execute(input)), favorite);
  code(await execute({ ...input, patch: { favorite: false } }), 'OPERATION_ID_REUSED');
  code(await core.execute({ apiVersion: 1, spaceId: source.spaceId, ...input }, { ...principal, peerId: 'other' }), 'OPERATION_NOT_OWNED');
  code(await execute({ ...input, operationId: 'stale' }), 'CONFLICT');
  const removed = ok(await execute({ ...input, expectedRevision: 2, operationId: 'unfavorite', patch: { favorite: false } }));
  assert.equal(removed.favorite, false); assert.equal(removed.revision, 3);
  assert.deepEqual(ok(await execute(input)), favorite, 'an old receipt does not reapply the favorite');
  assert.equal(profile.listFolders(source.spaceId, 'notes').find(row => row.folderId === folder.folderId).favorite, false);
  const combined = ok(await execute({ ...input, expectedRevision: 3, operationId: 'combined', patch: { favorite: true, name: 'Citrus' } }));
  assert.equal(combined.favorite, true); assert.equal(combined.name, 'Citrus');
  const moved = ok(await execute({ method: 'folder.move', folderId: folder.folderId, expectedRevision: combined.revision,
    operationId: 'move', destinationSpaceId: destination.spaceId, parentFolderId: null }));
  assert.equal(moved.favorite, true); assert.equal(moved.folderId, folder.folderId);
  assert.equal(profile.listFolders(source.spaceId, 'notes').length, 0);
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  const listed = profile.listFolders(destination.spaceId, 'notes');
  assert.equal(listed.find(row => row.folderId === folder.folderId).favorite, true);
  assert.equal(listed.find(row => row.folderId === child.folderId).favorite, false);
  assert.deepEqual(ok(await execute(input)), favorite, 'exact receipt survives restart and move');
  const client = new CoreClient(async command => ({ ok: true, value: { ...favorite, operationId: command.operationId, favorite: false } }));
  code(await client.execute({ apiVersion: 1, spaceId: source.spaceId, ...input }), 'OUTCOME_UNKNOWN');
  ok(await execute({ method: 'space.delete', spaceId: destination.spaceId, operationId: 'delete', confirmationName: 'Destination' }));
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM folders WHERE favorite=1').get().n, 0);
  db.close(); profile = SqliteProfile.reopen(directory);
});

test('schema 13 upgrade adds unfavorited defaults without changing folders, activity, views or receipts', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-favorites-upgrade-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Saved');
  const principal = { scopes: ['read', 'write'], peerId: 'writer' };
  let core = new ProfileSpaces(profile);
  const request = { apiVersion: 1, method: 'folder.create', spaceId: space.spaceId, name: 'Saved folder',
    parentFolderId: null, area: 'notes', icon: { type: 'emoji', emoji: '🍊' }, operationId: 'create' };
  const folder = ok(await core.execute(request, principal));
  ok(await core.execute({ apiVersion: 1, method: 'resource.opened', spaceId: space.spaceId,
    resourceType: 'folder', resourceId: folder.folderId, operationId: 'opened' }, principal));
  ok(await core.execute({ apiVersion: 1, method: 'collection.view.update', spaceId: space.spaceId, area: 'notes',
    parentFolderId: null, expectedRevision: 0, sort: { key: 'name', descending: false }, operationId: 'sort' }, principal));
  const metadata = profile.listResourceMetadata(space.spaceId), views = profile.listCollectionViews(space.spaceId, 'notes');
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec("ALTER TABLE folders DROP COLUMN favorite; UPDATE folder_creations SET result=json_remove(result,'$.favorite'); PRAGMA user_version=13;");
  db.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  assert.equal(stable(profile.listFolders(space.spaceId, 'notes')), stable([(({ operationId, ...row }) => row)(folder)]));
  assert.deepEqual(profile.listResourceMetadata(space.spaceId), metadata);
  assert.deepEqual(profile.listCollectionViews(space.spaceId, 'notes'), views);
  const { favorite, ...historical } = folder;
  assert.deepEqual(ok(await core.execute(request, principal)), historical, 'old receipt remains readable');
  const saved = ok(await core.execute({ apiVersion: 1, method: 'folder.update', spaceId: space.spaceId,
    folderId: folder.folderId, expectedRevision: 1, patch: { favorite: true }, operationId: 'favorite' }, principal));
  assert.equal(saved.favorite, true);
});

test('folder Trash lifecycle preserves independent child state, revisions, favorites and reversible placement', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-lifecycle-'));
  const directory = join(fixture, 'profile'); let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Lifecycle'); let core = new ProfileSpaces(profile);
  const principal = { scopes: ['read', 'write'], peerId: 'lifecycle-writer' };
  const run = input => core.execute({ apiVersion: 1, spaceId: space.spaceId, ...input }, principal);
  const create = (name, parentFolderId = null) => run({ method: 'folder.create', name, parentFolderId, area: 'notes', operationId: 'create-' + name }).then(ok);
  const parent = await create('Parent'), child = await create('Child', parent.folderId), grandchild = await create('Grandchild', child.folderId);
  const favorite = ok(await run({ method: 'folder.update', folderId: child.folderId, expectedRevision: 1, operationId: 'favorite', patch: { favorite: true } }));
  const childTrash = ok(await run({ method: 'folder.trash', folderId: child.folderId, expectedRevision: favorite.revision, operationId: 'trash-child' }));
  const trash = { method: 'folder.trash', folderId: parent.folderId, expectedRevision: 1, operationId: 'trash-parent' };
  code(await core.execute({ apiVersion: 1, spaceId: space.spaceId, ...trash }, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  const trashed = ok(await run(trash));
  assert.equal(trashed.status, 'trashed'); assert.ok(trashed.trashedAt);
  assert.equal(profile.listFolders(space.spaceId, 'notes').length, 0);
  const hidden = profile.listFolders(space.spaceId, 'notes', undefined, 'trashed');
  assert.equal(hidden.length, 3);
  assert.equal(hidden.find(folder => folder.folderId === child.folderId).trashedAt, childTrash.trashedAt);
  assert.equal(hidden.find(folder => folder.folderId === grandchild.folderId).trashedAt, undefined);
  assert.deepEqual(ok(await run(trash)), trashed);
  code(await run({ ...trash, operationId: 'stale' }), 'CONFLICT');
  code(await run({ ...trash, method: 'folder.restore' }), 'OPERATION_ID_REUSED');
  code(await run({ ...trash, method: 'folder.archive' }), 'INVALID_REQUEST');
  code(await run({ method: 'folder.list', area: 'notes', status: 'archived' }), 'INVALID_REQUEST');
  code(await run({ method: 'folder.create', area: 'notes', parentFolderId: parent.folderId, name: 'Blocked', operationId: 'blocked' }), 'FOLDER_INACTIVE');
  code(await run({ method: 'folder.update', folderId: child.folderId, expectedRevision: childTrash.revision, operationId: 'edit-inactive', patch: { name: 'Blocked' } }), 'FOLDER_INACTIVE');
  code(await run({ method: 'folder.restore', folderId: grandchild.folderId, expectedRevision: 1, operationId: 'restore-inherited' }), 'FOLDER_PARENT_INACTIVE');
  code(await run({ method: 'resource.opened', resourceType: 'folder', resourceId: child.folderId, operationId: 'open-inactive' }), 'FOLDER_INACTIVE');
  code(await run({ method: 'collection.view.update', area: 'notes', parentFolderId: parent.folderId, expectedRevision: 0,
    operationId: 'sort-inactive', sort: { key: 'name', descending: false } }), 'FOLDER_INACTIVE');
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  assert.equal(profile.listFolders(space.spaceId, 'notes', undefined, 'trashed').length, 3);
  const parentRestored = ok(await run({ method: 'folder.restore', folderId: parent.folderId, expectedRevision: trashed.revision, operationId: 'restore-parent' }));
  assert.equal(parentRestored.status, 'active'); assert.equal(parentRestored.trashedAt, undefined);
  assert.deepEqual(profile.listFolders(space.spaceId, 'notes').map(folder => folder.folderId), [parent.folderId]);
  const restored = ok(await run({ method: 'folder.restore', folderId: child.folderId, expectedRevision: childTrash.revision, operationId: 'restore-child' }));
  assert.equal(restored.status, 'active'); assert.equal(restored.favorite, true); assert.equal(restored.createdAt, child.createdAt);
  assert.equal(restored.parentFolderId, parent.folderId);
  assert.equal(profile.listFolders(space.spaceId, 'notes').length, 3);
  assert.deepEqual(ok(await run(trash)), trashed, 'old lifecycle receipt never reapplies state');
  assert.equal(profile.listFolders(space.spaceId, 'notes').length, 3);
});

test('trashed folder purge removes subtree and obsolete receipts while protecting shared files and unrelated pages', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-purge-'));
  const directory = join(fixture, 'profile'); let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const a = profile.createSpace('A'), b = profile.createSpace('B');
  const principal = { scopes: ['read', 'write'], peerId: 'purge-writer' };
  let core = new ProfileSpaces(profile);
  const run = input => core.execute({ apiVersion: 1, spaceId: a.spaceId, ...input }, principal);
  const png = screenshotPng(9, 5), sharedPng = screenshotPng(8, 4);
  const createRequest = { method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Private folder',
    operationId: 'private-create', icon: { type: 'image', mime: 'image/png', payload: toBase64(png) } };
  const parent = ok(await run(createRequest));
  const childRequest = { method: 'folder.create', area: 'notes', parentFolderId: parent.folderId, name: 'Private child',
    operationId: 'child-create', icon: { type: 'image', mime: 'image/png', payload: toBase64(sharedPng) } };
  const child = ok(await run(childRequest));
  const shared = ok(await run({ ...childRequest, spaceId: b.spaceId, parentFolderId: null, name: 'Shared elsewhere', operationId: 'shared' }));
  const editRequest = { method: 'folder.update', folderId: parent.folderId, expectedRevision: 1, operationId: 'replace-icon',
    patch: { icon: { type: 'image', mime: 'image/png', payload: toBase64(screenshotPng(7,3)) } } };
  const edited = ok(await run(editRequest));
  const oldIcon = ok(await run({ method: 'folder.update', folderId: parent.folderId, expectedRevision: edited.revision, operationId: 'remove-old-icon', patch: { icon: null } }));
  await new SpaceService(profile.space(a.spaceId), qualifiedEngine).execute(create(a.spaceId), { spaceId: a.spaceId, scopes: ['read', 'write'] });
  ok(await run({ method: 'resource.opened', resourceType: 'folder', resourceId: child.folderId, operationId: 'opened' }));
  ok(await run({ method: 'collection.view.update', area: 'notes', parentFolderId: null, expectedRevision: 0, operationId: 'order',
    sort: { key: 'manual', descending: false }, manualOrder: [{ resourceType: 'folder', resourceId: parent.folderId }] }));
  const deletion = { method: 'folder.delete', folderId: parent.folderId, expectedRevision: oldIcon.revision, confirmationName: 'Private folder', operationId: 'purge' };
  code(await run(deletion), 'FOLDER_NOT_TRASHED');
  const trashed = ok(await run({ method: 'folder.trash', folderId: parent.folderId, expectedRevision: oldIcon.revision, operationId: 'trash' }));
  code(await run({ ...deletion, expectedRevision: trashed.revision, confirmationName: 'wrong' }), 'FOLDER_NAME_MISMATCH');
  const actual = { ...deletion, expectedRevision: trashed.revision };
  const deleted = ok(await run(actual));
  assert.equal(deleted.deleted, true); assert.equal(deleted.deletedFolders, 2);
  assert.equal(profile.listFolders(a.spaceId, 'notes', undefined, 'all').length, 0);
  assert.equal(profile.listResourceMetadata(a.spaceId).filter(row => row.resourceType === 'folder').length, 0);
  assert.deepEqual(profile.listCollectionViews(a.spaceId, 'notes')[0].manualOrder, []);
  assert.equal(existsSync(join(directory, 'media', 'objects', parent.icon.hash)), false, 'obsolete private icon is removed');
  assert.deepEqual(Buffer.from(profile.readFolderIcon(b.spaceId, shared.folderId, shared.icon.hash).bytes), sharedPng);
  code(await run(createRequest), 'FOLDER_DELETED'); code(await run(childRequest), 'FOLDER_DELETED');
  assert.equal(existsSync(join(directory, 'media', 'objects', parent.icon.hash)), false, 'retired create must not publish the old icon before rejection');
  code(await run(editRequest), 'FOLDER_DELETED');
  assert.equal(existsSync(join(directory, 'media', 'objects', edited.icon.hash)), false, 'retired edit must not publish the purged replacement icon before rejection');
  code(await run({ method: 'folder.update', folderId: parent.folderId, expectedRevision: edited.revision, operationId: 'remove-old-icon', patch: { icon: null } }), 'FOLDER_DELETED');
  assert.deepEqual(ok(await run(actual)), deleted);
  code(await core.execute({ apiVersion: 1, spaceId: a.spaceId, ...actual }, { ...principal, peerId: 'other' }), 'OPERATION_NOT_OWNED');
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  assert.deepEqual(ok(await run(actual)), deleted);
  const service = new SpaceService(profile.space(a.spaceId), qualifiedEngine);
  assert.equal(ok(await service.execute({ apiVersion: 1, method: 'page.list', spaceId: a.spaceId }, { spaceId: a.spaceId, scopes: ['read'] })).pages.length, 1);
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM folder_creations WHERE space_id=?').get(a.spaceId).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM folder_operations WHERE space_id=?').get(a.spaceId).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM unreferenced_assets').get().n, 0);
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM folder_retired_operations').all()).includes('Private'), false);
  db.close(); profile = SqliteProfile.reopen(directory);
});

test('folder Trash UTC date survives restart, clears on restore and records a fresh date on re-trash', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-trash-dates-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory); t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Dates'), principal = { scopes: ['read', 'write'], peerId: 'dates' };
  let now = '2026-12-19T10:00:00.000Z', core = new ProfileSpaces(profile, () => now);
  const run = input => core.execute({ apiVersion: 1, spaceId: space.spaceId, ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Dated', operationId: 'create' }));
  const trash = { method: 'folder.trash', folderId: folder.folderId, expectedRevision: 1, operationId: 'trash' };
  const trashed = ok(await run(trash)); assert.equal(trashed.trashedAt, now);
  const originalDate = now;
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile, () => now);
  assert.equal(profile.listFolders(space.spaceId, 'notes', undefined, 'trashed')[0].trashedAt, originalDate);
  now = '2026-12-20T10:00:00.000Z';
  const active = ok(await run({ method: 'folder.restore', folderId: folder.folderId, expectedRevision: trashed.revision, operationId: 'restore' }));
  assert.equal(active.trashedAt, undefined); assert.equal(active.status, 'active');
  now = '2026-12-21T10:00:00.000Z';
  const again = ok(await run({ ...trash, expectedRevision: active.revision, operationId: 'trash-again' }));
  assert.equal(again.trashedAt, now); assert.notEqual(again.trashedAt, originalDate);
  assert.deepEqual(ok(await run(trash)), trashed);
  assert.equal(profile.listFolders(space.spaceId, 'notes', undefined, 'trashed')[0].trashedAt, now);
});

test('schema 15 archive state migrates into single Trash without changing folder identity or reviving retired commands', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-trash-upgrade-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory); t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Migrated'), principal = { scopes: ['read', 'write'], peerId: 'migration' };
  let core = new ProfileSpaces(profile);
  const run = input => core.execute({ apiVersion: 1, spaceId: space.spaceId, ...input }, principal);
  const make = { method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Parent', operationId: 'parent' };
  const parent = ok(await run(make));
  const child = ok(await run({ ...make, parentFolderId: parent.folderId, name: 'Child', operationId: 'child' }));
  const archivedAt = '2026-12-18T10:00:00.000Z', trashedAt = '2026-12-19T10:00:00.000Z';
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec('ALTER TABLE folders ADD COLUMN archived_at TEXT');
  db.prepare('UPDATE folders SET archived_at=?,revision=2 WHERE folder_id=?').run(archivedAt,parent.folderId);
  db.prepare('UPDATE folders SET archived_at=?,trashed_at=?,revision=3 WHERE folder_id=?').run(archivedAt,trashedAt,child.folderId);
  const insert = db.prepare('INSERT INTO folder_operations VALUES (?,?,?,?,?)');
  insert.run(space.spaceId,'old-archive',principal.peerId,stable({method:'folder.archive',folderId:parent.folderId,expectedRevision:1}),
    JSON.stringify({...parent,operationId:undefined,revision:2,status:'archived',archivedAt}));
  db.exec('PRAGMA user_version=15'); db.close();
  profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile);
  const rows = profile.listFolders(space.spaceId,'notes',undefined,'trashed');
  assert.equal(rows.length,2);
  assert.equal(rows.find(row=>row.folderId===parent.folderId).trashedAt,archivedAt);
  assert.equal(rows.find(row=>row.folderId===child.folderId).trashedAt,trashedAt);
  assert.equal(rows.some(row => 'archivedAt' in row),false);
  assert.deepEqual(ok(await run(make)),parent);
  code(await run({method:'folder.restore',folderId:parent.folderId,expectedRevision:2,operationId:'old-archive'}),'OPERATION_ID_REUSED');
  const restored=ok(await run({method:'folder.restore',folderId:parent.folderId,expectedRevision:2,operationId:'restore'}));
  assert.equal(restored.status,'active');
  assert.deepEqual(profile.listFolders(space.spaceId,'notes').map(row=>row.folderId),[parent.folderId]);
  profile.close();
  const migrated=new DatabaseSync(join(directory,'clutter.sqlite'));
  assert.equal(migrated.prepare('PRAGMA user_version').get().user_version,28);
  assert.equal(migrated.prepare('PRAGMA table_info(folders)').all().some(column=>column.name==='archived_at'),false);
  migrated.close();profile=SqliteProfile.reopen(directory);
});

test('folder purge removes historical cross-Space icon grants but retains prepared media and historical Space avatars', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-purge-grants-')), directory = join(fixture, 'profile');
  const profile = SqliteProfile.create(directory); t.after(() => { profile.close(); rmSync(fixture,{recursive:true,force:true}); });
  const a=profile.createSpace('A'), b=profile.createSpace('B'), principal={scopes:['read','write'],peerId:'writer'}, core=new ProfileSpaces(profile);
  const run = (spaceId,input) => core.execute({apiVersion:1,spaceId,...input},principal).then(ok);
  const files=[screenshotPng(12,7),screenshotPng(13,7),screenshotPng(14,7)];
  const image=payload=>({type:'image',mime:'image/png',payload:toBase64(payload)});
  const folders=[];
  for (const [i,file] of files.entries()) {
    const folder=await run(a.spaceId,{method:'folder.create',area:'notes',parentFolderId:null,name:'Item '+i,operationId:'create-'+i,icon:image(file)});
    const moved=await run(a.spaceId,{method:'folder.move',folderId:folder.folderId,expectedRevision:folder.revision,destinationSpaceId:b.spaceId,parentFolderId:null,operationId:'move-'+i});
    folders.push(await run(b.spaceId,{method:'folder.update',folderId:moved.folderId,expectedRevision:moved.revision,patch:{icon:null},operationId:'clear-'+i}));
    folders[i].oldHash=folder.icon.hash;
  }
  const pageService=new SpaceService(profile.space(b.spaceId),qualifiedEngine);
  const pagePrincipal={...principal,spaceId:b.spaceId};
  ok(await pageService.execute(create(b.spaceId),pagePrincipal));
  const prepared=ok(await pageService.execute({apiVersion:1,spaceId:b.spaceId,pageId:'p',method:'media.prepare',operationId:'prepare-shared',mime:'image/png',payload:toBase64(files[1])},pagePrincipal));
  assert.equal(prepared.preparedAsset,folders[1].oldHash);
  await run(b.spaceId,{method:'space.update',patch:{avatar:image(files[2])},operationId:'avatar'});
  await run(b.spaceId,{method:'space.update',patch:{avatar:null},operationId:'clear-avatar'});
  for (const [i,folder] of folders.entries()) {
    const trashed=await run(b.spaceId,{method:'folder.trash',folderId:folder.folderId,expectedRevision:folder.revision,operationId:'trash-'+i});
    await run(b.spaceId,{method:'folder.delete',folderId:folder.folderId,expectedRevision:trashed.revision,confirmationName:folder.name,operationId:'purge-'+i});
    assert.equal(existsSync(join(directory,'media','objects',folder.oldHash)),i!==0);
  }
  assert.equal(profile.space(b.spaceId).assetMeta(prepared.preparedAsset).bytes,files[1].length);
  assert.equal((await run(b.spaceId,{method:'space.update',patch:{avatar:image(files[2])},operationId:'avatar'})).avatar.hash,folders[2].oldHash);
});

test('folder cover: link, Unsplash and upload go through folder.update; replay, conflicts, reads, duplicate, reopen and purge share one Core', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-cover-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory); t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Covers'), { spaceId } = space, principal = { scopes: ['read', 'write'], peerId: 'writer' };
  const reports = [];
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine, undefined, { onCoverSelected: async cover => { reports.push(cover.photoId); } });
  const run = input => core.execute({ apiVersion: 1, spaceId, ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  assert.equal(folder.cover, undefined, 'a new folder has no cover');
  const same = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)));
  const flush = () => new Promise(resolve => setTimeout(resolve, 20));

  // A link is kept exactly as given. Replaying the same operation returns the same result.
  const link = { provider: 'link', src: 'https://example.com/fruit.png' };
  const linked = ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 1, patch: { cover: link }, operationId: 'link' }));
  same(linked.cover, link);
  assert.equal(linked.revision, 2);
  same(ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 1, patch: { cover: link }, operationId: 'link' })), linked);
  code(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 1, patch: { cover: null }, operationId: 'stale' }), 'CONFLICT');
  code(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 2, patch: { cover: { provider: 'link', src: 'ftp://example.com/x.png' } }, operationId: 'bad-link' }), 'INVALID_REQUEST');
  code(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 2, patch: { cover: { provider: 'upload', name: 'x.txt', mime: 'text/plain', payload: '' } }, operationId: 'bad-mime' }), 'INVALID_REQUEST');

  // An Unsplash selection reports once, and not again on replay.
  const photo = { provider: 'unsplash', photoId: 'fruit-photo', src: 'https://images.unsplash.com/photo-1', photographer: 'Ana',
    profile: 'https://unsplash.com/@ana', downloadLocation: 'https://api.unsplash.com/photos/fruit-photo/download?ixid=abc' };
  const splashed = ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 2, patch: { cover: photo }, operationId: 'photo' }));
  same(splashed.cover, photo);
  ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 2, patch: { cover: photo }, operationId: 'photo' }));
  await flush();
  same(reports, ['fruit-photo'], 'reported once per accepted selection, never on replay');

  // An upload is stored once by hash like a folder icon, and read back through the scoped read.
  const png = screenshotPng(12, 7);
  const uploaded = ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 3, operationId: 'upload',
    patch: { cover: { provider: 'upload', name: 'fruit.png', mime: 'image/png', payload: toBase64(png) } } }));
  assert.equal(uploaded.cover.provider, 'asset');
  assert.equal(uploaded.cover.mime, 'image/png');
  assert.equal(uploaded.cover.bytes, png.length);
  assert.equal(reports.length, 1, 'an upload is never reported to Unsplash');
  // A receipt from a superseded cover is still a replay, not a fresh selection.
  same(ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 2, patch: { cover: photo }, operationId: 'photo' })), splashed);
  await flush();
  same(reports, ['fruit-photo'], 'replay after replacement does not report again');
  const { hash } = uploaded.cover;
  const meta = ok(await run({ method: 'folder.cover.read', folderId: folder.folderId, hash, payload: false }));
  assert.equal(meta.mime, 'image/png'); assert.equal('payload' in meta, false);
  same([...fromBase64(ok(await run({ method: 'folder.cover.read', folderId: folder.folderId, hash })).payload)], [...png]);
  code(await run({ method: 'folder.cover.read', folderId: folder.folderId, hash: 'f'.repeat(64) }), 'FOLDER_COVER_NOT_FOUND');
  code(await run({ method: 'folder.icon.read', folderId: folder.folderId, hash }), 'FOLDER_ICON_NOT_FOUND');

  // Other edits leave the cover alone; a listing carries it.
  const described = ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 4, patch: { description: 'Sweet', favorite: true }, operationId: 'details' }));
  same(described.cover, uploaded.cover);
  same(ok(await run({ method: 'folder.list', area: 'notes' })).folders[0].cover, uploaded.cover);

  // Duplicate copies the cover; the copy can read it too.
  const duplicated = ok(await run({ method: 'folder.duplicate', folderId: folder.folderId, expectedRevision: 5, operationId: 'duplicate' }));
  const copyId = duplicated.folders.find(item => item.sourceId === folder.folderId).resourceId;
  const copy = ok(await run({ method: 'folder.list', area: 'notes' })).folders.find(item => item.folderId === copyId);
  same(copy.cover, uploaded.cover);
  assert.equal(ok(await run({ method: 'folder.cover.read', folderId: copyId, hash, payload: false })).mime, 'image/png');

  // Reopen validates the stored cover and the durable receipt remains a replay.
  profile.close(); profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine, undefined, { onCoverSelected: async cover => { reports.push(cover.photoId); } });
  same(ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 2, patch: { cover: photo }, operationId: 'photo' })), splashed);
  await flush();
  same(reports, ['fruit-photo'], 'replay after reopening does not report again');
  same(ok(await run({ method: 'folder.list', area: 'notes' })).folders.find(item => item.folderId === folder.folderId).cover, uploaded.cover);

  // Clearing removes it; a trashed folder refuses edits.
  const cleared = ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 5, patch: { cover: null }, operationId: 'clear' }));
  assert.equal(cleared.cover, undefined);
  code(await run({ method: 'folder.cover.read', folderId: folder.folderId, hash }), 'FOLDER_COVER_NOT_FOUND');
  const trashed = ok(await run({ method: 'folder.trash', folderId: folder.folderId, expectedRevision: cleared.revision, operationId: 'trash' }));
  code(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: trashed.revision, patch: { cover: link }, operationId: 'trashed-edit' }), 'FOLDER_INACTIVE');

  // Purge keeps the image while the copy still uses it, and removes it with the last user.
  const file = join(directory, 'media', 'objects', hash);
  const purge = async (id, revision, name, operationId) => ok(await run({ method: 'folder.delete', folderId: id, expectedRevision: revision, confirmationName: name, operationId }));
  await purge(folder.folderId, trashed.revision, 'Fruit', 'purge-source');
  assert.equal(existsSync(file), true, 'the duplicate still uses the image');
  const copyTrashed = ok(await run({ method: 'folder.trash', folderId: copyId, expectedRevision: copy.revision, operationId: 'trash-copy' }));
  await purge(copyId, copyTrashed.revision, copy.name, 'purge-copy');
  assert.equal(existsSync(file), false, 'the last reference is gone, so the image file is removed');
});

test('a folder cover moves with its folder across Spaces and survives the destination reopening', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-cover-move-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory); t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const a = profile.createSpace('A'), b = profile.createSpace('B'), principal = { scopes: ['read', 'write'], peerId: 'writer' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = (spaceId, input) => core.execute({ apiVersion: 1, spaceId, ...input }, principal);
  const png = screenshotPng(13, 9);
  const folder = ok(await run(a.spaceId, { method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Travel', operationId: 'create' }));
  const covered = ok(await run(a.spaceId, { method: 'folder.update', folderId: folder.folderId, expectedRevision: 1, operationId: 'cover',
    patch: { cover: { provider: 'upload', name: 'travel.png', mime: 'image/png', payload: toBase64(png) } } }));
  const moved = ok(await run(a.spaceId, { method: 'folder.move', folderId: folder.folderId, expectedRevision: covered.revision,
    destinationSpaceId: b.spaceId, parentFolderId: null, operationId: 'move' }));
  assert.equal(JSON.stringify(moved.cover), JSON.stringify(covered.cover));
  assert.equal(ok(await run(b.spaceId, { method: 'folder.cover.read', folderId: folder.folderId, hash: covered.cover.hash, payload: false })).mime, 'image/png');
  code(await run(a.spaceId, { method: 'folder.cover.read', folderId: folder.folderId, hash: covered.cover.hash }), 'FOLDER_COVER_NOT_FOUND');
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  assert.deepEqual([...fromBase64(ok(await run(b.spaceId, { method: 'folder.cover.read', folderId: folder.folderId, hash: covered.cover.hash })).payload)], [...png]);
});

test('the Core client checks folder cover replies for links, uploads, clearing and scoped reads', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-cover-client-')), directory = join(fixture, 'profile');
  const profile = SqliteProfile.create(directory); t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Client'), principal = { scopes: ['read', 'write'], peerId: 'client' };
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine), client = new CoreClient(command => core.execute(command, principal));
  const run = input => client.execute({ apiVersion: 1, spaceId, ...input });
  const folder = ok(await run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Client', operationId: 'create' }));
  const png = screenshotPng(11, 8);
  const linked = ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 1, operationId: 'link', patch: { cover: { provider: 'link', src: 'https://example.com/c.png' } } }));
  const uploaded = ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: linked.revision, operationId: 'upload',
    patch: { cover: { provider: 'upload', name: 'c.png', mime: 'image/png', payload: toBase64(png) } } }));
  assert.equal(uploaded.cover.provider, 'asset');
  const file = ok(await run({ method: 'folder.cover.read', folderId: folder.folderId, hash: uploaded.cover.hash }));
  assert.deepEqual([...fromBase64(file.payload)], [...png]);
  const cleared = ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: uploaded.revision, operationId: 'clear', patch: { cover: null } }));
  assert.equal(cleared.cover, undefined);
  // A reply that disagrees with the request is reported as an unknown outcome, never as a saved cover.
  const lying = new CoreClient(async command => {
    const reply = await core.execute(command, principal);
    return command.method === 'folder.update' && reply.ok ? { ok: true, value: { ...reply.value, cover: { provider: 'link', src: 'https://example.com/other.png' } } } : reply;
  });
  code(await lying.execute({ apiVersion: 1, spaceId, method: 'folder.update', folderId: folder.folderId, expectedRevision: cleared.revision, operationId: 'lie',
    patch: { cover: { provider: 'link', src: 'https://example.com/real.png' } } }), 'OUTCOME_UNKNOWN');
});

test('marked schema 3 import gives existing note heads their default metadata without changing receipts or history', async t => {
  const v = SqliteStore.createDisposable();
  t.after(() => { try { v.close(); } catch {} rmSync(v.directory, { recursive: true, force: true }); });
  const { directory, spaceId } = v;
  const originalPrincipal = { spaceId, scopes: ['read', 'write'] };
  const principal = { ...originalPrincipal, peerId: 'schema3-fixture' };
  const service = new SpaceService(v, qualifiedEngine, { newGrant: () => 'schema3-grant' });
  const common = { apiVersion: 1, spaceId, pageId: 'p' };
  const operations = [];
  const run = async (command, actor = principal) => {
    const receipt = ok(await service.execute(command, actor));
    operations.push({ command, actor, receipt });
    return receipt;
  };
  const { head } = await run(create(spaceId), originalPrincipal);
  const png = screenshotPng(8, 7);
  const prepared = await run({ ...common, method: 'media.prepare', operationId: 'v3-prepare',
    mime: 'image/png', payload: toBase64(png) });
  const content = body();
  content.value.content.push({ type: 'image_block', attrs: { blockId: 'image', attachmentId: 'v3-image',
    hash: prepared.preparedAsset, name: 'v3.png', parentId: null, indent: 0 } });
  const saved = await run(update(spaceId, head, { operationId: 'v3-place', patch: { content } }));
  const spare = await run({ ...common, method: 'media.prepare', operationId: 'v3-spare',
    mime: 'image/png', payload: toBase64(screenshotPng(9, 6)) });
  const opened = ok(await service.execute({ ...common, method: 'editor.open', contextId: 'v3-context' }, principal));
  const draft = decode({ pageId: 'p', kind: 'notes', bytes: fromBase64(opened.payload), hash: opened.head });
  const vector = Y.encodeStateVector(draft);
  draft.getMap('page').get('content').toArray()[1].toArray()[0].insert(0, 'Protected v3 draft ');
  const delta = toBase64(Y.encodeStateAsUpdate(draft, vector));
  draft.destroy();
  const pending = { ...common, method: 'editor.apply', contextId: 'v3-context', grant: opened.grant,
    baseHead: opened.head, generation: 1, operationId: 'v3-pending', update: delta };
  const protectedReceipt = await run({ ...pending, method: 'editor.protect', operationId: 'v3-protect', pending });
  v.close();
  // Synthetic importer regression. The separate original-writer qualification
  // uses Git revision fad22677c; do not call this a historical database fixture.
  const file = join(directory, 'space.sqlite'), previous = join(directory, 'v3.sqlite');
  const db = new DatabaseSync(file);
  db.prepare('ATTACH DATABASE ? AS legacy').run(previous);
  db.exec(`CREATE TABLE legacy.identity AS SELECT 'CLUTTER-I1-DISPOSABLE-25' AS format, profile_id AS space_id FROM identity;
    CREATE TABLE legacy.roots AS SELECT page_id,kind,root_hash,payload FROM roots;
    CREATE TABLE legacy.commits AS SELECT sequence,operation_id,fingerprint,receipt,actor_id FROM commits;
    CREATE TABLE legacy.revisions AS SELECT sequence,page_id,root_hash FROM revisions;
    CREATE TABLE legacy.asset_objects AS SELECT * FROM asset_objects;
    CREATE TABLE legacy.asset_refs AS SELECT page_id,root_hash,attachment_id,hash,name,role FROM asset_refs;
    CREATE TABLE legacy.heads AS SELECT page_id,sequence FROM heads;
    CREATE TABLE legacy.protections AS SELECT sequence,page_id,context_id,actor_id,generation,base_head,root_hash,pending FROM protections;
    PRAGMA legacy.user_version=3; DETACH DATABASE legacy;`);
  db.close();
  renameSync(previous, file);
  const snapshots = {};
  const before = new DatabaseSync(file);
  for (const table of ['commits', 'revisions', 'asset_objects', 'asset_refs', 'heads', 'protections'])
    snapshots[table] = before.prepare('SELECT * FROM ' + table).all().map(row => ({ ...row }));
  snapshots.roots = before.prepare('SELECT page_id,kind,root_hash,hex(payload) AS payload FROM roots').all().map(row => ({ ...row }));
  before.close();
  for (let reopen = 0; reopen < 2; reopen++) {
    const imported = SqliteStore.reopenDisposable(directory);
    try {
      const core = new SpaceService(imported, qualifiedEngine, { newGrant: () => 'reopened-grant' });
      for (const { command, actor, receipt } of operations)
        assert.deepEqual(ok(await core.execute(command, actor)), receipt, command.operationId);
      assert.equal(ok(await core.execute({ ...common, method: 'page.read' }, principal)).head, saved.head);
      const media = ok(await core.execute({ ...common, method: 'media.read', attachmentId: 'v3-image' }, principal));
      assert.deepEqual(Buffer.from(fromBase64(media.payload)), png);
      assert.equal(imported.assetMeta(spare.preparedAsset).mime, 'image/png', 'unused prepared asset remains reachable');
      const recovery = imported.recovery('p', 'v3-context', principal.peerId);
      assert.equal(recovery.root.head, protectedReceipt.head);
      assert.deepEqual(recovery.pending, pending);
      assert.match(JSON.stringify(qualifiedEngine.project(recovery.root)), /Protected v3 draft/);
    } finally { imported.close(); }
    const current = new DatabaseSync(file);
    try {
      assert.deepEqual({ ...current.prepare('SELECT page_id,created_at,updated_at,role,metadata_revision FROM page_metadata').get() },
        { page_id: 'p', created_at: null, updated_at: null, role: 'note', metadata_revision: 1 });
      for (const [table, rows] of Object.entries(snapshots)) {
        const columns = Object.keys(rows[0]).map(key => key === 'payload' ? 'hex(payload) AS payload' : key).join(',');
        assert.deepEqual(current.prepare('SELECT ' + columns + ' FROM ' + table).all().map(row => ({ ...row })), rows, table);
      }
      assert.equal(current.prepare('PRAGMA user_version').get().user_version, 28);
      assert.equal(current.prepare('PRAGMA foreign_key_check').all().length, 0);
    } finally { current.close(); }
  }
});

for (const fixtureKind of ['disposable', 'profile']) {
  test(`an already-current ${fixtureKind} with missing note metadata refuses reopen without inventing state`, async t => {
    let store, profile;
    const parent = fixtureKind === 'profile'
      ? mkdtempSync(join(realpathSync(tmpdir()), 'clutter-missing-metadata-')) : undefined;
    if (parent) {
      profile = SqliteProfile.create(join(parent, 'profile'));
      store = profile.space(profile.createSpace('Integrity').spaceId);
    } else store = SqliteStore.createDisposable();
    const { directory, spaceId } = store;
    const close = () => { try { profile ? profile.close() : store.close(); } catch {} };
    t.after(() => { close(); rmSync(parent ?? directory, { recursive: true, force: true }); });
    const principal = { spaceId, scopes: ['read', 'write'] };
    const service = new SpaceService(store, qualifiedEngine);
    // A current profile can have a template role which cannot be inferred
    // from its title/body after metadata loss. Do not recreate it as a note.
    ok(await service.execute(create(spaceId, fixtureKind === 'profile' ? { role: 'template' } : {}), principal));
    ok(await service.execute(create(spaceId, {
      pageId: 'retained', operationId: 'retained', content: body('Retained body'),
    }), principal));
    close();
    const file = join(directory, fixtureKind === 'profile' ? 'clutter.sqlite' : 'space.sqlite');
    const damaged = new DatabaseSync(file);
    damaged.prepare('DELETE FROM page_metadata WHERE space_id=? AND page_id=?').run(spaceId, 'p');
    assert.equal(damaged.prepare('PRAGMA user_version').get().user_version, 28);
    assert.equal(damaged.prepare('PRAGMA foreign_key_check').all().length, 0, 'the missing reverse relationship passes SQLite FKs');
    const snapshot = db => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()
      .map(({ name }) => [name, db.prepare('SELECT * FROM ' + name).all()]));
    const before = snapshot(damaged);
    damaged.close();
    assert.throws(() => {
      const reopened = fixtureKind === 'profile' ? SqliteProfile.reopen(directory) : SqliteStore.reopenDisposable(directory);
      reopened.close();
    }, /BROKEN_STORE/);
    const refused = new DatabaseSync(file);
    try {
      assert.deepEqual(snapshot(refused), before, 'rows, roots, receipts and existing metadata remain untouched');
      assert.equal(refused.prepare('SELECT COUNT(*) AS n FROM page_metadata').get().n, 1);
    } finally { refused.close(); }
  });
}

test('schema 24 upgrade adds folder cover columns to an existing schema 23 store', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-cover-upgrade-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Upgrade'), principal = { scopes: ['read', 'write'], peerId: 'upgrade' };
  profile.close();
  // A schema 23 store has no cover columns. The table is empty, so rebuilding it in the old shape is safe here.
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  const parts = legacy.prepare("SELECT type,sql FROM sqlite_master WHERE tbl_name='folders' AND sql IS NOT NULL").all();
  const freshForeignKeys = legacy.prepare('PRAGMA foreign_key_list(folders)').all();
  const table = String(parts.find(part => part.type === 'table').sql)
    .replace('    cover TEXT,\n', '').replace('    cover_hash TEXT,\n', '')
    .replace(',\n    FOREIGN KEY (space_id,cover_hash) REFERENCES space_assets(space_id,hash)', '');
  assert.equal(table.includes('cover'), false);
  legacy.exec('PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON; DROP TABLE folders;');
  legacy.exec(table);
  for (const part of parts.filter(part => part.type !== 'table')) legacy.exec(String(part.sql));
  legacy.exec('PRAGMA user_version=23;');
  legacy.close();
  const check = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(check.prepare('PRAGMA table_info(folders)').all().some(row => row.name === 'cover'), false, 'the fixture really is the old shape');
  check.close();
  profile = SqliteProfile.reopen(directory);
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'After upgrade', operationId: 'create' }));
  const link = { provider: 'link', src: 'https://example.com/upgrade.png' };
  assert.equal(JSON.stringify(ok(await run({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 1, patch: { cover: link }, operationId: 'cover' })).cover), JSON.stringify(link));
  profile.close();
  const after = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(after.prepare('PRAGMA user_version').get().user_version, 28);
  assert.deepEqual(['cover', 'cover_hash'].filter(name => after.prepare('PRAGMA table_info(folders)').all().some(row => row.name === name)), ['cover', 'cover_hash']);
  assert.deepEqual(after.prepare('PRAGMA foreign_key_list(folders)').all(), freshForeignKeys,
    'a schema 23 upgrade must enforce the same Space-scoped cover foreign key as fresh creation');
  after.close();
  profile = SqliteProfile.reopen(directory);
});

test('a current-version profile with the old folder-cover constraint retains rows, media, history and receipts', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-cover-constraint-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Upgrade'), principal = { scopes: ['read', 'write'], peerId: 'upgrade' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  let service = new SpaceService(profile.space(spaceId), qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, ...input }, principal);
  const parent = ok(await run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Parent', operationId: 'parent' }));
  const child = ok(await run({ method: 'folder.create', area: 'notes', parentFolderId: parent.folderId, name: 'Child', operationId: 'child' }));
  const png = screenshotPng(12, 7);
  const upload = { method: 'folder.update', folderId: parent.folderId, expectedRevision: 1, operationId: 'cover',
    patch: { cover: { provider: 'upload', name: 'cover.png', mime: 'image/png', payload: toBase64(png) }, favorite: true } };
  const covered = ok(await run(upload));
  const command = create(spaceId, { parentFolderId: child.folderId });
  const note = ok(await service.execute(command, { ...principal, spaceId }));
  ok(await run({ method: 'resource.opened', resourceType: 'folder', resourceId: parent.folderId, operationId: 'opened' }));
  ok(await run({ method: 'collection.view.update', area: 'notes', parentFolderId: parent.folderId, expectedRevision: 0,
    operationId: 'view', layout: 'gallery' }));
  profile.close();
  const raw = new DatabaseSync(join(directory, 'clutter.sqlite'));
  const schema = () => raw.prepare("SELECT type,name,sql FROM sqlite_master WHERE tbl_name='folders' AND sql IS NOT NULL ORDER BY name").all();
  const expected = schema(), table = String(expected.find(part => part.type === 'table').sql);
  const old = table.replace(',\n    FOREIGN KEY (space_id,cover_hash) REFERENCES space_assets(space_id,hash)', '');
  assert.notEqual(old, table);
  const tables = ['folders', 'page_metadata', 'resource_activity', 'collection_views', 'folder_operations', 'folder_creations', 'heads', 'commits', 'revisions', 'space_assets'];
  const rows = Object.fromEntries(tables.map(name => [name, raw.prepare(`SELECT * FROM ${name} ORDER BY 1,2`).all()]));
  const keys = raw.prepare('PRAGMA foreign_key_list(folders)').all();
  raw.exec(`PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON;
    DROP TRIGGER folder_activity_delete; ALTER TABLE folders RENAME TO previous_folders; DROP INDEX folders_by_parent;
    ${old}; INSERT INTO folders SELECT * FROM previous_folders; DROP TABLE previous_folders;`);
  for (const part of expected.filter(part => part.type !== 'table')) raw.exec(String(part.sql));
  assert.equal(raw.prepare('PRAGMA user_version').get().user_version, 28);
  const oldKeys = raw.prepare('PRAGMA foreign_key_list(folders)').all();
  assert.notDeepEqual(oldKeys, keys);
  // A malformed historical reference must refuse and roll back the rebuild,
  // not silently clear the cover or leave a half-migrated schema.
  raw.prepare('UPDATE folders SET cover_hash=? WHERE folder_id=?').run('f'.repeat(64), parent.folderId);
  raw.close();
  assert.throws(() => SqliteProfile.reopen(directory), /BROKEN_STORE/);
  const rollback = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.deepEqual(rollback.prepare('PRAGMA foreign_key_list(folders)').all(), oldKeys);
  assert.equal(rollback.prepare('SELECT cover_hash FROM folders WHERE folder_id=?').get(parent.folderId).cover_hash, 'f'.repeat(64));
  rollback.prepare('UPDATE folders SET cover_hash=? WHERE folder_id=?').run(covered.cover.hash, parent.folderId);
  rollback.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  service = new SpaceService(profile.space(spaceId), qualifiedEngine);
  assert.deepEqual(ok(await run(upload)), covered, 'the old upload receipt is still the exact replay');
  assert.deepEqual(ok(await service.execute(command, { ...principal, spaceId })), note, 'the saved page receipt is still exact');
  assert.deepEqual([...fromBase64(ok(await run({ method: 'folder.cover.read', folderId: parent.folderId, hash: covered.cover.hash })).payload)], [...png]);
  assert.equal(profile.listPageMetadata(spaceId)[0].parentFolderId, child.folderId);
  profile.close();
  const after = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.deepEqual(after.prepare('PRAGMA foreign_key_list(folders)').all(), keys);
  assert.deepEqual(after.prepare("SELECT type,name,sql FROM sqlite_master WHERE tbl_name='folders' AND sql IS NOT NULL ORDER BY name").all(), expected);
  for (const name of tables) assert.deepEqual(after.prepare(`SELECT * FROM ${name} ORDER BY 1,2`).all(), rows[name], name);
  assert.throws(() => after.prepare('UPDATE folders SET cover_hash=? WHERE folder_id=?').run('f'.repeat(64), parent.folderId), /FOREIGN KEY/);
  assert.equal(after.prepare('PRAGMA foreign_key_check').all().length, 0);
  after.close();
  profile = SqliteProfile.reopen(directory);
});

test('folder Trash uses the same actual Core in human CLI and named MCP adapters over the test transport', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-trash-peer-')), directory = join(fixture, 'profile');
  const profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Adapter'), principal = { scopes: ['read', 'write'], peerId: 'adapter' };
  const core = new ProfileSpaces(profile), client = new CoreClient(command => core.execute(command, principal));
  const folder = ok(await client.execute({apiVersion:1,spaceId:space.spaceId,method:'folder.create',area:'notes',parentFolderId:null,name:'Folder',operationId:'create'}));
  const {runHumanCli}=await import('../src/cli.mjs');
  async function human(args, success=true) {
    let text='',error='';
    const result=await runHumanCli(args,{connect:async()=>client,input:{isTTY:false},output:{write:value=>{text+=value}},errorOutput:{write:value=>{error+=value}}});
    assert.equal(result.ok,success,error+text);
    return text;
  }
  const trash=JSON.parse(await human(['folders','trash',folder.folderId,'--space',space.spaceId,'--revision','1','--operation-id','trash','--json']));
  assert.equal(trash.status,'trashed');assert.ok(trash.trashedAt);
  assert.match(await human(['folders','list','--space',space.spaceId,'--status','trashed']),/TRASHED AT/);
  assert.doesNotMatch(await human(['folders','--help']),/archive/i);
  const entry=join(here,'fixtures/stdio-entry.mjs');
  const messages=[
    {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',clientInfo:{name:'test',version:'1'},capabilities:{}}},
    {jsonrpc:'2.0',method:'notifications/initialized'},
    {jsonrpc:'2.0',id:2,method:'tools/list'},
    {jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'clutter_folder_trash',arguments:{spaceId:space.spaceId,folderId:folder.folderId,expectedRevision:1,operationId:'trash'}}}
  ];
  const result=await processRun([entry,'mcp'],messages.map(JSON.stringify).join('\n')+'\n',core,principal);
  assert.equal(result.exit,0,result.err);
  const rows=result.out.trim().split('\n').map(JSON.parse);
  const listed=rows.find(row=>row.id===2).result.tools;
  assert.equal(listed.length,36);
  assert.equal(listed.some(tool=>/archive/i.test(tool.name)),false);
  assert.deepEqual(ok(JSON.parse(rows.find(row=>row.id===3).result.content[0].text)),trash);
  const restored=JSON.parse(await human(['folders','restore',folder.folderId,'--space',space.spaceId,'--revision',String(trash.revision),'--json']));
  assert.equal(restored.status,'active');
  assert.equal(restored.trashedAt,undefined);
});

test('Note page CLI and named MCP share actual Core, receipts, dates, historical reads and editor-facing changes', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-page-peer-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Peer Notes'), other = profile.createSpace('Other Notes');
  let now = '2026-12-19T01:00:00.000Z', profiles, services;
  function attach() {
    profiles = new ProfileSpaces(profile, () => now);
    services = new Map([space, other].map(({ spaceId }) => [spaceId,
      new SpaceService(profile.space(spaceId), qualifiedEngine, { now: () => now, newGrant: () => 'page-peer-grant' })]));
  }
  attach();
  const principal = { scopes: ['read', 'write'], peerId: 'automation' }, readOnly = { ...principal, scopes: ['read'] };
  const route = { execute(command, actor) {
    if (isProfileCommand(command)) return profiles.execute(command, actor);
    return services.get(command.spaceId).execute(command, { ...actor, spaceId: command.spaceId });
  } };
  const admitted = [];
  const client = new CoreClient(command => { admitted.push(command); return route.execute(command, principal); });
  const reader = new CoreClient(command => route.execute(command, readOnly));
  const ui = new CoreClient(command => route.execute(command, { ...principal, peerId: 'ui' }));
  const { runHumanCli } = await import('../src/cli.mjs');
  async function human(args, { success = true, peer = client, json = true } = {}) {
    let out = '', err = '';
    const result = await runHumanCli([...args, ...(json ? ['--json'] : [])], {
      connect: async () => peer, input: { isTTY: false }, output: { write: value => { out += value; } },
      errorOutput: { write: value => { err += value; } },
    });
    assert.equal(result.ok, success, err + out);
    return json ? JSON.parse(out) : success ? out : err;
  }
  const entry = join(here, 'fixtures/stdio-entry.mjs');
  async function mcp(name, args, actor = principal) {
    const frames = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'page-peer', version: '1' }, capabilities: {} } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } },
    ];
    const result = await processRun([entry, 'mcp'], frames.map(JSON.stringify).join('\n') + '\n', route, actor);
    assert.equal(result.exit, 0, result.err);
    const rows = result.out.trim().split('\n').map(JSON.parse);
    const tools = rows.find(row => row.id === 2).result.tools;
    assert.equal(tools.length, 36);
    for (const method of ['page.create', 'page.list', 'page.read', 'page.update', 'page.metadata.list', 'page.metadata.update', 'page.icon.read']) {
      const tool = tools.find(tool => tool.name === 'clutter_' + method.replaceAll('.', '_')), schema = catalogue[method].json;
      assert.deepEqual(tool.inputSchema.properties, Object.fromEntries(Object.entries(schema.properties).filter(([key]) => key !== 'method' && key !== 'apiVersion')));
      assert.deepEqual(tool.inputSchema.required, schema.required.filter(key => key !== 'method' && key !== 'apiVersion'));
      assert.equal(tool.annotations.readOnlyHint, method === 'page.list' || method === 'page.read' || method === 'page.metadata.list' || method === 'page.icon.read');
      assert.equal(tool.annotations.destructiveHint, method === 'page.update');
    }
    assert.equal(tools.find(tool => tool.name === 'clutter_page_delete').annotations.destructiveHint, true);
    assert.match(tools.find(tool => tool.name === 'clutter_collection_view_update').description, /sort, manualOrder, properties, propertiesPatch or layout/);
    assert.deepEqual(tools.find(tool => tool.name === 'clutter_collection_view_update').inputSchema.properties.propertiesPatch, catalogue['collection.view.update'].json.properties.propertiesPatch);
    assert.match(tools.find(tool => tool.name === 'clutter_folder_delete').description, /Permanently deletes contained notes/);
    const response = rows.find(row => row.id === 3).result, parsed = JSON.parse(response.content[0].text);
    assert.equal(response.isError, !parsed.ok);
    return parsed;
  }
  const args = ['--space', space.spaceId], properties = { priority: { type: 'text', value: 'high' } };
  const createArgs = ['pages', 'create', 'Planning', '--body', 'First\r\n\nSecond', '--properties', JSON.stringify(properties), '--operation-id', 'loss-safe-create', ...args];
  const created = await human(createArgs);
  assert.match(created.pageId, /^page-[a-f0-9]{64}$/);
  assert.deepEqual(await human(createArgs), created);
  const snap = JSON.parse(JSON.stringify(ok(await ui.execute({ apiVersion: 1, spaceId: space.spaceId, method: 'page.read', pageId: created.pageId }))));
  assert.equal(snap.title, 'Planning');
  assert.deepEqual(snap.properties, properties);
  assert.deepEqual(snap.content.value.content.slice(1).map(p => p.content?.[0]?.text ?? ''), ['First', '', 'Second']);
  // Replay the original admitted request, not the canonicalized read projection.
  const { apiVersion: _api, method: _method, ...createRequest } = admitted.find(c => c.method === 'page.create');
  assert.deepEqual(ok(await mcp('clutter_page_create', createRequest)), created);
  assert.equal((await mcp('clutter_page_create', { ...createRequest, properties: {} })).error.code, 'OPERATION_ID_REUSED');

  const lost = new CoreClient(async command => {
    const reply = await route.execute(command, principal);
    if (command.method === 'page.create') { assert.equal(reply.ok, true); throw Error('lost response'); }
    return reply;
  });
  const uncertain = await human(['pages', 'create', ...args], { success: false, peer: lost });
  assert.equal(uncertain.error.code, 'OUTCOME_UNKNOWN');
  assert.ok(uncertain.error.operationId);
  const blank = await human(['pages', 'create', '--operation-id', uncertain.error.operationId, ...args]);
  assert.equal((await human(['pages', 'read', blank.pageId, ...args])).title, '');
  const contentFile = join(fixture, 'content.json');
  writeFileSync(contentFile, JSON.stringify(pageContent('Structured', 'From file')));
  const fileArgs = ['pages', 'create', '--content-file', contentFile, '--page-id', 'file-page', '--operation-id', 'file-create', ...args];
  const fromFile = await human(fileArgs);
  assert.equal(fromFile.pageId, 'file-page');
  assert.deepEqual(await human(fileArgs), fromFile);
  assert.equal((await human(['pages', 'read', fromFile.pageId, ...args])).title, 'Structured');
  assert.equal((await human(['pages', 'create', 'Conflict', '--content-file', contentFile, ...args], { success: false })).error.code, 'INVALID_ARGUMENT');
  const namedContent = structuredClone(createRequest.content);
  namedContent.value.content[1].content[0].marks = [{ type: 'link', attrs: { href: 'https://example.com' } }];
  namedContent.value.content[1].content.push({ type: 'note_reference', attrs: { pageId: created.pageId, label: 'Planning' } });
  const named = ok(await mcp('clutter_page_create', { ...createRequest, content: namedContent, pageId: 'named-page', operationId: 'named-create' }));
  assert.equal((await human(['pages', 'read', named.pageId, ...args])).title, 'Planning', 'Duplicate note titles are valid');
  const humanList = await human(['pages', 'list', ...args], { json: false });
  assert.match(humanList, /HEAD\tSEQUENCE\tTITLE/);
  assert.ok(humanList.includes(created.head));
  assert.match(humanList, /New note/);
  const listed = await human(['pages', 'list', '--limit', '1', ...args]);
  assert.deepEqual(ok(await mcp('clutter_page_list', { spaceId: space.spaceId, limit: 1 })), listed);
  assert.equal((await human(['pages', 'list', '--after', listed.next, ...args])).pages.length, 3);
  const originalDates = await human(['resources', 'list', ...args]), datesFor = (dates, id = created.pageId) => dates.resources.find(r => r.resourceId === id);
  assert.equal(datesFor(originalDates).createdAt, now);
  assert.equal(datesFor(originalDates).lastEditedAt, now);
  assert.equal(datesFor(originalDates).lastOpenedAt, null);
  assert.deepEqual(ok(await mcp('clutter_page_read', { spaceId: space.spaceId, pageId: created.pageId })), snap);
  assert.deepEqual(await human(['resources', 'list', ...args]), originalDates);

  now = '2026-12-19T02:00:00.000Z';
  const changedContent = structuredClone(snap.content);
  changedContent.value.content[0].content = [{ type: 'text', text: 'Reviewed' }];
  const patch = { content: changedContent };
  const editRequest = { spaceId: space.spaceId, pageId: created.pageId, expectedHead: created.head, operationId: 'mcp-edit', patch };
  const edited = ok(await mcp('clutter_page_update', editRequest));
  assert.notEqual(edited.head, created.head);
  const patchFile = join(fixture, 'patch.json'); writeFileSync(patchFile, JSON.stringify(patch));
  const editArgs = ['pages', 'edit', created.pageId, '--head', created.head, '--patch-file', patchFile, '--operation-id', 'mcp-edit', ...args];
  assert.deepEqual(await human(editArgs), edited);
  const reviewed = await human(['pages', 'read', created.pageId, ...args]);
  assert.equal(reviewed.title, 'Reviewed');
  assert.deepEqual(reviewed.properties, properties);
  assert.deepEqual(reviewed.content.value.content.slice(1), snap.content.value.content.slice(1));
  assert.deepEqual(await human(['pages', 'read', created.pageId, '--at-sequence', String(created.sequence), ...args]), snap);
  const stale = await human(['pages', 'edit', created.pageId, '--head', created.head, '--patch', JSON.stringify(patch), '--operation-id', 'stale', ...args], { success: false });
  assert.equal(stale.error.code, 'CONFLICT');
  assert.match(stale.error.message, /current head/);
  // A fresh CLI write, then read it through the UI-facing Core client.
  const cliPatch = { properties: { priority: { type: 'text', value: 'done' } } };
  const updated = await human(['pages', 'edit', created.pageId, '--head', edited.head, '--patch', JSON.stringify(cliPatch), '--operation-id', 'cli-edit', ...args]);
  const current = await human(['pages', 'read', created.pageId, ...args]);
  assert.equal(current.head, updated.head);
  assert.deepEqual(current.content, reviewed.content);
  assert.deepEqual(current.properties, cliPatch.properties);
  assert.equal(ok(await ui.execute({ apiVersion: 1, method: 'page.read', spaceId: space.spaceId, pageId: created.pageId })).head, updated.head);
  const denied = await human(['pages', 'create', 'Denied', '--operation-id', 'read-only-create', ...args], { success: false, peer: reader });
  assert.equal(denied.error.code, 'FORBIDDEN');
  assert.equal((await human(['pages', 'edit', created.pageId, '--head', updated.head, '--patch', JSON.stringify(cliPatch), ...args], { success: false, peer: reader })).error.code, 'FORBIDDEN');
  assert.equal((await mcp('clutter_page_update', { ...editRequest, expectedHead: updated.head, operationId: 'denied' }, readOnly)).error.code, 'FORBIDDEN');
  assert.equal((await mcp('clutter_page_create', { ...createRequest, pageId: 'denied', operationId: 'denied-create' }, readOnly)).error.code, 'FORBIDDEN');
  assert.equal((await mcp('clutter_page_read', { spaceId: other.spaceId, pageId: created.pageId })).error.code, 'NOT_FOUND');
  for (const flags of [[], ['--patch', 'not-json'], ['--patch', '{}', '--patch-file', patchFile]]) {
    assert.equal((await human(['pages', 'edit', created.pageId, '--head', updated.head, ...flags, ...args], { success: false })).error.code, 'INVALID_ARGUMENT');
  }
  const editedDates = await human(['resources', 'list', ...args]);
  assert.equal(datesFor(editedDates).createdAt, datesFor(originalDates).createdAt);
  assert.equal(datesFor(editedDates).lastEditedAt, now);
  assert.equal(datesFor(editedDates).lastOpenedAt, null);
  now = '2026-12-19T03:00:00.000Z';
  const opened = ok(await ui.execute({ apiVersion: 1, method: 'resource.opened', spaceId: space.spaceId, resourceType: 'page', resourceId: created.pageId, operationId: 'ui-open' }));
  assert.equal(opened.lastOpenedAt, now);
  assert.equal(opened.lastEditedAt, datesFor(editedDates).lastEditedAt);
  assert.deepEqual(ok(await mcp('clutter_resource_metadata_list', { spaceId: space.spaceId })), await human(['resources', 'list', ...args]));
  // Description is current metadata, not a document version.
  const metaRead = { spaceId: space.spaceId };
  const initialMetadata = await human(['pages', 'metadata', ...args]);
  const firstMetadata = initialMetadata.metadata.find(x => x.pageId === created.pageId);
  assert.deepEqual(firstMetadata, { spaceId: space.spaceId, pageId: created.pageId, revision: 1, parentFolderId: null, description: null, icon: null, favorite: false, role: 'note', day: null });
  assert.deepEqual(ok(await mcp('clutter_page_metadata_list', metaRead)), initialMetadata);
  now = '2026-12-19T03:30:00.000Z';
  const descriptionArgs = ['pages', 'description', created.pageId, '  Optional description  ', '--revision', '1', ...args];
  const lostDescription = new CoreClient(async command => {
    const reply = await route.execute(command, principal);
    if (command.method === 'page.metadata.update') { assert.equal(reply.ok, true); throw Error('lost metadata response'); }
    return reply;
  });
  const uncertainMetadata = await human(descriptionArgs, { success: false, peer: lostDescription });
  assert.equal(uncertainMetadata.error.code, 'OUTCOME_UNKNOWN');
  const metadataRetry = [...descriptionArgs, '--operation-id', uncertainMetadata.error.operationId];
  const described = await human(metadataRetry);
  assert.equal(described.description, 'Optional description');
  assert.equal(described.revision, 2);
  assert.deepEqual(await human(['pages', 'read', created.pageId, ...args]), current);
  const afterDescription = datesFor(await human(['resources', 'list', ...args]));
  assert.equal(afterDescription.createdAt, datesFor(originalDates).createdAt);
  assert.equal(afterDescription.lastEditedAt, now);
  assert.equal(afterDescription.lastOpenedAt, opened.lastOpenedAt);
  const metadataRequest = { ...metaRead, pageId: created.pageId, expectedRevision: 2,
    operationId: 'clear-description', patch: { description: null } };
  const savedMetadata = ok(await mcp('clutter_page_metadata_update', metadataRequest));
  assert.equal(savedMetadata.description, null);
  assert.equal(savedMetadata.revision, 3);
  assert.deepEqual(await human(metadataRetry), described);
  assert.equal((await human(descriptionArgs, { success: false })).error.code, 'CONFLICT');
  assert.equal((await mcp('clutter_page_metadata_update', { ...metadataRequest, expectedRevision: 3, operationId: 'denied-metadata' }, readOnly)).error.code, 'FORBIDDEN');
  assert.equal((await mcp('clutter_page_metadata_update', { ...metadataRequest, spaceId: other.spaceId, operationId: 'wrong-space' })).error.code, 'PAGE_NOT_FOUND');
  assert.equal((await mcp('clutter_page_metadata_update', { ...metadataRequest, patch: { description: 'x'.repeat(4097) } })).error.code, 'INVALID_REQUEST');
  const wrongMeta = new CoreClient(async () => ({ ok: true, value: { ...savedMetadata, pageId: 'different' } }));
  assert.equal((await wrongMeta.execute({ apiVersion: 1, method: 'page.metadata.update', ...metadataRequest })).error.code, 'OUTCOME_UNKNOWN');
  const favoriteArgs=['pages','favorite',created.pageId,'--revision','3','--operation-id','test-note-favorite',...args];
  const favorite=await human(favoriteArgs);
  assert.equal(favorite.favorite,true);assert.equal(favorite.revision,4);
  assert.deepEqual(await human(favoriteArgs),favorite);
  const unfavorite=ok(await mcp('clutter_page_metadata_update',{...metaRead,pageId:created.pageId,expectedRevision:4,operationId:'test-note-unfavorite',patch:{favorite:false}}));
  assert.equal(unfavorite.favorite,false);assert.equal(unfavorite.revision,5);
  assert.deepEqual(await human(['pages','unfavorite',created.pageId,'--revision','4','--operation-id','test-note-unfavorite',...args]),unfavorite);
  assert.deepEqual(await human(['pages','read',created.pageId,...args]),current);
  // Human title convenience uses the exact saved base, not a new scalar write.
  const titleBase = await human(['pages', 'read', named.pageId, ...args]);
  const renameArgs = ['pages', 'edit', named.pageId, '--head', titleBase.head, '--title', 'Updated title', ...args];
  const lostEdit = new CoreClient(async command => {
    const reply = await route.execute(command, principal);
    if (command.method === 'page.update') { assert.equal(reply.ok, true); throw Error('lost edit response'); }
    return reply;
  });
  const uncertainEdit = await human(renameArgs, { success: false, peer: lostEdit });
  assert.equal(uncertainEdit.error.code, 'OUTCOME_UNKNOWN');
  assert.ok(uncertainEdit.error.operationId);
  const retryTitle = [...renameArgs, '--operation-id', uncertainEdit.error.operationId];
  const renamed = await human(retryTitle);
  const titleSaved = await human(['pages', 'read', named.pageId, ...args]);
  assert.equal(titleSaved.title, 'Updated title');
  assert.equal(titleSaved.head, renamed.head);
  assert.deepEqual(titleSaved.content.value.content[0].attrs, titleBase.content.value.content[0].attrs);
  assert.deepEqual(titleSaved.content.value.content.slice(1), titleBase.content.value.content.slice(1));
  assert.deepEqual(titleSaved.properties, titleBase.properties);
  const readHead = { spaceId: space.spaceId, pageId: named.pageId, atHead: titleBase.head };
  assert.deepEqual(ok(await mcp('clutter_page_read', readHead, readOnly)), titleBase);
  assert.deepEqual(await human(['pages', 'read', named.pageId, '--at-head', titleBase.head, ...args]), titleBase);
  assert.equal((await mcp('clutter_page_read', { ...readHead, atSequence: titleBase.sequence })).error.code, 'INVALID_REQUEST');
  assert.equal((await mcp('clutter_page_read', { ...readHead, spaceId: other.spaceId })).error.code, 'NOT_FOUND');
  assert.equal((await mcp('clutter_page_read', { ...readHead, atHead: 'f'.repeat(64) })).error.code, 'NOT_FOUND');
  const wrongRead = new CoreClient(async () => ({ ok: true, value: titleSaved }));
  assert.equal((await wrongRead.execute({ apiVersion: 1, method: 'page.read', ...readHead })).error.code, 'TRANSPORT_UNAVAILABLE');
  const laterContent = structuredClone(titleSaved.content);
  laterContent.value.content[1].content = [{ type: 'text', text: 'Later body edit' }];
  const later = ok(await mcp('clutter_page_update', { spaceId: space.spaceId, pageId: named.pageId,
    expectedHead: renamed.head, operationId: 'later-body', patch: { content: laterContent } }));
  assert.deepEqual(await human(retryTitle), renamed, 'Exact retry after later body edit returns original receipt');
  const { apiVersion: _titleApi, method: _titleMethod, ...titleRequest } = admitted.find(c => c.operationId === uncertainEdit.error.operationId);
  assert.deepEqual(ok(await mcp('clutter_page_update', titleRequest)), renamed);
  assert.equal((await human(renameArgs, { success: false })).error.code, 'CONFLICT');
  assert.equal((await human(['pages', 'edit', named.pageId, '--head', later.head, '--title', 'Denied', ...args], { success: false, peer: reader })).error.code, 'FORBIDDEN');
  assert.equal((await human(['pages', 'edit', named.pageId, '--head', later.head, '--title', 'Conflict', '--patch', '{}', ...args], { success: false })).error.code, 'INVALID_ARGUMENT');
  const clearedTitle = await human(['pages', 'edit', named.pageId, '--head', later.head, '--title', '', ...args]);
  const cleared = await human(['pages', 'read', named.pageId, ...args]);
  assert.equal(cleared.title, '');
  assert.equal(cleared.content.value.content[1].content[0].text, 'Later body edit');
  const rich = structuredClone(cleared.content);
  rich.value.content[0].content = [{ type: 'note_reference', attrs: { pageId: created.pageId, label: 'Planning' } }];
  const richTitle = ok(await mcp('clutter_page_update', { spaceId: space.spaceId, pageId: named.pageId,
    expectedHead: clearedTitle.head, operationId: 'rich-title', patch: { content: rich } }));
  assert.equal((await human(['pages', 'edit', named.pageId, '--head', richTitle.head, '--title', 'Replace', ...args], { success: false })).error.code, 'RICH_TITLE');
  assert.equal((await human(['pages', 'read', named.pageId, ...args])).head, richTitle.head);
  assert.equal(datesFor(await human(['resources', 'list', ...args]), named.pageId).lastOpenedAt, null);

  profile.close(); profile = SqliteProfile.reopen(directory); attach();
  assert.deepEqual(await human(createArgs), created);
  assert.deepEqual(await human(editArgs), edited);
  assert.deepEqual(await human(retryTitle), renamed);
  assert.deepEqual(await human(metadataRetry), described);
  assert.deepEqual((await human(['pages', 'metadata', ...args])).metadata.find(item => item.pageId === created.pageId), { ...firstMetadata, revision: 5, description: null });
  assert.equal((await human(['pages', 'read', named.pageId, ...args])).head, richTitle.head);
  assert.deepEqual(await human(['pages', 'read', created.pageId, ...args]), current);
  assert.equal(datesFor(await human(['resources', 'list', ...args])).lastOpenedAt, opened.lastOpenedAt);
  assert.equal((await human(['pages', 'list', ...args])).pages.length, 4);
  const linkedCover = { provider: 'link', src: 'https://example.test/cli-cover.jpg' };
  const linkArgs = ['pages', 'edit', created.pageId, '--head', current.head, '--patch', JSON.stringify({ cover: linkedCover }), '--operation-id', 'cli-cover', ...args];
  const linked = await human(linkArgs);
  assert.deepEqual(await human(linkArgs), linked);
  const readLink = { spaceId: space.spaceId, pageId: created.pageId };
  const linkedRead = ok(await mcp('clutter_page_read', readLink));
  assert.deepEqual(linkedRead.cover, linkedCover);
  assert.deepEqual(linkedRead.content, current.content);
  assert.deepEqual(JSON.parse(JSON.stringify(ok(await ui.execute({ apiVersion: 1, method: 'page.read', ...readLink })))), linkedRead);
  const replacementCover = { provider: 'link', src: 'http://example.test/mcp-cover.png' };
  const coverRequest = { ...readLink, expectedHead: linked.head, operationId: 'mcp-cover', patch: { cover: replacementCover } };
  const replaced = ok(await mcp('clutter_page_update', coverRequest));
  assert.deepEqual(await human(['pages', 'edit', created.pageId, '--head', linked.head, '--patch', JSON.stringify(coverRequest.patch), '--operation-id', coverRequest.operationId, ...args]), replaced);
  profile.close(); profile = SqliteProfile.reopen(directory); attach();
  assert.deepEqual((await human(['pages', 'read', created.pageId, ...args])).cover, replacementCover);
  assert.equal(ok(await mcp('clutter_page_read', { ...readLink, atHead: current.head })).cover, undefined);
  const coverFile = join(fixture, 'cover.png');
  const coverBytes = screenshotPng(7, 5);
  writeFileSync(coverFile, coverBytes);
  const uploadArgs = ['pages', 'edit', created.pageId, '--head', replaced.head, '--cover-file', coverFile, '--operation-id', 'cli-upload-cover', ...args];
  const uploaded = await human(uploadArgs);
  const uploadedRead = ok(await mcp('clutter_page_read', readLink));
  assert.equal(uploadedRead.cover.provider, 'asset');
  assert.deepEqual(await human(uploadArgs), uploaded);
  const { apiVersion: _uploadApi, method: _uploadMethod, ...uploadRequest } = admitted.find(c => c.operationId === 'cli-upload-cover');
  assert.deepEqual(ok(await mcp('clutter_page_update', uploadRequest)), uploaded);
  assert.equal(ok(await ui.execute({ apiVersion: 1, method: 'media.read', ...readLink,
    attachmentId: uploadedRead.cover.attachmentId })).payload, toBase64(coverBytes));
  profile.close(); profile = SqliteProfile.reopen(directory); attach();
  assert.deepEqual((await human(['pages', 'read', created.pageId, ...args])).cover, uploadedRead.cover);
  assert.deepEqual((await human(['pages', 'read', created.pageId, ...args])).content, current.content);
  const renameShortcut = await human(['pages', 'rename', created.pageId, 'Renamed through Core', '--head', uploaded.head, '--operation-id', 'rename-shortcut', ...args]);
  assert.equal((await human(['pages', 'read', created.pageId, ...args])).title, 'Renamed through Core');
  const editDetails = ['pages', 'edit', created.pageId, '--head', renameShortcut.head, '--title', 'Combined edit', '--description', 'Shared description', '--emoji', '🍋', '--revision', '5', '--operation-id', 'cli-combined-edit', ...args];
  const combined = await human(editDetails);
  assert.equal(combined.metadata.description, 'Shared description');
  const { apiVersion: _editApi, method: _editMethod, ...combinedRequest } = admitted.find(c => c.operationId === 'cli-combined-edit');
  assert.deepEqual(ok(await mcp('clutter_page_update', combinedRequest)), combined);
  assert.equal(combined.metadata.icon.emoji, '🍋');
  const finalRead = await human(['pages', 'read', created.pageId, ...args]);
  assert.deepEqual(finalRead.content.value.content.slice(1), current.content.value.content.slice(1));
  assert.deepEqual(finalRead.cover, uploadedRead.cover);
  const metaOnly = await human(['pages', 'edit', created.pageId, '--description', 'Metadata only', '--revision', '6', '--operation-id', 'metadata-only-edit', ...args]);
  assert.equal(metaOnly.revision, 7);
  assert.deepEqual(await human(['pages', 'read', created.pageId, ...args]), finalRead);
  assert.deepEqual(await human(editDetails), combined);
});

test('Note Rename and Edit commit title and metadata atomically with guarded replay and reopen', async t => {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-note-edit-'));
  let fail = false;
  const hooks = { beforeCommit(c) { if (fail && c.operationId === 'rollback-edit') throw Error('injected rollback'); } };
  let profile = SqliteProfile.create(join(directory, 'profile'), hooks);
  t.after(() => { profile.close(); rmSync(directory, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Edit notes');
  let service = new SpaceService(profile.space(spaceId), qualifiedEngine);
  let metadata = new ProfileSpaces(profile);
  const principal = { spaceId, peerId: 'edit-peer', scopes: ['read', 'write'] };
  const client = new CoreClient(c => isProfileCommand(c) ? metadata.execute(c, principal) : service.execute(c, principal));
  const run = input => client.execute({ apiVersion: 1, spaceId, ...input });
  const first = ok(await run({ ...create(spaceId), content: body('Keep body', 'Before'), properties: { priority: { type: 'text', value: 'high' } } }));
  const read = () => run({ method: 'page.read', pageId: 'p' });
  const meta = () => run({ method: 'page.metadata.list' });
  const original = ok(await read());
  const command = { method: 'page.update', pageId: 'p', operationId: 'combined-edit', expectedHead: first.head,
    patch: { title: 'After' }, metadata: { expectedRevision: 1, patch: { description: '  Description  ', icon: { type: 'emoji', emoji: '🍋' } } } };
  const saved = ok(await run(command));
  assert.equal(saved.metadata.description, 'Description'); assert.equal(saved.metadata.revision, 2);
  assert.equal(saved.metadata.icon.emoji, '🍋');
  const after = ok(await read()); assert.equal(after.title, 'After');
  assert.equal(after.content.value.content[0].attrs.blockId, original.content.value.content[0].attrs.blockId);
  assert.deepEqual(after.content.value.content.slice(1), original.content.value.content.slice(1));
  assert.deepEqual(after.properties, original.properties);
  code(await run({ ...command, operationId: 'stale-head' }), 'CONFLICT');
  code(await run({ ...command, expectedHead: saved.head, operationId: 'stale-metadata' }), 'CONFLICT');
  assert.deepEqual(ok(await read()), after);
  assert.equal(ok(await meta()).metadata[0].revision, 2);
  assert.equal(stable(ok(await run(command))), stable(saved));
  code(await run({ ...command, patch: { title: 'Other' } }), 'OPERATION_ID_REUSED');
  fail = true;
  code(await run({ ...command, operationId: 'rollback-edit', expectedHead: saved.head, metadata: { expectedRevision: 2, patch: { description: 'Must roll back' } } }), 'INTERNAL_ERROR');
  assert.deepEqual(ok(await read()), after);
  assert.equal(ok(await meta()).metadata[0].description, 'Description');
  assert.equal(ok(await meta()).metadata[0].revision, 2);
  fail = false;
  const bytes = screenshotPng(4, 4);
  const iconEdit = { method: 'page.update', pageId: 'p', operationId: 'upload-edit', expectedHead: saved.head, patch: { title: '' },
    metadata: { expectedRevision: 2, patch: { icon: { type: 'image', mime: 'image/png', payload: toBase64(bytes) }, description: null } } };
  const upload = ok(await run(iconEdit)); assert.equal(ok(await read()).title, '');
  assert.equal(upload.metadata.description, null);
  assert.equal(ok(await run({ method: 'page.icon.read', pageId: 'p', hash: upload.metadata.icon.hash })).payload, toBase64(bytes));
  const denied = await service.execute({ apiVersion: 1, spaceId, ...iconEdit, operationId: 'denied-edit', expectedHead: upload.head }, { ...principal, scopes: ['read'] });
  code(denied, 'FORBIDDEN');
  profile.close(); profile = SqliteProfile.reopen(join(directory, 'profile'));
  service = new SpaceService(profile.space(spaceId), qualifiedEngine); metadata = new ProfileSpaces(profile);
  assert.equal(stable(ok(await run(iconEdit))), stable(upload));
  assert.equal(ok(await read()).title, '');
  assert.equal(ok(await meta()).metadata[0].icon.hash, upload.metadata.icon.hash);
  assert.equal(ok(await run({ method: 'page.read', pageId: 'p', atHead: original.head })).title, 'Before');
  ok(await run({ method: 'page.trash', pageId: 'p', expectedRevision: 3, operationId: 'trash-edit' }));
  code(await run({ method: 'page.update', pageId: 'p', expectedHead: upload.head, operationId: 'trashed-edit', patch: { title: 'Forbidden' } }), 'PAGE_TRASHED');
});

test('schema 17 note icon migration, guarded metadata, scoped media, folder purge and exact receipts share one store', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-note-icon-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const space = profile.createSpace('Note icons'), other = profile.createSpace('Other'), spaceId = space.spaceId;
  const principal = { spaceId, scopes: ['read', 'write'], peerId: 'note-icons' };
  let now = '2026-12-19T01:00:00.000Z';
  const serviceFor = () => new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => 'note-icons', now: () => now });
  let service = serviceFor(), core = new ProfileSpaces(profile, () => now);
  const run = input => core.execute({ apiVersion: 1, spaceId, ...input }, principal);
  ok(await service.execute(create(spaceId), principal));
  ok(await service.execute(create(spaceId, { pageId: 'q', operationId: 'q' }), principal));
  ok(await service.execute(create(spaceId, { pageId: 'task', operationId: 'task', kind: 'task' }), principal));
  const read = () => service.execute({ apiVersion: 1, method: 'page.read', spaceId, pageId: 'p' }, principal);
  const snapshot = ok(await read());
  const old = { method: 'page.metadata.update', pageId: 'p', expectedRevision: 1, operationId: 'description-before-upgrade', patch: { description: 'Keep this' } };
  const description = ok(await run(old));
  const dates = profile.listResourceMetadata(spaceId);
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec("DROP INDEX page_metadata_by_parent; ALTER TABLE page_metadata DROP COLUMN parent_folder_id; ALTER TABLE page_metadata DROP COLUMN icon; ALTER TABLE page_metadata DROP COLUMN icon_hash; ALTER TABLE page_metadata DROP COLUMN favorite; UPDATE resource_operations SET result=json_remove(result,'$.icon','$.favorite','$.parentFolderId'); PRAGMA user_version=17;");
  db.close(); profile = SqliteProfile.reopen(directory); service = serviceFor(); core = new ProfileSpaces(profile, () => now);
  assert.deepEqual(profile.listResourceMetadata(spaceId), dates);
  assert.deepEqual(ok(await run(old)), description);
  const patch = (revision, operationId, patch, pageId = 'p') => ({ method: 'page.metadata.update', pageId, expectedRevision: revision, operationId, patch });
  code(await run(patch(2, 'empty', {})), 'INVALID_REQUEST');
  code(await run(patch(1, 'task-icon', { icon: { type: 'emoji', emoji: '🍋' } }, 'task')), 'PAGE_NOT_FOUND');
  const emoji = ok(await run(patch(2, 'emoji', { icon: { type: 'emoji', emoji: '🍋' } })));
  assert.equal(emoji.description, 'Keep this'); assert.equal(emoji.revision, 3);
  code(await run(patch(2, 'stale', { icon: null })), 'CONFLICT');
  const link = ok(await run(patch(3, 'link', { icon: { type: 'image', src: 'https://images.unsplash.com/photo-note-icon' }, description: 'Both' })));
  assert.equal(link.description, 'Both'); assert.equal(link.revision, 4);
  const png = screenshotPng(9, 6), image = { type: 'image', mime: 'image/png', payload: toBase64(png) };
  const folder = ok(await run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Shared image', icon: image, operationId: 'folder' }));
  now = '2026-12-19T02:00:00.000Z';
  const upload = patch(4, 'upload', { icon: image });
  const saved = ok(await run(upload));
  assert.equal(saved.icon.hash, folder.icon.hash); assert.equal(saved.description, 'Both');
  assert.deepEqual(ok(await read()), snapshot);
  assert.equal(profile.listResourceMetadata(spaceId).find(item => item.resourceId === 'p').lastEditedAt, now);
  const iconRead = { method: 'page.icon.read', pageId: 'p', hash: saved.icon.hash };
  assert.equal(ok(await run(iconRead)).payload, image.payload);
  code(await run({ ...iconRead, pageId: 'q' }), 'PAGE_ICON_NOT_FOUND');
  code(await run({ ...iconRead, spaceId: other.spaceId }), 'PAGE_ICON_NOT_FOUND');
  // Display revalidation authorizes the same reference without transferring bytes.
  const iconMeta = { ...iconRead, payload: false };
  assert.deepEqual(ok(await run(iconMeta)), { spaceId, pageId: 'p', hash: saved.icon.hash, mime: 'image/png', bytes: png.length });
  code(await run({ ...iconMeta, pageId: 'q' }), 'PAGE_ICON_NOT_FOUND');
  code(await run({ ...iconMeta, spaceId: other.spaceId }), 'PAGE_ICON_NOT_FOUND');
  code(await run({ ...iconRead, payload: true }), 'INVALID_REQUEST');
  const metaClient = new CoreClient(async (c) => core.execute(c, principal));
  assert.equal(ok(await metaClient.execute({ apiVersion: 1, spaceId, ...iconMeta })).payload, undefined);
  assert.equal(ok(await metaClient.execute({ apiVersion: 1, spaceId, ...iconRead })).payload, image.payload);
  const leaky = new CoreClient(async () => ({ ok: true, value: { spaceId, pageId: 'p', hash: saved.icon.hash,
    mime: 'image/png', bytes: png.length, payload: image.payload } }));
  code(await leaky.execute({ apiVersion: 1, spaceId, ...iconMeta }), 'TRANSPORT_UNAVAILABLE');
  const missing = new CoreClient(async () => ({ ok: true, value: { spaceId, pageId: 'p', hash: saved.icon.hash,
    mime: 'image/png', bytes: png.length } }));
  code(await missing.execute({ apiVersion: 1, spaceId, ...iconRead }), 'TRANSPORT_UNAVAILABLE');
  code(await core.execute({ ...upload, apiVersion: 1, spaceId }, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  code(await core.execute({ ...upload, apiVersion: 1, spaceId }, { ...principal, peerId: 'other' }), 'OPERATION_NOT_OWNED');
  code(await run({ ...upload, patch: { icon: null } }), 'OPERATION_ID_REUSED');
  const wrong = new CoreClient(async () => ({ ok: true, value: { ...saved, icon: null } }));
  code(await wrong.execute({ ...upload, apiVersion: 1, spaceId }), 'OUTCOME_UNKNOWN');
  // Folder purge must not remove note-owned bytes, even when their source
  // originally arrived through the folder owner or a historical receipt.
  const trashed = ok(await run({ method: 'folder.trash', folderId: folder.folderId, expectedRevision: folder.revision, operationId: 'trash' }));
  ok(await run({ method: 'folder.delete', folderId: folder.folderId, expectedRevision: trashed.revision, confirmationName: folder.name, operationId: 'purge' }));
  assert.equal(ok(await run(iconRead)).payload, image.payload);
  const cleared = ok(await run(patch(5, 'clear', { icon: null })));
  assert.equal(cleared.description, 'Both'); assert.equal(cleared.icon, null);
  code(await run(iconRead), 'PAGE_ICON_NOT_FOUND');
  code(await run(iconMeta), 'PAGE_ICON_NOT_FOUND');
  const second = ok(await run({ method: 'folder.create', area: 'notes', parentFolderId: null, name: 'Historical image', icon: image, operationId: 'second-folder' }));
  const secondTrash = ok(await run({ method: 'folder.trash', folderId: second.folderId, expectedRevision: second.revision, operationId: 'second-trash' }));
  ok(await run({ method: 'folder.delete', folderId: second.folderId, expectedRevision: secondTrash.revision, confirmationName: second.name, operationId: 'second-purge' }));
  assert.ok(existsSync(join(directory, 'media', 'objects', saved.icon.hash)), 'historical note receipt alone retains bytes');
  assert.deepEqual(ok(await run(upload)), saved);
  assert.deepEqual(ok(await run(old)), description);
  profile.close(); profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile, () => now); service = serviceFor();
  assert.deepEqual(ok(await run(upload)), saved);
  assert.equal(profile.listPageMetadata(spaceId).find(item => item.pageId === 'p').icon, null);
  assert.deepEqual(ok(await read()), snapshot);
  assert.ok(existsSync(join(directory, 'media', 'objects', saved.icon.hash)), 'retained receipt still owns its image');
  ok(await run({ method: 'space.delete', confirmationName: space.displayName, operationId: 'delete-note-icons' }));
  assert.equal(existsSync(join(directory, 'media', 'objects', saved.icon.hash)), false, 'Space deletion retires the remaining note icon receipt and bytes');
});

test('schema 18 note Favorites migrate and share guarded metadata receipts without document edits', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-note-favorite-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Favorites');
  const principal = { spaceId, scopes: ['read', 'write'], peerId: 'note-favorite' };
  let now = '2026-12-20T01:00:00.000Z';
  let core = new ProfileSpaces(profile, () => now);
  let service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => 'favorite', now: () => now });
  const request = (revision, operationId, patch, pageId = 'p') => ({ apiVersion: 1, spaceId, method: 'page.metadata.update', pageId, expectedRevision: revision, operationId, patch });
  ok(await service.execute(create(spaceId), principal));
  ok(await service.execute(create(spaceId, { pageId: 'task', operationId: 'task', kind: 'task' }), principal));
  const read = () => service.execute({apiVersion: 1, method: 'page.read', spaceId, pageId: 'p'}, principal);
  const before = ok(await read());
  const oldRequest = request(1, 'old-description', { description: 'Keep', icon: { type: 'emoji', emoji: '🍋' } });
  const oldReceipt = ok(await core.execute(oldRequest, principal));
  const dates = profile.listResourceMetadata(spaceId);
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec("DROP INDEX page_metadata_by_parent; ALTER TABLE page_metadata DROP COLUMN parent_folder_id; ALTER TABLE page_metadata DROP COLUMN favorite; UPDATE resource_operations SET result=json_remove(result,'$.favorite','$.parentFolderId'); PRAGMA user_version=18;");
  db.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, () => now);
  service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => 'favorite', now: () => now });
  assert.deepEqual(profile.listResourceMetadata(spaceId), dates);
  assert.deepEqual(ok(await core.execute(oldRequest, principal)), oldReceipt);
  assert.equal(profile.listPageMetadata(spaceId)[0].favorite, false);
  now = '2026-12-20T02:00:00.000Z';
  const add = request(2, 'add-favorite', { favorite: true });
  code(await core.execute(add, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  code(await core.execute(request(1,'task-favorite',{favorite:true},'task'), principal), 'PAGE_NOT_FOUND');
  const saved = ok(await core.execute(add, principal));
  assert.equal(saved.favorite,true); assert.equal(saved.revision,3);
  assert.equal(saved.description,'Keep'); assert.equal(saved.icon.emoji,'🍋');
  assert.deepEqual(ok(await read()),before);
  const after = profile.listResourceMetadata(spaceId).find(item => item.resourceId === 'p');
  assert.equal(after.lastEditedAt, now);
  assert.equal(after.createdAt, dates.find(item => item.resourceId === 'p').createdAt);
  code(await core.execute(request(2,'stale',{favorite:false}),principal),'CONFLICT');
  code(await core.execute({ ...add, patch: {favorite:false} },principal),'OPERATION_ID_REUSED');
  const wrong = new CoreClient(async () => ({ ok: true, value: { ...saved, favorite: false } }));
  code(await wrong.execute(add),'OUTCOME_UNKNOWN');
  const removed = ok(await core.execute(request(3,'remove',{favorite:false}),principal));
  assert.equal(removed.favorite,false);
  profile.close(); profile=SqliteProfile.reopen(directory); core=new ProfileSpaces(profile,()=>now);
  assert.deepEqual(ok(await core.execute(add,principal)),saved);
  assert.equal(profile.listPageMetadata(spaceId)[0].favorite,false);
  assert.deepEqual(ok(await core.execute(oldRequest,principal)),oldReceipt);
});

test('schema 19 migration exposes persisted unfiled location without enabling unsafe membership writes', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-note-location-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Location');
  const other = profile.createSpace('Other');
  const principal = { spaceId, scopes: ['read', 'write'], peerId: 'note-location' };
  let core = new ProfileSpaces(profile);
  const serviceFor = () => new SpaceService(profile.space(spaceId), qualifiedEngine,
    { newGrant: () => crypto.randomUUID() });
  let service = serviceFor();
  const createPage = create(spaceId);
  ok(await service.execute(createPage, principal));
  const read = { apiVersion: 1, method: 'page.read', spaceId, pageId: 'p' };
  const snapshot = ok(await service.execute(read, principal));
  const metadataList = { apiVersion: 1, method: 'page.metadata.list', spaceId };
  const update = { apiVersion: 1, method: 'page.metadata.update', spaceId,
    pageId: 'p', expectedRevision: 1, operationId: 'old-metadata', patch: { favorite: true } };
  const receipt = ok(await core.execute(update, principal));
  assert.equal(receipt.parentFolderId, null);
  const dates = profile.listResourceMetadata(spaceId);
  const folder = ok(await core.execute({ apiVersion: 1, method: 'folder.create', spaceId,
    area: 'notes', parentFolderId: null, name: 'Parent', operationId: 'folder' }, principal));
  const foreign = ok(await core.execute({ apiVersion: 1, method: 'folder.create', spaceId: other.spaceId,
    area: 'notes', parentFolderId: null, name: 'Foreign', operationId: 'foreign' }, principal));
  const assets = ok(await core.execute({ apiVersion: 1, method: 'folder.create', spaceId,
    area: 'assets', parentFolderId: null, name: 'Assets', operationId: 'assets' }, principal));
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec("DROP INDEX page_metadata_by_parent; ALTER TABLE page_metadata DROP COLUMN parent_folder_id; UPDATE resource_operations SET result=json_remove(result,'$.parentFolderId'); PRAGMA user_version=19;");
  db.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile);
  service = serviceFor();
  assert.deepEqual(ok(await core.execute(update, principal)), receipt);
  const client = new CoreClient(input => core.execute(input, principal));
  const list = ok(await client.execute(metadataList));
  assert.deepEqual(list.metadata.map(item => ({ ...item })), [{ spaceId, pageId: 'p', parentFolderId: null,
    revision: 2, description: null, icon: null, favorite: true, role: 'note', day: null }]);
  assert.deepEqual(ok(await service.execute(read, principal)), snapshot);
  assert.deepEqual(profile.listResourceMetadata(spaceId).filter(item => item.resourceType === 'page'), dates);
  const badUpdate = { ...update, expectedRevision: 2, operationId: 'unsafe-location',
    patch: { parentFolderId: folder.folderId } };
  code(await core.execute(badUpdate, principal), 'INVALID_REQUEST');
  code(await service.execute({ ...createPage, pageId: 'new', operationId: 'new',
    parentFolderId: foreign.folderId }, principal), 'FOLDER_PARENT_NOT_FOUND');
  assert.deepEqual(ok(await client.execute(metadataList)), list);
  profile.close();
  // Invalid persisted placement must be refused even when the referenced
  // folder exists. No way to admit these writes through the shared catalogue.
  for (const invalid of [foreign.folderId, assets.folderId]) {
    const tampered = new DatabaseSync(join(directory, 'clutter.sqlite'));
    tampered.prepare('UPDATE page_metadata SET parent_folder_id=? WHERE space_id=? AND page_id=?')
      .run(invalid, spaceId, 'p');
    tampered.close();
    assert.throws(() => SqliteProfile.reopen(directory), /BROKEN_STORE/);
  }
  const repaired = new DatabaseSync(join(directory, 'clutter.sqlite'));
  repaired.prepare('UPDATE page_metadata SET parent_folder_id=NULL WHERE space_id=? AND page_id=?')
    .run(spaceId, 'p');
  repaired.close();
  profile = SqliteProfile.reopen(directory);
  assert.equal(profile.listPageMetadata(spaceId)[0].parentFolderId, null);
});

test('inherited folder Trash guards note and owned-task writes without closing read access or losing drafts', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-note-trash-guard-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Trash guard');
  const principal = { spaceId, scopes: ['read', 'write'], peerId: 'note-trash-guard' };
  let core = new ProfileSpaces(profile);
  let service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const profileCommand = command => core.execute({ apiVersion: 1, spaceId, ...command }, principal);
  const noteCommand = command => service.execute({ apiVersion: 1, spaceId, pageId: 'p', ...command }, principal);
  const folder = ok(await profileCommand({ method: 'folder.create', area: 'notes',
    parentFolderId: null, name: 'Parent', operationId: 'parent' }));
  const child = ok(await profileCommand({ method: 'folder.create', area: 'notes',
    parentFolderId: folder.folderId, name: 'Child', operationId: 'child' }));
  const content = body();
  content.value.content.push({ type: 'task_block', attrs: {
    blockId: 'slot', indent: 0, parentId: null, taskId: 'owned-task',
  } });
  const original = create(spaceId, { content });
  const saved = ok(await noteCommand(original));
  const task = ok(await noteCommand({ method: 'page.read', pageId: 'owned-task' }));
  const metadataUpdate = { method: 'page.metadata.update', pageId: 'p',
    expectedRevision: 1, operationId: 'favorite', patch: { favorite: true } };
  const favorite = ok(await profileCommand(metadataUpdate));
  profile.close();
  // Placement is still gated. Seed an isolated fixture through SQLite only;
  // this does not introduce an alternative product write path.
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.prepare('UPDATE page_metadata SET parent_folder_id=? WHERE space_id=? AND page_id=?')
    .run(child.folderId, spaceId, 'p');
  db.close();
  const trash = { method: 'folder.trash', folderId: folder.folderId,
    expectedRevision: folder.revision, operationId: 'trash-parent' };
  let trashed;
  let publishing = false;
  profile = SqliteProfile.reopen(directory, {
    async assetPhase(phase, command) {
      if (phase === 'asset_after_dir_sync' && command.operationId === 'in-flight') {
        publishing = true;
        trashed = ok(await profileCommand(trash));
      }
    },
  });
  core = new ProfileSpaces(profile);
  service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const before = ok(await noteCommand({ method: 'page.read' }));
  const opened = ok(await noteCommand({ method: 'editor.open', contextId: 'open-before-trash' }));
  const draft = decode({ pageId: 'p', kind: 'notes', bytes: fromBase64(opened.payload), hash: opened.head });
  const vector = Y.encodeStateVector(draft);
  draft.getMap('page').get('content').toArray()[1].toArray()[0].insert(0, 'Pending draft ');
  const pending = { contextId: opened.contextId, grant: opened.grant, baseHead: opened.head,
    generation: 1, update: toBase64(Y.encodeStateAsUpdate(draft, vector)) };
  draft.destroy();
  const prepare = { method: 'media.prepare', operationId: 'in-flight',
    mime: 'image/png', payload: toBase64(screenshotPng(6, 5)) };
  // Trash commits from the profile queue during asynchronous publication.
  // The mutation must be refused again inside its final transaction.
  code(await noteCommand(prepare), 'PAGE_TRASHED');
  assert.equal(publishing, true);
  assert.equal(trashed.status, 'trashed');
  assert.deepEqual(ok(await noteCommand({ method: 'page.read' })), before);
  assert.deepEqual(ok(await noteCommand({ method: 'page.read', pageId: 'owned-task' })), task);
  assert.deepEqual(ok(await noteCommand(original)), saved);
  assert.deepEqual(ok(await profileCommand(metadataUpdate)), favorite);
  code(await profileCommand({ ...metadataUpdate, expectedRevision: 2, operationId: 'new-favorite',
    patch: { favorite: false } }), 'PAGE_TRASHED');
  code(await noteCommand(update(spaceId, saved.head)), 'PAGE_TRASHED');
  code(await noteCommand(update(spaceId, task.head, { pageId: 'owned-task', operationId: 'task-write' })), 'PAGE_TRASHED');
  code(await noteCommand({ method: 'task.update', pageId: 'owned-task',
    operationId: 'task-toggle', expectedHead: task.head, completed: true }), 'PAGE_TRASHED');
  code(await noteCommand({ ...prepare, operationId: 'new-media' }), 'PAGE_TRASHED');
  code(await noteCommand({ method: 'editor.apply', operationId: 'stale-editor', ...pending }), 'PAGE_TRASHED');
  // Protection is not a content edit: retain work that predates Trash.
  const protection = ok(await noteCommand({ method: 'editor.protect', operationId: 'protect', ...pending }));
  assert.equal(protection.protection.generation, 1);
  assert.deepEqual(ok(await noteCommand({ method: 'page.read' })), before);
  const recovery = ok(await noteCommand({ method: 'editor.recovery', contextId: pending.contextId }));
  assert.equal(recovery.head, protection.head);
  // A separate, unfiled note remains editable.
  const unrelated = ok(await noteCommand(create(spaceId, { pageId: 'outside', operationId: 'outside' })));
  ok(await noteCommand(update(spaceId, unrelated.head, { pageId: 'outside', operationId: 'outside-edit' })));
  // An already-inherited inactive child cannot be directly trashed.
  // Restore the parent first, then independently trash its child.
  const restoredParent = ok(await profileCommand({ method: 'folder.restore', folderId: folder.folderId,
    expectedRevision: trashed.revision, operationId: 'restore-parent' }));
  const childTrash = ok(await profileCommand({ method: 'folder.trash', folderId: child.folderId,
    expectedRevision: child.revision, operationId: 'trash-child' }));
  const secondTrash = ok(await profileCommand({ ...trash,
    expectedRevision: restoredParent.revision, operationId: 'trash-parent-again' }));
  ok(await profileCommand({ method: 'folder.restore', folderId: folder.folderId,
    expectedRevision: secondTrash.revision, operationId: 'restore-parent-again' }));
  code(await noteCommand(update(spaceId, saved.head)), 'PAGE_TRASHED');
  ok(await profileCommand({ method: 'folder.restore', folderId: child.folderId,
    expectedRevision: childTrash.revision, operationId: 'restore-child' }));
  // A new permitted edit and metadata update use the original owner.
  const restored = ok(await noteCommand(update(spaceId, saved.head, { operationId: 'restored-edit',
    patch: { content: { ...content, value: { ...content.value, content: [...content.value.content] } } } })));
  assert.equal(restored.pageId, 'p');
  ok(await profileCommand({ ...metadataUpdate, expectedRevision: 2, operationId: 'new-favorite',
    patch: { favorite: false } }));
  profile.close();
  profile = SqliteProfile.reopen(directory);
  service = new SpaceService(profile.space(spaceId), qualifiedEngine);
  assert.equal(ok(await noteCommand({ method: 'page.read' })).head, restored.head);
  assert.equal(profile.listPageMetadata(spaceId).find(item => item.pageId === 'p').parentFolderId, child.folderId);
});

test('populated folder transfer retains original history, tasks and media after source Space deletion', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-transfer-history-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const a = profile.createSpace('Source'), b = profile.createSpace('Destination');
  const principal = { scopes: ['read', 'write'], peerId: 'transfer-peer' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = command => core.execute({ apiVersion: 1, ...command }, principal);
  let source = new SpaceService(profile.space(a.spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  let target = new SpaceService(profile.space(b.spaceId), qualifiedEngine, { newGrant: () => crypto.randomUUID() });
  const page = (service, spaceId, command) => service.execute({ apiVersion: 1, spaceId, pageId: 'p', ...command }, { ...principal, spaceId });
  const folder = ok(await run({ method: 'folder.create', spaceId: a.spaceId, area: 'notes',
    parentFolderId: null, name: 'Move me', operationId: 'folder' }));
  const content = body();
  content.value.content.push({ type: 'task_block', attrs: { blockId: 'slot', indent: 0, parentId: null, taskId: 'owned' } });
  const creation = create(a.spaceId, { content });
  const first = ok(await page(source, a.spaceId, creation));
  const file = screenshotPng(6, 5);
  const media = ok(await page(source, a.spaceId, { method: 'media.import', operationId: 'image', expectedHead: first.head,
    mime: 'image/png', attachmentId: 'attachment', role: 'body', name: 'photo.png', payload: toBase64(file) }));
  const coverBytes = screenshotPng(7, 7);
  const covered = ok(await page(source, a.spaceId, { method: 'page.update',
    operationId: 'transfer-cover', expectedHead: media.head, patch: { cover: {
      provider: 'upload', name: 'cover.png', mime: 'image/png', payload: toBase64(coverBytes),
    } } }));
  const preparedBytes = screenshotPng(7, 6);
  const prepared = ok(await page(source, a.spaceId, { method: 'media.prepare', operationId: 'prepared',
    mime: 'image/png', payload: toBase64(preparedBytes) }));
  const opened = ok(await page(source, a.spaceId, { method: 'editor.open', contextId: 'retained-context' }));
  const draft = decode({ pageId: 'p', kind: 'notes', bytes: fromBase64(opened.payload), hash: opened.head });
  const vector = Y.encodeStateVector(draft);
  draft.getMap('page').get('content').toArray()[1].toArray()[0].insert(0, 'Protected before transfer ');
  const protectedDraft = ok(await page(source, a.spaceId, { method: 'editor.protect',
    operationId: 'protected', contextId: opened.contextId, grant: opened.grant,
    baseHead: opened.head, generation: 1, update: toBase64(Y.encodeStateAsUpdate(draft, vector)) }));
  draft.destroy();
  const metadataCommand = { method: 'page.metadata.update', spaceId: a.spaceId, pageId: 'p',
    expectedRevision: 1, patch: { favorite: true }, operationId: 'favorite' };
  ok(await run(metadataCommand));
  ok(await page(target, b.spaceId, create(b.spaceId, { pageId: 'unrelated', operationId: 'unrelated' })));
  const before = ok(await page(source, a.spaceId, { method: 'page.read' }));
  const owned = ok(await page(source, a.spaceId, { method: 'page.read', pageId: 'owned' }));
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.prepare('UPDATE page_metadata SET parent_folder_id=? WHERE space_id=? AND page_id=?').run(folder.folderId, a.spaceId, 'p');
  db.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  source = new SpaceService(profile.space(a.spaceId), qualifiedEngine);
  target = new SpaceService(profile.space(b.spaceId), qualifiedEngine);
  // Refused destinations preserve both sides and create no partial receipt.
  const collisionPage = create(b.spaceId, { pageId: 'p', operationId: 'collision-page' });
  const third = profile.createSpace('Collision');
  const collisionService = new SpaceService(profile.space(third.spaceId), qualifiedEngine);
  ok(await page(collisionService, third.spaceId, { ...collisionPage, spaceId: third.spaceId }));
  const collisionMove = { method: 'folder.move', spaceId: a.spaceId, folderId: folder.folderId,
    expectedRevision: folder.revision, destinationSpaceId: third.spaceId, parentFolderId: null, operationId: 'collision-move' };
  code(await run(collisionMove), 'PAGE_ID_CONFLICT');
  assert.deepEqual(ok(await page(source, a.spaceId, { method: 'page.read' })), before);
  assert.equal(profile.listPageMetadata(a.spaceId)[0].parentFolderId, folder.folderId);
  const unrelated = ok(await page(target,b.spaceId,{ method:'page.read',pageId:'unrelated' }));
  const duplicateAttachment = ok(await page(target,b.spaceId,{ method:'media.import',pageId:'unrelated',
    expectedHead:unrelated.head, operationId:'duplicate-attachment', attachmentId:'attachment',
    role:'body',name:'other.png',mime:'image/png',payload:toBase64(file) }));
  code(await run({ ...collisionMove, destinationSpaceId:b.spaceId, operationId:'attachment-collision' }), 'IMAGE_ATTACHMENT_CONFLICT');
  ok(await page(target,b.spaceId,{ method:'media.remove',pageId:'unrelated',expectedHead:duplicateAttachment.head,
    operationId:'remove-duplicate',attachmentId:'attachment' }));
  const move = { method: 'folder.move', spaceId: a.spaceId, folderId: folder.folderId, expectedRevision: folder.revision,
    destinationSpaceId: b.spaceId, parentFolderId: null, operationId: 'move' };
  const { runHumanCli } = await import('../src/cli.mjs');
  let cliOutput = '', cliError = '';
  const cli = await runHumanCli(['folders','move',folder.folderId,'--space',a.spaceId,
    '--revision',String(folder.revision),'--to-space',b.spaceId,'--root','--operation-id','move','--json'], {
    connect: async () => new CoreClient(command => core.execute(command, principal)),
    input: { isTTY: false }, output: { write: value => { cliOutput += value; } },
    errorOutput: { write: value => { cliError += value; } },
  });
  assert.equal(cli.ok, true, cliOutput + cliError);
  const moved = JSON.parse(cliOutput);
  // Named MCP retries the same immutable move request against the same Core.
  const frames = [
    { jsonrpc:'2.0', id:1, method:'initialize', params:{ protocolVersion:'2025-11-25',
      clientInfo:{ name:'transfer-test',version:'1' }, capabilities:{} } },
    { jsonrpc:'2.0', method:'notifications/initialized' },
    { jsonrpc:'2.0', id:2, method:'tools/call', params:{ name:'clutter_folder_move',
      arguments:{ spaceId:a.spaceId, folderId:folder.folderId, expectedRevision:folder.revision,
        destinationSpaceId:b.spaceId, parentFolderId:null, operationId:'move' } } },
  ];
  const mcp = await processRun([join(here,'fixtures/stdio-entry.mjs'),'mcp'],
    frames.map(JSON.stringify).join('\n')+'\n', core, principal);
  assert.equal(mcp.exit,0,mcp.err);
  const mcpReply = mcp.out.trim().split('\n').map(JSON.parse).find(row=>row.id===2);
  assert.deepEqual(ok(JSON.parse(mcpReply.result.content[0].text)), moved);
  assert.equal(moved.spaceId, b.spaceId);
  assert.deepEqual(ok(await run(move)), moved);
  assert.deepEqual(ok(await page(target, b.spaceId, { method: 'page.read' })), before);
  assert.deepEqual(ok(await page(target, b.spaceId, { method: 'page.read', pageId: 'owned' })), owned);
  assert.equal(ok(await page(target, b.spaceId, { method: 'page.read', atSequence: first.sequence })).head, first.head);
  assert.equal(ok(await page(target, b.spaceId, { method: 'page.read', atHead: first.head })).head, first.head);
  assert.deepEqual(Buffer.from(ok(await page(target, b.spaceId, { method: 'media.read', attachmentId: 'attachment' })).payload, 'base64'), file);
  assert.deepEqual(Buffer.from(ok(await page(target, b.spaceId, { method: 'media.read',
    attachmentId: before.cover.attachmentId })).payload, 'base64'), coverBytes);
  assert.equal(ok(await page(target, b.spaceId, { method: 'editor.recovery', contextId: opened.contextId })).head, protectedDraft.head);
  assert.equal(profile.space(b.spaceId).readAsset(prepared.preparedAsset).length, preparedBytes.length);
  code(await page(source, a.spaceId, { method: 'page.read' }), 'NOT_FOUND');
  code(await page(source, a.spaceId, creation), 'NOT_FOUND');
  code(await run(metadataCommand), 'NOT_FOUND');
  const deleted = ok(await run({ method: 'space.delete', spaceId: a.spaceId, confirmationName: 'Source', operationId: 'delete-source' }));
  assert.equal(deleted.deleted, true);
  profile.close();
  profile = SqliteProfile.reopen(directory);
  target = new SpaceService(profile.space(b.spaceId), qualifiedEngine);
  assert.deepEqual(ok(await page(target, b.spaceId, { method: 'page.read' })), before);
  assert.equal(ok(await page(target, b.spaceId, { method: 'page.read', atSequence: first.sequence })).head, first.head);
  assert.deepEqual(Buffer.from(ok(await page(target, b.spaceId, { method: 'media.read', attachmentId: 'attachment' })).payload, 'base64'), file);
  assert.deepEqual(Buffer.from(ok(await page(target, b.spaceId, { method: 'media.read',
    attachmentId: before.cover.attachmentId })).payload, 'base64'), coverBytes);
  assert.equal(ok(await page(target, b.spaceId, { method: 'editor.recovery', contextId: opened.contextId })).head, protectedDraft.head);
  assert.equal(profile.space(b.spaceId).readAsset(prepared.preparedAsset).length, preparedBytes.length);
  const edit = ok(await page(target, b.spaceId, update(b.spaceId, covered.head, { operationId: 'edit-after-transfer', patch: { properties: { status: { type: 'text', value: 'moved' } } } })));
  assert.ok(edit.sequence > before.sequence);
  profile.close();
  profile = SqliteProfile.reopen(directory);
  target = new SpaceService(profile.space(b.spaceId), qualifiedEngine);
  assert.equal(ok(await page(target, b.spaceId, { method: 'page.read' })).head, edit.head);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const trash = ok(await run({ method: 'folder.trash', spaceId: b.spaceId, folderId: folder.folderId,
    expectedRevision: moved.revision, operationId: 'trash-destination' }));
  const purge = { method: 'folder.delete', spaceId: b.spaceId, folderId: folder.folderId,
    expectedRevision: trash.revision, confirmationName: folder.name, operationId: 'purge' };
  ok(await run(purge));
  ok(await run(purge));
  code(await page(target, b.spaceId, { method: 'page.read' }), 'NOT_FOUND');
  code(await page(target, b.spaceId, { method: 'page.read', pageId: 'owned' }), 'NOT_FOUND');
  code(await page(target, b.spaceId, update(b.spaceId, covered.head, { operationId: 'edit-after-transfer',
    patch: { properties: { status: { type: 'text', value: 'moved' } } } })), 'PAGE_DELETED');
  // The unrelated note's earlier attachment references the same immutable
  // bytes, so purge must keep them; its unshared preparation is removed.
  assert.equal(existsSync(join(directory, 'media/objects', (await import('../src/media-formats.mjs')).hash(file))), true);
  assert.deepEqual(Buffer.from(ok(await page(target,b.spaceId,{ method:'media.read',pageId:'unrelated',
    atSequence:duplicateAttachment.sequence,attachmentId:'attachment' })).payload,'base64'),file);
  assert.equal(existsSync(join(directory, 'media/objects', prepared.preparedAsset)), false);
  assert.equal(existsSync(join(directory, 'media/objects', before.cover.hash)), false,
    'permanent purge removes the unshared cover object');
  profile.close();
  profile = SqliteProfile.reopen(directory);
  target = new SpaceService(profile.space(b.spaceId), qualifiedEngine);
  code(await page(target, b.spaceId, { method: 'page.read', atHead: first.head }), 'NOT_FOUND');
  code(await page(target, b.spaceId, create(b.spaceId, { operationId: 'new-create-purged-id' })), 'PAGE_DELETED');
  assert.equal(ok(await page(target, b.spaceId, { method: 'page.read', pageId: 'unrelated' })).title, 'Page');
});

test('schema 20 history migration preserves colliding Space sequences and exact old receipts', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-history-migration-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const a = profile.createSpace('A'), b = profile.createSpace('B');
  const request = spaceId => create(spaceId);
  const execute = (spaceId, service, command) => service.execute(command, { spaceId, scopes: ['read', 'write'] });
  const first = ok(await execute(a.spaceId, new SpaceService(profile.space(a.spaceId), qualifiedEngine), request(a.spaceId)));
  const second = ok(await execute(b.spaceId, new SpaceService(profile.space(b.spaceId), qualifiedEngine), request(b.spaceId)));
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.exec('PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON; BEGIN EXCLUSIVE;');
  // A real schema20 fixture: remove new columns, clock and tombstones, and
  // restore independently allocated sequence=1 in both Spaces.
  db.prepare('UPDATE heads SET sequence=1 WHERE space_id=?').run(b.spaceId);
  db.prepare('UPDATE revisions SET sequence=1 WHERE space_id=?').run(b.spaceId);
  db.prepare("UPDATE commits SET sequence=1,receipt=json_set(receipt,'$.sequence',1) WHERE space_id=?").run(b.spaceId);
  db.exec(`
    DROP INDEX revisions_by_page; DROP INDEX revisions_by_commit; DROP INDEX protections_by_page;
    ALTER TABLE protections RENAME TO new_protections;
    ALTER TABLE revisions RENAME TO new_revisions;
    ALTER TABLE commits RENAME TO new_commits;
    CREATE TABLE commits (
      space_id TEXT NOT NULL REFERENCES spaces(space_id), sequence INTEGER NOT NULL,
      operation_id TEXT NOT NULL, fingerprint TEXT NOT NULL, receipt TEXT NOT NULL, actor_id TEXT NOT NULL,
      PRIMARY KEY(space_id,sequence), UNIQUE(space_id,operation_id));
    INSERT INTO commits SELECT space_id,sequence,operation_id,fingerprint,receipt,actor_id FROM new_commits;
    CREATE TABLE revisions (
      space_id TEXT NOT NULL, sequence INTEGER NOT NULL, page_id TEXT NOT NULL, root_hash TEXT NOT NULL,
      PRIMARY KEY(space_id,sequence,page_id),
      FOREIGN KEY(space_id,sequence) REFERENCES commits(space_id,sequence),
      FOREIGN KEY(space_id,page_id,root_hash) REFERENCES roots(space_id,page_id,root_hash));
    INSERT INTO revisions SELECT space_id,sequence,page_id,root_hash FROM new_revisions;
    CREATE INDEX revisions_by_page ON revisions(space_id,page_id,sequence DESC);
    CREATE TABLE protections (
      space_id TEXT NOT NULL, sequence INTEGER NOT NULL, page_id TEXT NOT NULL, context_id TEXT NOT NULL,
      actor_id TEXT NOT NULL, generation INTEGER NOT NULL, base_head TEXT NOT NULL, root_hash TEXT NOT NULL, pending TEXT,
      PRIMARY KEY(space_id,sequence), UNIQUE(space_id,page_id,context_id,actor_id,generation),
      FOREIGN KEY(space_id,sequence) REFERENCES commits(space_id,sequence),
      FOREIGN KEY(space_id,page_id,root_hash) REFERENCES roots(space_id,page_id,root_hash),
      FOREIGN KEY(space_id,page_id,base_head) REFERENCES roots(space_id,page_id,root_hash));
    INSERT INTO protections SELECT space_id,sequence,page_id,context_id,actor_id,generation,base_head,root_hash,pending FROM new_protections;
    DROP TABLE retired_revisions; DROP TABLE new_protections; DROP TABLE new_revisions; DROP TABLE new_commits;
    DROP INDEX page_metadata_daily_day; ALTER TABLE page_metadata DROP COLUMN daily_date; ALTER TABLE page_metadata DROP COLUMN role;
    ALTER TABLE page_metadata DROP COLUMN trashed_at;
    DROP TABLE history_clock; DROP TABLE retired_page_operations; DROP TABLE retired_pages;
    PRAGMA user_version=20; COMMIT;
  `);
  db.close();
  profile = SqliteProfile.reopen(directory);
  const sa = new SpaceService(profile.space(a.spaceId), qualifiedEngine);
  const sb = new SpaceService(profile.space(b.spaceId), qualifiedEngine);
  assert.deepEqual(ok(await execute(a.spaceId, sa, request(a.spaceId))), first);
  assert.deepEqual(ok(await execute(b.spaceId, sb, request(b.spaceId))), { ...second, sequence: 1 });
  const editedA = ok(await execute(a.spaceId, sa, update(a.spaceId, first.head)));
  const editedB = ok(await execute(b.spaceId, sb, update(b.spaceId, second.head)));
  assert.equal(editedA.sequence, 2);
  assert.equal(editedB.sequence, 3);
  profile.close();
  profile = SqliteProfile.reopen(directory);
  assert.equal(profile.space(a.spaceId).load('p', 1).head, first.head);
  assert.equal(profile.space(b.spaceId).load('p', 1).head, second.head);
  assert.equal(profile.space(a.spaceId).load('p').head, editedA.head);
  assert.equal(profile.space(b.spaceId).load('p').head, editedB.head);
});

test('deleting a transfer destination preserves source retries as tombstones without retaining note content', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-transfer-destination-delete-'));
  const directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const a = profile.createSpace('Source'), b = profile.createSpace('Destination');
  const principal = { scopes: ['read', 'write'], peerId: 'transfer-peer' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = command => core.execute({ apiVersion: 1, ...command }, principal);
  let source = new SpaceService(profile.space(a.spaceId), qualifiedEngine);
  const creation = create(a.spaceId);
  // One lower-level atomic receipt can change unrelated notes; moving one
  // must retain the other's revisions without splitting or rewriting receipt.
  const root = qualifiedEngine.create('p','note',creation);
  const companion = qualifiedEngine.create('companion','note',create(a.spaceId,{pageId:'companion'}));
  const saved = await profile.space(a.spaceId).commit(creation,[
    { root, expectedHead:null,links:{} }, { root:companion,expectedHead:null,links:{} },
  ]);

  const folder = ok(await run({ method: 'folder.create', spaceId: a.spaceId, area: 'notes',
    parentFolderId: null, name: 'Transferred', operationId: 'folder' }));
  profile.close();
  const db = new DatabaseSync(join(directory, 'clutter.sqlite'));
  db.prepare('UPDATE page_metadata SET parent_folder_id=? WHERE space_id=? AND page_id=?').run(folder.folderId,a.spaceId,'p');
  db.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  source = new SpaceService(profile.space(a.spaceId), qualifiedEngine);
  ok(await run({ method: 'folder.move', spaceId: a.spaceId, folderId: folder.folderId,
    expectedRevision: folder.revision, destinationSpaceId: b.spaceId, parentFolderId: null, operationId: 'move' }));
  ok(await run({ method: 'space.delete', spaceId: b.spaceId, confirmationName: 'Destination', operationId: 'delete-destination' }));
  code(await source.execute(creation, { ...principal, spaceId: a.spaceId }), 'NOT_FOUND');
  code(await source.execute({ ...creation, content: body('changed') }, { ...principal, spaceId: a.spaceId }), 'OPERATION_ID_REUSED');
  assert.equal(profile.space(a.spaceId).findRoot('p',saved.head), undefined);
  profile.close();
  profile = SqliteProfile.reopen(directory);
  source = new SpaceService(profile.space(a.spaceId), qualifiedEngine);
  code(await source.execute(creation, { ...principal, spaceId: a.spaceId }), 'NOT_FOUND');
  const fresh = ok(await source.execute(create(a.spaceId, { pageId: 'unrelated', operationId: 'fresh' }),
    { ...principal, spaceId: a.spaceId }));
  assert.ok(fresh.sequence > saved.sequence);
});


test('folder copies skip direct and inherited Trash and filter ordering while preserving task values', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-active-copy-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Active copies'), principal = { spaceId, peerId: 'copies', scopes: ['read','write'] };
  let core, service;
  const attach = () => { core = new ProfileSpaces(profile, undefined, qualifiedEngine); service = new SpaceService(profile.space(spaceId), qualifiedEngine); };
  attach();
  const exec = input => { const command = parseCommand({ apiVersion: 1, spaceId, ...input });
    return isProfileCommand(command) ? core.execute(command, principal) : service.execute(command, principal); };
  const folder = (name, parentFolderId = null) => exec({ method: 'folder.create', operationId: 'create-' + name,
    area: 'notes', parentFolderId, name }).then(ok);
  const root = await folder('Work'), active = await folder('Active', root.folderId), trash = await folder('Old', root.folderId);
  const hidden = await folder('Hidden', trash.folderId);
  for (const [pageId, parentFolderId, taskId] of [['active',root.folderId,'keep-task'],['trashed',root.folderId,'discard-task'],['hidden',hidden.folderId,null]]) {
    const content = body('Keep content', pageId);
    if (taskId) content.value.content.push({ type: 'task_block', attrs: { blockId: 'task-slot', indent: 0, parentId: null, taskId } });
    ok(await exec(create(spaceId, { pageId, parentFolderId, operationId: 'create-' + pageId + '-note', content })));
  }
  let task = ok(await exec({ method: 'page.read', pageId: 'keep-task' }));
  ok(await exec({ method: 'task.update', pageId: 'keep-task', expectedHead: task.head, completed: true, operationId: 'complete' }));
  task = ok(await exec({ method: 'page.read', pageId: 'keep-task' }));
  const properties = { due: { type: 'date', value: '2026-12-25' } };
  ok(await exec({ method: 'page.update', pageId: 'keep-task', expectedHead: task.head, operationId: 'due', patch: { properties } }));
  ok(await exec({ method: 'collection.view.update', area: 'notes', parentFolderId: root.folderId, expectedRevision: 0,
    operationId: 'order', sort: { key: 'manual', descending: false }, manualOrder: [
      { resourceType: 'folder', resourceId: active.folderId }, { resourceType: 'folder', resourceId: trash.folderId },
      { resourceType: 'page', resourceId: 'active' }, { resourceType: 'page', resourceId: 'trashed' }] }));
  ok(await exec({ method: 'page.trash', pageId: 'trashed', expectedRevision: 1, operationId: 'trash-note' }));
  ok(await exec({ method: 'folder.trash', folderId: trash.folderId, expectedRevision: 1, operationId: 'trash-folder' }));
  const command = { method: 'folder.duplicate', folderId: root.folderId, expectedRevision: 1, operationId: 'copy' };
  assert.deepEqual(core.affectedPageIds(parseCommand({ apiVersion: 1, spaceId, ...command }), principal).sort(), ['active','keep-task']);
  const result = ok(await exec(command));
  assert.deepEqual(result.folders.map(item => item.sourceId).sort(), [root.folderId,active.folderId].sort());
  assert.deepEqual(result.pages.map(item => item.sourceId).sort(), ['active','keep-task']);
  const copiedTask = ok(await exec({ method: 'page.read', pageId: result.pages.find(item => item.sourceId === 'keep-task').resourceId }));
  assert.equal(copiedTask.task.completed, true); assert.equal(stable(copiedTask.properties), stable(properties));
  const view = profile.listCollectionViews(spaceId, 'notes').find(item => item.parentFolderId === result.resourceId);
  assert.deepEqual(view.manualOrder.map(item => item.resourceId), [
    result.folders.find(item => item.sourceId === active.folderId).resourceId,
    result.pages.find(item => item.sourceId === 'active').resourceId ]);
  assert.equal(profile.listPageMetadata(spaceId).find(item => item.pageId === 'trashed').status, 'trashed');
  assert.equal(profile.listPageMetadata(spaceId).find(item => item.pageId === 'hidden').status, 'trashed');
  assert.deepEqual(core.affectedPageIds(parseCommand({ apiVersion: 1, spaceId, ...command }), principal), []);
  ok(await exec({ method: 'folder.restore', folderId: trash.folderId, expectedRevision: 2, operationId: 'restore' }));
  assert.equal(stable(ok(await exec(command))), stable(result), 'retry preserves the original active-only snapshot');
  const restored = ok(await exec({ ...command, operationId: 'new-copy' }));
  assert.ok(restored.folders.some(item => item.sourceId === hidden.folderId));
  assert.ok(restored.pages.some(item => item.sourceId === 'hidden'));
  assert.ok(restored.pages.every(item => item.sourceId !== 'trashed' && item.sourceId !== 'discard-task'));
  profile.close(); profile = SqliteProfile.reopen(directory); attach();
  assert.equal(stable(ok(await exec(command))), stable(result));
});

test('schema 21 upgrade removes folder-name uniqueness consistently and preserves existing identities', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-folder-names-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Names'), principal = { scopes: ['read', 'write'], peerId: 'names' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine), serial = 0;
  const exec = input => core.execute({ apiVersion: 1, spaceId, operationId: 'name-' + ++serial, ...input }, principal);
  const first = ok(await exec({ method: 'folder.create', name: 'Projects', area: 'notes', parentFolderId: null }));
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  legacy.exec("CREATE UNIQUE INDEX folders_sibling_name ON folders(space_id,area,COALESCE(parent_folder_id,''),name_key); PRAGMA user_version=21;");
  legacy.close();
  profile = SqliteProfile.reopen(directory); core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  assert.equal(profile.listFolders(spaceId, 'notes')[0].folderId, first.folderId);
  const second = ok(await exec({ method: 'folder.create', name: 'Projects', area: 'notes', parentFolderId: null }));
  assert.notEqual(second.folderId, first.folderId);
  const renamed = ok(await exec({ method: 'folder.rename', folderId: second.folderId, expectedRevision: 1, name: ' projects ' }));
  assert.equal(renamed.name, 'projects');
  const parent = ok(await exec({ method: 'folder.create', name: 'Parent', area: 'notes', parentFolderId: null }));
  const child = ok(await exec({ method: 'folder.create', name: 'Projects', area: 'notes', parentFolderId: parent.folderId }));
  const moved = ok(await exec({ method: 'folder.move', folderId: child.folderId, expectedRevision: 1, destinationSpaceId: spaceId, parentFolderId: null }));
  assert.equal(moved.parentFolderId, null);
  const empty = ok(await exec({ method: 'folder.duplicate', folderId: first.folderId, expectedRevision: 1 }));
  assert.equal(empty.pages.length, 0); assert.equal(empty.folders.length, 1);
  profile.close(); profile = SqliteProfile.reopen(directory);
  assert.equal(profile.listFolders(spaceId, 'notes').filter(f => f.name.toLowerCase() === 'projects').length, 3);
});

test('note and folder duplication use fresh identities, root-only names, atomic receipts and real CLI/MCP', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-duplicate-')), directory = join(fixture, 'profile');
  let fail = false, lose = false;
  let profile = SqliteProfile.create(directory, {
    beforeCommit() { if (fail) throw Error('rollback duplication'); },
    afterCommit() { if (lose) { lose = false; throw Error('lost commit reply'); } },
  });
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Copies');
  const principal = { spaceId, peerId: 'copy-peer', scopes: ['read', 'write'] };
  let core, service;
  const attach = () => { core = new ProfileSpaces(profile, undefined, qualifiedEngine);
    service = new SpaceService(profile.space(spaceId), qualifiedEngine); };
  attach();
  const route = { execute(input, actor = principal) { return isProfileCommand(input) ? core.execute(input, actor) : service.execute(input, { ...actor, spaceId }); } };
  const client = new CoreClient(input => route.execute(input));
  const exec = input => client.execute({ apiVersion: 1, spaceId, ...input });
  const folder = ok(await exec({ method: 'folder.create', name: 'Projects', area: 'notes', parentFolderId: null,
    operationId: 'folder', description: 'Keep folder details', icon: { type: 'image', mime: 'image/png', payload: toBase64(screenshotPng(2, 2)) } }));
  const favoriteFolder = ok(await exec({ method: 'folder.update', folderId: folder.folderId, expectedRevision: 1,
    operationId: 'favorite-folder', patch: { favorite: true } }));
  const child = ok(await exec({ method: 'folder.create', name: 'Child', area: 'notes', parentFolderId: folder.folderId, operationId: 'child' }));
  ok(await exec({ method: 'folder.update', folderId: child.folderId, expectedRevision: 1,
    operationId: 'favorite-child', patch: { favorite: true } }));
  const content = body('Keep body', 'Rich title');
  content.value.content[0].content[0].marks = [{ type: 'link', attrs: { href: 'https://example.com' } }];
  content.value.content[1].content.push({ type: 'note_reference', attrs: { pageId: 'p', label: 'Original' } });
  content.value.content.push({ type: 'task_block', attrs: { blockId: 'slot', indent: 0, parentId: null, taskId: 'owned-task' } });
  let original = ok(await exec(create(spaceId, { content, parentFolderId: child.folderId })));
  const task = ok(await exec({ method: 'page.read', pageId: 'owned-task' }));
  ok(await exec({ method: 'task.update', pageId: 'owned-task', expectedHead: task.head, operationId: 'complete', completed: true }));
  const coverImage = screenshotPng(3, 2);
  const preparedImage = ok(await exec({ method: 'media.prepare', pageId: 'p', operationId: 'prepare-image',
    mime: 'image/png', payload: toBase64(coverImage) }));
  const illustrated = structuredClone(content);
  illustrated.value.content.push({ type: 'image_block', attrs: { blockId: 'image', indent: 0, parentId: null,
    attachmentId: 'picture', hash: preparedImage.preparedAsset, name: 'Picture.png' } });
  original = ok(await exec({ method: 'page.update', pageId: 'p', expectedHead: original.head, operationId: 'cover',
    patch: { content: illustrated, cover: { provider: 'upload', name: 'Cover.png', mime: 'image/png', payload: toBase64(coverImage) } } }));
  ok(await exec({ method: 'page.metadata.update', pageId: 'p', expectedRevision: 1, operationId: 'details',
    patch: { description: 'Keep description', favorite: true, icon: { type: 'emoji', emoji: '🍋' } } }));
  ok(await exec({ method: 'collection.view.update', area: 'notes', parentFolderId: child.folderId, expectedRevision: 0,
    operationId: 'sort', sort: { key: 'manual', descending: false }, manualOrder: [{ resourceType: 'page', resourceId: 'p' }] }));
  const before = ok(await exec({ method: 'page.read', pageId: 'p' }));
  const copy = { method: 'page.duplicate', pageId: 'p', expectedHead: before.head, expectedRevision: 2, operationId: 'note-copy' };
  code(await core.execute({ apiVersion: 1, spaceId, ...copy }, { ...principal, scopes: ['read'] }), 'FORBIDDEN');
  code(await exec({ ...copy, expectedRevision: 1 }), 'CONFLICT');
  code(await exec({ ...copy, expectedHead: '0'.repeat(64) }), 'CONFLICT');
  const duplicated = ok(await exec(copy));
  assert.deepEqual(ok(await exec(copy)), duplicated);
  code(await core.execute({ apiVersion: 1, spaceId, ...copy }, { ...principal, peerId: 'another-peer' }), 'OPERATION_NOT_OWNED');
  code(await exec({ ...copy, expectedRevision: 1 }), 'OPERATION_ID_REUSED');
  const snapshot = ok(await exec({ method: 'page.read', pageId: duplicated.resourceId }));
  assert.equal(snapshot.title, 'Copy of Rich title');
  // An untitled note's copy stays untitled (shown with the UI placeholder),
  // instead of storing a bare "Copy of ".
  for (const [pageId, title] of [['untitled', ''], ['blank-title', '   ']]) {
    const blank = ok(await exec(create(spaceId, { pageId, operationId: 'create-' + pageId, content: body('Body', title) })));
    const blankCopy = ok(await exec({ method: 'page.duplicate', pageId, expectedHead: blank.head, expectedRevision: 1,
      operationId: 'copy-' + pageId }));
    const copied = ok(await exec({ method: 'page.read', pageId: blankCopy.resourceId }));
    assert.equal(copied.title.trim(), '', pageId);
    assert.ok(!copied.title.includes('Copy of'), pageId);
  }
  assert.equal(snapshot.content.value.content[0].content[1].marks[0].type, 'link');
  assert.deepEqual(snapshot.content.value.content[1].content, before.content.value.content[1].content);
  assert.notEqual(snapshot.content.value.content[0].attrs.blockId, before.content.value.content[0].attrs.blockId);
  const copiedTaskId = duplicated.pages.find(page => page.sourceId === 'owned-task').resourceId;
  const copiedTask = ok(await exec({ method: 'page.read', pageId: copiedTaskId }));
  assert.equal(copiedTask.task.noteId, duplicated.resourceId);
  assert.equal(copiedTask.task.blockId, snapshot.content.value.content[2].attrs.blockId);
  assert.equal(snapshot.content.value.content[2].attrs.taskId, copiedTaskId);
  assert.equal(copiedTask.task.completed, true);
  assert.notEqual(snapshot.cover.attachmentId, before.cover.attachmentId);
  assert.equal(snapshot.cover.hash, before.cover.hash);
  assert.notEqual(snapshot.content.value.content[3].attrs.attachmentId, 'picture');
  assert.notEqual(snapshot.content.value.content[3].attrs.blockId, 'image');
  assert.equal(snapshot.content.value.content[3].attrs.hash, preparedImage.preparedAsset);
  assert.deepEqual(core.affectedPageIds({ apiVersion: 1, spaceId, ...copy, operationId: 'new-scope' }, principal).sort(), ['owned-task', 'p']);
  assert.deepEqual(core.affectedPageIds({ apiVersion: 1, spaceId, ...copy }, principal), [], 'an accepted retry does not settle the source again');
  const m = profile.listPageMetadata(spaceId).find(page => page.pageId === duplicated.resourceId);
  assert.equal(m.parentFolderId, child.folderId); assert.equal(m.description, 'Keep description');
  assert.equal(m.favorite, false); assert.deepEqual({ ...m.icon }, { type: 'emoji', emoji: '🍋' });
  assert.equal(profile.listPageMetadata(spaceId).find(page => page.pageId === 'p').favorite, true, 'source stays favoured');
  assert.deepEqual(ok(await exec({ method: 'page.read', pageId: 'p' })), before);
  code(await exec({ method: 'page.read', pageId: duplicated.resourceId, atSequence: original.sequence }), 'NOT_FOUND');
  const repeated = ok(await exec({ ...copy, operationId: 'second-copy' }));
  assert.equal(ok(await exec({ method: 'page.read', pageId: repeated.resourceId })).title, snapshot.title);
  const nested = ok(await exec({ ...copy, pageId: duplicated.resourceId, expectedHead: snapshot.head, expectedRevision: 1, operationId: 'copy-of-copy' }));
  assert.equal(ok(await exec({ method: 'page.read', pageId: nested.resourceId })).title, 'Copy of Copy of Rich title');
  ok(await exec(create(spaceId, { pageId: 'trashed-child', parentFolderId: child.folderId,
    operationId: 'create-trashed-child', content: body('Omit from copies') })));
  ok(await exec({ method: 'page.trash', pageId: 'trashed-child', expectedRevision: 1, operationId: 'trash-child' }));
  const folderCommand = { method: 'folder.duplicate', folderId: folder.folderId, expectedRevision: favoriteFolder.revision, operationId: 'folder-copy' };
  const { runHumanCli } = await import('../src/cli.mjs');
  let out = '';
  const human = await runHumanCli(['folders', 'duplicate', folder.folderId, '--space', spaceId, '--revision', String(favoriteFolder.revision), '--operation-id', folderCommand.operationId, '--json'],
    { connect: async () => client, input: { isTTY: false }, output: { write: value => { out += value; } }, errorOutput: { write: value => assert.fail(value) } });
  assert.equal(human.ok, true);
  const tree = JSON.parse(out), rows = profile.listFolders(spaceId, 'notes');
  assert.ok(tree.pages.every(page => page.sourceId !== 'trashed-child'), 'human CLI skips trashed children');
  let noteOut = '';
  const humanNote = await runHumanCli(['pages', 'duplicate', 'p', '--space', spaceId, '--head', before.head,
    '--revision', '2', '--operation-id', copy.operationId, '--json'],
    { connect: async () => client, input: { isTTY: false }, output: { write: value => { noteOut += value; } }, errorOutput: { write: value => assert.fail(value) } });
  assert.equal(humanNote.ok, true);
  assert.equal(stable(JSON.parse(noteOut)), stable(duplicated), 'human note duplicate replays the same Core command');
  assert.equal(rows.find(f => f.folderId === tree.resourceId).name, 'Copy of Projects');
  assert.equal(rows.find(f => f.folderId === tree.folders.find(f => f.sourceId === child.folderId).resourceId).name, 'Child');
  assert.ok(tree.folders.every(item => rows.find(folder => folder.folderId === item.resourceId).favorite === false), 'all copied folders start unfavoured');
  assert.ok([folder.folderId, child.folderId].every(id => rows.find(folder => folder.folderId === id).favorite === true), 'source folder favorites remain');
  const copiedIds = new Set(tree.pages.map(item => item.resourceId));
  assert.ok(profile.listPageMetadata(spaceId).filter(page => copiedIds.has(page.pageId)).every(page => page.favorite === false), 'child notes start unfavoured');
  const copiedNote = tree.pages.find(page => page.sourceId === 'p').resourceId;
  assert.equal(ok(await exec({ method: 'page.read', pageId: copiedNote })).title, 'Rich title');
  const copiedView = profile.listCollectionViews(spaceId, 'notes').find(view => view.parentFolderId === tree.folders.find(f => f.sourceId === child.folderId).resourceId);
  assert.equal(copiedView.manualOrder[0].resourceId, copiedNote);
  const frames = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'copies', version: '1' }, capabilities: {} } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'clutter_folder_duplicate', arguments: { spaceId, folderId: folder.folderId, expectedRevision: favoriteFolder.revision, operationId: 'mcp-copy' } } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'clutter_page_duplicate', arguments: { spaceId, pageId: 'p', expectedHead: before.head, expectedRevision: 2, operationId: copy.operationId } } },
  ];
  const result = await processRun([join(here, 'fixtures/stdio-entry.mjs'), 'mcp'], frames.map(JSON.stringify).join('\n') + '\n', route, principal);
  assert.equal(result.exit, 0, result.err);
  const named = JSON.parse(result.out.trim().split('\n').map(JSON.parse).find(row => row.id === 2).result.content[0].text);
  const namedNote = JSON.parse(result.out.trim().split('\n').map(JSON.parse).find(row => row.id === 3).result.content[0].text);
  assert.equal(stable(ok(namedNote)), stable(duplicated), 'named note duplicate replays the same Core command');
  const secondTree = ok(named); assert.notEqual(secondTree.resourceId, tree.resourceId);
  assert.ok(secondTree.pages.every(page => page.sourceId !== 'trashed-child'), 'named MCP uses the same active-only selection');
  assert.equal(profile.listFolders(spaceId, 'notes').filter(f => f.name === 'Copy of Projects').length, 2);
  fail = true;
  const folderCount = profile.listFolders(spaceId, 'notes').length, pageCount = profile.space(spaceId).list('', 100).length;
  code(await exec({ ...folderCommand, operationId: 'rollback' }), 'INTERNAL_ERROR');
  assert.equal(profile.listFolders(spaceId, 'notes').length, folderCount);
  assert.equal(profile.space(spaceId).list('', 100).length, pageCount);
  fail = false;
  ok(await exec({ ...folderCommand, operationId: 'rollback' }));
  lose = true;
  const uncertain = { ...copy, operationId: 'unknown' };
  code(await exec(uncertain), 'OUTCOME_UNKNOWN');
  profile.close(); profile = SqliteProfile.reopen(directory); attach();
  const recovered = ok(await exec(uncertain));
  assert.deepEqual(ok(await exec(uncertain)), recovered);
  assert.equal(stable(ok(await exec(folderCommand))), stable(tree));
  assert.deepEqual(ok(await exec({ method: 'page.read', pageId: 'p' })), before);
  const dates = profile.listResourceMetadata(spaceId);
  assert.equal(dates.find(item => item.resourceId === tree.resourceId).lastOpenedAt, null);
  const trashed = ok(await exec({ method: 'page.trash', pageId: 'p', expectedRevision: 2, operationId: 'trash-source' }));
  ok(await exec({ method: 'page.delete', pageId: 'p', expectedRevision: trashed.revision, expectedHead: before.head, confirm: true, operationId: 'purge-source' }));
  const retainedMedia = ok(await exec({ method: 'media.read', pageId: duplicated.resourceId, attachmentId: snapshot.cover.attachmentId }));
  assert.equal(retainedMedia.payload, toBase64(coverImage), 'source purge cannot remove copied media');
  assert.equal(stable(ok(await exec(copy))), stable(duplicated), 'replay does not re-read a deleted source or create another copy');
});

test('a duplicated note with an uploaded icon can be trashed and permanently deleted without harming other copies', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-copy-delete-'));
  let profile = SqliteProfile.create(join(fixture, 'profile'));
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Delete copies'), principal = { spaceId, peerId: 'copies', scopes: ['read','write'] };
  let core, service;
  const attach = () => { core = new ProfileSpaces(profile, undefined, qualifiedEngine); service = new SpaceService(profile.space(spaceId), qualifiedEngine); };
  attach();
  const exec = input => { const command = parseCommand({ apiVersion: 1, spaceId, ...input });
    return isProfileCommand(command) ? core.execute(command, principal) : service.execute(command, principal); };
  ok(await exec(create(spaceId)));
  let page = ok(await exec({ method: 'page.read', pageId: 'p' }));
  ok(await exec({ method: 'page.update', pageId: 'p', expectedHead: page.head, operationId: 'cover',
    patch: { cover: { provider: 'link', src: 'https://images.unsplash.com/photo-1?w=1080' } } }));
  const icon = ok(await exec({ method: 'page.metadata.update', pageId: 'p', expectedRevision: 1, operationId: 'icon',
    patch: { favorite: true, icon: { type: 'image', mime: 'image/png', payload: toBase64(screenshotPng(3, 3)) } } }));
  // A persisted sort fingerprint may contain an absent optional value. It is
  // an opaque replay identity, not JSON to parse while deleting other records.
  const sort = { method: 'collection.view.update', area: 'notes', parentFolderId: null,
    expectedRevision: 0, sort: { key: 'created', descending: true }, operationId: 'sort-before-delete' };
  ok(await exec(sort));
  const copies = [];
  let id = 'p';
  for (let index = 0; index < 3; index++) {
    page = ok(await exec({ method: 'page.read', pageId: id }));
    const metadata = profile.listPageMetadata(spaceId).find(item => item.pageId === id);
    const command = { method: 'page.duplicate', pageId: id, expectedHead: page.head, expectedRevision: metadata.revision, operationId: 'copy-' + index };
    const copy = ok(await exec(command)); copies.push({ command, copy }); id = copy.resourceId;
  }
  page = ok(await exec({ method: 'page.read', pageId: id }));
  const trashed = ok(await exec({ method: 'page.trash', pageId: id, expectedRevision: 1, operationId: 'trash' }));
  const deletion = { method: 'page.delete', pageId: id, expectedRevision: trashed.revision, expectedHead: page.head, confirm: true, operationId: 'delete' };
  const result = ok(await exec(deletion));
  assert.equal(stable(ok(await exec(sort)).sort), stable(sort.sort));
  assert.deepEqual(ok(await exec(deletion)), result);
  for (const pageId of ['p', ...copies.slice(0, -1).map(item => item.copy.resourceId)]) {
    assert.equal(ok(await exec({ method: 'page.read', pageId })).cover.src, page.cover.src);
    const read = profile.readPageIcon(spaceId, pageId, icon.icon.hash);
    assert.equal(read.bytes.length, icon.icon.bytes);
  }
  assert.deepEqual(ok(await exec(copies.at(-1).command)), copies.at(-1).copy);
  code(await exec({ method: 'page.read', pageId: id }), 'NOT_FOUND');
  profile.close(); profile = SqliteProfile.reopen(join(fixture, 'profile')); attach();
  assert.deepEqual(ok(await exec(deletion)), result);
});

test('Note placement and lifecycle are atomic, guarded and retain history and owned tasks through peers',async t=>{
  const fixture=mkdtempSync(join(realpathSync(tmpdir()),'clutter-note-complete-')),directory=join(fixture,'profile');
  let profile=SqliteProfile.create(directory);t.after(()=>{profile.close();rmSync(fixture,{recursive:true,force:true});});
  const a=profile.createSpace('A'),b=profile.createSpace('B'),principal={scopes:['read','write'],peerId:'note-peer'};
  let core=new ProfileSpaces(profile,undefined,qualifiedEngine),services=new Map();
  const run=command=>isProfileCommand(parseCommand(command))?core.execute(command,principal):(()=>{
    if(!services.has(command.spaceId))services.set(command.spaceId,new SpaceService(profile.space(command.spaceId),qualifiedEngine,{newGrant:()=>crypto.randomUUID()}));
    return services.get(command.spaceId).execute(command,{...principal,spaceId:command.spaceId});
  })();
  const client=new CoreClient(run),exec=command=>client.execute({apiVersion:1,...command});
  const folder=ok(await exec({method:'folder.create',spaceId:a.spaceId,area:'notes',parentFolderId:null,name:'Folder',operationId:'folder'}));
  const content=body();content.value.content.push({type:'task_block',attrs:{blockId:'slot',indent:0,parentId:null,taskId:'owned'}});
  const creation=create(a.spaceId,{parentFolderId:folder.folderId,content});const created=ok(await exec(creation));
  assert.equal(profile.listPageMetadata(a.spaceId)[0].parentFolderId,folder.folderId);
  const read={method:'page.read',spaceId:a.spaceId,pageId:'p'},before=ok(await exec(read));
  const view=ok(await exec({method:'collection.view.update',spaceId:a.spaceId,area:'notes',parentFolderId:folder.folderId,expectedRevision:0,operationId:'order',sort:{key:'manual',descending:false},manualOrder:[{resourceType:'page',resourceId:'p'}]}));
  assert.equal(view.manualOrder[0].resourceId,'p');
  const childA=ok(await exec({method:'folder.create',spaceId:a.spaceId,area:'notes',parentFolderId:folder.folderId,name:'A child',operationId:'child-a'}));
  const childB=ok(await exec({method:'folder.create',spaceId:a.spaceId,area:'notes',parentFolderId:folder.folderId,name:'B child',operationId:'child-b'}));
  ok(await exec({method:'folder.move',spaceId:a.spaceId,folderId:childB.folderId,expectedRevision:childB.revision,destinationSpaceId:a.spaceId,parentFolderId:folder.folderId,operationId:'mixed-order',position:{anchorFolderId:childA.folderId,edge:'before',expectedViewRevision:view.revision}}));
  assert.deepEqual(JSON.parse(JSON.stringify(profile.listCollectionViews(a.spaceId,'notes')[0].manualOrder)),[{resourceType:'page',resourceId:'p'},{resourceType:'folder',resourceId:childB.folderId},{resourceType:'folder',resourceId:childA.folderId}], 'folder positioning preserves actual note siblings');
  const trash={method:'page.trash',spaceId:a.spaceId,pageId:'p',expectedRevision:1,operationId:'trash'};
  code(await core.execute({apiVersion:1,...trash},{...principal,scopes:['read']}),'FORBIDDEN');
  const trashed=ok(await exec(trash));assert.equal(trashed.status,'trashed');assert.ok(trashed.trashedAt);
  assert.deepEqual(ok(await exec(trash)),trashed);
  assert.deepEqual(ok(await exec(read)),before);
  code(await exec(update(a.spaceId,created.head)),'PAGE_TRASHED');
  const owned=ok(await exec({...read,pageId:'owned'}));
  code(await exec({method:'task.update',spaceId:a.spaceId,pageId:'owned',expectedHead:owned.head,operationId:'complete',completed:true}),'PAGE_TRASHED');
  const restored=ok(await exec({...trash,method:'page.restore',expectedRevision:2,operationId:'restore'}));assert.equal(restored.status,undefined);
  const move={method:'page.move',spaceId:a.spaceId,pageId:'p',expectedRevision:3,expectedHead:created.head,destinationSpaceId:b.spaceId,parentFolderId:null,operationId:'move'};
  const moved=ok(await exec(move));assert.equal(moved.spaceId,b.spaceId);assert.equal(moved.parentFolderId,null);
  assert.ok(profile.listCollectionViews(a.spaceId,'notes')[0].manualOrder.every(item=>item.resourceId!=='p'),'moving removes the old manual sibling reference');
  assert.deepEqual(ok(await exec(move)),moved);code(await exec(read),'NOT_FOUND');
  assert.equal(ok(await exec({...read,spaceId:b.spaceId,atSequence:created.sequence})).head,created.head);
  ok(await exec({method:'space.delete',spaceId:a.spaceId,confirmationName:'A',operationId:'delete-a'}));
  profile.close();profile=SqliteProfile.reopen(directory);core=new ProfileSpaces(profile,undefined,qualifiedEngine);services=new Map();
  assert.equal(ok(await exec({...read,spaceId:b.spaceId})).head,created.head);
  const trashedAgain=ok(await exec({...trash,spaceId:b.spaceId,expectedRevision:moved.revision,operationId:'trash-b'}));
  const deletion={method:'page.delete',spaceId:b.spaceId,pageId:'p',expectedRevision:trashedAgain.revision,expectedHead:created.head,confirm:true,operationId:'delete-note'};
  const deleted=ok(await exec(deletion));assert.deepEqual([...deleted.pageIds].sort(),['owned','p']);assert.deepEqual(ok(await exec(deletion)),deleted);
  code(await exec({...read,spaceId:b.spaceId}),'NOT_FOUND');
  code(await exec(create(b.spaceId,{operationId:'resurrect'})),'PAGE_DELETED');
  profile.close();profile=SqliteProfile.reopen(directory);assert.equal(profile.space(b.spaceId).findRoot('p',created.head),undefined);
});

test('folder purge treats sort fingerprints as opaque and preserves duplicate replay after reopen', async t => {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-sort-purge-'));
  let profile = SqliteProfile.create(join(directory, 'profile'));
  t.after(() => { profile.close(); rmSync(directory, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Sort receipts');
  const principal = { peerId: 'ui', scopes: ['read', 'write'] };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const exec = input => core.execute({ apiVersion: 1, spaceId, ...input }, principal);
  const folder = ok(await exec({ method: 'folder.create', area: 'notes', name: 'Original', parentFolderId: null, operationId: 'folder' }));
  const duplicate = { method: 'folder.duplicate', folderId: folder.folderId, expectedRevision: 1, operationId: 'copy' };
  const copy = ok(await exec(duplicate));
  ok(await exec({ method: 'collection.view.update', area: 'notes', parentFolderId: copy.resourceId,
    expectedRevision: 0, sort: { key: 'created', descending: true }, operationId: 'sort' }));
  const trashed = ok(await exec({ method: 'folder.trash', folderId: copy.resourceId, expectedRevision: 1, operationId: 'trash' }));
  const deletion = { method: 'folder.delete', folderId: copy.resourceId, expectedRevision: trashed.revision,
    confirmationName: 'Copy of Original', operationId: 'delete' };
  const deleted = ok(await exec(deletion));
  assert.deepEqual(ok(await exec(duplicate)), copy);
  assert.equal(ok(await exec({ method: 'folder.list', area: 'notes', status: 'all' })).folders.length, 1);
  profile.close(); profile = SqliteProfile.reopen(join(directory, 'profile'));
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  assert.deepEqual(ok(await exec(deletion)), deleted);
  assert.deepEqual(ok(await exec(duplicate)), copy);
});

// Core results are null-prototype objects: compare their JSON.
const sameJson = (actual, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)), message);

test('a folder view saves property choices through the shared Core, keeps them across sort and order changes, replays and copies with a duplicate', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-properties-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Properties'), principal = { scopes: ['read', 'write'], peerId: 'properties' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, area: 'notes', ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  const views = async () => ok(await run({ method: 'collection.view.list' })).views;
  const view = async () => (await views()).find(item => item.parentFolderId === folder.folderId);
  const update = (extra, revision, operationId) => run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: revision, operationId, ...extra });
  assert.equal(await view(), undefined, 'no saved view: the default applies');

  // Property choices alone create the view, starting from the default sort (Last edited, newest first).
  const shown = ok(await update({ properties: { visibility: { opened: true, cover: false } } }, 0, 'show-opened'));
  sameJson(shown.properties, { visibility: { opened: true, cover: false } });
  sameJson(shown.sort, { key: 'updated', descending: true });
  assert.equal(shown.revision, 1);
  sameJson((await view()).properties, { visibility: { opened: true, cover: false } });
  // The same request replays exactly; a changed one under the same operation id is refused.
  sameJson(ok(await update({ properties: { visibility: { opened: true, cover: false } } }, 0, 'show-opened')), shown);
  code(await update({ properties: { visibility: { opened: true } } }, 0, 'show-opened'), 'OPERATION_ID_REUSED');
  code(await update({ properties: { visibility: { created: true } } }, 0, 'stale'), 'CONFLICT');

  // A sort or a manual order change keeps the saved choices (an omitted field is unchanged).
  const sorted = ok(await update({ sort: { key: 'name', descending: false } }, 1, 'sort'));
  sameJson(sorted.properties, shown.properties); assert.equal(sorted.sort.key, 'name');
  const manual = ok(await update({ sort: { key: 'manual', descending: false }, manualOrder: [] }, 2, 'manual'));
  sameJson(manual.properties, shown.properties);

  // The whole object replaces the choices, and one shape serves every layout.
  const replaced = ok(await update({ properties: { visibility: { description: false }, order: ['cover', 'name'] } }, 3, 'replace'));
  sameJson(replaced.properties, { visibility: { description: false }, order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] });
  assert.equal(replaced.sort.key, 'manual', 'changing only properties leaves the sort alone');

  // An empty visibility or order is not stored, and null clears every choice; "no choices" has one stored form.
  sameJson(ok(await update({ properties: { visibility: {}, order: [] } }, 4, 'empty')).properties ?? null, null);
  ok(await update({ properties: { visibility: { description: false } } }, 5, 'again-hidden'));
  const cleared = ok(await update({ properties: null }, 6, 'clear'));
  assert.equal('properties' in cleared, false);
  assert.equal('properties' in (await view()), false);
  assert.equal(cleared.sort.key, 'manual');

  // Only known layouts and property ids are accepted, and an update must change something.
  for (const properties of [{ visibility: { size: true } }, { visibility: { cover: 'yes' } }, { visibility: { toString: true } }, { order: ['size'] }, { table: { opened: true } }])
    code(await update({ properties }, 7, 'invalid'), 'INVALID_REQUEST');
  code(await update({}, 7, 'nothing'), 'INVALID_REQUEST');
  code(await core.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'collection.view.update', parentFolderId: folder.folderId,
    expectedRevision: 7, operationId: 'read-only', properties: { visibility: { opened: true } } }, { ...principal, scopes: ['read'] }), 'FORBIDDEN');

  // A folder copy carries its property choices, and they survive a restart.
  ok(await update({ properties: { visibility: { opened: true } } }, 7, 'again'));
  // The shared client validates the reply of a properties-only request (it names no sort) and of a clear.
  const client = new CoreClient(command => core.execute(command, principal));
  const viaClient = ok(await client.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'collection.view.update', parentFolderId: folder.folderId,
    expectedRevision: 8, operationId: 'client-props', properties: { visibility: { created: true } } }));
  sameJson(viaClient.properties, { visibility: { created: true } });
  assert.equal('properties' in ok(await client.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'collection.view.update', parentFolderId: folder.folderId,
    expectedRevision: 9, operationId: 'client-clear', properties: null })), false);
  ok(await update({ properties: { visibility: { opened: true } } }, 10, 'client-restore'));
  const duplicated = ok(await core.execute({ apiVersion: 1, spaceId, method: 'folder.duplicate', folderId: folder.folderId, expectedRevision: 1, operationId: 'duplicate' }, principal));
  const copyId = duplicated.folders.find(item => item.sourceId === folder.folderId).resourceId;
  sameJson((await views()).find(item => item.parentFolderId === copyId).properties, { visibility: { opened: true } });
  profile.close(); profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  sameJson((await view()).properties, { visibility: { opened: true } });
});

test('Core stores only effective property overrides and retains distinct request receipts', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-canonical-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Canonical'), principal = { scopes: ['read', 'write'], peerId: 'canonical' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const client = new CoreClient(command => core.execute(command, principal));
  const base = { apiVersion: 1, spaceId, area: 'unsorted', parentFolderId: null };
  const update = { ...base, method: 'collection.view.update', operationId: 'inert', expectedRevision: 0,
    properties: { visibility: { name: false, description: true, opened: false }, order: ['name', 'description', 'created', 'updated', 'opened', 'cover'] } };
  const inert = ok(await client.execute(update));
  assert.equal('properties' in inert, false);
  const read = async () => ok(await client.execute({ apiVersion: 1, spaceId, area: 'unsorted', method: 'collection.view.list' })).views[0];
  assert.equal('properties' in await read(), false);
  const real = { ...base, method: 'collection.view.update', operationId: 'real', expectedRevision: 1,
    properties: { visibility: { name: false, description: false, cover: true }, order: ['cover'] } };
  const accepted = ok(await client.execute(real));
  sameJson(accepted.properties, { visibility: { description: false }, order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] });
  sameJson(ok(await client.execute(update)), inert, 'an older operation replays its original result');
  code(await client.execute({ ...update, properties: null }), 'OPERATION_ID_REUSED');
  sameJson((await read()).properties, accepted.properties);
  profile.close(); profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  sameJson((await read()).properties, accepted.properties);
  sameJson(ok(await client.execute(real)), accepted);
});

test('partial collection property choices preserve unrelated settings and exact CLI retries', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-patch-'));
  const profile = SqliteProfile.create(join(fixture, 'profile'));
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Property patches');
  const principal = { scopes: ['read', 'write'], peerId: 'partial-properties' };
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const client = new CoreClient(command => core.execute(command, principal));
  const folder = ok(await client.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'folder.create',
    parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  const base = { apiVersion: 1, spaceId, area: 'notes', parentFolderId: folder.folderId, method: 'collection.view.update' };
  const patch = (changes, revision, operationId) => client.execute({ ...base, expectedRevision: revision, operationId, ...changes });
  const read = async () => ok(await client.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'collection.view.list' }))
    .views.find(view => view.parentFolderId === folder.folderId);
  const { runHumanCli } = await import('../src/cli.mjs');
  async function human(args) {
    let out = '', err = '';
    const reply = await runHumanCli(['folders', 'set-properties', '--space', spaceId, '--parent', folder.folderId, ...args, '--json'], {
      connect: async () => client, input: { isTTY: false }, output: { write: value => { out += value; } },
      errorOutput: { write: value => { err += value; } },
    });
    assert.equal(reply.ok, true, err + out);
    return JSON.parse(out);
  }
  const original = ['--hide', 'cover', '--revision', '0', '--operation-id', 'first'];
  const first = await human(original);
  sameJson(first.properties, { visibility: { cover: false } });
  const second = ok(await patch({ propertiesPatch: { visibility: { opened: true }, order: ['cover'] } }, 1, 'second'));
  sameJson(second.properties, { visibility: { opened: true, cover: false },
    order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] });
  sameJson(await human(original), first, 'a CLI retry must reproduce the original request, not merge a newer view');
  sameJson((await read()).properties, second.properties);
  code(await patch({ propertiesPatch: { visibility: { cover: true } } }, 0, 'first'), 'OPERATION_ID_REUSED');
  code(await patch({ propertiesPatch: { visibility: { cover: true } } }, 0, 'stale'), 'CONFLICT');
  code(await patch({ properties: null, propertiesPatch: { order: [] } }, 2, 'combined'), 'INVALID_REQUEST');
  code(await patch({ propertiesPatch: {} }, 2, 'empty'), 'INVALID_REQUEST');
  const defaultOrder = await human(['--order', '', '--revision', '2', '--operation-id', 'default-order']);
  sameJson(defaultOrder.properties, { visibility: { opened: true, cover: false } });
  const restored = ok(await patch({ propertiesPatch: { visibility: { cover: true, name: false } } }, 3, 'default-visibility'));
  sameJson(restored.properties, { visibility: { opened: true } });
  const legacy = ok(await patch({ properties: { visibility: { description: false } } }, 4, 'legacy'));
  const latest = ok(await patch({ propertiesPatch: { visibility: { opened: true } } }, 5, 'latest'));
  sameJson(ok(await patch({ properties: { visibility: { description: false } } }, 4, 'legacy')), legacy);
  sameJson((await read()).properties, latest.properties);
});

test('retained UI collection intent retries the admitted revision even after a newer projection', async () => {
  const { WindowWorkspace } = await import('../../ui/src/window-workspace.mjs');
  const input = { apiVersion: 1, method: 'collection.view.update', spaceId: 'space', area: 'notes',
    parentFolderId: 'folder', expectedRevision: 1, propertiesPatch: { visibility: { opened: true } } };
  const command = { ...input, operationId: 'retained' };
  const target = 'view:folder';
  const writes = [];
  const receipt = { parentFolderId: 'folder', revision: 2, properties: { visibility: { opened: true } }, operationId: 'retained' };
  const model = Object.assign(Object.create(WindowWorkspace.prototype), {
    spaceId: 'space', frozen: false, folderListVersion: 0,
    collectionViews: [{ parentFolderId: 'folder', revision: 3, properties: { visibility: { opened: true, cover: false } } }],
    resourceWrites: new Map([[target, { input, command, uncertain: true }]]),
    client: { execute: async value => { writes.push(value); return { ok: true, value: receipt }; } },
    refreshFolders: async () => {}, refreshResourceState: async () => {},
  });
  await assert.rejects(model.setCollectionProperty('folder', 'cover', false), /Retry the previous change/);
  assert.equal(writes.length, 0);
  await model.setCollectionProperty('folder', 'opened', true);
  assert.deepEqual(writes, [command]);
  assert.equal(model.resourceWrites.has(target), false);
});

test('choices saved per layout before the layouts shared them are read as the folder layout choices', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-properties-legacy-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Legacy'), principal = { scopes: ['read', 'write'], peerId: 'legacy' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, area: 'notes', ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  ok(await run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: 0, operationId: 'list', layout: 'list', sort: { key: 'name', descending: false } }));
  profile.close();
  const raw = new DatabaseSync(join(directory, 'clutter.sqlite'));
  raw.prepare('UPDATE collection_views SET properties=?').run(JSON.stringify({ table: { opened: true }, list: { created: true }, order: { list: ['updated', 'name'] } }));
  raw.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const views = ok(await run({ method: 'collection.view.list' })).views;
  sameJson(views.find(item => item.parentFolderId === folder.folderId).properties, { visibility: { created: true }, order: ['updated', 'name', 'description', 'created', 'opened', 'cover'] });
});


test('schema 25 upgrade adds the property choices column to an existing schema 24 store without touching saved views', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-properties-upgrade-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Upgrade'), principal = { scopes: ['read', 'write'], peerId: 'upgrade' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, area: 'notes', ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  const saved = ok(await run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: 0, operationId: 'sort', sort: { key: 'name', descending: false } }));
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  legacy.exec('ALTER TABLE collection_views DROP COLUMN properties; PRAGMA user_version=24;');
  assert.equal(legacy.prepare('PRAGMA table_info(collection_views)').all().some(row => row.name === 'properties'), false, 'the fixture really is the old shape');
  legacy.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const list = async () => ok(await core.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'collection.view.list' }, principal)).views;
  const { operationId: _receipt, ...savedView } = JSON.parse(JSON.stringify(saved));
  sameJson((await list())[0], savedView, 'an existing view reads back exactly as before');
  const updated = ok(await run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: 1, operationId: 'props', properties: { visibility: { created: true } } }));
  sameJson(updated.properties, { visibility: { created: true } }); assert.equal(updated.sort.key, 'name');
  profile.close();
  const check = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 28);
  assert.equal(check.prepare('PRAGMA table_info(collection_views)').all().some(row => row.name === 'properties'), true);
  check.close();
  profile = SqliteProfile.reopen(directory);
});

test('a folder view saves its layout through the shared Core, keeps it across sort and property changes, replays, clears and copies with a duplicate', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-layout-')), directory = join(fixture, 'profile');
  const profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Layout'), principal = { scopes: ['read', 'write'], peerId: 'layout' };
  const core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, area: 'notes', ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  const view = async () => ok(await run({ method: 'collection.view.list' })).views.find(item => item.parentFolderId === folder.folderId);
  const update = (extra, revision, operationId) => run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: revision, operationId, ...extra });
  assert.equal(await view(), undefined, 'no saved view: the folder opens in its default layout');

  // A layout alone creates the view, starting from the default sort.
  const listed = ok(await update({ layout: 'list' }, 0, 'list'));
  assert.equal(listed.layout, 'list'); sameJson(listed.sort, { key: 'updated', descending: true }); assert.equal(listed.revision, 1);
  assert.equal((await view()).layout, 'list');
  sameJson(ok(await update({ layout: 'list' }, 0, 'list')), listed, 'the same request replays exactly');
  code(await update({ layout: 'table' }, 0, 'list'), 'OPERATION_ID_REUSED');
  code(await update({ layout: 'table' }, 0, 'stale'), 'CONFLICT');

  // Sort and property changes keep the layout; a layout change keeps the sort and the properties.
  const sorted = ok(await update({ sort: { key: 'name', descending: false } }, 1, 'sort'));
  assert.equal(sorted.layout, 'list');
  const shown = ok(await update({ properties: { visibility: { created: true } } }, 2, 'props'));
  assert.equal(shown.layout, 'list'); sameJson(shown.properties, { visibility: { created: true } });
  const table = ok(await update({ layout: 'table' }, 3, 'table'));
  assert.equal(table.layout, 'table'); assert.equal(table.sort.key, 'name'); sameJson(table.properties, { visibility: { created: true } });

  // Null returns to the default (no stored layout); an unknown layout and an empty update are refused.
  const cleared = ok(await update({ layout: null }, 4, 'clear'));
  assert.equal(cleared.layout, undefined); assert.equal('layout' in (await view()), false);
  code(await update({ layout: 'board' }, 5, 'bad'), 'INVALID_REQUEST');
  code(await update({}, 5, 'empty'), 'INVALID_REQUEST');

  // A folder copy carries the layout.
  ok(await update({ layout: 'list' }, 5, 'list-again'));
  const copy = ok(await core.execute({ apiVersion: 1, spaceId, method: 'folder.duplicate', folderId: folder.folderId, expectedRevision: folder.revision, operationId: 'copy' }, principal));
  const copyId = copy.folders.find(item => item.sourceId === folder.folderId).resourceId;
  const copied = ok(await run({ method: 'collection.view.list' })).views.find(item => item.parentFolderId === copyId);
  assert.equal(copied?.layout, 'list');
});

test('a folder view saves a property order through the shared Core, keeps it across other changes and a restart, clears it and copies it with a duplicate', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-order-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Order'), principal = { scopes: ['read', 'write'], peerId: 'order' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, area: 'notes', ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  const view = async () => ok(await run({ method: 'collection.view.list' })).views.find(item => item.parentFolderId === folder.folderId);
  const update = (extra, revision, operationId) => run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: revision, operationId, ...extra });

  // An order is part of the saved property choices, so it creates the view like any other choice.
  const ordered = ok(await update({ properties: { order: ['cover', 'updated', 'name'] } }, 0, 'order'));
  sameJson(ordered.properties, { order: ['cover', 'updated', 'name', 'description', 'created', 'opened'] });
  sameJson(ok(await update({ properties: { order: ['cover', 'updated', 'name'] } }, 0, 'order')), ordered, 'the same request replays exactly');
  code(await update({ properties: { order: ['name'] } }, 0, 'order'), 'OPERATION_ID_REUSED');
  // Other changes keep it, and it sits beside the show or hide choices.
  const sorted = ok(await update({ sort: { key: 'name', descending: false } }, 1, 'sort'));
  sameJson(sorted.properties, ordered.properties);
  const both = ok(await update({ properties: { visibility: { created: true }, order: ['cover', 'updated', 'name'] } }, 2, 'both'));
  sameJson(both.properties, { visibility: { created: true }, order: ['cover', 'updated', 'name', 'description', 'created', 'opened'] });
  // An empty order is dropped, repeated ids collapse, and only known property ids are accepted.
  assert.equal(ok(await update({ properties: { order: ['name', 'name'] } }, 3, 'tidy')).properties, undefined);
  for (const properties of [{ order: ['size'] }, { order: { table: ['name'] } }, { order: 'name' }, { order: ['toString'] }])
    code(await update({ properties }, 4, 'invalid'), 'INVALID_REQUEST');

  // The order survives closing and reopening the store: it is saved with the Space, not held by the window.
  ok(await update({ properties: { order: ['cover', 'updated', 'name'] } }, 4, 'again'));
  profile.close();
  const raw = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.match(String(raw.prepare('SELECT properties FROM collection_views').get().properties), /"order"/, 'it is in the database file, so a copied or synced file carries it');
  raw.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  sameJson((await view()).properties, { order: ['cover', 'updated', 'name', 'description', 'created', 'opened'] }, 'the order is there after a restart');

  // A folder copy carries it; null clears it with every other property choice.
  const copy = ok(await core.execute({ apiVersion: 1, spaceId, method: 'folder.duplicate', folderId: folder.folderId, expectedRevision: folder.revision, operationId: 'copy' }, principal));
  const copyId = copy.folders.find(item => item.sourceId === folder.folderId).resourceId;
  sameJson(ok(await run({ method: 'collection.view.list' })).views.find(item => item.parentFolderId === copyId)?.properties, { order: ['cover', 'updated', 'name', 'description', 'created', 'opened'] });
  const cleared = ok(await update({ properties: null }, 5, 'clear'));
  assert.equal('properties' in cleared, false);
});

test('schema 26 upgrade adds the layout column to an existing schema 25 store without touching saved views', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-layout-upgrade-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Upgrade'), principal = { scopes: ['read', 'write'], peerId: 'upgrade' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, area: 'notes', ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  const saved = ok(await run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: 0, operationId: 'props', properties: { visibility: { created: true } } }));
  profile.close();
  const legacy = new DatabaseSync(join(directory, 'clutter.sqlite'));
  legacy.exec('ALTER TABLE collection_views DROP COLUMN layout; PRAGMA user_version=25;');
  assert.equal(legacy.prepare('PRAGMA table_info(collection_views)').all().some(row => row.name === 'layout'), false, 'the fixture really is the old shape');
  legacy.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const list = async () => ok(await core.execute({ apiVersion: 1, spaceId, area: 'notes', method: 'collection.view.list' }, principal)).views;
  const { operationId: _receipt, ...savedView } = JSON.parse(JSON.stringify(saved));
  sameJson((await list())[0], savedView, 'an existing view reads back exactly as before');
  const updated = ok(await run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: 1, operationId: 'layout', layout: 'list' }));
  assert.equal(updated.layout, 'list'); sameJson(updated.properties, { visibility: { created: true } });
  profile.close();
  const check = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 28);
  assert.equal(check.prepare('PRAGMA table_info(collection_views)').all().some(row => row.name === 'layout'), true);
  check.close();
  profile = SqliteProfile.reopen(directory);
});

test('a store that still allows the card layout is rebuilt for the gallery and its saved card layouts become gallery', async t => {
  const fixture = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-view-gallery-')), directory = join(fixture, 'profile');
  let profile = SqliteProfile.create(directory);
  t.after(() => { profile.close(); rmSync(fixture, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('Gallery'), principal = { scopes: ['read', 'write'], peerId: 'gallery' };
  let core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const run = input => core.execute({ apiVersion: 1, spaceId, area: 'notes', ...input }, principal);
  const folder = ok(await run({ method: 'folder.create', parentFolderId: null, name: 'Fruit', operationId: 'create' }));
  const other = ok(await run({ method: 'folder.create', parentFolderId: null, name: 'Veg', operationId: 'create-other' }));
  ok(await run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: 0, operationId: 'gallery', layout: 'gallery' }));
  ok(await run({ method: 'collection.view.update', parentFolderId: other.folderId, expectedRevision: 0, operationId: 'list', layout: 'list' }));
  profile.close();
  // Put the store back as it was before the rename: the old CHECK and a row saved as `card`.
  const raw = new DatabaseSync(join(directory, 'clutter.sqlite'));
  const freshSchema = raw.prepare("SELECT sql FROM sqlite_master WHERE name='collection_views'").get().sql;
  const folderDeleteTrigger = raw.prepare("SELECT sql FROM sqlite_master WHERE name='folder_activity_delete'").get().sql;
  raw.exec('PRAGMA legacy_alter_table=ON');
  raw.exec(`ALTER TABLE collection_views RENAME TO current_views;
    CREATE TABLE collection_views (
      space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
      area TEXT NOT NULL CHECK(area IN ('notes','assets','templates')),
      parent_id TEXT NOT NULL, sort_key TEXT NOT NULL CHECK(sort_key IN ('name','created','updated','opened','manual')),
      descending INTEGER NOT NULL CHECK(descending IN (0,1)), manual_order TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision>=1), properties TEXT,
      layout TEXT CHECK(layout IS NULL OR layout IN ('list','table','card')), PRIMARY KEY(space_id,area,parent_id));
    INSERT INTO collection_views SELECT space_id,area,parent_id,sort_key,descending,manual_order,revision,properties,
      CASE layout WHEN 'gallery' THEN 'card' ELSE layout END FROM current_views;
    DROP TABLE current_views;`);
  const oldSchema = String(raw.prepare("SELECT sql FROM sqlite_master WHERE name='collection_views'").get().sql);
  assert.match(oldSchema, /'card'/, 'the fixture really is the old layout shape');
  assert.doesNotMatch(oldSchema, /'unsorted'/, 'the fixture also predates the Inbox view');
  raw.close();
  profile = SqliteProfile.reopen(directory);
  core = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const views = ok(await run({ method: 'collection.view.list' })).views;
  assert.equal(views.find(item => item.parentFolderId === folder.folderId).layout, 'gallery', 'a saved card is now the gallery');
  assert.equal(views.find(item => item.parentFolderId === other.folderId).layout, 'list', 'other layouts are untouched');
  ok(await run({ method: 'collection.view.update', parentFolderId: folder.folderId, expectedRevision: 1, operationId: 'again', layout: 'table' }));
  ok(await run({ method: 'collection.view.update', area: 'unsorted', parentFolderId: null,
    expectedRevision: 0, operationId: 'inbox', layout: 'list' }));
  profile.close();
  const check = new DatabaseSync(join(directory, 'clutter.sqlite'));
  assert.equal(check.prepare("SELECT sql FROM sqlite_master WHERE name='collection_views'").get().sql, freshSchema,
    'an upgraded collection table has exactly the fresh-store definition');
  assert.equal(check.prepare("SELECT sql FROM sqlite_master WHERE name='folder_activity_delete'").get().sql, folderDeleteTrigger,
    'folder deletion retains its reference to the canonical table');
  assert.equal(check.prepare('PRAGMA foreign_key_check').all().length, 0);
  check.close();
  profile = SqliteProfile.reopen(directory);
});

test('named MCP ordinary creation and explicit blank use the same Core default-template intent as CLI', async t => {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-mcp-default-'));
  const profile = SqliteProfile.create(join(directory, 'profile'));
  t.after(() => { profile.close(); rmSync(directory, { recursive: true, force: true }); });
  const { spaceId } = profile.createSpace('MCP default');
  const principal = { spaceId, scopes: ['read', 'write'], peerId: 'template-peer' };
  const profiles = new ProfileSpaces(profile, undefined, qualifiedEngine);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine);
  const route = { execute: (command, actor) => isProfileCommand(command) ? profiles.execute(command, actor) : service.execute(command, actor) };
  const run = input => route.execute({ apiVersion: 1, spaceId, ...input }, principal);
  const destination = ok(await run({ method: 'folder.create', operationId: 'folder', area: 'notes', name: 'Projects', parentFolderId: null }));
  ok(await run({ method: 'page.create', role: 'template', kind: 'note', pageId: 'agenda', operationId: 'agenda', content: pageContent('Meeting notes', 'Agenda'), properties: {} }));
  ok(await run({ method: 'folder.update', folderId: destination.folderId, expectedRevision: destination.revision, operationId: 'default', patch: { defaultTemplateId: 'agenda' } }));
  const templates = ok(await run({ method: 'folder.create', operationId: 'template-folder', area: 'templates', name: 'Meetings', parentFolderId: null }));
  const template = ok(await run({ method: 'page.read', pageId: 'agenda' }));
  const expectedRevision = ok(await run({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === 'agenda').revision;
  const templateCopy = { spaceId, pageId: 'agenda', expectedHead: template.head, expectedRevision, operationId: 'template-copy',
    fromTemplate: { parentFolderId: templates.folderId, role: 'template' } };
  const entry = join(here, 'fixtures/stdio-entry.mjs');
  const normal = { spaceId, pageId: 'made', kind: 'note', parentFolderId: destination.folderId, operationId: 'made' };
  const frames = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'default-peer', version: '1' }, capabilities: {} } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'clutter_page_create', arguments: normal } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'clutter_page_create', arguments: { ...normal, pageId: 'blank', operationId: 'blank', content: pageContent() } } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'clutter_page_duplicate', arguments: templateCopy } },
  ];
  const result = await processRun([entry, 'mcp'], frames.map(row => JSON.stringify(row)).join('\n') + '\n', route, principal);
  assert.equal(result.exit, 0, result.err);
  const rows = result.out.trim().split('\n').map(JSON.parse);
  const tool = rows.find(row => row.id === 2).result.tools.find(tool => tool.name === 'clutter_page_create');
  assert.equal(tool.inputSchema.required.includes('content'), false);
  assert.equal(tool.inputSchema.required.includes('properties'), false);
  for (const id of [3, 4, 5]) assert.equal(rows.find(row => row.id === id).result.isError, false);
  assert.equal(ok(await run({ method: 'page.read', pageId: 'made' })).title, 'Meeting notes');
  assert.equal(ok(await run({ method: 'page.read', pageId: 'blank' })).title, '');
  const copy = ok(JSON.parse(rows.find(row => row.id === 5).result.content[0].text));
  const copyMeta = ok(await run({ method: 'page.metadata.list' })).metadata.find(item => item.pageId === copy.resourceId);
  assert.deepEqual([copyMeta.role, copyMeta.parentFolderId], ['template', templates.folderId]);
  assert.equal(ok(await run({ method: 'page.read', pageId: copy.resourceId })).title, 'Meeting notes');
  sameJson(ok(await run({ method: 'page.duplicate', ...templateCopy })), copy);
  const receipt = ok(JSON.parse(rows.find(row => row.id === 3).result.content[0].text));
  assert.deepEqual(ok(await run({ method: 'page.create', ...normal })), receipt);
});
