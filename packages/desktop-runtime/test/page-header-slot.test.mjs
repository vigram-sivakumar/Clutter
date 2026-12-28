import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

// The page header slot mounts non-document hosts around the title: actions (right of it), description, divider.
test('page header slot places actions before the title, then the description and the divider after it', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document });
  for (const key of ['Node', 'Element', 'HTMLElement', 'MutationObserver', 'getComputedStyle', 'DOMParser'])
    if (!(key in globalThis)) Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
  if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  const { EditorState } = await import('prosemirror-state');
  const { EditorView } = await import('prosemirror-view');
  const { noteSchema } = await import('../../editor/src/schema.mjs');
  const { mountPageHeaderSlot } = await import('../../editor/src/page-header-slot.mjs');
  const doc = noteSchema.nodeFromJSON({ type: 'doc', content: [
    { type: 'title', attrs: { blockId: 't' }, content: [{ type: 'text', text: 'Title' }] },
    { type: 'paragraph', attrs: { blockId: 'p' }, content: [{ type: 'text', text: 'Body' }] },
  ] });
  const view = new EditorView(dom.window.document.querySelector('#root'), { state: EditorState.create({ doc }) });
  const host = (name) => Object.assign(dom.window.document.createElement('div'), { className: name });
  const [description, divider, actions] = ['description', 'divider', 'actions'].map(host);
  const slot = mountPageHeaderSlot(view, { description, divider, actions });
  const order = () => [...view.dom.children].map((node) => node.classList[0] || node.tagName.toLowerCase());
  assert.deepEqual(order(), ['actions', 'h1', 'description', 'divider', 'p']);
  assert.equal(actions.getAttribute('contenteditable'), 'false');
  slot.destroy();
  assert.deepEqual(order(), ['h1', 'p']);
  // Each host is optional; an unused one leaves no trace.
  const alone = mountPageHeaderSlot(view, { actions });
  assert.deepEqual(order(), ['actions', 'h1', 'p']);
  alone.destroy();
  const daily = mountPageHeaderSlot(view, { description, titleHidden: true });
  assert.equal(daily.focusAdjacent('up', 0), false, 'description cannot focus a hidden Daily Note title');
  daily.destroy();
  view.destroy();
  dom.window.close();
});
