import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';

// The read-only note body: the real editor view of the real document (same schema, node views and CSS), with nothing that
// edits, saves or syncs. Bundled and run in jsdom, as the other editor tests are.

const doc = (...blocks) => ({ type: 'doc', content: [{ type: 'title', attrs: { blockId: 't' }, content: [{ type: 'text', text: 'Fruit' }] }, ...blocks] });
const p = (id, text) => ({ type: 'paragraph', attrs: { blockId: id }, ...(text ? { content: [{ type: 'text', text }] } : {}) });
const h = (id, text, level = 2) => ({ type: 'heading', attrs: { blockId: id, level }, content: [{ type: 'text', text }] });
const cell = (id, text) => ({ type: 'table_cell', attrs: { blockId: id }, content: [{ type: 'table_text', attrs: { blockId: id + 't' }, content: [{ type: 'text', text }] }] });
const table = { type: 'table', attrs: { blockId: 'tb' }, content: [{ type: 'table_row', attrs: { blockId: 'r' }, content: [cell('c1', 'Apple'), cell('c2', 'Pear')] }] };
const image = { type: 'image_block', attrs: { blockId: 'im', attachmentId: 'att-1', hash: 'h1', name: 'Orchard' } };
const task = { type: 'task_block', attrs: { blockId: 'tk', taskId: 'task-1' } };
const separator = { type: 'separator', attrs: { blockId: 'sp' } };

async function load() {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/editor/src'), loader: 'js',
      contents: "export { createReadOnlyBody, isBodyPreviewEmpty, truncateBody } from './readonly-body.mjs';",
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', globalName: 'ReadOnly', platform: 'browser',
  });
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', (error) => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
  dom.window.eval(output.outputFiles.find((file) => file.path.endsWith('.js')).text);
  return { dom, errors, api: dom.window.ReadOnly };
}

test('the read-only body draws the real document and cannot be edited', async () => {
  const { dom, errors, api } = await load();
  try {
    const target = dom.window.document.querySelector('#root');
    const requested = [];
    const body = api.createReadOnlyBody(target, doc(h('h', 'Orchard'), p('a', 'Apples and pears'), table, image, task, separator), {
      imageSource: (attachmentId, hash) => { requested.push([attachmentId, hash]); return 'https://example.test/' + attachmentId; },
    });
    const root = target.querySelector('.ProseMirror');
    // Not editable: no editing surface, no cursor.
    assert.equal(root.getAttribute('contenteditable'), 'false');
    // The real node DOM: title, heading, paragraph, the table node view (buttons disabled), the image node view, the atoms.
    assert.equal(root.querySelector('h1[data-title]').textContent, 'Fruit');
    assert.equal(root.querySelector('h2').textContent, 'Orchard');
    assert.equal(root.querySelector('p[data-block-id="a"]').textContent, 'Apples and pears');
    assert.equal(root.querySelector('.table-block td p').textContent, 'Apple');
    assert.deepEqual([...root.querySelectorAll('.table-block [data-cell-text]')].map((node) => node.textContent), ['Apple', 'Pear']);
    assert.deepEqual([...root.querySelectorAll('.table-block button')].map((button) => button.disabled), [true, true]);
    assert.equal(root.querySelector('figure.image-block img').getAttribute('src'), 'https://example.test/att-1');
    assert.deepEqual(JSON.parse(JSON.stringify(requested)), [['att-1', 'h1']]);
    assert.equal(root.querySelector('[data-task-id="task-1"]') !== null, true);
    assert.equal(root.querySelector('hr') !== null, true);
    // Nothing edits it: a typed key does not change the document.
    const before = root.textContent;
    root.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }));
    root.dispatchEvent(new dom.window.InputEvent('beforeinput', { data: 'x', inputType: 'insertText', bubbles: true, cancelable: true }));
    assert.equal(root.textContent, before);
    // Destroying removes the view.
    body.destroy();
    assert.equal(target.querySelector('.ProseMirror'), null);
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('the read-only body builds only the first blocks, and says when a body is empty', async () => {
  const { dom, api } = await load();
  try {
    const many = doc(...Array.from({ length: 10 }, (_, index) => p('p' + index, 'Line ' + index)));
    const target = dom.window.document.querySelector('#root');
    api.createReadOnlyBody(target, many, { maxBlocks: 3 });
    assert.deepEqual([...target.querySelectorAll('.ProseMirror > p')].map((node) => node.textContent), ['Line 0', 'Line 1', 'Line 2']);
    assert.equal(api.truncateBody(many, 3).content.length, 4, 'the title and three blocks');
    assert.equal(api.truncateBody(many, 50), many, 'a short note is left as it is');
    // Empty: only the title, or paragraphs with no text. A separator, a table, an image or a task is content.
    assert.equal(api.isBodyPreviewEmpty(doc(p('a'))), true);
    assert.equal(api.isBodyPreviewEmpty(doc(p('a'), p('b', '   '))), true);
    assert.equal(api.isBodyPreviewEmpty(doc(p('a', 'Text'))), false);
    assert.equal(api.isBodyPreviewEmpty(doc(p('a'), separator)), false);
    assert.equal(api.isBodyPreviewEmpty(doc(image)), false);
    assert.equal(api.isBodyPreviewEmpty(doc(table)), false);
    assert.equal(api.isBodyPreviewEmpty(doc(p('a'), task)), false);
    assert.equal(api.isBodyPreviewEmpty(doc({ type: 'heading', attrs: { blockId: 'heading', level: 2 } })), false);
    assert.equal(api.isBodyPreviewEmpty(doc({ type: 'list_item', attrs: { blockId: 'list', listStyle: 'unordered' } })), false);
    // A document that is not a note is refused, so the caller can show a failure state instead of a half-built view.
    assert.throws(() => api.createReadOnlyBody(dom.window.document.createElement('div'), { type: 'doc', content: [{ type: 'bogus' }] }));
  } finally { dom.window.close(); }
});
