import { pageContent } from '../../editor/src/schema.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import {
  SpaceService,
  CoreClient,
  parseCommand,
  parsePageList,
} from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { SqliteStore } from '@clutter/desktop-runtime/sqlite';
import { WindowWorkspace } from '../../ui/src/window-workspace.mjs';
function setup(t) {
  const store = SqliteStore.createDisposable();
  const service = new SpaceService(store, qualifiedEngine);
  const principal = {
    spaceId: store.spaceId,
    peerId: 'test',
    scopes: ['read', 'write'],
  };
  t.after(() => {
    try {
      store.close();
    } catch (e) {
      if (e.code !== 'ERR_INVALID_STATE') throw e;
    }
    rmSync(store.directory, { recursive: true, force: true });
  });
  return {
    store,
    service,
    principal,
    client: new CoreClient((c) => service.execute(c, principal)),
    base: { apiVersion: 1, spaceId: store.spaceId },
  };
}
const create = (x, pageId) => ({
  ...x.base,
  method: 'page.create',
  operationId: 'create_' + pageId,
  pageId,
  kind: pageId === 'b' ? 'task' : 'note',
  content: pageContent('Title ' + pageId, ''),
  properties: {},
});
test('real catalogue query returns bounded ordered current heads and survives restart', async (t) => {
  const x = setup(t);
  assert.deepEqual(
    (await x.client.execute({ ...x.base, method: 'page.list' })).value,
    { pages: [] }
  );
  for (const id of ['c', 'a', 'b'])
    assert((await x.client.execute(create(x, id))).ok);
  let r = await x.client.execute({ ...x.base, method: 'page.list', limit: 2 });
  assert(r.ok);
  assert.deepEqual(
    r.value.pages.map((p) => p.pageId),
    ['a', 'b']
  );
  assert.equal(r.value.next, 'b');
  assert.equal(r.value.pages[1].kind, 'task');
  const next = await x.client.execute({
    ...x.base,
    method: 'page.list',
    afterId: r.value.next,
    limit: 2,
  });
  assert(next.ok);
  assert.deepEqual(
    next.value.pages.map((p) => p.pageId),
    ['c']
  );
  assert.equal(next.value.next, undefined);
  const prior = r.value.pages[0];
  assert(
    (
      await x.client.execute({
        ...x.base,
        method: 'page.update',
        pageId: 'a',
        operationId: 'rename',
        expectedHead: prior.head,
        patch: { content: pageContent('Renamed') },
      })
    ).ok
  );
  r = await x.client.execute({ ...x.base, method: 'page.list' });
  assert(r.ok);
  assert.equal(r.value.pages[0].title, 'Renamed');
  assert.notEqual(r.value.pages[0].head, prior.head);
  const dir = x.store.directory;
  x.store.close();
  const reopened = SqliteStore.reopenDisposable(dir);
  try {
    const service = new SpaceService(reopened, qualifiedEngine);
    assert.deepEqual(
      (await service.execute({ ...x.base, method: 'page.list' }, x.principal))
        .value,
      r.value
    );
  } finally {
    reopened.close();
  }
});
test('catalogue scope is enforced for read-only peers and rejects invalid or unbounded queries', async (t) => {
  const x = setup(t);
  assert((await x.client.execute(create(x, 'a'))).ok);
  const cmd = { ...x.base, method: 'page.list' };
  assert(
    (await x.service.execute(cmd, { ...x.principal, scopes: ['read'] })).ok
  );
  for (const principal of [
    { ...x.principal, scopes: [] },
    { ...x.principal, spaceId: 'other' },
  ])
    assert.equal(
      (await x.service.execute(cmd, principal)).error.code,
      'FORBIDDEN'
    );
  for (const extra of [
    { limit: 0 },
    { limit: 101 },
    { limit: 1.5 },
    { afterId: '../x' },
    { pageId: 'a' },
  ])
    assert.throws(() => parseCommand({ ...cmd, ...extra }), /INVALID_REQUEST/);
});
test('client rejects unsorted, duplicated, oversized or malformed catalogue replies', async (t) => {
  const x = setup(t);
  assert((await x.client.execute(create(x, 'a'))).ok);
  const list = (await x.client.execute({ ...x.base, method: 'page.list' }))
    .value;
  const a = list.pages[0];
  for (const value of [
    { pages: [a, a] },
    { pages: [{ ...a, sequence: 0 }] },
    { pages: [{ ...a, title: 42 }] },
    { pages: [a], next: 'different' },
    { pages: [], next: 'a' },
    { pages: [a], unexpected: true },
  ]) {
    const client = new CoreClient(async () => ({ ok: true, value }));
    assert.equal(
      (await client.execute({ ...x.base, method: 'page.list' })).error.code,
      'TRANSPORT_UNAVAILABLE'
    );
  }
  assert.throws(
    () => parsePageList({ pages: [a, { ...a, pageId: 'b' }] }, 1),
    /INVALID_REQUEST/
  );
});
test('unknown page creation outcome blocks close and retries the exact operation without a second page', async (t) => {
  const x = setup(t);
  let drop = true;
  const requests = [];
  const client = new CoreClient(async (c) => {
    const r = await x.service.execute(c, x.principal);
    if (c.method === 'page.create') {
      requests.push(structuredClone(c));
      if (drop) {
        drop = false;
        throw Error('lost reply');
      }
    }
    return r;
  });
  let serial = 0;
  const window = new WindowWorkspace({
    client,
    spaceId: x.store.spaceId,
    windowId: 'window',
    nextId: () => 'id_' + ++serial,
  });
  await window.create();
  assert(window.pendingCreate);
  assert.equal((await window.prepareClose()).safe, false);
  await window.create();
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(window.pendingCreate, null);
  assert.equal(window.pages.length, 1);
  assert.equal((await window.prepareClose()).safe, true);
});
test('view context identities are bounded, stable across reopen and distinct by window/page/pane', async () => {
  const options = {
    client: new CoreClient(async () => ({
      ok: false,
      error: { code: 'UNUSED' },
    })),
    spaceId: 's',
    windowId: 'w'.repeat(128),
  };
  const a = new WindowWorkspace(options),
    b = new WindowWorkspace(options);
  const first = await a.editor('p'.repeat(128)).scope('a');
  const reopened = await b.editor('p'.repeat(128)).scope('a');
  assert.deepEqual(first, reopened);
  assert(first.contextId.length <= 128);
  assert.notEqual(
    first.contextId,
    (await a.editor('different').scope('a')).contextId
  );
  assert.notEqual(
    first.contextId,
    (await a.editor('p'.repeat(128)).scope('b')).contextId
  );
  const other = new WindowWorkspace({ ...options, windowId: 'other' });
  assert.notEqual(
    first.contextId,
    (await other.editor('p'.repeat(128)).scope('a')).contextId
  );
  assert.equal(
    parseCommand({ ...first, apiVersion: 1, method: 'editor.open' }).contextId,
    first.contextId
  );
});

test('folder Trash window writes share the Core path, refresh peers and retry exactly on close', async t => {
  const {ProfileSpaces}=await import('@clutter/core');
  const {SqliteProfile}=await import('@clutter/desktop-runtime/sqlite');
  const {mkdtempSync,realpathSync}=await import('node:fs');
  const {join}=await import('node:path');
  const {tmpdir}=await import('node:os');
  const base=mkdtempSync(join(realpathSync(tmpdir()),'clutter-trash-window-'));
  const profile=SqliteProfile.create(join(base,'profile'));
  t.after(()=>{profile.close();rmSync(base,{recursive:true,force:true})});
  const space=profile.createSpace('Window'),principal={scopes:['read','write'],peerId:'window'};
  const core=new ProfileSpaces(profile), command=input=>core.execute({apiVersion:1,spaceId:space.spaceId,...input},principal);
  const root=(await command({method:'folder.create',name:'Parent',area:'notes',parentFolderId:null,operationId:'root'})).value;
  const child=(await command({method:'folder.create',name:'Child',area:'notes',parentFolderId:root.folderId,operationId:'child'})).value;
  let lost=true;const writes=[];
  const client=new CoreClient(async input=>{
    const result=await core.execute(input,principal);
    if(input.method==='folder.trash'){
      writes.push(input);
      if(lost){lost=false;throw Error('lost reply')}
    }
    return result;
  });
  let serial=0;
  const win=new WindowWorkspace({client,spaceId:space.spaceId,spaceName:space.displayName,windowId:'source',nextId:()=> 'source-'+ ++serial});
  let loseRestore=true;const restoreWrites=[];
  const peer=new WindowWorkspace({client:new CoreClient(async input=>{
    const result=await core.execute(input,principal);
    if(input.method==='folder.restore'){
      restoreWrites.push(input);if(loseRestore){loseRestore=false;throw Error('lost restore reply')}
    }
    return result;
  }),spaceId:space.spaceId,spaceName:space.displayName,windowId:'peer'});
  await Promise.all([win.refreshFolders(),peer.refreshFolders()]);
  assert.equal(win.folders.length,2);assert.equal(peer.folders.length,2);
  await assert.rejects(win.trashFolder(root.folderId,root.revision),error=>error.uncertain===true);
  await peer.refreshFolders();assert.equal(peer.folders.length,0);
  assert.equal((await win.prepareClose()).safe,true);
  assert.deepEqual(writes[0],writes[1]);assert.equal(win.folders.length,0);
  const trashed=(await command({method:'folder.list',area:'notes',status:'trashed'})).value.folders;
  assert.deepEqual(new Set(trashed.map(folder=>folder.folderId)),new Set([root.folderId,child.folderId]));
  await command({method:'folder.restore',folderId:root.folderId,expectedRevision:trashed.find(folder=>folder.folderId===root.folderId).revision,operationId:'restore'});
  await peer.refreshFolders();assert.equal(peer.folders.length,2);
  const accepted=await peer.trashFolder(root.folderId,peer.folders.find(folder=>folder.folderId===root.folderId).revision);
  const undo=peer.prepareFolderTrashUndo(accepted);
  await assert.rejects(undo(),error=>error.uncertain===true);
  const restored=await undo();assert.equal(restored.status,'active');
  assert.deepEqual(restoreWrites[0],restoreWrites[1]);assert.equal(peer.folders.length,2);
  const trashedAgain=await peer.trashFolder(root.folderId,restored.revision);
  const staleUndo=peer.prepareFolderTrashUndo(trashedAgain);
  await command({method:'folder.restore',folderId:root.folderId,expectedRevision:trashedAgain.revision,operationId:'later-restore'});
  await assert.rejects(staleUndo(),error=>error.code==='CONFLICT');
});

test('note metadata window drafts preserve the displayed revision and drain in order on close', async t => {
  const { ProfileSpaces } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const { mkdtempSync, realpathSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const base = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-description-window-'));
  const profile = SqliteProfile.create(join(base, 'profile'));
  t.after(() => { profile.close(); rmSync(base, { recursive: true, force: true }); });
  const space = profile.createSpace('Window');
  const core = new ProfileSpaces(profile);
  const principal = { scopes: ['read', 'write'], peerId: 'window' };
  const command = input => core.execute({ apiVersion: 1, spaceId: space.spaceId, ...input }, principal);
  const service = new SpaceService(profile.space(space.spaceId), qualifiedEngine, { newGrant: () => 'description-window' });
  for (const pageId of ['first', 'second']) {
    assert.equal((await service.execute({ apiVersion: 1, spaceId: space.spaceId, method: 'page.create', pageId, kind: 'note',
      operationId: 'create-' + pageId, content: pageContent(pageId, 'Body'), properties: {} }, { ...principal, spaceId: space.spaceId })).ok, true);
  }
  const writes = [];
  let release, admitted;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { admitted = resolve; });
  const win = new WindowWorkspace({ spaceId: space.spaceId, spaceName: space.displayName, windowId: 'source',
    client: new CoreClient(async input => {
      if (input.method === 'page.metadata.update') {
        writes.push(input);
        if (input.patch.description === 'First admitted') { admitted(); await gate; }
      }
      return core.execute(input, principal);
    }) });
  await win.refreshPageMetadata();
  const firstView = 'first-view', secondView = 'second-view';
  const displayed = win.descriptionFor('first');
  // Projection refreshed between render and focus. The next edit must not
  // silently adopt the newer revision while starting from the old text.
  assert.equal((await command({ method: 'page.metadata.update', pageId: 'first', expectedRevision: 1,
    patch: { description: 'Peer' }, operationId: 'peer' })).ok, true);
  await win.refreshPageMetadata();
  win.beginDescription('first', firstView, displayed);
  win.editDescription('first', firstView, 'Stale draft');
  assert.equal(await win.endDescription('first', firstView), false);
  assert.equal(writes[0].expectedRevision, 1);
  assert.equal(win.descriptionFor('first').value, 'Stale draft');
  assert.equal((await win.prepareClose()).safe, false);
  win.cancelDescription('first', firstView);
  assert.equal(win.descriptionFor('first').value, 'Peer');
  win.beginDescription('first', firstView);
  win.editDescription('first', firstView, 'First admitted');
  const writing = win.flushDescription(win.descriptionEdits.get('first'));
  await started;
  win.editDescription('first', firstView, 'Next draft');
  win.beginDescription('second', secondView);
  win.editDescription('second', secondView, 'Second note');
  const closing = win.prepareClose(); // without blur or debounce
  release();
  assert.equal(await writing, true);
  assert.equal((await closing).safe, true);
  const metadata = (await command({ method: 'page.metadata.list' })).value.metadata;
  assert.equal(metadata.find(item => item.pageId === 'first').description, 'Next draft');
  assert.equal(metadata.find(item => item.pageId === 'second').description, 'Second note');
  assert.deepEqual(writes.filter(write => write.pageId === 'first').map(write => write.expectedRevision), [1, 2, 3]);
});

test('note icon admission and exact retry drain before description drafts on close', async t => {
  const { ProfileSpaces } = await import('@clutter/core');
  const { SqliteProfile } = await import('@clutter/desktop-runtime/sqlite');
  const { mkdtempSync, realpathSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const base = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-icon-window-'));
  const profile = SqliteProfile.create(join(base, 'profile'));
  t.after(() => { profile.close(); rmSync(base, { recursive: true, force: true }); });
  const space = profile.createSpace('Window'), spaceId = space.spaceId;
  const core = new ProfileSpaces(profile);
  const principal = { scopes: ['read', 'write'], peerId: 'window', spaceId };
  const command = input => core.execute({ apiVersion: 1, spaceId, ...input }, principal);
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: () => 'icon-window' });
  assert.equal((await service.execute({ apiVersion: 1, spaceId, method: 'page.create', pageId: 'p', kind: 'note',
    operationId: 'create-p', content: pageContent('Note', 'Body'), properties: {} }, principal)).ok, true);
  const writes = [];
  let lose = true, release, admitted;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { admitted = resolve; });
  const win = new WindowWorkspace({ spaceId, spaceName: space.displayName, windowId: 'source',
    client: new CoreClient(async input => {
      const reply = await core.execute(input, principal);
      if (input.method === 'page.metadata.update') {
        writes.push(input);
        if ('icon' in input.patch && lose) { lose = false; assert.equal(reply.ok, true); throw Error('lost icon receipt'); }
      }
      return reply;
    }) });
  await win.refreshPageMetadata();
  win.beginDescription('p','view');
  win.editDescription('p','view','First');
  const captured = win.preparePageIcon('p',1);
  const change = win.setPageIcon('p', captured, async () => { admitted(); await gate; return { type: 'emoji', emoji: '🍋' }; });
  await started;
  win.beginDescription('p','view');
  win.editDescription('p','view','After icon');
  const closing = win.prepareClose();
  release();
  await assert.rejects(change);
  assert.equal((await closing).safe,true);
  assert.deepEqual(writes.map(write => write.expectedRevision), [1,2,2,3]);
  assert.deepEqual(writes[1],writes[2]);
  const metadata = (await command({ method: 'page.metadata.list' })).value.metadata[0];
  assert.equal(metadata.description,'After icon');
  assert.deepEqual({...metadata.icon},{type:'emoji',emoji:'🍋'});
  assert.equal(metadata.revision,4);
});

test('the page list carries each note cover with no second read, and drops it when cleared', async (t) => {
  const x = setup(t);
  assert((await x.client.execute(create(x, 'a'))).ok);
  assert((await x.client.execute(create(x, 'c'))).ok);
  const list = async () => (await x.client.execute({ ...x.base, method: 'page.list' })).value;
  const cover = async (pageId) => {
    const value = (await list()).pages.find((page) => page.pageId === pageId).cover;
    return value && { ...value };
  };
  const update = async (pageId, operationId, patch) => {
    const head = (await list()).pages.find((page) => page.pageId === pageId).head;
    const reply = await x.client.execute({ ...x.base, method: 'page.update', pageId, operationId, expectedHead: head, patch });
    assert(reply.ok, JSON.stringify(reply));
  };
  assert.equal(await cover('a'), undefined);
  const link = { provider: 'link', src: 'https://example.test/fruit.png' };
  await update('a', 'link-cover', { cover: link });
  assert.deepEqual(await cover('a'), link);
  assert.equal(await cover('c'), undefined);
  // An uploaded image is a reference (attachment id and hash), never its bytes.
  const png = readFileSync(new URL('./fixtures/tiny.png', import.meta.url));
  await update('c', 'upload-cover', { cover: { provider: 'upload', name: 'tiny.png', mime: 'image/png', payload: png.toString('base64') } });
  const stored = await cover('c');
  assert.equal(stored.provider, 'asset');
  assert.deepEqual(Object.keys(stored).sort(), ['attachmentId', 'hash', 'provider']);
  // The page list result is valid for the shared contract, with a cover on a note.
  const listed = await list();
  assert.doesNotThrow(() => parsePageList(structuredClone(listed), 50));
  // Changing and clearing follow the document.
  await update('a', 'change-cover', { cover: { provider: 'link', src: 'https://example.test/vegetables.png' } });
  assert.equal((await cover('a')).src, 'https://example.test/vegetables.png');
  await update('a', 'clear-cover', { cover: null });
  assert.equal(await cover('a'), undefined);
  // Survives a restart: it is read from the saved document, not a cache.
  const before = await list();
  const dir = x.store.directory;
  x.store.close();
  const reopened = SqliteStore.reopenDisposable(dir);
  try {
    const service = new SpaceService(reopened, qualifiedEngine);
    assert.deepEqual((await service.execute({ ...x.base, method: 'page.list' }, x.principal)).value, before);
  } finally {
    reopened.close();
  }
});

test('a note status read overtaken by a newer read answers with the newer result instead of failing', async () => {
  // A move is followed by several status reads; one overtaken by another used to report false, which surfaced as
  // NOTE_STATUS_UNAVAILABLE after the move was already saved.
  const replies = [];
  const client = { execute: command => new Promise(resolve => replies.push({ command, resolve })) };
  const window = new WindowWorkspace({ client, spaceId: 'space', windowId: 'window', nextId: () => 'id' });
  const first = window.refreshPageMetadata();
  const second = window.refreshPageMetadata();
  const metadata = [{ pageId: 'a', revision: 2, status: 'active' }];
  replies[1].resolve({ ok: true, value: { metadata } });
  replies[0].resolve({ ok: true, value: { metadata: [] } });
  assert.equal(await second, true);
  assert.equal(await first, true, 'the overtaken read reports the newer read');
  assert.deepEqual(window.pageMetadata, metadata, 'the newer read is what the window keeps');

  // A read that fails still reports false, and a read discarded on purpose with no newer read does too.
  const failing = window.refreshPageMetadata();
  replies[2].resolve({ ok: false, error: { code: 'UNAVAILABLE' } });
  assert.equal(await failing, false);
  const discarded = window.refreshPageMetadata();
  ++window.pageMetadataVersion;
  replies[3].resolve({ ok: true, value: { metadata: [] } });
  assert.equal(await discarded, false);
  assert.deepEqual(window.pageMetadata, metadata, 'a discarded read changes nothing');
});
