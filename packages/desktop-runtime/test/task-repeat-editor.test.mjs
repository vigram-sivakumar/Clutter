import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { CoreClient, SpaceService } from '@clutter/core';
import { SqliteProfile } from '../src/sqlite-store.ts';

test('inline repeating completion advances due without an Undo action and refuses old ordinary completion history', async () => {
  // This fixture owns the browser realm through all asynchronous view work.
  const errors = [], console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<!doctype html><body><section></section></body>', { pretendToBeVisual: true, url: 'https://clutter.test/', virtualConsole: console });
  for (const key of ['window', 'document', 'navigator', 'Node', 'HTMLElement', 'MutationObserver', 'DOMParser'])
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
  globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  const { qualifiedEngine } = await import('@clutter/editor/backend');
  const { pageContent } = await import('../../editor/src/schema.mjs');
  const { EditorWorkspace } = await import('@clutter/ui');
  const directory = mkdtempSync(join(tmpdir(), 'clutter-repeat-editor-'));
  const profile = SqliteProfile.create(join(directory, 'profile'));
  const spaceId = profile.createSpace('Repeat editor').spaceId;
  let id = 0;
  const nextId = () => 'repeat-' + ++id;
  const service = new SpaceService(profile.space(spaceId), qualifiedEngine, { newGrant: nextId });
  const actor = { spaceId, peerId: 'editor', scopes: ['read', 'write'] };
  const client = new CoreClient(command => service.execute(command, actor), listener => service.subscribe(listener));
  const ok = reply => { assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value; };
  const run = async input => ok(await client.execute({ apiVersion: 1, spaceId, ...input }));
  const note = await run({ method: 'page.create', kind: 'note', pageId: 'note', operationId: nextId(), content: pageContent('', ''), properties: {} });
  await run({ method: 'page.create', kind: 'task', pageId: 'task', operationId: nextId(),
    due: { type: 'date', date: '2100-01-31' }, repeat: { frequency: 'monthly', interval: 1 },
    content: pageContent('Review', 'Retain this body'), properties: {}, inNote: { noteId: 'note', expectedHead: note.head, blockId: 'slot' } });
  const read = () => run({ method: 'page.read', pageId: 'task' });
  const initial = await read(), statuses = [];
  const workspace = new EditorWorkspace({ client, spaceId, pageId: 'note', windowId: 'repeat-window', nextId, openTask: async () => {},
    onStatus: value => statuses.push(value), viewOptions: { handleScrollToSelection: () => true } });
  const host = document.querySelector('section');
  const wait = async predicate => {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (await predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('Timed out waiting for repeat view: ' + host.innerHTML + ' ' + JSON.stringify(statuses));
  };
  try {
    await workspace.mount('view', host);
    const checkbox = () => host.querySelector('[data-task-id="task"] input');
    await wait(() => checkbox() && !checkbox().disabled);
    assert.equal(workspace.history('view', 'undo'), false);
    checkbox().click();
    await wait(async () => (await read()).head !== initial.head && !checkbox().disabled);
    const next = await read();
    assert.deepEqual(JSON.parse(JSON.stringify(next.task.due)), { type: 'date', date: '2100-02-28' });
    assert.equal(checkbox().checked, false); assert.deepEqual(next.content, initial.content);
    assert.equal(workspace.history('view', 'undo'), false);
    let accepted;
    await workspace.runTaskHistory('task', { before: false, after: true }, 'redo', value => { accepted = value; });
    assert.equal(accepted, false); assert.equal((await read()).head, next.head);
    assert.ok(statuses.includes('Could not apply task history. Refresh the task and try again.'));
    assert.deepEqual(errors, []);
  } finally {
    if ((await workspace.prepareClose()).safe) await workspace.releaseAfterClose();
    profile.close(); rmSync(directory, { recursive: true, force: true }); dom.window.close();
  }
});
