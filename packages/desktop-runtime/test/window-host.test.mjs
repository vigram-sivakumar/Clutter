import { WindowLifecycle } from '../src/host/window-lifecycle.mjs';
import { SpaceAdmission } from '../src/host/space-admission.mjs';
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

test('cross-Space admission registers both sides before work and drains before either deletion', async () => {
  const admission = new SpaceAdmission();
  const events = [];
  let complete;
  const held = new Promise(resolve => { complete = resolve; });
  const move = admission.run(['source', 'destination'], async () => {
    events.push('move started');
    await held;
    events.push('move settled');
  });
  const sourceDelete = admission.delete('source', () => events.push('source deleted'));
  const destinationDelete = admission.delete('destination', () => events.push('destination deleted'));
  assert.throws(() => admission.run(['other', 'destination'], () => {}), /SPACE_DELETING/);
  assert.throws(() => admission.run(['source'], () => {}), /SPACE_DELETING/);
  await assert.rejects(admission.delete('destination', () => {}), /SPACE_DELETING/);
  await admission.run(['other'], () => events.push('unrelated'));
  assert.deepEqual(events, ['move started', 'unrelated']);
  complete();
  await Promise.all([move, sourceDelete, destinationDelete]);
  assert.equal(events[2], 'move settled');
  assert.deepEqual(events.slice(3).sort(), ['destination deleted', 'source deleted']);
  await admission.run(['source', 'source'], () => events.push('same-space'));
  await admission.delete('other', () => events.push('no leaked admission'));
  assert.equal(events.at(-1), 'no leaked admission');
});

test('Space admission releases rejected work and a refused deletion without leaking reservations', async () => {
  const admission = new SpaceAdmission();
  let fail;
  const held = new Promise((_, reject) => { fail = reject; });
  const request = admission.run(['a', 'b'], () => held);
  const rejected = assert.rejects(request, /failed operation/);
  const deletion = admission.delete('b', () => { throw new Error('delete failed'); });
  const refused = assert.rejects(deletion, /delete failed/);
  fail(new Error('failed operation'));
  await Promise.all([rejected, refused]);
  assert.equal(await admission.run(['a', 'b'], () => 'ready'), 'ready');
});

test('resource settlement waits for every affected window and refuses unsafe, disconnected or timed-out views', async () => {
  const lifecycle = new WindowLifecycle({ exists: () => true, fallback: () => null });
  const events = new Map();
  const open = (id, spaceId) => {
    events.set(id, []);
    return lifecycle.connect(id, spaceId, event => events.get(id).push(event), () => {});
  };
  open('a', 'source'); const disconnectB = open('b', 'source'); open('unrelated', 'other');
  let settled = false;
  const pending = lifecycle.prepareResources('source', ['note', 'owned-task'], 'move').then(() => { settled = true; });
  assert.deepEqual(events.get('a').at(-1).pageIds, ['note', 'owned-task']);
  assert.equal(events.get('unrelated').length, 1);
  assert.equal(lifecycle.busy('source', 'new'), true);
  assert.throws(() => lifecycle.connect('new', 'source', () => {}, () => {}), /RESOURCES_CHANGING/);
  assert.throws(() => lifecycle.select('a', 'other'), /RESOURCES_CHANGING/);
  assert.throws(() => lifecycle.acknowledgeResources('unrelated', 'move', true), /INVALID_SETTLEMENT/);
  lifecycle.acknowledgeResources('a', 'move', true);
  await Promise.resolve(); assert.equal(settled, false);
  lifecycle.acknowledgeResources('b', 'move', true); await pending;
  lifecycle.finishResources('move', ['note', 'owned-task'], true);
  assert.equal(events.get('a').at(-1).accepted, true);
  assert.deepEqual(events.get('b').at(-1).unavailablePageIds, ['note', 'owned-task']);
  assert.equal(lifecycle.busy('source', 'a'), false);
  const unsafe = assert.rejects(lifecycle.prepareResources('source', ['note'], 'trash'), error => error.code === 'SAVE_REQUIRED');
  lifecycle.acknowledgeResources('a', 'trash', false); await unsafe;
  assert.equal(events.get('b').at(-1).accepted, false);
  const gone = assert.rejects(lifecycle.prepareResources('source', ['note'], 'disconnected'), error => error.code === 'WINDOW_DISCONNECTED');
  disconnectB(); await gone;
  await assert.rejects(lifecycle.prepareResources('source', ['note'], 'timeout', 5), error => error.code === 'SAVE_SETTLEMENT_TIMEOUT');
  assert.equal(lifecycle.settlements.size, 0);
  lifecycle.stop();
});

test('resource admission drains prior work, reserves both Spaces and admits settlement saves until completion', async () => {
  const admission = new SpaceAdmission(), prior = Promise.withResolvers(), mutation = Promise.withResolvers();
  const events = [];
  const earlier = admission.run(['destination'], () => prior.promise);
  const move = admission.mutate(['source', 'destination'], async () => { events.push('prepared'); await mutation.promise; return 'moved'; });
  assert.equal(admission.busy('source'), true);
  assert.throws(() => admission.run(['source'], () => {}, true), /RESOURCES_CHANGING/);
  assert.throws(() => admission.run(['destination'], () => {}, true), /RESOURCES_CHANGING/);
  await assert.rejects(admission.mutate(['source'], () => {}), /RESOURCES_CHANGING/);
  await admission.run(['source'], () => events.push('saved'));
  assert.deepEqual(events, ['saved']);
  prior.resolve(); await earlier;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['saved', 'prepared']);
  mutation.resolve(); assert.equal(await move, 'moved');
  assert.equal(admission.busy('source'), false);
  await assert.rejects(admission.mutate(['source'], () => { throw Error('refused'); }), /refused/);
  assert.equal(await admission.run(['source'], () => 'released', true), 'released');
});

test('settlement includes records materialised while saving and holds both rounds until the mutation finishes', async () => {
  const lifecycle = new WindowLifecycle({ exists: () => true, fallback: () => null });
  let pages = ['note'], serial = 0;
  const events = [];
  lifecycle.connect('view', 'space', event => {
    events.push(event);
    if (event.type !== 'resources-prepare') return;
    if (serial === 1) pages = ['note', 'new-owned-task'];
    lifecycle.acknowledgeResources('view', event.token, true);
  }, () => {});
  const group = await lifecycle.prepareResourceGroup('space', () => pages, () => String(++serial), undefined, 'template-create');
  assert.deepEqual(events.filter(event => event.type === 'resources-prepare').map(event => event.creationOperationId), ['template-create', 'template-create']);
  assert.equal(serial, 2);
  assert.deepEqual(group.pageIds, ['note', 'new-owned-task']);
  assert.equal(lifecycle.settlements.size, 2);
  assert.equal(events.filter(event => event.type === 'resources-finished').length, 0);
  group.finish(group.pageIds, true);
  assert.equal(lifecycle.settlements.size, 0);
  assert.equal(events.filter(event => event.type === 'resources-finished' && event.accepted).length, 2);
  lifecycle.stop();
});

test('native traffic-light geometry is scoped and rejects malformed animation requests', () => {
  const { context, messages } = host();
  const plan = {sequence:1,x:-280,y:32,fromX:16,fromY:26,startedAt:1700000000000,duration:0.32,curve:[0.45,0,0.15,1]};
  context.__clutterSetTrafficLights(plan);
  assert.deepEqual(JSON.parse(JSON.stringify(messages.at(-1))), {
    event: 'traffic-lights', ...plan, windowId: 'parent', bootNonce: 'nonce',
  });
  const count = messages.length;
  for (const value of [false, {}, {...plan,x:Infinity}, {...plan,fromX:10001},
    {...plan,duration:3}, {...plan,curve:[0,1]}, {...plan,sequence:0}, {...plan,sequence:1.5}, {...plan,startedAt:-1}])
    context.__clutterSetTrafficLights(value);
  assert.equal(messages.length, count);
});

test('desktop chrome follows actual CSS timing, waits for readiness, deduplicates resize and releases observers', async () => {
  const { JSDOM } = await import('jsdom');
  const { observeTrafficLights } = await import('../../../apps/desktop/web/traffic-lights.mjs');
  const dom = new JSDOM('<div id="app"><div class="workspace" data-sidebar-collapsed="false"><div class="workspace__sidebar-slot"><aside class="sidebar"><div class="sidebar__header"><div class="sidebar__controls"><button>Toggle</button></div></div></aside></div></div></div>', {pretendToBeVisual:true});
  const {window}=dom,root=window.document.querySelector('#app'),workspace=root.querySelector('.workspace');
  const calls=[];
  const media=new window.EventTarget();media.matches=false;
  window.matchMedia=()=>media;
  const panel=root.querySelector('.sidebar'),button=root.querySelector('button');
  let slide, left=0, top=12;
  panel.getAnimations=()=>slide ? [slide] : [];
  panel.getBoundingClientRect=()=>({left});
  button.getBoundingClientRect=()=>({top,height:28});
  const animation=(duration,progress,time,pending=false)=>({
    transitionProperty:'transform',playState:'running',pending,currentTime:time,
    ready:Promise.resolve(),finished:new Promise(()=>{}),
    effect:{getComputedTiming:()=>({activeDuration:duration,progress}),getTiming:()=>({easing:'cubic-bezier(0.45, 0, 0.15, 1)'})},
  });
  const transition = (type, target = panel, propertyName = 'transform') => {
    const event = new window.Event(type, {bubbles:true});
    Object.defineProperty(event, 'propertyName', {value:propertyName});
    target.dispatchEvent(event);
  };
  Object.defineProperty(panel,'offsetWidth',{get:()=>280});
  Object.defineProperty(button,'offsetTop',{get:()=>12});
  Object.defineProperty(button,'offsetHeight',{get:()=>28});
  workspace.style.setProperty('--sidebar-panel-inset','0px');
  workspace.style.setProperty('--layout-transition-duration','320ms');
  workspace.style.setProperty('--sidebar-slide-easing','cubic-bezier(0.45, 0, 0.15, 1)');
  const settle=()=>new Promise(resolve=>setTimeout(resolve,40));
  const stop=observeTrafficLights(root,value=>calls.push(value));
  try {
    await settle();
    assert.equal(calls.at(-1).x,16);assert.equal(calls.at(-1).y,26);assert.equal(calls.at(-1).duration,0);
    assert.equal(calls.at(-1).sequence,1);
    const beforeCollapse=calls.length;
    workspace.dataset.sidebarCollapsed='true';
    workspace.style.setProperty('--sidebar-panel-inset','6px');
    await settle();
    assert.equal(calls.length,beforeCollapse,'a missing transition cannot jump ahead of the rendered panel');
    slide=animation(320,0.25,80);left=-70;top=13.5;
    transition('transitionrun');await settle();
    assert.equal(calls.at(-1).x,-264);assert.equal(calls.at(-1).y,32);
    assert.equal(calls.at(-1).fromX,16);assert.equal(calls.at(-1).fromY,26);
    assert.equal(calls.at(-1).duration,0.32);
    const beforePending=calls.length;
    let ready;
    slide=undefined;left=-280;top=18;
    workspace.setAttribute('data-sidebar-floating','');await settle();
    assert.equal(calls.length,beforePending,'reveal must keep hidden controls parked until a real plan exists');
    slide=animation(120,0.25,null,true);
    slide.ready=new Promise(resolve=>{ready=resolve;});
    transition('transitionstart');await settle();
    assert.equal(calls.length,beforePending,'native cannot start before the CSS transition is ready');
    slide.pending=false;slide.currentTime=30;left=-208.5;top=18;ready();await settle();
    assert.equal(calls.at(-1).x,22);
    assert.equal(calls.at(-1).duration,0.12,'use the browser-shortened reversal, not the original 320ms');
    assert.equal(calls.at(-1).fromX,-264);
    const beforeFinish=calls.length;
    slide=undefined;
    transition('transitioncancel');await settle();
    assert.equal(calls.length,beforeFinish,'cancellation with intermediate geometry cannot send an end-pose jump');
    left=6;top=18;
    transition('transitionend',button,'opacity');await settle();
    assert.equal(calls.length,beforeFinish,'child transitions cannot settle the sidebar');
    transition('transitionend');await settle();
    assert.equal(calls.at(-1).x,22);assert.equal(calls.at(-1).duration,0);
    slide=animation(200,0.5,100);left=3;top=15;
    workspace.dataset.sidebarCollapsed='false';workspace.removeAttribute('data-sidebar-floating');
    workspace.style.setProperty('--sidebar-panel-inset','0px');await settle();
    assert.equal(calls.at(-1).fromX,22);assert.equal(calls.at(-1).fromY,32);
    assert.equal(calls.at(-1).x,16);assert.equal(calls.at(-1).y,26);assert.equal(calls.at(-1).duration,0.2);
    const count=calls.length;
    panel.append(window.document.createElement('p'));await settle();
    assert.equal(calls.length,count,'document/sidebar row updates do not restart native motion');
    window.dispatchEvent(new window.Event('resize'));await settle();
    assert.equal(calls.length,count,'unchanged resize geometry cannot overwrite an active native motion');
    // Reduced motion removes the transform transition and exposes its end pose.
    slide=undefined;left=0;top=12;
    media.matches=true;media.dispatchEvent(new window.Event('change'));await settle();
    assert.equal(calls.at(-1).duration,0);
    const reducedCount=calls.length;
    window.dispatchEvent(new window.Event('resize'));await settle();
    assert.equal(calls.length,reducedCount,'native resize owns reapplying the cached plan without a WebView round trip');
    stop();const end=calls.length;
    workspace.removeAttribute('data-sidebar-floating');window.dispatchEvent(new window.Event('resize'));
    transition('transitionrun');await settle();
    assert.equal(calls.length,end);
  } finally {stop();dom.window.close();}
});
