import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import {
  watchFrontend, runDevelopment,
} from '../../../apps/desktop/tools/development.mjs';
import { startDevelopmentClient } from '../../../apps/desktop/web/development.mjs';
import { JSDOM } from 'jsdom';

test('development watcher refuses a frontend rebuild when bundled Core inputs changed', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-dev-contract-'));
  const entry = join(directory, 'source.js'), backend = join(directory, 'contract.js');
  const stylesheet = join(directory, 'source.css');
  writeFileSync(backend, 'export const schema = 1;');
  writeFileSync(entry, 'import { schema } from "./contract.js"; console.log(schema);');
  writeFileSync(stylesheet, 'body { color: red; }');
  const digest = createHash('sha256').update(readFileSync(backend)).digest('hex');
  let restarts = 0;
  const watcher = await watchFrontend(join(directory, 'web'), () => restarts++, {
    entry, stylesheet, runtimeInputs: { [backend]: digest },
  });
  try {
    assert.equal((await fetch(new URL('app.js', watcher.url))).status, 200);
    writeFileSync(backend, 'export const schema = 2;');
    let response, body;
    for (let attempt = 0; attempt < 60; attempt++) {
      response = await fetch(new URL('app.js', watcher.url));
      body = await response.text();
      if (response.status === 503) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(response.status, 503);
    assert.match(body, /Core or runtime changed/);
    assert.equal(restarts, 0);
  } finally { await watcher.dispose(); rmSync(directory, { recursive: true, force: true }); }
});

test('development watcher rebuilds CSS and JavaScript and serves a separate quit request', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-dev-'));
  const entry = join(directory, 'source.js');
  const stylesheet = join(directory, 'source.css');
  writeFileSync(entry, 'console.log("initial")');
  writeFileSync(stylesheet, 'body { color: red; }');
  let restarts = 0;
  const watcher = await watchFrontend(join(directory, 'web'), () => restarts++, {
    entry, stylesheet,
  });
  const text = async (path) => (await fetch(new URL(path, watcher.url))).text();
  const waitForText = async (path, pattern) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (pattern.test(await text(path))) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.match(await text(path), pattern);
  };
  try {
    assert.match(await text('app.js'), /initial/);
    writeFileSync(stylesheet, 'body { color: green; }');
    await waitForText('style.css', /green/);
    assert.equal(restarts, 0);
    writeFileSync(entry, 'console.log("changed")');
    await waitForText('app.js', /changed/);
    assert.equal(restarts, 1);
    watcher.requestQuit(2);
    assert.deepEqual(JSON.parse(await text('command.json')), { quit: 2 });
    assert.equal(restarts, 1);
  } finally {
    await watcher.dispose();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('development client swaps CSS in place and delegates JS refresh and shutdown to the native guard', async () => {
  const dom = new JSDOM('<!doctype html><link rel="stylesheet" href="/style.css"><main><textarea>pending</textarea></main>');
  const window = dom.window;
  const events = new EventTarget();
  let quit = 0, poll, command = { quit: 0 }, disposed = false;
  window.EventSource = class {
    constructor(path) {
      assert.equal(path, '/__dev/events');
      return Object.assign(events, { close: () => { disposed = true; } });
    }
  };
  window.setInterval = (callback) => { poll = callback; return 1; };
  window.clearInterval = () => {};
  window.fetch = async () => Response.json(command);
  window.AbortSignal = AbortSignal;
  window.__clutterDevQuit = () => quit++;
  const editor = window.document.querySelector('textarea');
  const dispose = startDevelopmentClient(window);
  const change = (updated) => {
    const event = new Event('change');
    event.data = JSON.stringify({ added: [], removed: [], updated });
    events.dispatchEvent(event);
  };
  try {
    const original = window.document.querySelector('link');
    change(['/style.css']);
    const replacement = original.nextElementSibling;
    assert.equal(window.document.querySelector('textarea'), editor);
    assert.equal(quit, 0);
    replacement.onload();
    assert.equal(original.isConnected, false);
    change(['/app.js']);
    assert.equal(quit, 1);
    command = { quit: 1 };
    await poll();
    await poll();
    assert.equal(quit, 2, 'a refused close waits for an explicit retry');
    command = { quit: 2 };
    await poll();
    assert.equal(quit, 3);
  } finally {
    dispose();
    assert.equal(disposed, true);
    dom.window.close();
  }
});

test('development supervisor waits for safe native exit, reopens after a JS change, and honors Terminal stop', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-dev-supervisor-'));
  const current = { app: '/test/app', session: 'retained-space' };
  const state = { stopping: false, restarting: false };
  const children = [];
  const requests = [];
  const launch = (executable, args, options) => {
    assert.ok(executable.endsWith('clutter-foundation-desktop'));
    assert.deepEqual(args, ['--host-config', 'host.json']);
    assert.equal(options.detached, true);
    const child = Object.assign(new EventEmitter(), { pid: 100 + children.length });
    children.push(child);
    return child;
  };
  const latest = join(directory, 'latest.json');
  const done = runDevelopment(current, 'host.json', latest, {
    requestQuit: (request) => requests.push(request),
  }, state, launch);
  try {
    assert.equal(children.length, 1);
    state.restarting = true;
    children[0].emit('exit', 0, null);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(children.length, 2);
    assert.equal(JSON.parse(readFileSync(latest)).session, 'retained-space');
    process.emit('SIGINT');
    assert.deepEqual(requests, [1]);
    assert.equal(children.length, 2, 'the supervisor does not kill a refusing app');
    process.emit('SIGINT');
    assert.deepEqual(requests, [1, 2]);
    children[1].emit('exit', 0, null);
    await done;
    assert.equal(children.length, 2);
  } finally {
    children.at(-1).emit('exit', 0, null);
    await done;
    rmSync(directory, { recursive: true, force: true });
  }
});
