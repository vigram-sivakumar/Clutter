import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';

test('imported Entry, Input, Page and Pill retain activation, focus and field behavior', async () => {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import { Entry } from './components/entry/Entry.jsx';
        import { Input } from './components/input/Input.jsx';
        import { Pill } from './components/pill/Pill.tsx';
        import { PageTitleSection } from './components/page/PageTitleSection.jsx';
        import { Page } from './components/page/Page.jsx';
        import { PageBanner } from './components/page/PageBanner.jsx';
        import { focusFromTab } from './interaction/inputModality';
        import './App.css';
        window.calls = { row: 0, trailing: 0, pill: 0, remove: 0 };
        window.tabInto = (target, event) => focusFromTab(target, event);
        createRoot(document.querySelector('#root')).render(<>
          <Entry onClick={() => window.calls.row++} actions={<button onClick={() => window.calls.trailing++}>Action</button>}>
            <span className="truncate">A long row title</span>
          </Entry>
          <Input aria-label="Description" multiline defaultValue="Description text" trailing={<button>Clear description</button>} />
          <Input aria-label="Name" defaultValue="Folder name" className="name-field" />
          <Page topBar={<span>Topbar</span>} banner={<PageBanner message="Example notice" variant="danger" actions={<button onClick={() => window.calls.banner = true}>Restore</button>} layout="inset" />}
            topCover={<aside className="test-cover" />} coverPlacement="above">
            <PageTitleSection title="Page title" />
          </Page>
          <PageTitleSection controls={<button>Title controls</button>} bannerWithoutTopCover>
            <div className="test-editor">Retained editor</div>
          </PageTitleSection>
          <Pill label="Open tag" variant="accent-subtle" onNavigate={() => window.calls.pill++}
            onRemove={() => window.calls.remove++} removeLabel="Remove tag">Project</Pill>
        </>);
      `,
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', platform: 'browser',
  });
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', {
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console,
  });
  try {
    const doc = dom.window.document;
    const style = doc.createElement('style');
    style.textContent = output.outputFiles.find(file => file.path.endsWith('.css')).text;
    doc.head.append(style);
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    for (let n = 0; n < 100 && !doc.querySelector('textarea'); n++)
      await new Promise(resolve => setTimeout(resolve, 5));
    const row = doc.querySelector('.entry');
    assert.ok(row);
    row.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    assert.equal(dom.window.calls.row, 1);
    row.querySelector('button').click();
    assert.equal(dom.window.calls.row, 1);
    assert.equal(dom.window.calls.trailing, 1);
    const description = doc.querySelector('textarea');
    assert.equal(description.rows, 3);
    assert.ok(description.closest('.input--multiline.input--has-trailing'));
    assert.equal(description.nextElementSibling.className, 'input__trailing');
    const name = doc.querySelector('.name-field input');
    assert.equal(name.value, 'Folder name');
    assert.ok(name.classList.contains('input__field'));
    dom.window.tabInto(name, new dom.window.KeyboardEvent('keydown', { key: 'Tab' }));
    assert.equal(name.selectionStart, name.value.length);
    assert.equal(name.selectionEnd, name.value.length);
    const content = doc.querySelector('.page__content');
    assert.equal(dom.window.getComputedStyle(doc.querySelector('.page__document')).overflow, 'clip',
      'the rounded document clips opaque descendants without becoming a scroll container');
    assert.equal(dom.window.getComputedStyle(content).overflowY, 'auto', 'the existing content keeps owning scroll');
    assert.ok(content.hasAttribute('data-scroll-viewport'));
    assert.deepEqual([...content.children].map(node => node.classList[0]), ['page-banner', 'test-cover', 'page-title-section']);
    const banner = content.firstElementChild;
    assert.ok(banner.matches('.page-banner--danger.page-banner--inset'));
    assert.equal(banner.querySelector('.page-banner__message').textContent, 'Example notice');
    banner.querySelector('button').click();
    assert.equal(dom.window.calls.banner, true);
    assert.ok(content.querySelector('.page-title-section__controls'));
    assert.equal(content.querySelector('.page-title-section__title').textContent, 'Page title');
    const unified = doc.querySelector('.page-title-section[data-unified-editor]');
    assert.ok(unified.hasAttribute('data-banner-without-top-cover'));
    assert.equal(unified.querySelector('.test-editor').textContent, 'Retained editor');
    assert.equal(unified.querySelector('h1'), null, 'the shell cannot create a duplicate editable title');
    const pill = doc.querySelector('.pill');
    pill.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    assert.equal(dom.window.calls.pill, 1);
    pill.querySelector('button').click();
    assert.equal(dom.window.calls.pill, 1);
    assert.equal(dom.window.calls.remove, 1);
    assert.ok(pill.classList.contains('pill--accent-subtle'));
    assert.deepEqual(errors, []);
  } finally {
    dom.window.close();
  }
});


test('shared input modality ignores modifier-only presses and retains sequential keyboard entry', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'ts', contents: `
      import { trackInputModality, getLastInputModality, focusFromTab, isSequentialFocusEntry } from './interaction/inputModality';
      trackInputModality();
      window.modality = getLastInputModality;
      window.tabInto = focusFromTab;
      window.sequential = [];
      document.addEventListener('focusin', event => window.sequential.push({ id: event.target.id, tab: isSequentialFocusEntry(event) }));
    ` },
    bundle: true, write: false, format: 'iife', platform: 'browser',
  });
  const dom = new JSDOM('<button id="row">Folder</button><button id="action">More actions</button>', { runScripts: 'outside-only' });
  try {
    const { window } = dom, doc = window.document;
    window.eval(output.outputFiles[0].text);
    const row = doc.querySelector('#row'), action = doc.querySelector('#action');
    const key = (key, options = {}) => {
      const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
      doc.activeElement.dispatchEvent(event);
      assert.equal(event.defaultPrevented, false, 'modality tracking never consumes the key');
      return event;
    };
    const pointerFocus = () => {
      row.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
      row.focus();
    };
    for (const modifier of ['Meta', 'Control', 'Alt', 'AltGraph', 'Shift']) {
      pointerFocus();
      key(modifier);
      assert.equal(window.modality(), 'pointer', modifier + ' alone must not reveal keyboard styling');
      assert.equal(doc.documentElement.dataset.overlayInput, 'pointer');
      assert.equal(doc.activeElement, row, 'the selected row keeps its native focus');
    }
    for (const navigation of ['Tab', 'ArrowDown', 'ArrowRight', 'Enter', ' ']) {
      pointerFocus(); key(navigation);
      assert.equal(window.modality(), 'keyboard', navigation + ' enables keyboard styling');
    }
    key('Meta');
    assert.equal(window.modality(), 'keyboard', 'modifiers preserve an existing keyboard mode too');
    pointerFocus();
    const forward = key('Tab');
    window.tabInto(action, forward);
    assert.equal(window.sequential.at(-1).id, 'action');
    assert.equal(window.sequential.at(-1).tab, true);
    const backward = key('Tab', { shiftKey: true });
    window.tabInto(row, backward);
    assert.equal(window.sequential.at(-1).id, 'row');
    assert.equal(window.sequential.at(-1).tab, true, 'Shift+Tab still records genuine sequential entry');
    key('Tab'); key('Meta'); action.focus();
    assert.equal(window.sequential.at(-1).tab, false, 'a later modifier clears stale Tab provenance');
    pointerFocus(); key('k', { metaKey: true });
    assert.equal(window.modality(), 'keyboard', 'actual shortcut keys retain their existing mode behavior');
  } finally { dom.window.close(); }
});


async function movePickerFixture(t, { centered = false, autoHighlightFirst = true, tree = false } = {}) {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React, { useRef, useState } from 'react';
        import { createRoot } from 'react-dom/client';
        import { MoveDestinationPicker } from './components/move-destination-picker/MoveDestinationPicker';
        import { useMoveDestinationTrigger } from './components/move-destination-picker/useMoveDestinationTrigger';
        import { ROOT_DESTINATION_ID } from './components/picker-list/PickerList.types';
        import { PickerList } from './components/picker-list/PickerList';
        import { Search } from './components/search/Search';
        import './App.css';
        const items = [
          { id: ROOT_DESTINATION_ID, title: 'Outside folders', icon: 'folder', isRoot: true, level: 0, parentId: null },
          { id: 'templates', title: 'Templates', icon: 'template', isRoot: true, level: 0, parentId: null },
          { id: 'zulu', title: 'Zulu', level: 0, parentId: null },
          { id: 'alpha', title: 'Alpha', emoji: '🍋', level: 0, parentId: null },
          { id: 'design', title: 'Design', level: 1, parentId: 'alpha', ancestors: [{ id: 'alpha', title: 'Alpha' }] },
          { id: 'deep', title: 'Deep', level: 2, parentId: 'design', ancestors: [{ id: 'alpha', title: 'Alpha' }, { id: 'design', title: 'Design' }] },
          ...['Beta', 'Gamma', 'Delta', 'Epsilon'].map(title => ({ id: title.toLowerCase(), title, level: 0, parentId: null })),
        ];
        window.calls = { selected: [], created: [], fallback: [], beforeOpen: 0 };
        function Harness() {
          const [granted, setGranted] = useState(true);
          const [space, setSpace] = useState({ name: 'Studio', avatar: { type: 'emoji', emoji: '🍊' } });
          const [clearQuery, setClearQuery] = useState('Search text');
          const move = useMoveDestinationTrigger(granted ? items : undefined, () => { window.calls.beforeOpen++; return true; });
          window.revokeMove = () => setGranted(false);
          window.setDestinationSpace = () => setSpace({ name: 'Research', avatar: { type: 'emoji', emoji: '🍐' } });
          const choose = id => { window.calls.selected.push(id); move.close(); };
          return <>
            <button ref={move.triggerRef} onClick={() => move.handleSelect('move-to', id => window.calls.fallback.push(id))}>Move resource</button>
            <button onClick={() => move.handleSelect('unrelated', id => window.calls.fallback.push(id))}>Other action</button>
            ${tree ? `<Search aria-label="Standalone search" value={clearQuery} onChange={event => setClearQuery(event.target.value)} onClear={() => setClearQuery('')} clearButton="round" />
            <PickerList items={items.filter(item => !item.isRoot)} onSelect={item => window.calls.selected.push(item.id)} />` : `<MoveDestinationPicker anchorRef={${centered ? 'undefined' : 'move.triggerRef'}} returnFocusRef={move.triggerRef}
              open={move.open && granted} onClose={move.close} items={items} recentDestinationIds={['deep', 'zulu']}
              rootAvatar={space} spaces={[{ id: 'studio', name: space.name, avatar: space.avatar }]}
              spaceId="studio" onSpaceChange={() => {}} autoHighlightFirst={${autoHighlightFirst}} onSelect={choose}
              onCreate={name => { window.calls.created.push(name); move.close(); }} />`}
          </>;
        }
        createRoot(document.querySelector('#root')).render(<Harness />);
      `,
    },
    bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const css = output.outputFiles.find(file => file.path.endsWith('.css')).text;
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', {
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console,
  });
  dom.window.ResizeObserver = class { observe() {} disconnect() {} };
  const doc = dom.window.document;
  const style = doc.createElement('style'); style.textContent = css; doc.head.append(style);
  const wait = async (check) => {
    for (let n = 0; n < 200; n++) {
      if (check()) return;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.ok(check(), JSON.stringify({ body: doc.body.textContent, errors }));
  };
  function fill(input, text) {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  }
  const key = (input, value) => input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
  dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
  t.after(() => dom.window.close());
  await wait(() => doc.querySelector('button'));
  return { dom, doc, errors, css, wait, fill, key,
    open: () => doc.querySelector('button').click(),
    picker: () => doc.querySelector('[role="dialog"][aria-label="Move to"]'),
    titles: () => [...doc.querySelectorAll('.picker-list__title')].map(node => node.textContent),
  };
}

test('Move picker reuses sidebar tree controls with one Space header and flat path search', async t => {
  const ui = await movePickerFixture(t);
  for (const selector of ['.picker-card {', '.tree-entry-leading', '.picker-list__path', '.popover--medium'])
    assert.ok(ui.css.includes(selector), 'App.css delivers ' + selector);
  ui.open();
  await ui.wait(() => ui.picker() && ui.doc.activeElement?.type === 'search');
  const search = ui.doc.activeElement;
  assert.ok(ui.picker().querySelector('.popover--medium'));
  assert.ok(ui.doc.querySelector('.picker-card__header').nextElementSibling.classList.contains('picker-list'));
  assert.deepEqual(ui.titles(), ['Outside folders', 'Templates', 'Zulu', 'Alpha', 'Beta', 'Delta', 'Epsilon', 'Gamma']);
  assert.equal(ui.picker().querySelector('.picker-card__header').textContent, '🍊Studio');
  assert.equal(ui.doc.querySelector('.picker-list__path'), null);
  assert.equal(ui.doc.querySelector('.menu__group-title'), null);
  assert.equal(ui.doc.querySelector('[role="separator"]'), null);
  assert.equal(ui.doc.querySelector('[id^="picker-list-toggle-"]'), null);
  assert.equal(ui.doc.querySelector('[id="__space-root__"] [data-icon]').dataset.icon, 'folder');
  assert.equal(ui.doc.querySelector('.picker-list__secondary'), null);
  const selector = ui.doc.querySelector('[aria-label="Destination Space"]');
  assert.equal(ui.dom.window.getComputedStyle(selector).flexGrow, '0', 'selector hugs the name instead of filling the header');
  assert.equal(ui.dom.window.getComputedStyle(selector).flexShrink, '1', 'long names can shrink beside Close');
  assert.ok(selector.querySelector('.move-space-selector__title.truncate'));
  assert.equal(ui.doc.querySelector('.picker-card__header .emoji-icon').textContent, '🍊');
  assert.equal(ui.doc.querySelector('[id="zulu"] .caret-slot'), null);
  const alpha = () => ui.doc.getElementById('alpha');
  alpha().querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => ui.doc.getElementById('design'));
  assert.equal(ui.doc.activeElement, search, 'pointer expansion retains search ownership');
  ui.doc.getElementById('design').querySelector('[aria-label="Expand folder"]').click();
  await ui.wait(() => ui.doc.getElementById('deep'));
  assert.equal(ui.doc.querySelector('.picker-list__path'), null, 'browsing uses indentation');
  alpha().querySelector('[aria-label="Collapse folder"]').click();
  await ui.wait(() => !ui.doc.getElementById('design'));
  assert.equal(ui.doc.getElementById('deep'), null, 'collapsed ancestor hides retained expanded descendants');
  assert.deepEqual(Array.from(ui.dom.window.calls.selected), []);
  for (let n = 0; n < 12 && search.getAttribute('aria-activedescendant') !== 'alpha'; n++) {
    const previous = search.getAttribute('aria-activedescendant');
    ui.key(search, 'ArrowDown');
    await ui.wait(() => search.getAttribute('aria-activedescendant') !== previous);
  }
  ui.key(search, 'ArrowRight');
  await ui.wait(() => ui.doc.getElementById('design'));
  ui.key(search, 'ArrowRight');
  await ui.wait(() => search.getAttribute('aria-activedescendant') === 'design');
  ui.key(search, 'ArrowLeft');
  await ui.wait(() => !ui.doc.getElementById('deep'));
  ui.key(search, 'ArrowLeft');
  await ui.wait(() => search.getAttribute('aria-activedescendant') === 'alpha');
  ui.key(search, 'ArrowLeft');
  await ui.wait(() => !ui.doc.getElementById('design'));
  const list = ui.doc.querySelector('.picker-list__list');
  Object.defineProperty(list, 'clientHeight', { value: 100 });
  Object.defineProperty(list, 'scrollHeight', { value: 500 });
  list.dispatchEvent(new ui.dom.window.Event('scroll'));
  await ui.wait(() => list.hasAttribute('data-can-scroll-down'));
  list.scrollTop = 500;
  list.dispatchEvent(new ui.dom.window.Event('scroll'));
  await ui.wait(() => !list.hasAttribute('data-can-scroll-down'));
  ui.dom.window.setDestinationSpace();
  await ui.wait(() => ui.doc.querySelector('.picker-card__header').textContent === '🍐Research');
  assert.equal(ui.doc.querySelector('.picker-card__header .emoji-icon').textContent, '🍐');
  assert.deepEqual(Array.from(ui.dom.window.calls.selected), []);
  ui.fill(search, 'de');
  await ui.wait(() => ui.titles().length === 4);
  assert.deepEqual(ui.titles(), ['Outside folders', 'Deep', 'Delta', 'Design'], 'search ranks recent destinations across parents');
  ui.fill(search, 'deep');
  await ui.wait(() => ui.titles().length === 1 && ui.titles()[0] === 'Deep');
  assert.equal(ui.doc.querySelector('.picker-list__path').textContent, 'Alpha / Design');
  assert.equal(ui.doc.querySelector('.picker-list__item .caret-slot'), null, 'search results have no expansion control');
  assert.equal(ui.dom.window.getComputedStyle(ui.doc.getElementById('deep')).height, 'fit-content');
  ui.key(search, 'ArrowDown');
  await ui.wait(() => search.getAttribute('aria-activedescendant') === 'deep');
  ui.key(search, 'Enter');
  await ui.wait(() => !ui.picker());
  assert.deepEqual(Array.from(ui.dom.window.calls.selected), ['deep']);
  await ui.wait(() => ui.doc.activeElement === ui.doc.querySelector('button'));
  ui.open();
  await ui.wait(() => ui.picker() && ui.doc.activeElement?.type === 'search');
  assert.equal(ui.doc.activeElement.value, '');
  ui.doc.querySelector('[id="__space-root__"]').click();
  await ui.wait(() => !ui.picker());
  assert.deepEqual(Array.from(ui.dom.window.calls.selected), ['deep', null]);
  ui.open();
  await ui.wait(ui.picker);
  ui.key(ui.doc.activeElement, 'Escape');
  await ui.wait(() => !ui.picker());
  ui.open();
  await ui.wait(ui.picker);
  ui.dom.window.revokeMove();
  await ui.wait(() => !ui.picker());
  ui.open();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(ui.picker(), null);
  assert.deepEqual(Array.from(ui.dom.window.calls.fallback), ['move-to']);
  assert.deepEqual(ui.errors, []);
});

test('centered Move picker retains deliberate selection and delegates creation to its caller', async t => {
  const ui = await movePickerFixture(t, { centered: true, autoHighlightFirst: false });
  ui.open();
  await ui.wait(() => ui.picker() && ui.doc.activeElement?.type === 'search');
  assert.equal(ui.picker().querySelector('.popover'), null);
  const search = ui.doc.activeElement;
  assert.equal(search.getAttribute('aria-activedescendant'), null);
  ui.key(search, 'Enter');
  assert.deepEqual(Array.from(ui.dom.window.calls.selected), []);
  ui.fill(search, 'New destination');
  await ui.wait(() => ui.doc.querySelector('[id="picker-list-create"]'));
  ui.doc.querySelector('[id="picker-list-create"]').click();
  await ui.wait(() => !ui.picker());
  assert.deepEqual(Array.from(ui.dom.window.calls.created), ['New destination']);
  assert.deepEqual(Array.from(ui.dom.window.calls.selected), [], 'creation request never performs or selects a move');
  ui.open();
  await ui.wait(ui.picker);
  ui.doc.querySelector('button[aria-label="Dismiss"]').click();
  await ui.wait(() => !ui.picker());
  ui.open();
  await ui.wait(ui.picker);
  ui.doc.querySelector('.overlay__backdrop').click();
  await ui.wait(() => !ui.picker());
  assert.deepEqual(ui.errors, []);
});

test('ported PickerList reuses tree disclosure and Search retains the shared clear control', async t => {
  const ui = await movePickerFixture(t, { tree: true });
  await ui.wait(() => ui.doc.querySelector('.picker-list'));
  assert.ok(!ui.titles().includes('Design'));
  const alpha = ui.doc.querySelector('[id="alpha"]');
  alpha.querySelector('button[aria-label="Expand folder"]').click();
  await ui.wait(() => ui.titles().includes('Design'));
  assert.deepEqual(Array.from(ui.dom.window.calls.selected), [], 'expansion is not selection');
  const standalone = ui.doc.querySelector('[aria-label="Standalone search"]');
  assert.equal(standalone.value, 'Search text');
  const clear = standalone.closest('.input').querySelector('button[aria-label="Clear search"]');
  assert.ok(clear.classList.contains('round-icon-button'));
  clear.click();
  await ui.wait(() => standalone.value === '');
  assert.equal(standalone.closest('.input').querySelector('[aria-label="Clear search"]'), null);
  const search = ui.doc.querySelector('.picker-list input');
  ui.fill(search, 'design');
  await ui.wait(() => ui.titles().length === 1 && ui.titles()[0] === 'Design');
  ui.doc.querySelector('[id="design"]').click();
  assert.deepEqual(Array.from(ui.dom.window.calls.selected), ['design']);
  assert.deepEqual(ui.errors, []);
});

test('single-folder drop geometry preserves main expanded-subtree boundaries and nesting depth', async () => {
  const output = await build({ stdin: { resolveDir: resolve('packages/ui/src'), loader: 'js', contents: `
    import { collectFolderDragRows, resolveFolderDropTarget } from './features/sidebar/notes/folderDropTarget.mjs';
    window.rows = collectFolderDragRows; window.target = resolveFolderDropTarget;
  ` }, bundle: true, write: false, format: 'iife', platform: 'browser' });
  const dom = new JSDOM('<div id="rows"></div>', { runScripts: 'outside-only' });
  try {
    const { window } = dom, root = window.document.querySelector('#rows');
    window.eval(output.outputFiles[0].text);
    for (const [id, parentId, level] of [['a', '', 0], ['child', 'a', 1], ['deep', 'child', 2], ['b', '', 0], ['c', '', 0]]) {
      const row = window.document.createElement('div'); row.className = 'entry';
      row.dataset.dragId = id; row.dataset.dragParent = parentId;
      row.style.setProperty('--tree-level', String(level)); row.style.paddingLeft = (8 + level * 24) + 'px';
      const top = 100 + root.children.length * 32;
      row.getBoundingClientRect = () => ({ left: 0, right: 280, width: 280, height: 32, top, bottom: top + 32 });
      root.append(row);
    }
    const target = (x, y, source = { id: 'c', parentId: null }, canMove = () => true) => window.target({
      pointer: { x, y }, source, rows: window.rows(root), canMove });
    assert.equal(target(80, 101).edge, 'before');
    assert.equal(target(80, 116).kind, 'inside');
    assert.equal(target(80, 131), null, 'an expanded header has no after position');
    const deep = target(80, 195);
    assert.equal(deep.parentId, 'child'); assert.equal(deep.rowId, 'deep');
    const outer = target(12, 195);
    assert.equal(outer.parentId, null); assert.equal(outer.rowId, 'a'); assert.equal(outer.line.y, 196);
    assert.equal(target(80, 165, { id: 'a', parentId: null }, parent => parent !== 'a' && parent !== 'child'), null);
    const a = root.children[0]; a.dataset.dragTailHidden = 'true';
    assert.equal(target(12, 195).parentId, 'a', 'a capped outer boundary is skipped while the valid inner boundary remains');
    a.dataset.dragTailHidden = 'false';
    assert.equal(target(80, 227, { id: 'c', parentId: null }), null, 'adjacent no-op insertion is omitted');
  } finally { dom.window.close(); }
});

test('shared pointer drag captures on the document only during a drag and releases on every exit', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { usePointerDrag } from './interaction/usePointerDrag';
      const root = createRoot(document.querySelector('#root'));
      window.calls = { released: 0, cancelled: 0, clicked: 0 };
      window.unmount = () => root.unmount();
      function Harness() {
        const drag = usePointerDrag({ onRelease() { window.calls.released++; }, onCancel() { window.calls.cancelled++; } });
        return <div id="source" data-active={Boolean(drag.drag)}
          onPointerDown={event => drag.press(event, 'folder')}
          onClick={() => window.calls.clicked++}>Folder<button>Action</button></div>;
      }
      root.render(<Harness />);
    ` },
    bundle: true, write: false, format: 'iife', platform: 'browser',
  });
  const errors = [], console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
  try {
    const { window } = dom, doc = window.document, captures = new Map();
    window.HTMLElement.prototype.setPointerCapture = function(id) { captures.set(id, this); };
    window.HTMLElement.prototype.hasPointerCapture = function(id) { return captures.get(id) === this; };
    window.HTMLElement.prototype.releasePointerCapture = function(id) { if (captures.get(id) === this) captures.delete(id); };
    const wait = async check => {
      for (let n = 0; n < 100 && !check(); n++) await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(Boolean(check()), true, errors.join('\n'));
    };
    window.eval(output.outputFiles[0].text);
    await wait(() => doc.querySelector('#source'));
    const source = doc.querySelector('#source');
    const point = (target, type, x = 10, pointerId = 7) => target.dispatchEvent(new window.PointerEvent(type, {
      bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerId, clientX: x, clientY: 10,
    }));
    const begin = async () => {
      point(source, 'pointerdown');
      assert.equal(captures.size, 0, 'a click has no capture');
      point(doc, 'pointermove', 12);
      assert.equal(captures.size, 0, 'sub-threshold movement remains a click');
      point(doc, 'pointermove', 20);
      await wait(() => source.dataset.active === 'true');
      assert.equal(captures.get(7) === doc.documentElement, true);
      assert.equal(source.hasPointerCapture(7), false, 'visual source does not own captured-pointer hover');
    };
    const ended = async () => {
      await wait(() => source.dataset.active === 'false');
      assert.equal(captures.size, 0);
      assert.equal(doc.documentElement.hasAttribute('data-pointer-drag'), false);
      assert.equal(doc.body.style.cursor, '');
    };
    point(source.querySelector('button'), 'pointerdown');
    point(doc, 'pointermove', 30); point(doc, 'pointerup', 30);
    assert.equal(captures.size, 0, 'nested actions keep their pointer');
    source.click(); assert.equal(window.calls.clicked, 1);
    await begin(); point(doc, 'pointerup', 20);
    source.click(); // Native release click is synchronous, before the suppression timer expires.
    await ended();
    assert.equal(window.calls.clicked, 1, 'release click remains suppressed');
    assert.equal(window.calls.released, 1);
    await begin();
    doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await ended();
    assert.equal(window.calls.cancelled, 1, 'Escape releases capture before pointerup');
    point(doc, 'pointerup', 20);
    await begin(); point(doc, 'pointercancel', 20); await ended();
    await begin(); window.dispatchEvent(new window.Event('blur')); await ended();
    await begin();
    captures.delete(7);
    point(doc.documentElement, 'lostpointercapture', 20);
    await ended();
    assert.equal(window.calls.cancelled, 4, 'pointer cancel, blur and unexpected lost capture cancel once');
    assert.equal(window.calls.released, 1, 'cancellation never drops');
    await begin(); window.unmount();
    assert.equal(captures.size, 0);
    assert.equal(doc.documentElement.hasAttribute('data-pointer-drag'), false);
    assert.equal(window.calls.cancelled, 5);
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('live Daily Notes sidebar lists only noted days, keeps Today, opens any date and stays out of the Notes tree', async () => {
  const now = new Date(), pad = n => String(n).padStart(2, '0');
  const day = offset => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const today = day(0), noted = day(-3), hidden = day(-2), gone = day(-1), anyDay = day(-5);
  const entry = (pageId, extra) => ({ pageId, status: 'active', revision: 1, favorite: false, role: 'note', day: null, ...extra });
  const metadata = [
    entry('d-noted', { role: 'daily-note', day: noted, hasContent: true, description: 'Planning', icon: { emoji: '🌱' } }),
    entry('d-hidden', { role: 'daily-note', day: hidden, hasContent: false }),
    entry('d-gone', { role: 'daily-note', day: gone, hasContent: true, status: 'trashed' }),
    entry('plain'),
  ];
  const pages = [{ pageId: 'd-noted', title: '' }, { pageId: 'd-hidden', title: '' }, { pageId: 'plain', title: 'Plain note' }];
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {WorkspaceSidebar} from './features/sidebar/WorkspaceSidebar.jsx';
      import {ToastProvider} from './components/toast/ToastProvider.tsx';
      import {initialSidebarState} from './features/sidebar/sidebarState.mjs';
      window.opened=[];window.prepared=[];window.view='daily-notes';window.renderSidebar=()=>{};
      const root=createRoot(document.querySelector('#root'));
      window.renderSidebar=view=>root.render(<ToastProvider><WorkspaceSidebar spaceName="Space" spaceId="s"
        spaces={[{spaceId:'s',displayName:'Space'}]} pages={${JSON.stringify(pages)}} pageMetadata={${JSON.stringify(metadata)}}
        sidebarState={{...initialSidebarState(),activeView:view}} onSidebarStateChange={()=>{}} selectedPageId="d-noted"
        onOpenDailyNote={day=>window.opened.push(day)}
        prepareNoteIcon={(id,revision)=>{window.prepared.push([id,revision]);return Promise.resolve({})}} onNoteIconChange={async()=>{}} /></ToastProvider>);
      window.renderSidebar('daily-notes');
    ` }, bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const errors = [], virtual = new VirtualConsole(); virtual.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtual });
  Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  const doc = dom.window.document;
  const wait = async check => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } assert.ok(check(), JSON.stringify({ body: doc.body.textContent, errors })); };
  try {
    const style = doc.createElement('style'); style.textContent = output.outputFiles.find(file => file.path.endsWith('.css')).text; doc.head.append(style);
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    const row = date => doc.querySelector('[data-daily-date="' + date + '"]');
    await wait(() => row(noted));
    assert.ok(row(today), 'Today always has a row');
    assert.ok(row(noted), 'a day with content is listed');
    assert.equal(row(hidden), null, 'an empty day is not listed');
    assert.equal(row(gone), null, 'a trashed day is not listed');
    assert.match(row(noted).textContent, /Planning/);
    assert.ok(row(noted).textContent.includes('🌱'), 'the note icon is drawn by default');
    assert.equal(row(today).textContent.includes('🌱'), false);
    row(anyDay)?.click();
    row(noted).click();
    assert.deepEqual(dom.window.opened.at(-1), noted);
    row(noted).querySelector('button[aria-label="More actions"]').click();
    const item = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
    await wait(() => item('Change icon'));
    assert.ok(item('Move to Trash'));
    for (const refused of ['Rename', 'Duplicate', 'Move to', 'Add to favorites']) assert.equal(item(refused), undefined, refused);
    assert.notEqual(item('Change icon').getAttribute('aria-disabled'), 'true');
    item('Change icon').click();
    await wait(() => dom.window.prepared.length === 1);
    assert.equal(JSON.stringify(dom.window.prepared[0]), '["d-noted",1]', 'the picker captures the note revision, as a Note row does');
    dom.window.renderSidebar('notes');
    await wait(() => doc.body.textContent.includes('Inbox') && !row(noted));
    assert.equal(doc.body.textContent.includes('Planning'), false, 'daily notes stay out of the Notes tree');
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('breadcrumb lists parent folders as a dropdown and a folder choice runs its action', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {PageBreadcrumb} from './components/page/PageBreadcrumb.jsx';
      window.revealed=[];
      const items=[{id:'folder:a',title:'Fruit',icon:'folder',iconSource:{icon:{type:'emoji',emoji:'🍋'},ref:{kind:'folder-icon',folderId:'a'}},onClick:()=>window.revealed.push('a')},
        {id:'folder:b',title:'Citrus',icon:'folder',onClick:()=>window.revealed.push('b')},{id:'page',title:'Lemon',icon:'note'}];
      createRoot(document.querySelector('#root')).render(<><PageBreadcrumb items={items} /><div id="solo"><PageBreadcrumb items={[items[2]]} /></div></>);
    ` }, bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const errors = [], virtual = new VirtualConsole(); virtual.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtual });
  Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  const doc = dom.window.document;
  const wait = async check => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } assert.ok(check(), JSON.stringify({ body: doc.body.textContent, errors })); };
  try {
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    await wait(() => doc.querySelector('button.page-breadcrumb'));
    assert.equal(doc.querySelector('#solo button'), null, 'a page with no parent folders has no dropdown');
    doc.querySelector('button.page-breadcrumb').click();
    const item = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim().endsWith(label));
    await wait(() => item('Fruit'));
    assert.equal(item('Fruit').textContent.trim(), '🍋Fruit', 'a parent folder shows its emoji');
    assert.notEqual(item('Citrus').getAttribute('aria-disabled'), 'true');
    assert.notEqual(item('Lemon').getAttribute('aria-disabled'), 'true', 'the current page is ticked, not disabled');
    assert.equal(item('Lemon').getAttribute('aria-current'), 'page');
    item('Citrus').click();
    await wait(() => dom.window.revealed.length === 1);
    assert.equal(dom.window.revealed[0], 'b');
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('Daily Note title row: the calendar button opens a day through one handler', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {DailyNoteNavControls} from './features/page/DailyNoteNavControls.jsx';
      window.opened=[];
      createRoot(document.querySelector('#root')).render(<DailyNoteNavControls day="2026-12-31" notedDates={new Set(['2026-12-30'])} onOpenDay={day=>window.opened.push(day)} />);
    ` }, bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const errors = [], virtual = new VirtualConsole(); virtual.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtual });
  Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  const doc = dom.window.document;
  const wait = async check => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } assert.ok(check(), JSON.stringify({ body: doc.body.textContent, errors })); };
  const button = label => doc.querySelector(`button[aria-label="${label}"]`);
  try {
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    await wait(() => button('Open calendar'));
    assert.deepEqual([...doc.querySelectorAll('.page-header-controls__daily button')].map(node => node.getAttribute('aria-label')), ['Open calendar'], 'only the calendar, no arrows');
    button('Open calendar').click();
    await wait(() => doc.querySelector('.daily-notes-calendar'));
    assert.equal(button('Open calendar').getAttribute('aria-expanded'), 'true');
    const cells = [...doc.querySelectorAll('.daily-notes-calendar button[aria-label]')].map(node => node.getAttribute('aria-label'));
    assert.ok(cells.some(label => /30/.test(label) && label.endsWith('has note')), 'noted days are marked');
    const date = [...doc.querySelectorAll('.daily-notes-calendar button[aria-label]')].find(node => /24/.test(node.getAttribute('aria-label')) && /December/.test(node.getAttribute('aria-label')));
    assert.ok(date, 'the calendar shows the month of the open day');
    date.click();
    await wait(() => dom.window.opened.length === 1);
    assert.equal(dom.window.opened[0], '2026-12-24');
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('shared rendered sidebar Trash menu binds the actual folder in tree and Favorites, with no Archive presentation', async () => {
  const longName = 'waef wewiefowief woeifnw oeifnwo eifnwo efinwo efinowiefnowi efnowienf oweifnw oefinwoeifnwoeifnwe';
  const output=await build({
    stdin:{resolveDir:resolve('packages/ui/src'),loader:'jsx',contents:`
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {WorkspaceSidebar} from './features/sidebar/WorkspaceSidebar.jsx';
      import {ToastProvider} from './components/toast/ToastProvider.tsx';
      import {AppIcon} from './components/icon/AppIcon.jsx';
      window.calls=[];window.undos=[];
      const folders=[{folderId:'f',spaceId:'s',parentFolderId:null,name:'Fruit',revision:7,favorite:true}];
      createRoot(document.querySelector('#root')).render(<ToastProvider><WorkspaceSidebar spaceName="Space" spaceId="s"
        spaces={[{spaceId:'s',displayName:'Space'}]} folders={folders}
        onTrashFolder={async (...input)=>{window.calls.push(input);return {folderId:input[0],name:${JSON.stringify(longName)},spaceId:'s',revision:8}}}
        onPrepareTrashUndo={saved=>async()=>window.undos.push(saved)} /><AppIcon icon="delete" /></ToastProvider>);
    `},bundle:true,write:false,outdir:'/clutter-ui-test',format:'iife',platform:'browser',
  });
  const errors=[],console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  Object.assign(dom.window,{ResizeObserver:class{observe(){}disconnect(){}},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})});
  const doc=dom.window.document;
  const wait=async check=>{for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,10))}assert.ok(check(),JSON.stringify({body:doc.body.textContent,errors}))};
  try{
    const style=doc.createElement('style');style.textContent=output.outputFiles.find(file=>file.path.endsWith('.css')).text;doc.head.append(style);
    dom.window.eval(output.outputFiles.find(file=>file.path.endsWith('.js')).text);
    const rows=()=>[...doc.querySelectorAll('.folder__title')].filter(node=>node.textContent==='Fruit').map(node=>node.closest('.entry'));
    await wait(()=>rows().length===2);
    assert.equal(doc.querySelector('button[aria-label="Archive"]'),null);
    assert.ok(doc.querySelector('button[aria-label="Trash"]').disabled);
    assert.ok(doc.querySelector('[data-icon=delete] path[d^="M13 4"]'), 'Delete keeps the former trash-bin glyph');
    const action=()=>[...doc.querySelectorAll('[role="menuitem"]')].find(node=>node.textContent.trim()==='Move to Trash');
    for(const row of rows()){
      row.querySelector('button[aria-label="More actions"]').click();
      await wait(action);
      assert.ok(action().querySelector('[data-icon=trash] path[d^="M13.5 6"]'), 'Trash uses the former archive glyph');
      assert.notEqual(action().getAttribute('aria-disabled'),'true');
      action().click();
      await wait(()=>!action());
      await wait(()=>doc.querySelector('.toast__title')?.textContent === `Moved “${longName}” to Trash`);
      const name=doc.querySelector('.toast__title .toast__name');
      assert.ok(name, 'long folder names use the existing shared truncation span');
      assert.equal(name.textContent,longName);
      const nameStyle=dom.window.getComputedStyle(name);
      assert.equal(nameStyle.maxWidth,'16em');
      assert.equal(nameStyle.whiteSpace,'nowrap');
      assert.equal(nameStyle.textOverflow,'ellipsis');
      assert.equal(nameStyle.overflow,'hidden');
      assert.equal(doc.querySelector('.toast__title strong'),null);
      assert.ok(doc.querySelector('.toast [data-icon="trash"]'), 'approved toast leading Trash icon');
      const undo=[...doc.querySelectorAll('.toast button')].find(node=>node.textContent==='Undo');
      assert.ok(undo);undo.click();
      await wait(()=>doc.querySelector('.toast')?.textContent.includes('Restored from Trash'));
    }
    assert.deepEqual(JSON.parse(JSON.stringify(dom.window.calls)),[['f',7],['f',7]]);
    assert.deepEqual(JSON.parse(JSON.stringify(dom.window.undos)),[
      {folderId:'f',name:longName,spaceId:'s',revision:8},{folderId:'f',name:longName,spaceId:'s',revision:8}
    ]);
    assert.deepEqual(errors,[]);
  }finally{dom.window.close()}
});
