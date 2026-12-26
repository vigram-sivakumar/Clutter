import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotePreviewSource, notePreviewSource } from '../../ui/src/features/collection/notePreviewSource.mjs';

// Where a card's preview document comes from: read once per note state (its head), shared, bounded and never stale.

import { READ_ONLY_BODY_MAX_BLOCKS } from '@clutter/editor/browser';
import { WindowWorkspace } from '../../ui/src/window-workspace.mjs';

const paragraph = (id, text) => ({ type: 'paragraph', attrs: { blockId: id }, ...(text ? { content: [{ type: 'text', text }] } : {}) });
const page = (...blocks) => ({ head: 'h', content: { format: 'clutter.page-json', schemaVersion: 2, value: { type: 'doc', content: [{ type: 'title', attrs: { blockId: 't' } }, ...blocks] } } });
const later = () => new Promise(resolve => setTimeout(resolve, 5));

test('a preview is read once per note state, shared while it loads, and read again when the head changes', async () => {
  const reads = [];
  const source = createNotePreviewSource(async (pageId, head) => { reads.push([pageId, head]); await later(); return { ...page(paragraph('a', 'Hello')), head }; });
  assert.equal(source.peek('n1', 'h1'), undefined);
  const [first, second] = await Promise.all([source.load('n1', 'h1'), source.load('n1', 'h1')]);
  assert.deepEqual(reads, [['n1', 'h1']], 'two requests for one note state share one read');
  assert.equal(first, second);
  assert.equal(first.empty, false);
  assert.equal(source.peek('n1', 'h1'), first, 'a later look is answered from memory');
  await source.load('n1', 'h1');
  assert.deepEqual(reads, [['n1', 'h1']]);
  // A new head is a new state: the old document is not offered for it.
  assert.equal(source.peek('n1', 'h2'), undefined);
  await source.load('n1', 'h2');
  assert.deepEqual(reads, [['n1', 'h1'], ['n1', 'h2']]);
});

test('a preview never caches newer content under an older head', async () => {
  let reply = { ...page(paragraph('b', 'New body')), head: 'head-b' };
  const reads = [];
  const source = createNotePreviewSource(async (pageId, head) => { reads.push([pageId, head]); return reply; });
  await assert.rejects(source.load('n', 'head-a'), /head/i);
  assert.deepEqual(reads, [['n', 'head-a']]);
  assert.equal(source.peek('n', 'head-a'), undefined);
  reply = { ...page(paragraph('a', 'Old body')), head: 'head-a' };
  const accepted = await source.load('n', 'head-a');
  assert.equal(accepted.json.content[1].content[0].text, 'Old body');
  assert.equal(source.peek('n', 'head-b'), undefined);
});

test('a preview keeps only the blocks a card draws, says when a note is empty, and a failed read is not remembered', async () => {
  const many = page(...Array.from({ length: READ_ONLY_BODY_MAX_BLOCKS + 20 }, (_, index) => paragraph('p' + index, 'Line ' + index)));
  const source = createNotePreviewSource(async pageId => pageId === 'empty' ? page(paragraph('a')) : pageId === 'gone' ? Promise.reject(Error('gone')) : many);
  const long = await source.load('long', 'h');
  assert.equal(long.json.content.length, READ_ONLY_BODY_MAX_BLOCKS + 1, 'the title and the first blocks');
  assert.deepEqual(JSON.parse(JSON.stringify(await source.load('empty', 'h'))), { empty: true });
  await assert.rejects(source.load('gone', 'h'), /gone/);
  assert.equal(source.peek('gone', 'h'), undefined, 'a failure is read again next time');
});

test('previews are read a few at a time and the oldest are dropped past the limit', async () => {
  let running = 0, most = 0;
  const source = createNotePreviewSource(async () => { running++; most = Math.max(most, running); await later(); running--; return page(paragraph('a', 'x')); });
  await Promise.all(Array.from({ length: 10 }, (_, index) => source.load('n' + index, 'h')));
  assert.equal(most, 3, 'at most three reads run at once');
  // The cache is bounded: after many more notes, the first is no longer remembered.
  await Promise.all(Array.from({ length: 100 }, (_, index) => source.load('m' + index, 'h')));
  assert.equal(source.peek('n0', 'h'), undefined);
  assert.notEqual(source.peek('m99', 'h'), undefined);
});


test('the window preview uses the existing exact-head Core read and does not change ordinary note reads', async () => {
  const commands = [];
  const model = { spaceId: 's', client: { execute: async command => {
    commands.push(command);
    return { ok: true, value: { ...page(paragraph('p', 'Accepted')), head: command.atHead ?? 'latest' } };
  } }, noteSnapshot: WindowWorkspace.prototype.noteSnapshot };
  const source = notePreviewSource(model);
  assert.equal(source, notePreviewSource(model));
  await source.load('n', 'revision');
  assert.deepEqual(commands[0], { apiVersion: 1, method: 'page.read', spaceId: 's', pageId: 'n', atHead: 'revision' });
  assert.equal((await model.noteSnapshot('n')).head, 'latest');
  assert.equal('atHead' in commands[1], false);
  await assert.rejects(source.load('n', undefined), /saved head/);
  assert.equal(commands.length, 2);
});
