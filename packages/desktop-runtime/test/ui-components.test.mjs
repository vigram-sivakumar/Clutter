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
        window.calls = { selected: [], created: [], fallback: [] };
        function Harness() {
          const [granted, setGranted] = useState(true);
          const [space, setSpace] = useState({ name: 'Studio', avatar: { type: 'emoji', emoji: '🍊' } });
          const [clearQuery, setClearQuery] = useState('Search text');
          // Exercise the controlled picker itself. Menu handoff has its own production-component stories.
          const triggerRef = useRef(null);
          const [open, setOpen] = useState(false);
          const close = () => setOpen(false);
          window.revokeMove = () => { setGranted(false); close(); };
          window.setDestinationSpace = () => setSpace({ name: 'Research', avatar: { type: 'emoji', emoji: '🍐' } });
          const choose = id => { window.calls.selected.push(id); close(); };
          return <>
            <button ref={triggerRef} onClick={() => granted ? setOpen(true) : window.calls.fallback.push('move-to')}>Move resource</button>
            ${tree ? `<Search aria-label="Standalone search" value={clearQuery} onChange={event => setClearQuery(event.target.value)} onClear={() => setClearQuery('')} clearButton="round" />
            <PickerList items={items.filter(item => !item.isRoot)} onSelect={item => window.calls.selected.push(item.id)} />` : `<MoveDestinationPicker anchorRef={${centered ? 'undefined' : 'triggerRef'}} returnFocusRef={triggerRef}
              open={open && granted} onClose={close} items={items} recentDestinationIds={['deep', 'zulu']}
              rootAvatar={space} spaces={[{ id: 'studio', name: space.name, avatar: space.avatar }]}
              spaceId="studio" onSpaceChange={() => {}} autoHighlightFirst={${autoHighlightFirst}} onSelect={choose}
              onCreate={name => { window.calls.created.push(name); close(); }} />`}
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

test('window tabs expose independent selection and close controls with stable pane identities', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React, { useState } from 'react';
      import { createRoot } from 'react-dom/client';
      import { WindowTab, WindowTabs } from './components/window-tabs/WindowTabs.jsx';
      import { AppIcon } from './components/icon/AppIcon.jsx';
      window.calls = { activate: [], close: [] };
      function Harness() {
        const [value, setValue] = useState('other');
        const [pane, setPane] = useState('left');
        const [panes, setPanes] = useState(['left', 'right']);
        const close = id => {
          window.calls.close.push(id);
          setPanes(items => items.filter(item => item !== id));
          if (id === pane) setPane(panes.find(item => item !== id));
        };
        return <WindowTabs aria-label="Open tabs" value={value} onValueChange={id => { window.calls.activate.push(id); setValue(id); }}>
          <WindowTab value="other" paneId="other-pane">Other</WindowTab>
          {panes.length > 1 ? <WindowTab value="split" activePane={pane}
            panes={panes.map(id => ({ id, title: id, leading: <AppIcon icon="note" />, onClose: () => close(id) }))}
            onPaneSelect={id => { window.calls.activate.push(id); setValue('split'); setPane(id); }} />
            : <WindowTab value="split" paneId={panes[0]} onClose={() => close(panes[0])}>{panes[0]}</WindowTab>}
        </WindowTabs>;
      }
      createRoot(document.querySelector('#root')).render(<Harness />);
    ` }, bundle: true, write: false, format: 'iife', platform: 'browser',
  });
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
  try {
    const { window } = dom, doc = window.document;
    const wait = async check => {
      for (let n = 0; n < 100 && !check(); n++) await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(Boolean(check()), true);
    };
    window.eval(output.outputFiles[0].text);
    const button = label => doc.querySelector(`[aria-label="${label}"]`);
    await wait(() => button('left'));
    const group = doc.querySelector('[role="group"][aria-label="Open tabs"]');
    const left = button('left'), right = button('right'), close = button('Close left'), rightId = right.id;
    assert.ok(group);
    assert.equal(left.getAttribute('role'), 'button');
    assert.equal(left.contains(close), false);
    assert.equal(close.parentElement, left.parentElement);
    left.click();
    await wait(() => left.getAttribute('aria-pressed') === 'true');
    assert.deepEqual(Array.from(window.calls.activate), ['left']);
    left.focus();
    left.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    assert.equal(doc.activeElement, right, 'arrows visit selection controls, not dismiss');
    close.focus(); close.click();
    await wait(() => !button('left') && button('right')?.getAttribute('aria-pressed') === 'true');
    assert.deepEqual(Array.from(window.calls.close), ['left']);
    assert.deepEqual(Array.from(window.calls.activate), ['left'], 'dismiss never activates the pane');
    assert.equal(button('right').id, rightId);
    await wait(() => doc.activeElement === button('right'));
  } finally { dom.window.close(); }
});

test('a checked overflow menu action exposes its boolean state and uses the shared keyboard path', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React, { useRef, useState } from 'react';
      import { createRoot } from 'react-dom/client';
      import { OverflowMenuBody } from './components/menu/OverflowMenu';
      function Harness() {
        const [checked, setChecked] = useState(true);
        const suppress = useRef(false);
        return <OverflowMenuBody menuLabel="Tab actions" items={[
          { id: 'close', label: 'Close' }, { id: 'auto-hide', label: 'Auto hide tabs', checked },
        ]} onSelect={id => { if (id === 'auto-hide') setChecked(value => !value); }}
          onOpenChange={() => {}} suppressReturnFocusRef={suppress} />;
      }
      createRoot(document.querySelector('#root')).render(<Harness />);
    ` }, bundle: true, write: false, format: 'iife', platform: 'browser',
  });
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
  try {
    const { window } = dom, doc = window.document;
    const wait = async check => {
      for (let n = 0; n < 100 && !check(); n++) await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(Boolean(check()), true);
    };
    window.eval(output.outputFiles[0].text);
    const checked = () => doc.querySelector('[role="menuitemcheckbox"]');
    await wait(checked);
    const menu = doc.querySelector('[role="menu"]');
    assert.equal(checked().getAttribute('aria-checked'), 'true');
    assert.ok(checked().querySelector('.menu__item-toggle[data-checked]'));
    menu.focus();
    menu.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await wait(() => menu.getAttribute('aria-activedescendant') === checked().id);
    menu.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await wait(() => checked().getAttribute('aria-checked') === 'false');
    assert.equal(checked().querySelector('.menu__item-toggle').hasAttribute('data-checked'), false);
  } finally { dom.window.close(); }
});

test('auto-hide tabs reveal at the 8px page edge and stay open through the topbar', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React, { useState, useEffect } from 'react';
      import { createRoot } from 'react-dom/client';
      import { useTabStripReveal } from './features/window-tabs/useTabStripReveal';
      import { PageTopBar } from './components/page/PageTopBar.jsx';
      function Harness() {
        const [enabled, setEnabled] = useState(true);
        const tabs = useTabStripReveal(document, enabled);
        useEffect(() => { window.enableAutoHide = setEnabled; }, []);
        return <main ref={tabs.area} data-tabs-revealed={(!enabled || tabs.revealed) ? '' : undefined}>
          <div id="strip" ref={tabs.strip}>Tabs</div>
          <PageTopBar ref={tabs.topBar} />
        </main>;
      }
      createRoot(document.querySelector('#root')).render(<Harness />);
    ` }, bundle: true, write: false, format: 'iife', platform: 'browser',
  });
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
  try {
    const { window } = dom, doc = window.document;
    const wait = async check => {
      for (let n = 0; n < 100 && !check(); n++) await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(Boolean(check()), true);
    };
    window.eval(output.outputFiles[0].text);
    await wait(() => window.enableAutoHide && doc.querySelector('main'));
    const area = doc.querySelector('main'), shown = () => area.hasAttribute('data-tabs-revealed');
    area.getBoundingClientRect = () => ({ left: 200, right: 800, top: 6, bottom: 800 });
    doc.querySelector('#strip').getBoundingClientRect = () => ({ bottom: shown() ? 46 : 6 });
    doc.querySelector('.page-topbar').getBoundingClientRect = () => ({ bottom: shown() ? 92 : 46 });
    const pointer = (x, y, type = 'pointermove', extra = {}) => doc.dispatchEvent(new window.PointerEvent(type, {
      bubbles: true, pointerType: 'mouse', clientX: x, clientY: y, ...extra,
    }));
    const settle = async () => new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(shown(), false);
    pointer(300, 8); await settle(); assert.equal(shown(), false, '8px is outside the hover region');
    pointer(100, 10); await settle(); assert.equal(shown(), false, 'sidebar does not trigger');
    pointer(300, 7, 'pointermove', { buttons: 1 }); await settle(); assert.equal(shown(), false, 'no reveal during a drag');
    pointer(300, 7); await wait(shown);
    pointer(300, 70); await settle(); assert.equal(shown(), true, 'topbar keeps tabs revealed');
    pointer(300, 92); await settle(); assert.equal(shown(), true, 'through the actual topbar edge');
    pointer(300, 93); await wait(() => !shown());
    pointer(300, -1, 'pointerout'); await wait(shown);
    pointer(100, 20); await wait(() => !shown());
    pointer(300, 7); await wait(shown);
    window.dispatchEvent(new window.Event('blur')); await wait(() => !shown());
    window.enableAutoHide(false); await wait(shown);
    pointer(300, 70); await settle(); assert.equal(shown(), true, 'disabled auto-hide stays shown');
    window.enableAutoHide(true); await wait(() => !shown()); await settle();
    pointer(300, 7); await wait(shown);
  } finally { dom.window.close(); }
});

test('collection drag origins and hit targets are scoped to visible panes of the same area', async () => {
  const { collectionDragOrigin, validCollectionDragOrigin, collectionDragElements,
    collectionDragScopes, collectionFolderAtPointer } = await import('../../ui/src/features/collection/collectionMoveScope.mjs');
  const dom = new JSDOM(`
    <aside><div id="sidebar" data-drag-kind="folder" data-drag-id="shared"></div></aside>
    <section hidden>
      <div id="hidden" data-drag-collection="notes" data-folder="other">
        <div id="hidden-card" data-drag-kind="folder" data-drag-id="shared"></div>
      </div>
    </section>
    <section id="source" data-drag-collection="notes" data-folder="origin">
      <div id="first" data-drag-kind="note" data-drag-id="note"></div>
      <div id="selected" data-drag-kind="folder" data-drag-id="shared"></div>
    </section>
    <section id="destination" data-drag-collection="notes" data-folder="other">
      <div id="destination-card" data-drag-kind="folder" data-drag-id="shared"><span id="inside">Folder</span></div>
    </section>
    <section id="templates" data-drag-collection="templates" data-view="templates">
      <div id="template-card" data-drag-kind="folder" data-drag-id="template"></div>
    </section>`);
  try {
    const doc = dom.window.document, byId = id => doc.getElementById(id);
    const origin = collectionDragOrigin(byId('first'));
    assert.equal(origin.scope, byId('source'));
    assert.equal(origin.area, 'notes');
    assert.equal(origin.parentId, 'origin');
    assert.equal(validCollectionDragOrigin(origin, byId('first')), true);
    assert.equal(collectionDragOrigin(byId('sidebar')), null);
    assert.equal(collectionDragOrigin(byId('hidden-card')), null);
    assert.deepEqual(collectionDragElements(origin, [{ kind: 'folder', id: 'shared' }]), [byId('selected')]);
    assert.deepEqual(collectionDragScopes(doc, 'notes'), [byId('source'), byId('destination')]);
    assert.deepEqual(collectionDragScopes(doc, 'templates'), [byId('templates')]);
    const pointer = { x: 30, y: 40 };
    const hit = id => {
      doc.elementFromPoint = () => id ? byId(id) : null;
      return collectionFolderAtPointer(doc, 'notes', pointer);
    };
    assert.equal(hit('inside'), byId('destination-card'));
    assert.equal(hit('hidden-card'), null);
    assert.equal(hit('sidebar'), null);
    assert.equal(hit('template-card'), null);
    assert.equal(hit(null), null);
    byId('destination-card').setAttribute('inert', '');
    assert.equal(hit('inside'), null);
    // The drag itself makes its source inert, not its pane.
    byId('first').setAttribute('inert', '');
    assert.equal(validCollectionDragOrigin(origin, byId('first')), true);
    byId('source').dataset.folder = 'new-location';
    assert.equal(validCollectionDragOrigin(origin, byId('first')), false);
    byId('source').dataset.folder = 'origin';
    byId('source').removeAttribute('data-drag-collection');
    assert.equal(validCollectionDragOrigin(origin, byId('first')), false);
  } finally { dom.window.close(); }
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
      const plain=[{id:'view:x',title:'Plain'}];
      createRoot(document.querySelector('#root')).render(<><PageBreadcrumb items={items} /><div id="solo"><PageBreadcrumb items={[items[2]]} /></div><div id="plain"><PageBreadcrumb items={plain} /></div></>);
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
    assert.equal(doc.querySelector('#plain .page-breadcrumb__icon'), null, 'a crumb with no icon, emoji or image reserves no icon space');
    assert.equal(doc.querySelector('#plain .page-breadcrumb__title').textContent, 'Plain');
    assert.notEqual(doc.querySelector('#solo .page-breadcrumb__icon'), null, 'a crumb with an icon keeps its slot');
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

test('ReorderList toggles rows, keeps a locked row on but movable, holds a pinned row in place and moves rows from the keyboard with focus kept', async () => {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React, { useState } from 'react';
        import { createRoot } from 'react-dom/client';
        import { ReorderList } from './components/reorder-list/ReorderList.jsx';
        import './App.css';
        window.reorders = []; window.toggles = [];
        function Host() {
          const [order, setOrder] = useState(['name', 'description', 'created', 'updated']);
          const [shown, setShown] = useState(['name', 'updated']);
          const label = { name: 'Name', description: 'Description', created: 'Created', updated: 'Last edited' };
          return <ReorderList label="Properties"
            items={order.map(id => ({ id, label: label[id], icon: id === 'name' ? 'textAa' : undefined, checked: shown.includes(id), locked: id === 'name', pinned: id === 'updated' }))}
            onToggle={id => { window.toggles.push(id); setShown(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]); }}
            onReorder={(ids, moved) => { window.reorders.push([ids, moved]); setOrder(ids); }} />;
        }
        createRoot(document.querySelector('#root')).render(<Host />);
      `,
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', platform: 'browser',
  });
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
  try {
    const doc = dom.window.document;
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    for (let n = 0; n < 100 && !doc.querySelector('[role=checkbox]'); n++) await new Promise(resolve => setTimeout(resolve, 5));
    const rows = () => [...doc.querySelectorAll('[role=checkbox]')];
    const labels = () => rows().map(row => row.textContent);
    const row = name => rows().find(item => item.textContent === name);
    const key = (node, name, extra = {}) => node.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra }));
    const settle = () => new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(labels(), ['Name', 'Description', 'Created', 'Last edited']);
    assert.deepEqual(rows().map(item => item.getAttribute('aria-checked')), ['true', 'false', 'false', 'true']);

    // A row with an icon draws it after the grip (the Aa glyph for Name); the others draw none.
    assert.deepEqual([...doc.querySelectorAll('.reorder-list__row')].map(item => item.querySelectorAll('.reorder-list__icon svg').length), [1, 0, 0, 0]);
    assert.equal(doc.querySelector('.reorder-list__icon [data-icon=textAa]') !== null, true);
    // A click or Enter toggles; the locked Name does nothing.
    // Shown is an eye, hidden a struck-through eye; a hidden row is dimmed.
    const state = name => row(name).closest('.reorder-list__row').querySelector('.reorder-list__state [data-icon]')?.getAttribute('data-icon') ?? 'none';
    // A locked row (Name) cannot be switched off, so it draws no eye (its slot stays so the rows line up).
    assert.deepEqual(['Name', 'Description', 'Created', 'Last edited'].map(state), ['none', 'eyeSlash', 'eyeSlash', 'eyeOutline']);
    assert.ok(row('Name').closest('.reorder-list__row').querySelector('.reorder-list__state') !== null);
    assert.ok(row('Created').closest('.reorder-list__row').classList.contains('reorder-list__row--hidden'));
    assert.ok(!row('Last edited').closest('.reorder-list__row').classList.contains('reorder-list__row--hidden'));
    row('Created').click(); await settle();
    assert.equal(state('Created'), 'eyeOutline');
    assert.ok(!row('Created').closest('.reorder-list__row').classList.contains('reorder-list__row--hidden'));
    assert.equal(row('Created').getAttribute('aria-checked'), 'true');
    key(row('Created'), 'Enter'); await settle();
    assert.equal(row('Created').getAttribute('aria-checked'), 'false');
    row('Name').click(); await settle();
    assert.deepEqual(JSON.parse(JSON.stringify(dom.window.toggles)), ['created', 'created']);
    assert.equal(row('Name').getAttribute('aria-disabled'), 'true');

    // Alt+ArrowDown / Alt+ArrowUp move the focused row; the pinned row keeps its place and focus stays on the moved row.
    row('Description').focus();
    key(row('Description'), 'ArrowDown', { altKey: true }); await settle();
    assert.deepEqual(labels(), ['Name', 'Created', 'Description', 'Last edited']);
    assert.deepEqual(JSON.parse(JSON.stringify(dom.window.reorders.at(-1))), [['name', 'created', 'description', 'updated'], 'description']);
    assert.equal(doc.activeElement, row('Description'), 'focus follows the moved row');
    key(row('Description'), 'ArrowUp', { altKey: true }); await settle();
    assert.deepEqual(labels(), ['Name', 'Description', 'Created', 'Last edited']);
    // The locked Name is movable: a row can go above it.
    key(row('Description'), 'ArrowUp', { altKey: true }); await settle();
    assert.deepEqual(labels(), ['Description', 'Name', 'Created', 'Last edited']);
    assert.equal(dom.window.reorders.length, 3);
    key(row('Description'), 'ArrowUp', { altKey: true }); await settle();
    assert.equal(dom.window.reorders.length, 3, 'a move past the top is not reported');
    row('Name').focus();
    key(row('Name'), 'ArrowDown', { altKey: true }); await settle();
    assert.deepEqual(labels(), ['Description', 'Created', 'Name', 'Last edited']);
    assert.equal(row('Name').getAttribute('aria-checked'), 'true', 'moving Name leaves it on');
    // The movable rows end before the pinned one: Name cannot go past it, and the pinned row itself does not move.
    key(row('Name'), 'ArrowDown', { altKey: true }); await settle();
    assert.equal(dom.window.reorders.length, 4);
    key(row('Last edited'), 'ArrowUp', { altKey: true }); key(row('Last edited'), 'ArrowDown', { altKey: true }); await settle();
    assert.equal(dom.window.reorders.length, 4);
    // Arrow without Alt does nothing, and only unpinned rows can start a drag.
    key(row('Created'), 'ArrowUp'); await settle();
    assert.equal(dom.window.reorders.length, 4);
    assert.deepEqual([...doc.querySelectorAll('.reorder-list__row')].map(item => item.hasAttribute('data-reorder-row')), [true, true, true, false]);
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('useSortableDrag rearranges rows live while one is dragged, settles into the new slot, and cancels with Escape', async () => {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React, { useState } from 'react';
        import { createRoot } from 'react-dom/client';
        import { ReorderList } from './components/reorder-list/ReorderList.jsx';
        import './App.css';
        window.reorders = [];
        function Host() {
          const [order, setOrder] = useState(['name', 'description', 'created', 'updated']);
          const label = { name: 'Name', description: 'Description', created: 'Created', updated: 'Last edited' };
          return <ReorderList label="Properties" items={order.map(id => ({ id, label: label[id] }))}
            onReorder={(ids, moved) => { window.reorders.push([ids, moved]); setOrder(ids); }} />;
        }
        createRoot(document.querySelector('#root')).render(<Host />);
      `,
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', platform: 'browser',
  });
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
  try {
    const { window } = dom, doc = window.document;
    // jsdom has no layout: rows are 28px tall in a 30px pitch, in DOM order, and pointer capture is a no-op.
    Object.defineProperty(window.HTMLElement.prototype, 'offsetTop', { get() { return [...this.parentElement.children].indexOf(this) * 30; } });
    Object.defineProperty(window.HTMLElement.prototype, 'offsetHeight', { get() { return 28; } });
    window.Element.prototype.setPointerCapture = () => {};
    window.Element.prototype.releasePointerCapture = () => {};
    window.Element.prototype.hasPointerCapture = () => false;
    window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    for (let n = 0; n < 100 && !doc.querySelector('[role=checkbox]'); n++) await new Promise(resolve => setTimeout(resolve, 5));
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const until = async (condition, message) => {
      for (let n = 0; n < 100 && !condition(); n++) await wait(5);
      assert.ok(condition(), message);
    };
    const labels = () => [...doc.querySelectorAll('[role=checkbox]')].map(row => row.textContent);
    const rowOf = name => [...doc.querySelectorAll('.reorder-list__row')].find(row => row.textContent === name);
    const pointer = (target, type, y) => {
      const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: y });
      Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true });
      target.dispatchEvent(event);
    };
    const shifts = () => Object.fromEntries([...doc.querySelectorAll('.reorder-list__row')].map(row => [row.textContent, row.style.transform]));
    assert.deepEqual(labels(), ['Name', 'Description', 'Created', 'Last edited']);

    // Press Description (the second row) and drag it down past two rows: it follows the pointer and the rows it passes move up.
    pointer(rowOf('Description'), 'pointerdown', 44);
    pointer(doc, 'pointermove', 52);
    await until(() => rowOf('Description').getAttribute('data-sortable-active') === 'true', 'the dragged row is marked');
    pointer(doc, 'pointermove', 44 + 55);
    await until(() => rowOf('Description').style.transform === 'translateY(55px)' && rowOf('Last edited').style.transform === 'translateY(-30px)', 'the dragged row and passed rows update');
    assert.equal(rowOf('Description').style.transform, 'translateY(55px)', 'the dragged row follows the pointer');
    assert.equal(rowOf('Created').style.transform, 'translateY(-30px)', 'a row it passed moves up into the gap');
    assert.equal(rowOf('Last edited').style.transform, 'translateY(-30px)');
    assert.equal(rowOf('Name').style.transform, '', 'a row it did not pass stays');
    assert.equal(window.reorders.length, 0, 'nothing is reported until it is released');
    // The pointer cannot take it beyond the last slot.
    pointer(doc, 'pointermove', 400);
    await until(() => rowOf('Description').style.transform === 'translateY(60px)', 'the pointer is clamped to the final slot');
    // Release: it settles into the slot, then the move is reported once and every shift is cleared.
    pointer(doc, 'pointerup', 400);
    await until(() => window.reorders.length === 1 && !doc.querySelector('[data-sortable-active]'), 'release settles the drag');
    assert.deepEqual(JSON.parse(JSON.stringify(window.reorders)), [[['name', 'created', 'updated', 'description'], 'description']]);
    assert.deepEqual(labels(), ['Name', 'Created', 'Last edited', 'Description']);
    assert.deepEqual(Object.values(shifts()).filter(Boolean), [], 'no shift is left behind');
    assert.equal(doc.querySelector('[data-sortable-active]'), null);

    // Escape puts everything back and reports nothing.
    pointer(rowOf('Name'), 'pointerdown', 14);
    pointer(doc, 'pointermove', 60);
    await until(() => Boolean(rowOf('Created').style.transform), 'rows move aside while it is held');
    doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await until(() => !doc.querySelector('[data-sortable-active]') && !Object.values(shifts()).some(Boolean), 'Escape settles the cancelled drag');
    pointer(doc, 'pointerup', 60);
    await wait(20);
    assert.equal(window.reorders.length, 1, 'a cancelled drag reports nothing');
    assert.deepEqual(labels(), ['Name', 'Created', 'Last edited', 'Description']);
    assert.deepEqual(Object.values(shifts()).filter(Boolean), []);

    // A press that never travels is a click, not a drag.
    pointer(rowOf('Created'), 'pointerdown', 44);
    pointer(doc, 'pointerup', 44);
    await wait(20);
    assert.equal(doc.querySelector('[data-sortable-active]'), null);
    assert.equal(window.reorders.length, 1);
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('useMarqueeSelection selects the items a dragged rectangle touches, adds with Ctrl, restores on Escape, and a click on empty space leaves selection mode', async () => {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import { useItemSelection } from './interaction/useItemSelection';
        import { useMarqueeSelection } from './interaction/useMarqueeSelection';
        import './App.css';
        const ids = ['a', 'b', 'c', 'd'];
        function Host() {
          const selection = useItemSelection(ids);
          const marquee = useMarqueeSelection(selection);
          return <div id="scroller" style={{ overflowY: 'auto' }}>
            <div ref={marquee.ref} {...selection.scopeProps}>
              {ids.map(id => <div key={id} id={'item-' + id} data-selection-id={id}>{id}</div>)}
              <output id="out">{selection.selectedIds.join(',')}</output>
            </div>
          </div>;
        }
        createRoot(document.querySelector('#root')).render(<Host />);
      `,
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', platform: 'browser',
  });
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
  try {
    const { window } = dom, doc = window.document;
    // jsdom has no layout: each item is a 100 x 30 box in a 40px pitch.
    window.Element.prototype.getBoundingClientRect = function () {
      const index = this.dataset?.selectionId ? 'abcd'.indexOf(this.dataset.selectionId) : -1;
      return index < 0 ? { left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }
        : { left: 0, top: index * 40, right: 100, bottom: index * 40 + 30, width: 100, height: 30 };
    };
    window.Element.prototype.setPointerCapture = () => {};
    window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    for (let n = 0; n < 100 && !doc.querySelector('#out'); n++) await new Promise(resolve => setTimeout(resolve, 5));
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const scroller = doc.querySelector('#scroller');
    const selected = () => doc.querySelector('#out').textContent;
    const pointer = (target, type, x, y, extra = {}) => {
      const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, ...extra });
      Object.defineProperty(event, 'pointerId', { value: 1 }); Object.defineProperty(event, 'isPrimary', { value: true });
      target.dispatchEvent(event);
    };
    // Press on empty space (right of the items) and drag up-left over the first two: they are selected, and the rectangle is drawn.
    pointer(scroller, 'pointerdown', 200, 5);
    pointer(doc, 'pointermove', 50, 60);
    await wait(10);
    assert.equal(selected(), 'a,b');
    const rectangle = doc.querySelector('.collection-marquee');
    assert.ok(rectangle !== null && rectangle.getAttribute('aria-hidden') === 'true', 'the rectangle is drawn');
    // Growing it takes in a third; shrinking it lets go of one.
    pointer(doc, 'pointermove', 50, 100);
    await wait(10);
    assert.equal(selected(), 'a,b,c');
    pointer(doc, 'pointermove', 50, 45);
    await wait(10);
    assert.equal(selected(), 'a,b');
    pointer(doc, 'pointerup', 50, 45);
    await wait(10);
    assert.equal(doc.querySelector('.collection-marquee'), null, 'the rectangle is removed on release');
    assert.equal(selected(), 'a,b', 'the selection stays after release');
    // Ctrl or Cmd at the press adds to the selection.
    pointer(scroller, 'pointerdown', 200, 85, { ctrlKey: true, metaKey: false });
    pointer(doc, 'pointermove', 50, 130);
    await wait(10);
    assert.equal(selected(), 'a,b,c,d');
    // Escape mid-drag restores what the press found and ends the gesture.
    doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await wait(10);
    assert.equal(selected(), 'a,b');
    assert.equal(doc.querySelector('.collection-marquee'), null);
    pointer(doc, 'pointerup', 50, 130);
    // A press on an item never starts one (an item has its own click).
    pointer(doc.querySelector('#item-d'), 'pointerdown', 10, 125);
    pointer(doc, 'pointermove', 90, 10);
    await wait(10);
    assert.equal(doc.querySelector('.collection-marquee'), null);
    assert.equal(selected(), 'a,b');
    pointer(doc, 'pointerup', 90, 10);
    // A plain click on empty space leaves selection mode.
    pointer(scroller, 'pointerdown', 300, 300);
    pointer(doc, 'pointerup', 300, 300);
    await wait(10);
    assert.equal(selected(), '');
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('Card draws its header, divider and content, opens by click or key only when it has onOpen, and CardGrid lays items out as a list of cells', async () => {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import { Card } from './components/card/Card.jsx';
        import { CardGrid } from './components/card-grid/CardGrid.jsx';
        import './App.css';
        window.opened = [];
        createRoot(document.querySelector('#root')).render(
          <CardGrid label="Notes" columns={{ min: 120, max: 3 }}>
            <Card title="Fruit" emoji="🍎" description="Apples" metadata={['Created Oct 3', '', 'Last edited Dec 22']} divider aspectRatio="4 / 5" onOpen={() => window.opened.push('fruit')}>
              <div className="body">Body</div>
            </Card>
            <Card title="Inert" />
            {false}
            <Card title="Selected" selected onOpen={() => window.opened.push('selected')} />
          </CardGrid>
        );
      `,
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', platform: 'browser',
  });
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
  try {
    const doc = dom.window.document;
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    for (let n = 0; n < 100 && !doc.querySelector('.card'); n++) await new Promise(resolve => setTimeout(resolve, 5));
    const cards = [...doc.querySelectorAll('.card')];
    // The grid is a labelled list with one cell per card; a false child draws no cell.
    assert.equal(doc.querySelector('ul.card-grid').getAttribute('aria-label'), 'Notes');
    assert.equal(doc.querySelectorAll('.card-grid > li.card-grid__item').length, 3);
    assert.equal(doc.querySelector('.card-grid').style.getPropertyValue('--card-grid-min'), '120px');
    assert.equal(doc.querySelector('.card-grid').style.getPropertyValue('--card-grid-max'), '3');
    // Header: icon box, title, description and only the non-empty metadata lines; the divider sits between header and content.
    const [fruit, inert, selected] = cards;
    assert.equal(fruit.querySelector('.card__title').textContent, 'Fruit');
    assert.equal(fruit.querySelector('.card__leading') !== null, true);
    assert.equal(fruit.querySelector('.card__description').textContent, 'Apples');
    assert.deepEqual([...fruit.querySelectorAll('.card__metadata-item')].map(node => node.textContent), ['Created Oct 3', 'Last edited Dec 22']);
    assert.deepEqual([...fruit.querySelector('.card__main').children].map(node => node.className), ['card__header card__header--with-leading', 'card__divider', 'card__content']);
    assert.equal(fruit.style.aspectRatio, '4 / 5');
    // A card without content has no divider or content region, and no icon means no leading box.
    assert.equal(inert.querySelector('.card__divider'), null);
    assert.equal(inert.querySelector('.card__content'), null);
    assert.equal(inert.querySelector('.card__leading'), null);
    // Only a card with onOpen is a target; Enter and Space open it; the selected one is marked current.
    assert.equal(inert.hasAttribute('tabindex'), false);
    assert.equal(fruit.getAttribute('role'), 'button');
    fruit.click();
    fruit.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    selected.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    assert.deepEqual(JSON.parse(JSON.stringify(dom.window.opened)), ['fruit', 'fruit', 'selected']);
    assert.equal(selected.getAttribute('aria-current'), 'true');
    assert.equal(fruit.getAttribute('aria-current'), null);
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
  // The stylesheets use no margins (spacing is gap and padding), as the shared contract requires.
  const { readFileSync } = await import('node:fs');
  for (const file of ['components/card/Card.css', 'components/card-grid/CardGrid.css'])
    assert.equal(/(^|[\s;{])margin(-[a-z]+)?\s*:/m.test(readFileSync(resolve('packages/ui/src', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/margin\s*:\s*0\s*;/g, '')), false, file + ' sets a margin');
});

test('the sidebar collapses in a narrow window, a toggle there is temporary and survives a remount', async () => {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React, { useState } from 'react';
        import { createRoot } from 'react-dom/client';
        import { useSidebarVisibility } from './features/sidebar/useSidebarVisibility.mjs';
        window.saved = { visible: true };
        function Probe({ narrow }) {
          const [, again] = useState(0);
          const { visible, toggle } = useSidebarVisibility(window, window.saved.visible,
            value => { window.saved.visible = value; again(n => n + 1); }, narrow);
          return <button onClick={toggle}>{visible ? 'open' : 'closed'}</button>;
        }
        const root = createRoot(document.querySelector('#root'));
        window.show = (narrow, key = 'a') => root.render(<Probe key={key} narrow={narrow} />);
      `,
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', platform: 'browser',
  });
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
  try {
    const { document } = dom.window;
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    const label = async (expected) => {
      for (let n = 0; n < 100 && document.querySelector('button')?.textContent !== expected; n++)
        await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(document.querySelector('button').textContent, expected);
    };
    dom.window.show(false);
    await label('open');
    dom.window.show(true);
    await label('closed');
    document.querySelector('button').click();
    await label('open');
    assert.equal(dom.window.saved.visible, true, 'a narrow toggle never changes the saved choice');
    dom.window.show(true, 'b');
    await label('open');
    dom.window.show(false, 'b');
    await label('open');
    // Let the wide render and its effect finish before narrowing again.
    await new Promise(resolve => setTimeout(resolve, 50));
    dom.window.show(true, 'c');
    await label('closed');
    dom.window.show(false, 'c');
    await new Promise(resolve => setTimeout(resolve, 50));
    document.querySelector('button').click();
    await label('closed');
    assert.equal(dom.window.saved.visible, false, 'a wide toggle changes the saved choice');
  } finally {
    dom.window.close();
  }
});

test('an anchored overlay keeps its place when its anchor leaves the page while it is open', async () => {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React, { useRef, useState } from 'react';
        import { createRoot } from 'react-dom/client';
        import { useOverlayPosition } from './components/overlay/hooks/useOverlayPosition';
        function Host() {
          const [gone, setGone] = useState(false);
          const anchorRef = useRef(null), surfaceRef = useRef(null);
          const layout = useOverlayPosition({ open: true, anchorRef, surfaceRef, side: 'bottom', alignment: 'start', offset: 6 });
          window.layout = layout; window.removeAnchor = () => setGone(true);
          return <>
            {!gone && <button id="anchor" ref={node => { if (node) { node.getBoundingClientRect = () => ({ left: 600, top: 50, width: 40, height: 36, right: 640, bottom: 86 }); anchorRef.current = node; } }} />}
            <div ref={node => { if (node) { node.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 }); surfaceRef.current = node; } }} />
          </>;
        }
        createRoot(document.querySelector('#root')).render(<Host />);
      `,
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', platform: 'browser',
  });
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
  try {
    const { document } = dom.window;
    dom.window.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    const until = async check => { for (let n = 0; n < 100 && !check(); n++) await new Promise(resolve => setTimeout(resolve, 5)); assert.ok(check()); };
    await until(() => dom.window.layout?.top > 0);
    const placed = { top: dom.window.layout.top, left: dom.window.layout.left };
    dom.window.removeAnchor();
    await until(() => !document.querySelector('#anchor'));
    // A reposition with the anchor gone (a resize) uses the last rectangle, not an empty one at the top left corner.
    dom.window.dispatchEvent(new dom.window.Event('resize'));
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual({ top: dom.window.layout.top, left: dom.window.layout.left }, placed);
  } finally {
    dom.window.close();
  }
});

test('the Move picker says so when there are no folders to move to', async () => {
  const output = await build({
    stdin: {
      resolveDir: resolve('packages/ui/src'), loader: 'jsx',
      contents: `
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import { FolderMoveDialog } from './features/sidebar/notes/FolderMoveDialog.jsx';
        import './App.css';
        const spaces = [{ spaceId: 's1', displayName: 'Space' }];
        const trigger = document.createElement('button');
        document.body.append(trigger);
        const source = (kind, extra) => ({ kind, spaceId: 's1', trigger, folder: { folderId: 'n1', name: 'Note', parentFolderId: null, ...extra } });
        window.show = (area, noFolders) => createRoot(document.querySelector('#root')).render(
          <FolderMoveDialog area={area} source={source('note')} spaces={spaces} recentDestinations={{}} onUseDestination={() => {}}
            listFolders={async () => noFolders ? [] : [{ folderId: 'f1', name: 'Fruit', parentFolderId: null, spaceId: 's1', area }]}
            onMoveFolder={async () => {}} onPrepareMoveUndo={() => {}} onCreateFolder={async () => {}} onClose={() => {}} />);
      `,
    },
    bundle: true, write: false, outfile: 'fixture.js', format: 'iife', platform: 'browser',
  });
  for (const [area, expected] of [['notes', 'No folders yet. Type a name to create one.'], ['templates', 'No template folders yet. Type a name to create one.']]) {
    const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
    try {
      const { document } = dom.window;
      Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
      dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
      const text = () => document.body.textContent;
      dom.window.show(area, true);
      for (let n = 0; n < 100 && !text().includes(expected); n++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.ok(text().includes(expected), text());
    } finally {
      dom.window.close();
    }
  }
});

test('Recents lists the last edited notes, newest first and capped; Favorites and Recents show five rows and end with N more', async () => {
  const { recentNotes, RECENT_MAX, SIDEBAR_PREVIEW } = await import('../../ui/src/features/sidebar/notes/recentNotes.mjs');
  assert.equal(SIDEBAR_PREVIEW, 5); assert.equal(RECENT_MAX, 10);
  const rows = Array.from({ length: 14 }, (_, index) => ({ id: 'n' + String(index).padStart(2, '0'), lastEditedAt: '2026-12-' + String(10 + index).padStart(2, '0') + 'T08:00:00.000Z' }));
  const recent = recentNotes([...rows, { id: 'never' }]);
  assert.equal(recent.length, RECENT_MAX, 'never more than the cap');
  assert.deepEqual(recent.map(row => row.id).slice(0, 3), ['n13', 'n12', 'n11'], 'newest edit first');
  assert.equal(recent.some(row => row.id === 'never'), false, 'a note with no edit time is left out');
  assert.deepEqual(recentNotes([{ id: 'b', lastEditedAt: 't' }, { id: 'a', lastEditedAt: 't' }]).map(row => row.id), ['a', 'b'], 'equal times keep a stable order');
  const { holdEditTime } = await import('../../ui/src/features/sidebar/notes/recentNotes.mjs');
  const live = [{ id: 'open', lastEditedAt: '2026-12-26T10:00:00.000Z' }, { id: 'other', lastEditedAt: '2026-12-24T10:00:00.000Z' }];
  assert.deepEqual(recentNotes(holdEditTime(live, { pageId: 'open', lastEditedAt: '2026-12-23T10:00:00.000Z' })).map(row => row.id), ['other', 'open'], 'the open page keeps the time it had when opened, even after an edit');
  assert.deepEqual(recentNotes(holdEditTime(live, { pageId: 'gone', lastEditedAt: null })).map(row => row.id), ['open', 'other'], 'a hold for no listed page changes nothing');

  const entry = (pageId, extra) => ({ pageId, status: 'active', revision: 1, favorite: false, role: 'note', day: null, parentFolderId: null, ...extra });
  const ids = Array.from({ length: 12 }, (_, index) => 'note' + String(index).padStart(2, '0'));
  const metadata = [...ids.map((id, index) => entry(id, { favorite: index < 7 })), entry('daily', { role: 'daily-note', day: '2026-12-22' })];
  const pages = [...ids.map(id => ({ pageId: id, kind: 'note', title: 'Title ' + id })), { pageId: 'daily', kind: 'note', title: 'Daily' }];
  const resourceMetadata = [...ids.map((id, index) => ({ resourceType: 'page', resourceId: id, createdAt: 'c', lastEditedAt: '2026-12-' + String(10 + index).padStart(2, '0') + 'T08:00:00.000Z' })),
    { resourceType: 'page', resourceId: 'daily', createdAt: 'c', lastEditedAt: '2026-12-30T08:00:00.000Z' }];
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {WorkspaceSidebar} from './features/sidebar/WorkspaceSidebar.jsx';
      import {ToastProvider} from './components/toast/ToastProvider.tsx';
      const root = createRoot(document.querySelector('#root'));
      window.show = (selected, meta) => root.render(<ToastProvider><WorkspaceSidebar spaceName="Space" spaceId="s"
        spaces={[{spaceId:'s',displayName:'Space'}]} folders={[]} pages={${JSON.stringify(pages)}} pageMetadata={${JSON.stringify(metadata)}}
        resourceMetadata={meta} selectedPageId={selected} /></ToastProvider>);
      window.show('note07', ${JSON.stringify(resourceMetadata)});
    ` }, bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const errors = [], virtual = new VirtualConsole(); virtual.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtual });
  Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  const doc = dom.window.document;
  const wait = async check => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } assert.ok(check(), JSON.stringify({ body: doc.body.textContent, errors })); };
  try {
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    const section = name => [...doc.querySelectorAll('.section-header__title')].find(node => node.textContent === name)?.closest('.section');
    const titles = name => [...section(name).querySelectorAll('.sidebar__note-title')].map(node => node.textContent);
    const more = name => [...section(name).querySelectorAll('.show-more-entry')][0];
    await wait(() => section('Recents') && section('Favorites'));
    const headings = [...doc.querySelectorAll('.section-header__title')].map(node => node.textContent);
    assert.deepEqual(headings.filter(name => ['Favorites', 'Recents', 'Folders'].includes(name)), ['Favorites', 'Recents', 'Folders'], 'Recents sits between Favorites and Folders');
    // Recent: the newest five of at most ten; a Daily Note is never listed.
    assert.deepEqual(titles('Recents'), ['Title note11', 'Title note10', 'Title note09', 'Title note08', 'Title note07']);
    assert.equal(more('Recents').textContent, '5 more', 'ten at most, so five are hidden');
    more('Recents').click();
    await wait(() => titles('Recents').length === 10);
    assert.equal(titles('Recents').includes('Daily'), false);
    assert.equal(more('Recents').textContent, 'Show less');
    more('Recents').click();
    await wait(() => titles('Recents').length === 5);
    // The open page holds its place while it is edited (note07 is the fifth newest), and moves to the top only when another page opens.
    const edited = resourceMetadata.map(item => item.resourceId === 'note07' ? { ...item, lastEditedAt: '2026-12-30T09:00:00.000Z' } : item);
    const settle = () => new Promise(resolve => setTimeout(resolve, 60));
    dom.window.show('note07', edited);
    await settle();
    assert.deepEqual(titles('Recents'), ['Title note11', 'Title note10', 'Title note09', 'Title note08', 'Title note07'], 'the open page does not move while it is edited');
    dom.window.show('note00', edited);
    await wait(() => titles('Recents')[0] === 'Title note07');
    assert.deepEqual(titles('Recents'), ['Title note07', 'Title note11', 'Title note10', 'Title note09', 'Title note08'], 'leaving the page re-sorts Recents with the live times');
    // Favorites: five of seven, then "2 more".
    assert.equal(titles('Favorites').length, 5);
    assert.equal(more('Favorites').textContent, '2 more');
    more('Favorites').click();
    await wait(() => titles('Favorites').length === 7);
    assert.equal(more('Favorites').textContent, 'Show less');
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('a sidebar state saved before Recent existed still loads, with Recent open', async () => {
  const { initialSidebarState, parseSidebarState } = await import('../../ui/src/features/sidebar/sidebarState.mjs');
  const { sections, ...rest } = initialSidebarState();
  const old = { ...rest, sections: { favorites: false, folders: true } };
  assert.deepEqual(parseSidebarState(old).sections, { favorites: false, folders: true, recent: true });
  assert.deepEqual(parseSidebarState({ ...rest, sections: { favorites: true, recent: false, folders: true } }).sections, { favorites: true, recent: false, folders: true });
  assert.throws(() => parseSidebarState({ ...rest, sections: { favorites: true, folders: true, extra: true } }), /INVALID_SIDEBAR_STATE/);
  assert.equal(sections.recent, true);
});

test('floating sidebar keeps native-header exits open and docks the same panel', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React, {useRef,useState} from 'react';
      import {createRoot} from 'react-dom/client';
      import {useSidebarReveal} from './features/sidebar/useSidebarReveal';
      import {Sidebar} from './features/sidebar/Sidebar.jsx';
      import {SidebarToggle} from './features/sidebar/SidebarToggle.jsx';
      function Example(){
        const slot=useRef(null),[pinned,pin]=useState(false);
        const floating=useSidebarReveal(document,!pinned,slot);
        return <div className="workspace" data-sidebar-collapsed={!pinned} data-sidebar-floating={floating?'':undefined}>
          <div className="workspace__sidebar-slot" ref={slot} inert={pinned||floating?undefined:''}>
            <Sidebar controls={<SidebarToggle visible={pinned} onToggle={()=>pin(!pinned)} sidebarId="sidebar"/>}/>
          </div></div>;
      }
      createRoot(document.querySelector('#root')).render(<Example/>);
    ` }, bundle: true, write: false, format: 'iife', platform: 'browser',
  });
  const dom = new JSDOM('<div id="root"></div>', {runScripts:'outside-only',pretendToBeVisual:true});
  try {
    const {window}=dom,doc=window.document;
    window.eval(output.outputFiles[0].text);
    const wait=async check=>{for(let n=0;n<100&&!check();n++)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(check());};
    await wait(()=>doc.querySelector('.sidebar'));
    await new Promise(resolve=>setTimeout(resolve,30));
    const workspace=doc.querySelector('.workspace'),panel=doc.querySelector('.sidebar');
    panel.getBoundingClientRect=()=>({left:5,right:285,top:5,bottom:600});
    doc.querySelector('.sidebar__header').getBoundingClientRect=()=>({right:285,bottom:57});
    const float=()=>workspace.hasAttribute('data-sidebar-floating');
    const pointer=(x,y,type='pointermove',extra={})=>doc.dispatchEvent(new window.PointerEvent(type,{bubbles:true,pointerType:'mouse',clientX:x,clientY:y,...extra}));
    pointer(2,100,'pointermove',{buttons:1});
    await new Promise(resolve=>setTimeout(resolve,20));assert.equal(float(),false,'text selection does not reveal');
    pointer(2,100);await wait(float);
    assert.equal(doc.querySelector('.workspace__sidebar-slot').hasAttribute('inert'),false);
    pointer(36,26,'pointerout');await new Promise(resolve=>setTimeout(resolve,20));assert.equal(float(),true,'enter native buttons');
    pointer(900,100,'pointerout');await wait(()=>!float());
    pointer(2,100);await wait(float);
    panel.querySelector('button').click();
    await wait(()=>workspace.dataset.sidebarCollapsed==='false');
    assert.equal(doc.querySelector('.sidebar'),panel);
    pointer(900,200);assert.equal(workspace.dataset.sidebarCollapsed,'false','docked persists');
  } finally {dom.window.close();}
});
