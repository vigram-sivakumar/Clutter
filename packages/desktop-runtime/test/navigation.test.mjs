import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CoreClient } from '@clutter/core';
import { MAX_CLOSED_TABS, MAX_PANE_HISTORY, NEW_TAB_ENTRY, WindowNavigation, entryTarget, folderEntry, parseNavigation } from '../../ui/src/navigation.mjs';
import { WindowWorkspace } from '../../ui/src/window-workspace.mjs';
import { WindowStateStore } from '../src/host/view-state.mjs';
import { hash } from '../src/host/session.mjs';
const ids = () => {
  let n = 0;
  return () => 'view_' + ++n;
};
const client = () =>
  new CoreClient(async () => ({ ok: true, value: { pages: [] } }));
function store(t, beforeWrite) {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-layout54-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return { directory, data: new WindowStateStore(directory, beforeWrite) };
}
// Unit cases below isolate layout/storage. Bundled-UI cases exercise real Core priming.
function unitWindow(options) {
  const model = new WindowWorkspace(options);
  model.primeNavigation = async () => {};
  return model;
}
const port = (data, windowId = 'window') => ({
  load: async () => data.execute({ action: 'read', windowId }),
  save: async (record) =>
    data.execute({ action: 'write', windowId, ...record }),
});
test('ordinary note navigation stays in the current tab/pane and Back/Forward history branches correctly', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  const location = nav.location();
  nav.open('b');
  nav.open('b');
  assert.deepEqual(nav.activePane.history, ['a', 'b']);
  assert.equal(nav.tabs.length, 1);
  assert.deepEqual(nav.location(), location);
  nav.travel(-1);
  assert.equal(nav.page(), 'a');
  nav.travel(1);
  assert.equal(nav.page(), 'b');
  nav.travel(-1);
  nav.open('c');
  assert.deepEqual(nav.activePane.history, ['a', 'c']);
  assert.deepEqual(nav.activePane.visited, ['a', 'b', 'c']);
  assert.equal(nav.travel(1), false);
});
test('canTravel says whether the active pane has a Back or Forward entry, pane by pane', () => {
  const nav = new WindowNavigation(ids());
  assert.equal(nav.canTravel(-1), false, 'no pane, nowhere to go');
  nav.open('a');
  assert.equal(nav.canTravel(-1), false); assert.equal(nav.canTravel(1), false);
  nav.open('b');
  assert.equal(nav.canTravel(-1), true); assert.equal(nav.canTravel(1), false);
  nav.travel(-1);
  assert.equal(nav.canTravel(-1), false); assert.equal(nav.canTravel(1), true);
  assert.equal(nav.canTravel(0), false, 'only one step either way');
  // A split pane has its own history; the active pane is the one asked.
  nav.split('c', nav.location());
  assert.equal(nav.canTravel(-1), false, 'the new pane has only its own page');
  assert.equal(nav.canTravel(1, nav.activeTab.panes[0]), true, 'the first pane still has its Forward entry');
});

test('a full pane history drops its oldest Back entries instead of refusing navigation', () => {
  const nav = new WindowNavigation(ids());
  for (let n = 0; n < MAX_PANE_HISTORY; n++) nav.open(n % 2 ? 'a' : 'b');
  assert.equal(nav.activePane.history.length, MAX_PANE_HISTORY);
  const location = nav.location();
  assert.equal(nav.open('c'), true);
  assert.equal(nav.page(), 'c');
  assert.equal(nav.activePane.history.length, MAX_PANE_HISTORY);
  assert.equal(nav.activePane.index, MAX_PANE_HISTORY - 1);
  assert.deepEqual(nav.activePane.history.slice(-3), ['b', 'a', 'c']);
  assert.deepEqual(nav.activePane.visited, ['b', 'a', 'c']);
  assert.deepEqual(nav.location(), location);
  // A restored full history (the state that previously refused every open) recovers.
  const restored = new WindowNavigation(ids(), nav.snapshot());
  assert.equal(restored.open('d'), true);
  assert.equal(restored.page(), 'd');
  assert.equal(restored.travel(-1), true);
  assert.equal(restored.page(), 'c');
  // Branching from Back still replaces Forward entries before any trimming.
  restored.open('e');
  assert.deepEqual(restored.activePane.history.slice(-2), ['c', 'e']);
  assert.equal(restored.activePane.history.length, MAX_PANE_HISTORY);
  assert.equal(restored.travel(1), false);
  // The decode bound itself is unchanged.
  const tooLong = structuredClone(nav.snapshot());
  tooLong.tabs[0].panes[0].history.push('c');
  tooLong.tabs[0].panes[0].index++;
  assert.throws(() => parseNavigation(tooLong), /INVALID_WINDOW_LAYOUT/);
});
test('each tab owns a split layout and each pane navigates independently, including notes open in another tab', () => {
  const nav = new WindowNavigation(ids(), undefined, {
    allowDuplicateNoteInTab: true,
  });
  nav.open('a');
  const first = nav.activeTab.id,
    left = nav.activePane.id;
  nav.split('b');
  const right = nav.activePane.id;
  nav.open('c');
  assert.equal(nav.page(), 'c');
  assert.equal(nav.page(nav.activeTab.panes[0]), 'a');
  nav.travel(-1);
  assert.equal(nav.page(), 'b');
  nav.newTab('d');
  const second = nav.activeTab.id;
  nav.open('a');
  assert.equal(nav.activeTab.id, second);
  assert.equal(nav.page(), 'a');
  assert.equal(nav.tabs.length, 2);
  assert.equal(nav.activeTab.panes.length, 1);
  nav.selectTab(first);
  assert.equal(nav.activePane.id, right);
  assert.equal(nav.page(), 'b');
  assert.equal(nav.activeTab.panes.length, 2);
  nav.selectPane(first, left);
  assert.equal(nav.page(), 'a');
  nav.split('a');
  assert.equal(nav.activeTab.panes.length, 3);
  assert.equal(nav.tabs.length, 2);
  const keys = nav.activeTab.panes.map((p) => nav.viewKey(nav.activeTab, p));
  assert.equal(new Set(keys).size, 3);
});
test('selecting a pane in another tab commits the exact destination without an intermediate selection', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  const split = nav.activeTab.id, left = nav.activePane.id;
  nav.split('b');
  const right = nav.activePane.id;
  nav.newTab('c');
  const other = nav.activeTab.id, before = nav.snapshot();
  assert.equal(nav.selectTab(split, 'missing-pane'), false);
  assert.deepEqual(nav.snapshot(), before);
  assert.equal(nav.selectTab(split, left), true);
  assert.equal(nav.activeTab.id, split);
  assert.equal(nav.activePane.id, left);
  assert.equal(nav.page(), 'a');
  assert.equal(nav.selectTab(split, left), false);
  assert.equal(nav.selectTab(split, right), true);
  assert.equal(nav.page(), 'b');
  assert.equal(nav.selectTab(other), true);
  assert.equal(nav.page(), 'c');
  assert.equal(nav.selectTab(split), true);
  assert.equal(nav.activePane.id, right);
});

test('restored navigation retains view identities, per-pane history and active tab without trusting malformed layouts', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  nav.split('b');
  nav.open('c');
  nav.travel(-1);
  const first = nav.activeTab.id;
  nav.newTab('d');
  nav.selectTab(first);
  const value = nav.snapshot();
  const restored = new WindowNavigation(
    ids(),
    JSON.parse(JSON.stringify(value))
  );
  assert.deepEqual(restored.snapshot(), value);
  assert.equal(restored.page(), 'b');
  restored.travel(1);
  assert.equal(restored.page(), 'c');
  assert.equal(nav.page(), 'b');
  for (const bad of [
    { ...value, body: 'not a navigation field' },
    { ...value, activeTabId: 'missing' },
    { ...value, tabs: [{ ...value.tabs[0], id: 123 }] },
    {
      ...value,
      tabs: [
        {
          ...value.tabs[0],
          panes: [{ ...value.tabs[0].panes[0], history: [], index: 0 }],
        },
      ],
    },
    {
      ...value,
      tabs: [
        {
          ...value.tabs[0],
          panes: [value.tabs[0].panes[0], value.tabs[0].panes[0]],
        },
      ],
    },
  ])
    assert.throws(() => parseNavigation(bad), /INVALID_WINDOW_LAYOUT/);
});
test('confirmed unavailable pages prune history, preserving tabs, pane identity and unaffected views', () => {
  const nav = new WindowNavigation(ids());
  nav.open('keep');
  nav.open('moved-a');
  nav.open('moved-b');
  const first = nav.location();
  nav.split('moved-a');
  const second = nav.location();
  nav.newTab('other');
  const third = nav.location();
  nav.selectTab(first.tabId);
  nav.selectPane(first.tabId, first.paneId);
  assert.equal(nav.removeUnavailablePages(['moved-a', 'moved-b']), true);
  assert.deepEqual(nav.location(), first);
  assert.equal(nav.page(), 'keep');
  assert.deepEqual(nav.activePane.history, ['keep']);
  assert.deepEqual(nav.activePane.visited, ['keep']);
  assert.equal(nav.travel(1), false);
  assert.equal(nav.removeUnavailablePages(['moved-a']), false);
  const empty = nav.activeTab.panes.find(pane => pane.id === second.paneId);
  assert.deepEqual(empty.history, []);
  assert.deepEqual(empty.visited, []);
  assert.equal(empty.index, -1);
  assert.equal(nav.page(empty), null);
  const restored = new WindowNavigation(ids(), nav.snapshot());
  restored.selectPane(first.tabId, second.paneId);
  assert.equal(restored.page(), null);
  assert.equal(restored.travel(-1), false);
  restored.open('new-note');
  assert.equal(restored.page(), 'new-note');
  assert.deepEqual(restored.location(), second);
  restored.selectTab(third.tabId);
  assert.equal(restored.page(), 'other');
  assert.equal(restored.tabs.length, 2);
});

test('unavailable history reconciles while Back is active, with eligible earlier then forward entries', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  nav.open('b');
  nav.open('c');
  nav.travel(-1);
  nav.removeUnavailablePages(['a']);
  assert.equal(nav.page(), 'b', 'unaffected current note remains');
  nav.removeUnavailablePages(['b']);
  assert.equal(nav.page(), 'c', 'eligible forward entry before empty fallback');
  nav.removeUnavailablePages(['c']);
  assert.equal(nav.page(), null);
  assert.equal(nav.activePane.index, -1);
  assert.equal(nav.travel(1), false);
  assert.throws(() => parseNavigation({
    ...nav.snapshot(), tabs: [{ ...nav.activeTab, panes: [{ ...nav.activePane, index: 0 }] }],
  }), /INVALID_WINDOW_LAYOUT/);
});

test('folder and view locations share Back/Forward and tabs but never become editor contexts', () => {
  const nav = new WindowNavigation(ids());
  nav.open('note-a');
  assert.equal(nav.openFolder('fruit'), true);
  assert.equal(nav.openFolder('fruit'), false, 'the same location is not pushed twice');
  assert.equal(nav.page(), null, 'a folder pane has no note, so no editor surface');
  assert.equal(JSON.stringify(nav.target()), JSON.stringify({ kind: 'folder', id: 'fruit' }));
  assert.equal(nav.entry(), 'folder:fruit');
  nav.openView('inbox');
  assert.equal(JSON.stringify(nav.target()), JSON.stringify({ kind: 'view', id: 'inbox' }));
  assert.equal(JSON.stringify(nav.activePane.visited), JSON.stringify(['note-a']), 'only notes are visited');
  nav.travel(-1);
  assert.equal(nav.entry(), 'folder:fruit');
  nav.travel(-1);
  assert.equal(nav.page(), 'note-a');
  nav.travel(1); nav.travel(1);
  assert.equal(nav.target().kind, 'view');
  nav.open('note-b');
  assert.equal(JSON.stringify(nav.activePane.visited), JSON.stringify(['note-a', 'note-b']));
  assert.equal(nav.newTab(folderEntry('veg')), true);
  assert.equal(JSON.stringify(nav.activePane.visited), '[]');
  assert.equal(nav.canSplit(folderEntry('veg')), false, 'the same folder cannot be split twice in a tab');
  assert.equal(nav.canSplit(folderEntry('fruit')), true);
  assert.equal(nav.split(folderEntry('fruit')), true);
  assert.equal(nav.page(), null);
  assert.equal(entryTarget('note-a').kind, 'page');
  assert.equal(entryTarget('folder:x_1').id, 'x_1');
  assert.equal(entryTarget('folder:'), null);
  assert.throws(() => nav.openFolder('bad:id'), /INVALID_FOLDER/);
  assert.throws(() => nav.openView('bad id'), /INVALID_VIEW/);
  const restored = new WindowNavigation(ids(), JSON.parse(JSON.stringify(nav.snapshot())));
  assert.equal(JSON.stringify(restored.snapshot()), JSON.stringify(nav.snapshot()));
});

test('version 1 layouts still load, save as version 2 and reject malformed locations', () => {
  const v1 = { version: 1, tabs: [{ id: 't', activePaneId: 'p', panes: [{ id: 'p', history: ['a', 'b'], visited: ['a', 'b'], index: 1 }] }], activeTabId: 't' };
  const nav = new WindowNavigation(ids(), v1);
  assert.equal(nav.page(), 'b');
  assert.equal(nav.snapshot().version, 2);
  assert.equal(parseNavigation(JSON.parse(JSON.stringify(nav.snapshot()))).version, 2);
  const withEntry = entry => ({ ...v1, tabs: [{ ...v1.tabs[0], panes: [{ ...v1.tabs[0].panes[0], history: ['a', entry], visited: ['a'], index: 1 }] }] });
  assert.equal(new WindowNavigation(ids(), withEntry('folder:fruit')).target().id, 'fruit');
  for (const bad of ['folder:', 'folder:a b', 'view:', 'other:x', 'b', 'folder:' + 'x'.repeat(129)])
    assert.throws(() => parseNavigation(withEntry(bad)), /INVALID_WINDOW_LAYOUT/, bad);
  assert.throws(() => parseNavigation({ ...v1, version: 3 }), /INVALID_WINDOW_LAYOUT/);
});

test('a confirmed folder deletion prunes only its entries and keeps notes and tabs', () => {
  const nav = new WindowNavigation(ids());
  nav.open('keep');
  nav.openFolder('gone');
  nav.open('after');
  nav.openFolder('stay');
  const location = nav.location();
  assert.equal(nav.removeUnavailableFolders(['gone']), true);
  assert.equal(JSON.stringify(nav.activePane.history), JSON.stringify(['keep', 'after', 'folder:stay']));
  assert.equal(nav.entry(), 'folder:stay');
  assert.equal(JSON.stringify(nav.location()), JSON.stringify(location));
  assert.equal(nav.removeUnavailableFolders(['gone']), false);
  assert.equal(nav.removeUnavailableFolders(['stay']), true);
  assert.equal(nav.page(), 'after', 'falls back to the latest earlier entry');
});

test('confirmed fallback is checkpointed before publication, restores an empty tab and reopens in place', async t => {
  const { data } = store(t);
  let rejectWrite = false;
  const stateStore = {
    ...port(data),
    save: async record => {
      if (rejectWrite) throw Error('INJECTED');
      return port(data).save(record);
    },
  };
  const options = { client: client(), spaceId: 's', windowId: 'w', nextId: ids(), stateStore };
  const model = unitWindow(options);
  await model.start();
  await model.open('keep');
  await model.open('moved');
  const location = model.navigation.location();
  rejectWrite = true;
  assert.equal(await model.reconcileUnavailablePages(['moved']), false);
  assert.equal(model.pageId, 'moved', 'failed checkpoint does not lose view');
  rejectWrite = false;
  assert.equal(await model.retryNavigation(), true);
  assert.equal(model.pageId, 'keep');
  assert.equal(await model.reconcileUnavailablePages(['keep']), true);
  assert.equal(model.pageId, null);
  assert.deepEqual(model.navigation.location(), location);
  const restored = unitWindow({ ...options, nextId: () => 'new_' + crypto.randomUUID() });
  await restored.start();
  assert.deepEqual(restored.navigation.location(), location);
  assert.equal(restored.pageId, null);
  assert.equal(restored.editors.size, 0, 'no dummy editor context on empty restore');
  await restored.open('next');
  assert.deepEqual(restored.navigation.location(), location);
  assert.equal(restored.pageId, 'next');
  await restored.prepareClose();
  await model.prepareClose();
});

test('private layout writes are isolated, monotonic and exactly retryable across runtime reconstruction', (t) => {
  let fail = false;
  const { directory, data } = store(t, () => {
    if (fail) throw Error('INJECTED');
  });
  const nav = new WindowNavigation(ids());
  nav.open('a');
  const request = {
    action: 'write',
    windowId: 'one',
    revision: 1,
    value: JSON.stringify(nav.snapshot()),
  };
  assert.equal(data.execute({ action: 'read', windowId: 'one' }).value, null);
  assert.equal(data.execute(request).revision, 1);
  assert.equal(new WindowStateStore(directory).execute(request).revision, 1);
  assert.equal(data.execute({ action: 'read', windowId: 'two' }).value, null);
  assert.throws(
    () => data.execute({ ...request, value: 'different' }),
    /CONFLICT/
  );
  data.execute({ ...request, revision: 3 });
  assert.throws(() => data.execute({ ...request, revision: 2 }), /STALE/);
  fail = true;
  assert.throws(() => data.execute({ ...request, revision: 4 }), /INJECTED/);
  assert.equal(data.execute({ action: 'read', windowId: 'one' }).revision, 3);
  fail = false;
  assert.equal(data.execute({ ...request, revision: 4 }).revision, 4);
  for (const extra of [
    { windowId: '../escape' },
    { revision: 0 },
    { value: 'x'.repeat(524289) },
    { revision: 5, value: '"'.repeat(524288) },
    { unknown: true },
  ])
    assert.throws(
      () => data.execute({ ...request, ...extra }),
      /INVALID_WINDOW_STATE_REQUEST/
    );
  const file = join(directory, 'window-state', hash('one') + '.json');
  writeFileSync(file, 'damaged');
  assert.throws(() => data.execute(request), /UNREADABLE/);
  assert.equal(readFileSync(file, 'utf8'), 'damaged');
});
test('window restore uses persisted tab/pane keys so same-note contexts remain distinct and protected work remains addressable', async (t) => {
  const { data } = store(t);
  const first = unitWindow({
    allowDuplicateNoteInTab: true,
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
    stateStore: port(data),
  });
  await first.start();
  await first.open('a');
  await first.openInSplit('a');
  const tab = first.navigation.activeTab;
  const left = await first
    .editor('a')
    .scope(first.navigation.viewKey(tab, tab.panes[0]));
  const right = await first
    .editor('a')
    .scope(first.navigation.viewKey(tab, tab.panes[1]));
  assert.notEqual(left.contextId, right.contextId);
  await first.open('b');
  await first.back();
  assert.equal((await first.prepareClose()).safe, true);
  const second = unitWindow({
    allowDuplicateNoteInTab: true,
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: () => 'fresh_' + crypto.randomUUID(),
    stateStore: port(data),
  });
  await second.start();
  assert.deepEqual(second.navigation.snapshot(), first.navigation.snapshot());
  const restored = second.navigation.activeTab;
  assert.deepEqual(
    await second
      .editor('a')
      .scope(second.navigation.viewKey(restored, restored.panes[1])),
    right
  );
  const other = unitWindow({
    allowDuplicateNoteInTab: true,
    client: client(),
    spaceId: 's',
    windowId: 'other',
    nextId: ids(),
    stateStore: port(data, 'other'),
  });
  await other.start();
  assert.equal(other.navigation.tabs.length, 0);
  await other.open('a');
  assert.notEqual(
    (
      await other
        .editor('a')
        .scope(
          other.navigation.viewKey(
            other.navigation.activeTab,
            other.navigation.activePane
          )
        )
    ).contextId,
    left.contextId
  );
});
test('a navigation write must finish before editing starts or the window close guard can succeed', async (t) => {
  const { data } = store(t);
  const underlying = port(data);
  let block = false,
    release;
  const stateStore = {
    load: underlying.load,
    save: async (record) => {
      if (block) {
        await new Promise((ok) => (release = ok));
        block = false;
      }
      return underlying.save(record);
    },
  };
  const model = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
    stateStore,
  });
  await model.start();
  block = true;
  const opening = model.open('a');
  await new Promise((ok) => setImmediate(ok));
  assert.equal(model.navigationBusy, true);
  assert.equal(model.canNavigate, true);
  let closed = false;
  const closing = model.prepareClose().then((r) => {
    closed = true;
    return r;
  });
  await new Promise((ok) => setImmediate(ok));
  assert.equal(closed, false);
  release();
  assert.equal(await opening, true);
  assert.equal((await closing).safe, true);
});
test('failed navigation storage refuses close, retries latest state, and never resets corrupt stored navigation', async (t) => {
  let fail = false;
  const { data } = store(t, () => {
    if (fail) throw Error('INJECTED');
  });
  const model = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
    stateStore: port(data),
  });
  await model.start();
  fail = true;
  assert.equal(await model.open('a'), false);
  assert.equal(model.navigationError, true);
  assert.equal(model.pageId, null);
  assert.equal(model.pendingNavigation.page(), 'a');
  assert.equal(model.editors.size, 0);
  assert.equal(model.canNavigate, true);
  assert.equal((await model.prepareClose()).safe, false);
  fail = false;
  assert.equal(await model.retryNavigation(), true);
  assert.equal((await model.prepareClose()).safe, true);
  let writes = 0;
  const damaged = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'damaged',
    stateStore: {
      load: async () => ({ revision: 2, value: 'bad json' }),
      save: async () => {
        writes++;
      },
    },
  });
  await assert.rejects(damaged.start());
  assert.equal(damaged.ready, false);
  assert.equal((await damaged.prepareClose()).safe, true);
  assert.equal(writes, 0);
});

test('navigation publishes its destination only after metadata and context readiness, retaining the previous note on failure', async (t) => {
  const { data } = store(t);
  const model = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
    stateStore: port(data),
  });
  await model.start();
  await model.open('a');
  let release,
    fail = false;
  model.primeNavigation = async () => {
    await new Promise((ok) => (release = ok));
    if (fail) throw Error('CONTEXT_UNAVAILABLE');
  };
  const switching = model.open('b');
  await new Promise((ok) => setImmediate(ok));
  assert.equal(model.pageId, 'a');
  assert.equal(model.pendingNavigation.page(), 'b');
  assert.equal(model.navigationBusy, true);
  release();
  assert.equal(await switching, true);
  assert.equal(model.pageId, 'b');
  fail = true;
  const failed = model.open('c');
  await new Promise((ok) => setImmediate(ok));
  release();
  assert.equal(await failed, false);
  assert.equal(model.pageId, 'b');
  assert.equal(model.pendingNavigation.page(), 'c');
  fail = false;
  const retry = model.retryNavigation();
  await new Promise((ok) => setImmediate(ok));
  release();
  assert.equal(await retry, true);
  assert.equal(model.pageId, 'c');
  assert.equal(model.pendingNavigation, null);
  assert.equal((await model.prepareClose()).safe, true);
});

test('returning to registered notes does not wait for another layout write, while close still requires it', async (t) => {
  const { data } = store(t),
    underlying = port(data);
  let block = false,
    release;
  const model = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
    stateStore: {
      load: underlying.load,
      save: async (record) => {
        if (block) {
          await new Promise((ok) => (release = ok));
          block = false;
        }
        return underlying.save(record);
      },
    },
  });
  await model.start();
  await model.open('a');
  await model.open('b');
  block = true;
  assert.equal(await model.back(), true);
  assert.equal(model.pageId, 'a');
  assert.equal(await model.forward(), true);
  assert.equal(model.pageId, 'b');
  let closed = false;
  const closing = model.prepareClose().then((r) => {
    closed = true;
    return r;
  });
  await new Promise((ok) => setImmediate(ok));
  assert.equal(closed, false);
  release();
  assert.equal((await closing).safe, true);
});

test('rapid pane intents supersede late preparation without publishing obsolete routes or stealing newer focus', async () => {
  const model = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
  });
  await model.start();
  await model.open('a');
  let release, entered;
  const waiting = new Promise((ok) => (entered = ok));
  const published = [];
  model.changed = () => published.push(model.pageId);
  model.primeNavigation = async (nav) => {
    if (nav.page() === 'b') {
      entered();
      await new Promise((ok) => (release = ok));
    }
  };
  const first = model.open('b');
  await waiting;
  assert.equal(model.canNavigate, true);
  const newer = model.open('c');
  assert.equal(model.pageId, 'a');
  assert.equal(await first, false);
  assert.equal(await newer, true);
  // The newer ready note must not wait for the obsolete network preparation.
  assert.equal(model.pageId, 'c');
  let closed = false;
  const closing = model.prepareClose().then((r) => {
    closed = true;
    return r;
  });
  await new Promise((ok) => setImmediate(ok));
  assert.equal(closed, false, 'close still waits for superseded preparation');
  release();
  assert.equal((await closing).safe, true);
  assert(!published.includes('b'));
  assert.deepEqual(model.navigation.activePane.history, ['a', 'c']);
  assert.equal((await model.prepareClose()).safe, true);
});

test('queued structural intents rebase over current topology and retain explicit pane focus during preparation', async () => {
  const model = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
  });
  await model.start();
  await model.open('a');
  const original = model.navigation.location();
  let release, entered;
  const waiting = new Promise((ok) => (entered = ok));
  model.primeNavigation = async (nav) => {
    if (nav.activeTab.panes.length === 2 && !release) {
      entered();
      await new Promise((ok) => (release = ok));
    }
  };
  const split = model.openInSplit('b');
  await waiting;
  const tab = model.openInNewTab('c');
  model.selectPane(original.tabId, original.paneId, true, true);
  const epoch = model.focusEpoch;
  release();
  await split;
  await tab;
  assert.equal(model.navigation.tabs.length, 2);
  assert.deepEqual(
    model.navigation.tabs[0].panes.map((p) => model.navigation.page(p)),
    ['a', 'b']
  );
  assert.equal(model.navigation.activeTab.id, original.tabId);
  assert.equal(model.navigation.activePane.id, original.paneId);
  assert.equal(model.focusEpoch, epoch);
  assert.equal((await model.prepareClose()).safe, true);
});

test('uncertain creation retries exactly once per operation and accepted late creation never restores an obsolete destination', async () => {
  const commands = [];
  let unknown = true,
    release,
    entered;
  let waiting = new Promise((ok) => (entered = ok));
  const fake = {
    execute: async (c) => {
      if (c.method === 'page.list') return { ok: true, value: { pages: [] } };
      if (c.method === 'page.create') {
        commands.push(structuredClone(c));
        entered();
        await new Promise((ok) => (release = ok));
        return unknown
          ? { ok: false, error: { code: 'OUTCOME_UNKNOWN' } }
          : { ok: true, value: { pageId: c.pageId } };
      }
      if (c.method === 'page.read')
        return {
          ok: true,
          value: {
            pageId: c.pageId,
            title: 'Untitled',
            kind: 'note',
            head: 'accepted',
            sequence: 1,
          },
        };
      throw Error('unexpected command');
    },
  };
  const model = unitWindow({
    client: fake,
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
  });
  await model.start();
  await model.open('a');
  let creating = model.create();
  await waiting;
  assert.equal(model.creationState, 'pending');
  assert.equal(await model.prepareResourceMutation('during-create',[commands[0].pageId]),false,'placement waits for the accepted creation identity');
  assert.equal(model.resourceSettlements.size,0);
  assert.equal(model.canNavigate, true);
  assert.equal(model.create(), creating);
  release();
  await creating;
  assert.equal(model.creationState, 'uncertain');
  assert.equal(await model.prepareResourceMutation('unknown-create',[commands[0].pageId]),false,'an unknown creation cannot be silently moved or purged');
  unknown = false;
  waiting = new Promise((ok) => (entered = ok));
  creating = model.create();
  await waiting;
  await model.open('b');
  release();
  await creating;
  assert.deepEqual(commands[1], commands[0]);
  assert.equal(model.pageId, 'b');
  assert(model.pages.some((p) => p.pageId === commands[0].pageId));
  assert.equal(model.pendingCreate, null);
  assert.equal((await model.prepareClose()).safe, true);
});

test('a retained Duplicate retry cannot join a newer operation with identical source guards', async () => {
  const commands = [], receipts = new Map();
  const fake = { execute: async command => {
    if (command.method === 'folder.duplicate') {
      commands.push(structuredClone(command));
      if (!receipts.has(command.operationId)) {
        receipts.set(command.operationId, { resourceId: 'copy-' + receipts.size });
        return { ok: false, error: { code: 'OUTCOME_UNKNOWN' } };
      }
      return { ok: true, value: receipts.get(command.operationId) };
    }
    const values = { 'page.list': { pages: [] }, 'folder.list': { folders: [] },
      'page.metadata.list': { metadata: [] }, 'resource.metadata.list': { resources: [] },
      'collection.view.list': { views: [] } };
    assert.ok(values[command.method], command.method);
    return { ok: true, value: values[command.method] };
  } };
  const model = unitWindow({ client: fake, spaceId: 's', windowId: 'w', nextId: ids() });
  const first = await model.duplicateFolder('folder', 1).catch(error => error);
  assert.equal(first.uncertain, true);
  const accepted = await model.duplicateFolder('folder', 1);
  assert.deepEqual(commands[0], commands[1]);
  const newer = await model.duplicateFolder('folder', 1).catch(error => error);
  assert.equal(newer.uncertain, true);
  const count = commands.length;
  await assert.rejects(first.retryChange(), error => error.uncertain === true);
  assert.equal(commands.length, count, 'the old retry neither submits nor adopts the newer copy');
  const next = await newer.retryChange();
  assert.notEqual(next.resourceId, accepted.resourceId);
  assert.deepEqual(await first.retryChange(), accepted);
  assert.deepEqual(commands.at(-1), commands[0]);
  assert.equal(new Set(commands.map(command => command.operationId)).size, 2);
});

test('duplicate split admission defaults off, ignores history/other tabs, and has one explicit enabling option', async () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  assert.equal(nav.canSplit('a'), false);
  assert.equal(nav.split('a'), false);
  assert.equal(nav.activeTab.panes.length, 1);
  nav.split('b');
  nav.open('c');
  assert.equal(nav.canSplit('b'), true, 'history alone does not block');
  nav.newTab('a');
  assert.equal(nav.canSplit('c'), true, 'other tabs do not block');
  assert.equal(nav.split('a'), false);
  const enabled = new WindowNavigation(
    () => 'extra_' + crypto.randomUUID(),
    nav.snapshot(),
    {
      allowDuplicateNoteInTab: true,
    }
  );
  assert.equal(enabled.split('a'), true);
  assert.equal(enabled.activeTab.panes.length, 2);
  const restored = new WindowNavigation(ids(), enabled.snapshot());
  assert.equal(
    restored.activeTab.panes.length,
    2,
    'restoring prior layouts does not drop views'
  );
  assert.throws(
    () =>
      new WindowNavigation(ids(), undefined, {
        allowDuplicateNoteInTab: 'yes',
      }),
    /INVALID_NAVIGATION_OPTION/
  );
  const model = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'w',
    nextId: ids(),
  });
  await model.start();
  await model.open('a');
  assert.equal(await model.openInSplit('a'), false);
  await Promise.all([model.openInSplit('b'), model.openInSplit('b')]);
  assert.deepEqual(
    model.navigation.activeTab.panes.map((p) => model.navigation.page(p)),
    ['a', 'b'],
    'queued intent cannot bypass admission'
  );
  assert.equal((await model.prepareClose()).safe, true);
});

test('window creation joins repeated activation and the source close guard waits for its acknowledgement', async () => {
  let entered,
    release,
    calls = 0;
  const waiting = new Promise((ok) => (entered = ok));
  const model = unitWindow({
    client: client(),
    spaceId: 's',
    windowId: 'parent',
    nextId: ids(),
    openWindow: async (request) => {
      calls++;
      assert.equal(request.pageId, 'a');
      assert(request.requestId);
      entered();
      await new Promise((ok) => (release = ok));
      return { windowId: 'child' };
    },
  });
  await model.start();
  await model.open('a');
  const opening = model.openInNewWindow('a');
  assert.equal(model.openInNewWindow('a'), opening);
  await waiting;
  let closed = false;
  const closing = model.prepareClose().then((result) => {
    closed = true;
    return result;
  });
  await new Promise((ok) => setImmediate(ok));
  assert.equal(closed, false);
  release();
  assert.equal(await opening, true);
  assert.equal((await closing).safe, true);
  assert.equal(calls, 1);
});

for (const phase of ['navigation', 'editor'])
  test('canceled close drains ' + phase + ' before the latest resume; immediate retry stays unsafe', async () => {
    const model = unitWindow({ client: client(), spaceId: 's', windowId: 'cancel-' + phase, nextId: ids() });
    let release, entered;
    const gate = new Promise((resolve) => { release = resolve; });
    const started = new Promise((resolve) => { entered = resolve; });
    let editorFrozen = false, preparations = 0;
    model.editors.set('page', {
      freeze: () => { editorFrozen = true; },
      prepareClose: async () => {
        preparations++;
        entered();
        if (phase === 'editor') await gate;
        editorFrozen = true; // Represents an older preparation's late continuation.
        return { safe: true };
      },
      resumeAfterRefusedClose: () => { editorFrozen = false; },
    });
    if (phase === 'navigation') model.navigationTail = gate;
    const first = model.prepareClose();
    if (phase === 'editor') await started;
    const olderResume = model.resumeAfterRefusedClose();
    const retry = model.prepareClose();
    assert.equal(retry, first);
    const latestResume = model.resumeAfterRefusedClose();
    assert.equal(model.frozen, true, 'pending close work keeps the real shutdown barrier');
    assert.equal(editorFrozen, true);
    release();
    assert.deepEqual(await first, { safe: false });
    assert.deepEqual(await retry, { safe: false });
    assert.equal(await olderResume, false, 'superseded resume cannot thaw a newer attempt');
    assert.equal(await latestResume, true);
    assert.equal(model.frozen, false);
    assert.equal(editorFrozen, false);
    assert.equal(preparations, phase === 'navigation' ? 0 : 1);
    assert.equal((await model.prepareClose()).safe, true);
  });

test('a deleted folder is reconciled through the checkpointed navigation path', async t => {
  const { data } = store(t);
  const options = { client: client(), spaceId: 's', windowId: 'w', nextId: ids(), stateStore: port(data) };
  const model = unitWindow(options);
  await model.start();
  await model.open('keep');
  await model.navigate(nav => nav.openFolder('gone'), { focus: false, requireCheckpoint: true });
  assert.equal(model.pageId, null, 'a folder pane has no editor');
  assert.equal(model.navigation.entry(), 'folder:gone');
  assert.equal(await model.reconcileUnavailableFolders(['gone']), true);
  assert.equal(model.pageId, 'keep');
  const restored = unitWindow({ ...options, nextId: () => 'new_' + crypto.randomUUID() });
  await restored.start();
  assert.equal(restored.pageId, 'keep');
  await restored.prepareClose();
  await model.prepareClose();
});

test('opening a folder navigates the active pane and Back returns to the note', async t => {
  const { data } = store(t);
  const options = { client: client(), spaceId: 's', windowId: 'w', nextId: ids(), stateStore: port(data) };
  const model = unitWindow(options);
  await model.start();
  await model.open('note-a');
  const location = model.navigation.location();
  assert.equal(await model.openFolder('fruit'), true);
  assert.equal(model.pageId, null);
  assert.equal(model.navigation.entry(), 'folder:fruit');
  assert.equal(JSON.stringify(model.navigation.location()), JSON.stringify(location), 'same pane, no new tab');
  assert.equal(await model.openFolder('fruit'), true, 'reopening the same folder is not an error');
  assert.equal(model.navigation.activePane.history.length, 2);
  assert.equal(await model.navigate(nav => nav.travel(-1)), true);
  assert.equal(model.pageId, 'note-a');
  await model.prepareClose();
});

test('opening a folder with no tab open starts a tab on it', async t => {
  const { data } = store(t);
  const model = unitWindow({ client: client(), spaceId: 's', windowId: 'w', nextId: ids(), stateStore: port(data) });
  await model.start();
  model.navigation.value.tabs.length === 0 || assert.fail('a fresh window has no tabs');
  assert.equal(await model.openFolder('fruit'), true);
  assert.equal(model.navigation.tabs.length, 1);
  assert.equal(JSON.stringify(model.navigation.target()), JSON.stringify({ kind: 'folder', id: 'fruit' }));
  await model.prepareClose();
});

test('trashed folders stay available to their own page without joining the active list', async () => {
  const folder = (folderId, status) => ({ folderId, spaceId: 's', name: folderId, parentFolderId: null, area: 'notes', revision: 2,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', status });
  const requests = [];
  const model = unitWindow({ client: new CoreClient(async command => {
    requests.push(command.method + ':' + (command.status ?? ''));
    return command.method === 'folder.list'
      // Each area lists its own folders (the window reads Notes and Templates).
      ? { ok: true, value: { folders: command.area === 'notes' ? [folder('live', 'active'), folder('gone', 'trashed')] : [] } }
      : { ok: true, value: { pages: [] } };
  }), spaceId: 's', windowId: 'w', nextId: ids() });
  await model.refreshFolders();
  assert.ok(requests.includes('folder.list:all'), 'one list call reads every status');
  assert.equal(JSON.stringify(model.folders.map(item => item.folderId)), JSON.stringify(['live']), 'the sidebar list stays active only');
  assert.equal(JSON.stringify(model.trashedFolders.map(item => item.folderId)), JSON.stringify(['gone']));
  assert.equal(JSON.stringify(model.folderRecords.map(item => item.folderId)), JSON.stringify(['live', 'gone']));
});

test('Duplicate from a folder page opens the copy in the invoking pane', async t => {
  const { data } = store(t);
  const model = unitWindow({ client: client(), spaceId: 's', windowId: 'w', nextId: ids(), stateStore: port(data) });
  await model.start();
  await model.openFolder('fruit');
  const location = model.navigation.location();
  model.duplicateFolder = async (id, revision) => ({ folders: [{ sourceId: id, resourceId: 'copy' }, { sourceId: 'child', resourceId: 'copy-child' }], pages: [], revision });
  const saved = await model.duplicateAndOpenFolder('fruit', 3);
  assert.equal(saved.revision, 3);
  assert.equal(model.navigation.entry(), 'folder:copy');
  assert.equal(JSON.stringify(model.navigation.location()), JSON.stringify(location));
  assert.equal(model.pageId, null);
  await model.prepareClose();
});

test('closing a tab keeps the last five, newest first, and reopening restores its panes and history under new ids', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  for (const page of ['b', 'c', 'd', 'e', 'f', 'g']) nav.newTab(page);
  nav.open('g2');
  assert.equal(nav.tabs.length, 7);
  assert.deepEqual(nav.closedTabs, [], 'nothing is kept until a tab closes');
  const closing = nav.tabs.map(tab => tab.id);
  for (const id of closing.slice(0, 6)) assert.equal(nav.closeTab(id), true);
  assert.equal(MAX_CLOSED_TABS, 5);
  assert.equal(nav.closedTabs.length, 5, 'only the last five are kept');
  assert.deepEqual(nav.closedTabs.map(tab => tab.id), closing.slice(1, 6).reverse(), 'newest first; the oldest was dropped');
  assert.equal(nav.closeTab('missing'), false);
  // The last tab is active, closing the active tab picks the one before it (it was last), and none is left when all are closed.
  assert.equal(nav.activeTab.id, closing[6]);
  assert.equal(nav.closeTab(closing[6]), true);
  assert.equal(nav.activeTab, undefined);
  assert.equal(nav.value.activeTabId, null);
  // Reopen the newest: its history comes back with Back working, as the active tab, under new ids.
  assert.equal(nav.reopenClosedTab(), true);
  assert.deepEqual(nav.activePane.history, ['g', 'g2']);
  assert.equal(nav.canTravel(-1), true);
  assert.equal(closing.includes(nav.activeTab.id) || closing.includes(nav.activePane.id), false, 'new ids');
  assert.equal(nav.closedTabs.length, 4, 'the reopened one leaves the list');
  assert.equal(nav.reopenClosedTab(99), false);
});

test('closing one pane of a split tab keeps the tab and its other pane, and the closed pane can be reopened', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  nav.open('a2');
  nav.split('b');
  const tab = nav.activeTab.id;
  const [left, right] = nav.activeTab.panes.map(pane => pane.id);
  assert.equal(nav.closePane(tab, 'missing'), false);
  assert.equal(nav.closePane('missing', left), false);
  // Closing the inactive pane leaves the active one active.
  assert.equal(nav.closePane(tab, left), true);
  assert.deepEqual(nav.activeTab.panes.map(pane => pane.id), [right]);
  assert.equal(nav.activeTab.id, tab);
  assert.equal(nav.activePane.id, right);
  assert.equal(nav.closePane(tab, right), false, 'the only pane closes with its tab');
  assert.deepEqual(nav.closedTabs.map(closed => closed.panes[0].history), [['a', 'a2']]);
  assert.equal(nav.reopenClosedTab(), true);
  assert.deepEqual(nav.activePane.history, ['a', 'a2']);
  // Closing the active pane selects its neighbour.
  nav.split('c');
  const [first, active] = nav.activeTab.panes.map(pane => pane.id);
  assert.equal(nav.closePane(nav.activeTab.id, active), true);
  assert.equal(nav.activePane.id, first);
});

test('a tab with no location is not kept, and closing a middle tab selects the next', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  nav.newTab('b');
  nav.newTab('c');
  const [first, middle, last] = nav.tabs.map(tab => tab.id);
  nav.selectTab(middle);
  nav.closeTab(middle);
  assert.equal(nav.activeTab.id, last, 'the tab after it');
  nav.removeUnavailablePages(['b']);
  assert.deepEqual(nav.closedTabs, [], 'a closed tab left with nothing to show is dropped');
  assert.equal(nav.tabs.length, 2);
  assert.equal(nav.tabs[0].id, first);
});

test('recently closed tabs survive a restart in the saved layout, and a layout without them is unchanged', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  nav.newTab('b');
  nav.closeTab(nav.tabs[1].id);
  const saved = JSON.parse(JSON.stringify(nav.snapshot()));
  let later = 100;
  const restored = new WindowNavigation(() => 'later_' + later++, saved);
  assert.deepEqual(restored.closedTabs.map(tab => tab.panes[0].history), [['b']]);
  assert.equal(restored.reopenClosedTab(), true);
  assert.equal(restored.entry(), 'b');
  assert.equal(Object.hasOwn(restored.snapshot(), 'closed'), false, 'emptied: no key is saved');
  assert.deepEqual(new WindowNavigation(ids()).snapshot(), { version: 2, tabs: [], activeTabId: null });
  // A malformed closed list is rejected like any other bad layout.
  assert.throws(() => parseNavigation({ ...saved, closed: [] }), /INVALID_WINDOW_LAYOUT/);
  assert.throws(() => parseNavigation({ ...saved, closed: Array.from({ length: 6 }, (_, i) => ({ ...saved.closed[0], id: 't' + i, panes: [{ ...saved.closed[0].panes[0], id: 'p' + i }], activePaneId: 'p' + i })) }), /INVALID_WINDOW_LAYOUT/);
  assert.throws(() => parseNavigation({ ...saved, closed: [{ id: 'x' }] }), /INVALID_WINDOW_LAYOUT/);
});

test('the workspace closes and reopens tabs through the one navigation path and saves them', async t => {
  const { data } = store(t);
  const model = unitWindow({ client: client(), spaceId: 's', windowId: 'w', nextId: ids(), stateStore: port(data) });
  await model.start();
  assert.equal(await model.openInNewTab('x'), true);
  assert.equal(await model.openInNewTab('y'), true);
  const closing = model.navigation.activeTab.id;
  assert.equal(await model.closeTab(closing), true);
  assert.equal(model.navigation.closedTabs.length, 1);
  await model.prepareClose();
  let later = 100;
  const again = unitWindow({ client: client(), spaceId: 's', windowId: 'w', nextId: () => 'later_' + later++, stateStore: port(data) });
  await again.start();
  assert.equal(again.navigation.closedTabs.length, 1, 'saved with the layout');
  assert.equal(await again.reopenClosedTab(), true);
  assert.equal(again.navigation.entry(), 'y');
  await again.prepareClose();
});

test('a New tab page is replaced on navigation, stays out of Back history, and is not kept in closed tabs', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  nav.newTab(NEW_TAB_ENTRY);
  assert.equal(nav.entry(), NEW_TAB_ENTRY);
  assert.equal(nav.canTravel(-1), false);
  nav.open('b');
  assert.equal(nav.entry(), 'b');
  assert.deepEqual(nav.activePane.history, ['b']);
  assert.equal(nav.canTravel(-1), false, 'cannot go Back to New tab');
  nav.newTab(NEW_TAB_ENTRY);
  const newTabId = nav.activeTab.id;
  assert.equal(nav.closeTab(newTabId), true);
  assert.equal(nav.closedTabs.length, 0, 'closing a blank New tab is not kept in recently closed');

  const existingTabId = nav.tabs[0].id;
  nav.newTab(NEW_TAB_ENTRY);
  assert.equal(nav.tabs.length, 3);
  assert.equal(nav.selectTab(existingTabId), true);
  assert.equal(nav.tabs.length, 2, 'switching away from a New tab removes it');
  assert.equal(nav.activeTab.id, existingTabId);
  assert.equal(nav.closedTabs.length, 0, 'discarding a New tab on switch is not kept in recently closed');
});

test('New tab-only panes and closed history are discarded by every navigation close path', () => {
  const nav = new WindowNavigation(ids());
  nav.open('a');
  nav.split(NEW_TAB_ENTRY);
  assert.equal(nav.closePane(nav.activeTab.id, nav.activePane.id), true);
  assert.deepEqual(nav.closedTabs, []);
  assert.equal(nav.entry(), 'a');
  nav.split(NEW_TAB_ENTRY);
  nav.openFolder('folder');
  assert.equal(nav.closePane(nav.activeTab.id, nav.activePane.id), true);
  assert.deepEqual(nav.closedTabs[0].panes[0].history, [folderEntry('folder')]);
  assert.equal(nav.reopenClosedTab(), true);
  assert.deepEqual(nav.activePane.history, [folderEntry('folder')]);

  const closed = {
    id: 'old-new-tab', activePaneId: 'old-pane',
    panes: [{ id: 'old-pane', history: [NEW_TAB_ENTRY], index: 0, visited: [] }],
  };
  const restored = new WindowNavigation(ids(), { ...nav.snapshot(), closed: [closed] });
  assert.deepEqual(restored.closedTabs, [], 'do not revive a previously saved empty New tab');
  assert.equal(Object.hasOwn(restored.snapshot(), 'closed'), false);
});

test('default creation settles only its own source group without waiting for its own receipt', async () => {
  const model = unitWindow({ client: client(), spaceId: 's', windowId: 'w', nextId: ids() });
  await model.start();
  model.creating = Promise.resolve();
  model.pendingCreate = { method: 'page.create', pageId: 'created', operationId: 'template-create', kind: 'note', parentFolderId: 'folder' };
  assert.equal(await model.prepareResourceMutation('other', ['template'], 'unrelated'), false);
  assert.equal(await model.prepareResourceMutation('self', ['created'], 'template-create'), false);
  assert.equal(await model.prepareResourceMutation('template', ['template'], 'template-create'), true);
  assert.equal(model.resourceSettlements.get('template').safe, true);
  model.resourceSettlements.clear();
  model.creating = null;
  assert.equal(await model.prepareResourceMutation('uncertain', ['template'], 'template-create'), false);
});


test('selected-note creation settles only its correlated destination and still guards pending results and save failures', async () => {
  const model = unitWindow({ client: client(), spaceId: 's', windowId: 'w', nextId: ids() });
  await model.start();
  model.creating = Promise.resolve();
  model.pendingCreate = { method: 'page.create', kind: 'task', pageId: 'task', operationId: 'selected-create',
    inNote: { noteId: 'note', expectedHead: 'a'.repeat(64), blockId: 'slot' } };
  assert.equal(await model.prepareResourceMutation('unrelated', ['note'], 'other'), false);
  assert.equal(await model.prepareResourceMutation('wrong', ['another'], 'selected-create'), false);
  assert.equal(await model.prepareResourceMutation('extra', ['note', 'another'], 'selected-create'), false);
  assert.equal(await model.prepareResourceMutation('self', ['task'], 'selected-create'), false);
  const events = [];
  const editor = { frozen: false, freeze() { this.frozen = true; events.push('freeze'); },
    async flush() { events.push('flush'); }, resumeAfterRefusedClose() { this.frozen = false; } };
  model.editors.set('note', editor);
  assert.equal(await model.prepareResourceMutation('note', ['note'], 'selected-create'), true);
  assert.deepEqual(events, ['freeze', 'flush']);
  assert.equal(editor.frozen, true);
  assert.equal((await model.prepareClose()).safe, false);
  model.refreshPageMetadata = async () => true;
  await model.finishResourceMutation('note');
  assert.equal(editor.frozen, false);
  editor.flush = async () => { throw Error('save refused'); };
  assert.equal(await model.prepareResourceMutation('unsafe', ['note'], 'selected-create'), false);
  await model.finishResourceMutation('unsafe');
  assert.equal(editor.frozen, false);
  model.creating = null;
  assert.equal(await model.prepareResourceMutation('uncertain', ['note'], 'selected-create'), false);
});

test('accepted summaries keep title, cover and gallery head together despite draft titles and late list reads', async () => {
  let finishList;
  const model = unitWindow({ client: { execute: () => new Promise(resolve => { finishList = resolve; }) },
    spaceId: 'space', windowId: 'window', nextId: ids() });
  const first = { pageId: 'note', kind: 'note', title: 'Accepted', head: 'a'.repeat(64), sequence: 1,
    cover: { provider: 'link', src: 'https://example.com/first.png' } };
  model.acceptPageSummary(first);
  model.setDraftTitle(first.pageId, 'Typing', first.sequence);
  assert.equal(model.presentedPages[0].title, 'Typing');
  assert.equal(model.pages[0].title, 'Accepted');
  assert.equal(model.pages[0].head, first.head);
  const pendingList = model.list();
  const second = { pageId: first.pageId, kind: 'note', title: 'Peer saved', head: 'b'.repeat(64), sequence: 2 };
  model.acceptPageSummary(second);
  model.setDraftTitle(first.pageId, 'Old context title', first.sequence);
  model.acceptPageSummary(first);
  finishList({ ok: true, value: { pages: [first] } });
  await pendingList;
  assert.deepEqual(model.pages, [second]);
  assert.equal(model.presentedPages[0].title, second.title);
  assert.equal(model.pages[0].cover, undefined);
  model.setDraftTitle(second.pageId, 'Typing again', second.sequence);
  assert.equal(model.presentedPages[0].title, 'Typing again');
  assert.equal(model.pages[0].title, second.title);
});

test('cover writes project an accepted current page, not the selected cover or an old receipt', async () => {
  const first = { pageId: 'note', kind: 'note', title: 'Accepted', head: 'a'.repeat(64), sequence: 1 };
  const committed = { ...first, head: 'b'.repeat(64), sequence: 2 };
  const newer = { ...first, title: 'Peer changed it', head: 'c'.repeat(64), sequence: 3,
    cover: { provider: 'link', src: 'https://example.com/peer.png' } };
  const methods = [];
  const model = unitWindow({ client: { execute: async command => {
    methods.push(command.method);
    return { ok: true, value: command.method === 'page.update' ? committed : newer };
  } }, spaceId: 'space', windowId: 'window', nextId: ids() });
  model.acceptPageSummary(first);
  const entry = { pageId: first.pageId, cover: { provider: 'link', src: 'https://example.com/selected.png' },
    command: { method: 'page.update' } };
  model.coverWrites.set(first.pageId, entry);
  await model.submitCover(entry);
  assert.deepEqual(methods, ['page.update', 'page.read']);
  assert.deepEqual(model.pages, [newer]);
  assert.equal(model.coverWrites.size, 0);
  model.coverWrites.set(first.pageId, entry);
  await model.submitCover(entry);
  assert.deepEqual(methods, ['page.update', 'page.read', 'page.update'], 'newer accepted projection needs no second read');
  assert.deepEqual(model.pages, [newer]);
});

test('accepted task ownership does not latch a temporary resource hold into page read-only state', async () => {
  const model = unitWindow({ client: client(), spaceId: 's', windowId: 'w', nextId: ids() });
  await model.start();
  const editor = model.editor('task');
  editor.ownerNoteId = null;
  editor.setReadOnly(true);
  model.resourceSettlements.set('hold', { pageIds: ['task'], editors: new Map(), safe: true });
  editor.onAccepted({ pageId: 'task', kind: 'task', title: 'Task', head: 'a'.repeat(64), sequence: 1, pageEnabled: true }, true, true);
  assert.equal(editor.readOnly, false, 'the accepted Inbox task is not permanently read-only');
  assert.equal(model.isPageReadOnly('task'), true, 'the live hold still prevents editing');
  model.resourceSettlements.clear();
  assert.equal(model.isPageReadOnly('task'), false);
});

test('accepted task editing cannot bypass Core discovery membership', async () => {
  const reads = [];
  const model = unitWindow({ client: { execute: command => new Promise(resolve => {
    assert.equal(command.method, 'page.list'); reads.push(resolve);
  }) }, spaceId: 'space', windowId: 'window', nextId: ids() });
  const blueprint = { pageId: 'blueprint', kind: 'task', title: 'Predefined task', head: 'a'.repeat(64), sequence: 1 };
  model.acceptPageSummary(blueprint);
  assert.deepEqual(model.pages, [], 'an editor checkout does not admit a task into discovery');
  reads.shift()({ ok: true, value: { pages: [] } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(model.pages, [], 'Core excludes the template task');
  const live = { ...blueprint, pageId: 'live-task', title: 'Live task' };
  model.acceptPageSummary(live);
  reads.shift()({ ok: true, value: { pages: [live] } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(model.pages, [live], 'ordinary tasks are admitted by the canonical list');
});

test('title presentation survives index-before-rebase and publishes a save with the current draft atomically', () => {
  const titles = [];
  const model = unitWindow({ client: client(), spaceId: 's', windowId: 'w', nextId: ids(),
    changed: () => titles.push(model.presentedPages[0]?.title) });
  const first = { pageId: 'note', kind: 'note', title: 'Old title', head: 'a'.repeat(64), sequence: 1 };
  model.acceptPageSummary(first);
  // Retained contexts, rather than an unowned display cache, keep live edits.
  model.editor('note').contexts.set('retained', {});
  model.setDraftTitle('note', 'Typing continues', 1);
  const saved = { ...first, title: 'Typing', head: 'b'.repeat(64), sequence: 2 };
  titles.length = 0;
  model.setAcceptedPages([saved]);
  assert.equal(model.presentedPages[0].title, 'Typing continues');
  model.acceptPageSummary(saved, true, 'Typing continues');
  assert.ok(titles.every(title => title === 'Typing continues'), 'the acknowledged prefix is never published between live titles');
  assert.equal(model.pages[0].title, 'Typing', 'saved values are not changed by presentation');
  model.acceptPageSummary({ ...saved, title: 'Peer plus local', head: 'c'.repeat(64), sequence: 3 }, true, 'Peer plus local');
  assert.equal(model.presentedPages[0].title, 'Peer plus local', 'the accepted rebase releases the previous draft');
});

test('task title presentation can advance before the Core discovery index without admitting a hidden task', async () => {
  let finishList;
  const model = unitWindow({ client: { execute: () => new Promise(resolve => { finishList = resolve; }) },
    spaceId: 's', windowId: 'w', nextId: ids() });
  const task = { pageId: 'task', kind: 'task', title: 'Old', head: 'a'.repeat(64), sequence: 1 };
  model.setAcceptedPages([task]);
  model.editor('task').contexts.set('retained', {});
  model.setDraftTitle('task', 'New title', 1);
  model.acceptPageSummary({ ...task, title: 'New', head: 'b'.repeat(64), sequence: 2 }, true, 'New title');
  assert.equal(model.pages[0].sequence, 1, 'an editor projection cannot admit discovery membership');
  assert.equal(model.presentedPages[0].title, 'New title');
  finishList({ ok: true, value: { pages: [] } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(model.pages, [], 'Core may remove the task from discovery');
  assert.equal(model.draftTitles.has('task'), false);
});

test('folder title receipts and refreshes cannot roll back a newer accepted revision in either area', async () => {
  for (const area of ['notes', 'templates']) {
    const latest = { folderId: 'f', spaceId: 's', name: 'Latest name', area, parentFolderId: null, revision: 3, status: 'active' };
    const older = { ...latest, name: 'Old name', revision: 2 };
    const names = [];
    const model = unitWindow({ client: { execute: async command => ({ ok: true, value: command.method === 'folder.update'
      ? { ...older, operationId: command.operationId } : command.method === 'folder.list'
        ? { folders: command.area === area ? [older] : [] } : {} }) },
      spaceId: 's', windowId: 'w', nextId: ids(), changed: () => names.push(model.folderRecords[0]?.name) });
    model.templateFolders = area === 'templates' ? [latest] : []; model.setFolders(area === 'notes' ? [latest] : []);
    // An old exact retry is a valid receipt, not permission to republish old data.
    await model.updateFolder('f', 1, { name: 'Old name' });
    assert.equal(model.folderRecords[0].name, 'Latest name');
    assert.ok(names.every(name => name === 'Latest name'));
    assert.equal(model.folderRecords[0].revision, 3);
  }
});

test('a pending folder rename has one stable display value while raw metadata waits for its receipt', async () => {
  let finish, pendingCommand;
  const first = { folderId: 'f', spaceId: 's', name: 'Before', area: 'notes', parentFolderId: null, revision: 1, status: 'active' };
  const saved = { ...first, name: 'After', revision: 2 };
  const model = unitWindow({ client: { execute: command => command.method === 'folder.update'
    ? new Promise(resolve => { finish = resolve; pendingCommand = command; }) : Promise.resolve({ ok: true, value: command.method === 'folder.list'
      ? { folders: command.area === 'notes' ? [saved] : [] } : {} }) }, spaceId: 's', windowId: 'w', nextId: ids() });
  model.setFolders([first]);
  const change = model.updateFolder('f', 1, { name: 'After' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(model.folders[0].name, 'Before', 'pending input never mutates canonical metadata');
  assert.equal(model.presentedFolders[0].name, 'After');
  assert.equal(model.presentedFolderRecords[0].name, 'After');
  assert.equal(model.presentedFolderRecords[0].revision, 1);
  assert.equal(model.presentedFolderRecords, model.presentedFolderRecords, 'subscription snapshots stay referentially stable');
  finish({ ok: true, value: { ...saved, operationId: pendingCommand.operationId } });
  await change;
  assert.equal(model.folders[0].name, 'After');
  assert.equal(model.presentedFolders[0].name, 'After');
  assert.equal(model.resourceWrites.size, 0);
  const refusal = model.updateFolder('f', 2, { name: 'Refused' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(model.presentedFolders[0].name, 'Refused');
  finish({ ok: false, error: { code: 'READ_ONLY' } });
  await assert.rejects(refusal, /Could not save/);
  assert.equal(model.presentedFolders[0].name, 'After', 'refusal releases pending presentation to the accepted name');
  assert.equal(model.resourceWrites.size, 0);
});
