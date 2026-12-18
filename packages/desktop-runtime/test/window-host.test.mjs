import { WindowLifecycle } from '../src/host/window-lifecycle.mjs';
import { WindowStateStore } from '../src/host/view-state.mjs';
import { purgeSpaceFiles } from '../src/purge-space-files.mjs';
import { directories } from '../src/media-files.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bootstrap } from '../../../apps/desktop/host/bootstrap.mjs';
import {
  windowArguments,
  windowDirectory,
  readWindowRecord,
} from '../../../apps/desktop/host/window-records.mjs';
const config = {
  url: 'http://127.0.0.1:12345/',
  token: 'private',
  spaceId: 's',
  windowId: 'parent',
  bootNonce: 'nonce',
};
function host(override) {
  const messages = [],
    timers = new Map();
  let next = 0;
  const context = vm.createContext({
    location: {
      origin: 'http://127.0.0.1:12345',
      pathname: '/',
      set href(value) {
        const url = new URL(value);
        messages.push(JSON.parse(url.searchParams.get('m')));
      },
    },
    setTimeout: (fn) => {
      timers.set(++next, fn);
      return next;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  if (override) context.__clutterNativeWindowConfig = override;
  vm.runInContext(bootstrap(config), context);
  return { context, messages, timers };
}
test('window bridge scopes native requests/replies and close nonces; child initialization uses its own window context', async () => {
  const {
    context: c,
    messages,
    timers,
  } = host({
    ...config,
    url: 'http://127.0.0.1:12345',
    windowId: 'child',
    bootNonce: 'childnonce',
    initialPageId: 'note',
    titlebarOverlay: true,
  });
  assert.equal(c.__clutterHost.windowId, 'child');
  assert.equal(c.__clutterHost.initialPageId, 'note');
  assert.equal(c.__clutterHost.titlebarOverlay, true);
  assert.equal(host().context.__clutterHost.titlebarOverlay, false);
  const first = c.__clutterOpenWindow({ pageId: 'note', requestId: 'op' });
  assert.equal(
    c.__clutterOpenWindow({ pageId: 'note', requestId: 'op' }),
    first
  );
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0], {
    event: 'open-window',
    pageId: 'note',
    requestId: 'op',
    windowId: 'child',
    bootNonce: 'childnonce',
  });
  assert(!JSON.stringify(messages).includes('private'));
  c.__clutterHostReply({ requestId: 'other', ok: true });
  assert.equal(timers.size, 1);
  c.__clutterHostReply({
    requestId: 'op',
    ok: true,
    value: { windowId: 'next' },
  });
  assert.equal((await first).windowId, 'next');
  assert.equal(timers.size, 0);
  await assert.rejects(
    c.__clutterOpenWindow({ pageId: '../bad', requestId: 'op2' }),
    /INVALID_WINDOW_REQUEST/
  );
  c.clutterWindow = {
    prepareClose: async () => ({ safe: false }),
    resume: () => {
      c.resumed = true;
    },
  };
  await c.__clutterClose('guard');
  assert.deepEqual(messages.at(-1), {
    event: 'close',
    guardNonce: 'guard',
    safe: false,
    windowId: 'child',
    bootNonce: 'childnonce',
  });
  c.__clutterResume();
  assert.equal(c.resumed, true);
  c.__clutterCloseWindow();
  assert.deepEqual(messages.at(-1), { event: 'close-window', windowId: 'child', bootNonce: 'childnonce' });
  const unknown = c.__clutterOpenWindow({
    pageId: 'note',
    requestId: 'unknown',
  });
  [...timers.values()][0]();
  await assert.rejects(unknown, /WINDOW_OUTCOME_UNKNOWN/);
});
test('developer window reopen is explicitly scoped to its existing session and validates opaque ID records', () => {
  const base = mkdtempSync(join(tmpdir(), 'clutter-window57-'));
  try {
    assert.deepEqual(windowArguments(['--reopen', '--window-id', 'child']), {
      flags: ['--reopen'],
      windowId: 'child',
    });
    for (const args of [
      ['--new', '--window-id', 'child'],
      ['--reopen', '--window-id', '../child'],
      ['--reopen', '--reopen'],
      ['--oops'],
    ])
      assert.throws(() => windowArguments(args));
    const directory = windowDirectory(base, 'session1');
    writeFileSync(
      join(directory, 'child.json'),
      JSON.stringify({ windowId: 'child', initialPageId: 'note' }),
      { mode: 0o600 }
    );
    assert.deepEqual(readWindowRecord(directory, 'child'), {
      windowId: 'child',
      initialPageId: 'note',
    });
    assert.throws(() =>
      readWindowRecord(windowDirectory(base, 'session2'), 'child')
    );
    writeFileSync(
      join(directory, 'child.json'),
      JSON.stringify({ windowId: 'other', initialPageId: 'note' })
    );
    assert.throws(
      () => readWindowRecord(directory, 'child'),
      /INVALID_WINDOW_RECORD/
    );
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
test('profile window bridge captures the Space of the originating note', async () => {
  const { context, messages } = host({
    ...config, spaceId: null, initialSpaceId: 'previous-space',
  });
  assert.equal(context.__clutterHost.initialSpaceId, 'previous-space');
  await assert.rejects(
    context.__clutterOpenWindow({ pageId: 'note', requestId: 'op' }),
    /INVALID_WINDOW_REQUEST/
  );
  const child = context.__clutterOpenWindow({
    pageId: 'note', requestId: 'op', spaceId: 'current-space',
  });
  assert.equal(messages[0].spaceId, 'current-space');
  context.__clutterHostReply({ requestId: 'op', ok: true, value: { windowId: 'child' } });
  assert.equal((await child).windowId, 'child');
});

test('native development quit requests are exposed only to a development host', () => {
  assert.equal(host().context.__clutterDevQuit, undefined);
  const messages = [];
  const context = vm.createContext({
    location: {
      origin: 'http://127.0.0.1:12345',
      pathname: '/',
      set href(value) {
        messages.push(JSON.parse(new URL(value).searchParams.get('m')));
      },
    },
  });
  vm.runInContext(bootstrap({ ...config, development: true }), context);
  context.__clutterDevQuit();
  assert.deepEqual(messages, [{
    event: 'dev-quit', windowId: 'parent', bootNonce: 'nonce',
  }]);
});

test('Space deletion closes matching live windows and retains the initiating or first connected survivor', () => {
  const events = new Map();
  const lifecycle = new WindowLifecycle({ exists: () => true, fallback: () => 'previous' });
  const open = (id, spaceId) => {
    events.set(id, []);
    return lifecycle.connect(id, spaceId, event => events.get(id).push(event), () => {});
  };
  const a = open('a', 'A');
  open('b', 'B');
  open('c', 'B');
  lifecycle.deleted('B', 'b');
  assert.equal(events.get('a').length, 1);
  assert.equal(events.get('b').at(-1).action, 'close');
  assert.equal(events.get('c').at(-1).action, 'close');
  lifecycle.deleted('A', 'a');
  assert.equal(events.get('a').at(-1).action, 'switch');
  assert.equal(events.get('a').at(-1).nextSpaceId, 'previous');
  a();
  lifecycle.stop();

  const all = new WindowLifecycle({ exists: () => true, fallback: () => null });
  for (const id of ['first', 'initiator', 'third', 'fourth', 'fifth']) {
    events.set(id, []);
    all.connect(id, 'B', event => events.get(id).push(event), () => {});
  }
  all.deleted('B', 'initiator');
  assert.equal(events.get('initiator').at(-1).action, 'switch');
  assert.equal(events.get('initiator').at(-1).nextSpaceId, null);
  for (const id of ['first', 'third', 'fourth', 'fifth'])
    assert.equal(events.get(id).at(-1).action, 'close');
  all.deleted('B', 'initiator');
  assert.equal(events.get('initiator').length, 2);
  all.stop();

  const headless = new WindowLifecycle({ exists: () => true, fallback: () => 'next' });
  for (const id of ['first', 'second']) {
    events.set(id, []);
    headless.connect(id, 'B', event => events.get(id).push(event), () => {});
  }
  headless.deleted('B');
  assert.equal(events.get('first').at(-1).action, 'switch');
  assert.equal(events.get('second').at(-1).action, 'close');
  headless.stop();
});

test('window Space history persists MRU visits and removes a purged Space without losing prior visits', () => {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-window-space-history-'));
  try {
    directories({ dir: directory }, { create: true });
    let store = new WindowStateStore(directory);
    store.selectSpace('one', 'A');
    store.selectSpace('one', 'B');
    store.selectSpace('one', 'C');
    store.selectSpace('one', 'B');
    store.selectSpace('two', 'C');
    assert.deepEqual(store.recentSpaces('one'), ['B', 'C', 'A']);
    store = new WindowStateStore(directory);
    assert.deepEqual(store.recentSpaces('one'), ['B', 'C', 'A']);
    purgeSpaceFiles(directory, 'B', false, [], () => false);
    assert.equal(store.selectedSpace('one'), undefined);
    assert.deepEqual(store.recentSpaces('one'), ['C', 'A']);
    assert.equal(store.selectedSpace('two'), 'C');
    writeFileSync(store.stateFile('space:legacy'), JSON.stringify({ windowId: 'legacy', spaceId: 'A' }), { mode: 0o600 });
    assert.deepEqual(store.recentSpaces('legacy'), ['A']);
    store.selectSpace('legacy', 'B');
    assert.deepEqual(store.recentSpaces('legacy'), ['B', 'A']);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
