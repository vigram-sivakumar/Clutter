import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';
import { folderDescriptor, folderPath, viewDescriptor } from '../../ui/src/features/collection/collectionDescriptors.mjs';
import { folderLocation, pageParents } from '../../ui/src/features/page/pageLocation.mjs';

const folder = (id, parentFolderId = null, extra = {}) => ({ folderId: id, name: id, parentFolderId, revision: 3, status: 'active', ...extra });

test('a folder descriptor carries only what the page can show', () => {
  const active = folderDescriptor(folder('fruit', null, { icon: { type: 'emoji', emoji: '🍋' }, favorite: true }));
  assert.equal(active.title, 'fruit');
  assert.equal(active.titleEditable, true);
  assert.equal(active.iconEditable, true);
  assert.equal(active.banner, undefined);
  assert.equal(active.description, undefined, 'a blank description is no description');
  assert.equal(folderDescriptor(folder('fruit', null, { description: '  Sweet  ' })).description, 'Sweet');
  assert.equal(folderDescriptor(folder('fruit', null, { description: 'Sweet', status: 'trashed' })).descriptionEditable, false);
  assert.equal(active.resource.kind, 'folder');
  const trashed = folderDescriptor(folder('fruit', null, { status: 'trashed' }));
  assert.equal(trashed.titleEditable, false, 'a trashed folder is read-only');
  assert.equal(trashed.iconEditable, false);
  assert.equal(trashed.banner.action, 'restore');
  const missing = folderDescriptor(undefined);
  assert.equal(missing.missing, true);
  assert.equal(missing.title, 'Folder not found');
  assert.equal(missing.resource, undefined);
});

test('a folder path runs outermost first and tolerates a cycle', () => {
  const all = [folder('a'), folder('b', 'a'), folder('c', 'b')];
  assert.equal(JSON.stringify(folderPath(all, 'c').map(item => item.folderId)), JSON.stringify(['a', 'b', 'c']));
  assert.equal(folderPath(all, 'missing').length, 0);
  const loop = [folder('x', 'y'), folder('y', 'x')];
  assert.ok(folderPath(loop, 'x').length <= 100);
});

test('a page location names the folders, view or owner note that contain it', () => {
  const folderRecords = [folder('work', null, { area: 'notes' }), folder('plans', 'work', { area: 'notes', status: 'trashed' }), folder('forms', null, { area: 'templates' })];
  const saved = {
    filed: { role: 'note', parentFolderId: 'plans' }, loose: { role: 'note', parentFolderId: null }, day: { role: 'daily-note', parentFolderId: null },
    form: { role: 'template', parentFolderId: 'forms' }, blank: { role: 'template', parentFolderId: null }, lost: { role: 'note', parentFolderId: 'gone' },
  };
  const label = entry => entry.kind === 'folder' ? entry.folder.folderId : entry.kind + ':' + (entry.id ?? entry.pageId);
  const parents = (pageId, extra) => pageParents({ folderRecords, metadataFor: id => saved[id], pageId, kind: 'note', ...extra }).map(label).join(' / ');
  assert.equal(parents('filed'), 'work / plans', 'a trashed folder still contains its note');
  assert.equal(parents('loose'), 'view:unsorted');
  assert.equal(parents('day'), '');
  assert.equal(parents('form'), 'view:templates / forms');
  assert.equal(parents('blank'), 'view:templates');
  assert.equal(parents('lost'), '', 'an unknown folder is not Inbox');
  assert.equal(parents('unloaded'), '', 'a note with no metadata yet is not Inbox');
  const task = ownerNoteId => parents('task', { kind: 'task', ownerNoteId });
  assert.equal(task('filed'), 'work / plans / page:filed');
  assert.equal(task('loose'), 'view:unsorted / page:loose');
  assert.equal(task('day'), 'page:day');
  assert.equal(task(undefined), '', 'a task with no owner note is not Inbox');
  assert.equal(folderLocation(folderRecords, 'plans').map(label).join(' / '), 'work / plans');
  assert.equal(folderLocation(folderRecords, 'forms').map(label).join(' / '), 'view:templates / forms');
});

test('the folder page top bar menu offers its actions, with Copy link inactive, and Restore once trashed', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'ts', contents: `
      import { buildPageMenu } from './features/resource-actions/buildResourceMenu.ts';
      const target = status => ({ id: 'f', kind: 'folder', status, favorite: false, revision: 1 });
      const labels = menu => menu.items.map(item => item.label + (item.disabled ? '*' : ''));
      globalThis.result = JSON.stringify({
        active: labels(buildPageMenu(target('active'), { trash() {}, 'move-to'() {}, duplicate() {} })),
        activeBare: labels(buildPageMenu(target('active'), {})),
        activeStar: buildPageMenu(target('active'), {}).items.length,
        trashed: labels(buildPageMenu(target('trashed'), { restore() {} })),
      });
    ` }, bundle: true, write: false, format: 'iife', platform: 'browser', outdir: '/clutter-ui-test',
  });
  const context = {};
  new Function('globalThis', output.outputFiles[0].text)(context);
  const result = JSON.parse(context.result);
  assert.equal(JSON.stringify(result.active), JSON.stringify(['Duplicate', 'Move to…', 'Copy link*', 'Move to Trash']), 'Copy link has no handler yet, as for notes');
  assert.equal(JSON.stringify(result.activeBare), JSON.stringify(['Duplicate*', 'Move to…*', 'Copy link*', 'Move to Trash*']), 'New subfolder and Sort by are in the title actions');
  assert.equal(JSON.stringify(result.trashed), JSON.stringify(['Restore', 'Delete permanently*']));
});

test('the folder pane draws the shared page: title, icon controls, rename, restore and not-found', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {ToastProvider} from './components/toast/ToastProvider.tsx';
      import {FolderPane} from './features/collection/FolderPane.jsx';
      import {CollectionPage} from './features/collection/CollectionPage.jsx';
      import {PageTitleSection} from './components/page/PageTitleSection.jsx';
      window.calls = [];
      const model = { frozen: false,
        selectPane: (...args) => window.calls.push(['select', ...args]),
        updateFolder: async (id, revision, patch) => { window.calls.push(['update', id, revision, typeof patch === 'function' ? await patch() : patch]); },
        restoreFolder: async (id, revision) => { window.calls.push(['restore', id, revision]); } };
      const base = { folderId: 'fruit', name: 'Fruit', parentFolderId: null, revision: 4, status: 'active' };
      const pane = (folder, key) => <FolderPane key={key} model={model} tabId="t" paneId={'p' + key} folderId="fruit" folder={folder} visible active />;
      window.show = name => createRoot(document.querySelector('#root')).render(<ToastProvider>{{
        plain: pane(base, 'plain'),
        icon: pane({ ...base, icon: { type: 'emoji', emoji: '🍋' } }, 'icon'),
        trashed: pane({ ...base, status: 'trashed' }, 'trashed'),
        described: pane({ ...base, icon: { type: 'emoji', emoji: '🍋' }, description: 'Sweet things' }, 'described'),
        trashedDescribed: pane({ ...base, status: 'trashed', description: 'Sweet things' }, 'trashedDescribed'),
        missing: pane(undefined, 'missing'),
        system: <CollectionPage label="Inbox pane" title="Inbox" />,
        daily: <PageTitleSection title="Today, 28 December"><div className="editor-content">Body editor attachment</div></PageTitleSection>,
      }[name]}</ToastProvider>);
    ` }, bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const code = output.outputFiles.find(file => file.path.endsWith('.js')).text;
  const open = async name => {
    const errors = [], virtual = new VirtualConsole(); virtual.on('jsdomError', error => errors.push(error.message));
    const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtual });
    Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
    dom.window.eval(code);
    dom.window.show(name);
    const doc = dom.window.document;
    for (let i = 0; i < 100 && !doc.querySelector('.page-title-section'); i++) await new Promise(r => setTimeout(r, 10));
    assert.ok(doc.querySelector('.page-title-section'), JSON.stringify({ name, errors, body: doc.body.innerHTML.slice(0, 400) }));
    return { dom, doc, errors };
  };
  const title = doc => doc.querySelector('.page-title-section__title');

  let view = await open('plain');
  try {
    assert.equal(view.doc.querySelector('section.editor-pane').getAttribute('aria-label'), 'Folder pane: Fruit');
    assert.equal(title(view.doc).textContent, 'Fruit');
    assert.ok(title(view.doc).querySelector('[contenteditable]:not([contenteditable="false"])') || title(view.doc).querySelector('[role="textbox"]'), 'name is editable');
    assert.ok(view.doc.querySelector('button[aria-label="Title section actions"]'), 'no icon yet: the … menu offers Change icon');
    assert.equal(view.doc.querySelector('.page-description-slot, [aria-label="Description"]'), null, 'no description until one exists or is asked for');
    view.doc.querySelector('button[aria-label="Title section actions"]').click();
    const describe = () => [...view.doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === 'Description');
    for (let i = 0; i < 50 && !describe(); i++) await new Promise(r => setTimeout(r, 10));
    assert.ok(describe(), 'the … menu offers Description');
    assert.equal(view.doc.querySelector('[role="menuitem"]').textContent.trim(), 'Change icon');
    describe().click();
    for (let i = 0; i < 50 && !view.doc.querySelector('[aria-label="Description"]'); i++) await new Promise(r => setTimeout(r, 10));
    const note = view.doc.querySelector('[aria-label="Description"]');
    assert.ok(note, 'Description reveals an empty editor under the title');
    assert.equal(note.closest('.page-description-slot').previousElementSibling.className, 'page-title-section__row');
    note.focus(); note.textContent = '  Tangy  ';
    note.dispatchEvent(new view.dom.window.Event('input', { bubbles: true }));
    note.dispatchEvent(new view.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    for (let i = 0; i < 50 && !view.dom.window.calls.some(call => call[0] === 'update' && call[3].description); i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(JSON.stringify(view.dom.window.calls.find(call => call[0] === 'update' && call[3].description)), JSON.stringify(['update', 'fruit', 4, { description: 'Tangy' }]), 'saved trimmed through the folder update');
    view.doc.querySelector('section.editor-pane').dispatchEvent(new view.dom.window.FocusEvent('focusin', { bubbles: true }));
    assert.equal(JSON.stringify(view.dom.window.calls[0]), JSON.stringify(['select', 't', 'pplain']));
    const field = title(view.doc).querySelector('[contenteditable]:not([contenteditable="false"])');
    const type = text => {
      field.focus();
      field.textContent = text;
      field.dispatchEvent(new view.dom.window.Event('input', { bubbles: true }));
      field.dispatchEvent(new view.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    };
    type('   ');
    await new Promise(r => setTimeout(r, 50));
    assert.equal(view.dom.window.calls.filter(call => call[0] === 'update' && call[3].name !== undefined).length, 0, 'a blank name is rejected');
    type('Berries');
    for (let i = 0; i < 50 && !view.dom.window.calls.some(call => call[0] === 'update' && call[3].name); i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(JSON.stringify(view.dom.window.calls.find(call => call[0] === 'update' && call[3].name)), JSON.stringify(['update', 'fruit', 4, { name: 'Berries' }]));
    assert.deepEqual(view.errors, []);
  } finally { view.dom.window.close(); }

  view = await open('icon');
  try {
    assert.ok(view.doc.querySelector('button[aria-label="Change icon"]'), 'the folder icon is the change-icon button');
    view.doc.querySelector('button[aria-label="Title section actions"]').click();
    for (let i = 0; i < 50 && !view.doc.querySelector('[role="menuitem"]'); i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(JSON.stringify([...view.doc.querySelectorAll('[role="menuitem"]')].map(node => node.textContent.trim())), JSON.stringify(['Description']), 'with an icon, only Description is left in the … menu');
    assert.deepEqual(view.errors, []);
  } finally { view.dom.window.close(); }

  view = await open('described');
  try {
    const field = view.doc.querySelector('[aria-label="Description"]');
    assert.ok(field && field.textContent === 'Sweet things', 'an existing description shows without asking');
    assert.equal(view.doc.querySelector('button[aria-label="Title section actions"]'), null, 'icon and description both set: nothing left for the … menu');
    const save = text => {
      field.focus(); field.textContent = text;
      field.dispatchEvent(new view.dom.window.Event('input', { bubbles: true }));
      field.dispatchEvent(new view.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    };
    save('Sweet things');
    await new Promise(r => setTimeout(r, 50));
    assert.equal(view.dom.window.calls.filter(call => call[0] === 'update').length, 0, 'an unchanged description writes nothing');
    save('   ');
    for (let i = 0; i < 50 && !view.dom.window.calls.some(call => call[0] === 'update'); i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(JSON.stringify(view.dom.window.calls.find(call => call[0] === 'update')), JSON.stringify(['update', 'fruit', 4, { description: null }]), 'clearing it sends null, like the CLI --clear');
    assert.deepEqual(view.errors, []);
  } finally { view.dom.window.close(); }

  view = await open('trashedDescribed');
  try {
    assert.match(view.doc.querySelector('.page-description-slot').textContent, /Sweet things/);
    assert.equal(view.doc.querySelector('[aria-label="Description"]'), null, 'a trashed folder shows its description read-only');
    assert.deepEqual(view.errors, []);
  } finally { view.dom.window.close(); }

  view = await open('trashed');
  try {
    const banner = [...view.doc.querySelectorAll('button')].find(node => node.textContent === 'Restore');
    assert.ok(banner, 'a trashed folder offers Restore');
    assert.match(view.doc.body.textContent, /This folder is in Trash\./);
    assert.equal(view.doc.querySelector('button[aria-label="Title section actions"]'), null);
    banner.click();
    for (let i = 0; i < 50 && !view.dom.window.calls.some(call => call[0] === 'restore'); i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(JSON.stringify(view.dom.window.calls.find(call => call[0] === 'restore')), JSON.stringify(['restore', 'fruit', 4]));
    assert.deepEqual(view.errors, []);
  } finally { view.dom.window.close(); }

  view = await open('missing');
  try {
    assert.equal(title(view.doc).textContent, 'Folder not found');
    assert.equal(view.doc.querySelector('.page-title-section__controls').children.length, 0, 'nothing to edit for a missing folder');
    assert.deepEqual(view.errors, []);
  } finally { view.dom.window.close(); }

  view = await open('system');
  try {
    assert.equal(title(view.doc).textContent, 'Inbox');
    assert.equal(view.doc.querySelector('.page-title-section__controls').children.length, 0, 'no icon, no menu unless passed');
    assert.equal(view.doc.querySelector('[contenteditable]'), null, 'a plain title is not editable');
    assert.deepEqual(view.errors, []);
  } finally { view.dom.window.close(); }
  view = await open('daily');
  try {
    const heading = view.doc.querySelector('h1.page-title-section__title');
    assert.equal(heading.textContent, 'Today, 28 December');
    assert.equal(heading.closest('.editor-content, .ProseMirror, [contenteditable]'), null, 'Daily Note title is normal page text');
    assert.ok(view.doc.querySelector('.editor-content'), 'the retained body attachment remains separate');
    assert.equal(view.doc.querySelectorAll('h1').length, 1);
    assert.deepEqual(view.errors, []);
  } finally { view.dom.window.close(); }
});

test('a folder row click opens its page, the chevron only expands, and the row is selected while its page is open', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {WorkspaceSidebar} from './features/sidebar/WorkspaceSidebar.jsx';
      import {ToastProvider} from './components/toast/ToastProvider.tsx';
      window.opened = [];
      const folders = [
        { folderId: 'f', spaceId: 's', parentFolderId: null, name: 'Fruit', revision: 1 },
        { folderId: 'g', spaceId: 's', parentFolderId: 'f', name: 'Citrus', revision: 1 },
      ];
      const root = createRoot(document.querySelector('#root'));
      window.render = (selectedFolderId, withOpen = true) => root.render(<ToastProvider><WorkspaceSidebar spaceName="Space" spaceId="s"
        spaces={[{spaceId:'s',displayName:'Space'}]} folders={folders} selectedFolderId={selectedFolderId}
        onOpenFolder={withOpen ? id => window.opened.push(id) : undefined} /></ToastProvider>);
      window.render(null);
    ` }, bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const errors = [], virtual = new VirtualConsole(); virtual.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtual });
  Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  const doc = dom.window.document;
  const wait = async check => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } assert.ok(check(), JSON.stringify({ body: doc.body.textContent, errors })); };
  const row = name => [...doc.querySelectorAll('.folder__title')].find(node => node.textContent === name)?.closest('.entry');
  try {
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    await wait(() => row('Fruit'));
    row('Fruit').querySelector('button[aria-label="Expand folder"]').click();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(dom.window.opened.length, 0, 'the chevron does not open the page');
    await wait(() => row('Citrus'));
    row('Fruit').click();
    assert.equal(JSON.stringify(dom.window.opened), JSON.stringify(['f']));
    row('Citrus').click();
    assert.equal(JSON.stringify(dom.window.opened), JSON.stringify(['f', 'g']));
    const selected = name => row(name).querySelector('.entry-selected') !== null || row(name).classList.contains('entry-selected');
    assert.equal(selected('Fruit') || selected('Citrus'), false, 'clicking does not select by itself: the open page does');
    dom.window.render('g');
    await wait(() => selected('Citrus'));
    assert.equal(selected('Fruit'), false, 'only the open folder is selected');
    dom.window.render(null);
    await wait(() => !selected('Citrus'));
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('the folder page top bar menu hands Move to the folder with the menu context', async () => {
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {PageMoreActions} from './features/page/PageMoreActions.jsx';
      window.moves = [];
      createRoot(document.querySelector('#root')).render(<PageMoreActions
        resource={{ kind: 'folder', id: 'fruit', favorite: false, status: 'active', revision: 2 }}
        onMove={(id, context) => { window.moves.push([id, typeof context?.onClose]); return true; }} handlers={{ trash() {} }} />);
    ` }, bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const errors = [], virtual = new VirtualConsole(); virtual.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtual });
  Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  const doc = dom.window.document;
  const wait = async check => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } assert.ok(check(), JSON.stringify({ body: doc.body.textContent, errors })); };
  const item = label => [...doc.querySelectorAll('[role="menuitem"]')].find(node => node.textContent.trim() === label);
  try {
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    await wait(() => doc.querySelector('button[aria-label="More actions"], button[aria-label="Page actions"]'));
    doc.querySelector('button[aria-label="More actions"], button[aria-label="Page actions"]').click();
    await wait(() => item('Move to…'));
    assert.equal(item('Copy link').getAttribute('aria-disabled'), 'true');
    assert.notEqual(item('Move to…').getAttribute('aria-disabled'), 'true');
    item('Move to…').click();
    await wait(() => dom.window.moves.length === 1);
    assert.equal(JSON.stringify(dom.window.moves[0]), JSON.stringify(['fruit', 'function']));
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test('system views are title only, an unknown view is not found, and every sidebar shortcut opens and selects its view', async () => {
  const titles = { unsorted: ['Inbox', 'tray'], templates: ['Templates', 'template'], assets: ['Assets', 'layers'], 'task-inbox': ['Inbox', 'tray'], 'task-today': ['Today', 'calendarToday'], 'task-week': ['Week', 'calendarDots'], tasks: ['Tasks', 'circleTick'] };
  // The glyph is the view's icon in the sidebar and in window tab fallbacks; a system view has no saved icon.
  for (const [id, [title, glyph]] of Object.entries(titles)) assert.deepEqual(viewDescriptor(id), { title, glyph }, id);
  assert.equal(viewDescriptor('unsorted').icon, undefined, 'system views show no icon for now');
  assert.equal(viewDescriptor('inbox').missing, true, 'the old notes Inbox id is gone');
  assert.equal(viewDescriptor('nope').missing, true);
  assert.equal(viewDescriptor('toString').missing, true, 'inherited object keys are not views');
  const output = await build({
    stdin: { resolveDir: resolve('packages/ui/src'), loader: 'jsx', contents: `
      import React from 'react';
      import './App.css';
      import {createRoot} from 'react-dom/client';
      import {WorkspaceSidebar} from './features/sidebar/WorkspaceSidebar.jsx';
      import {ViewPane} from './features/collection/ViewPane.jsx';
      import {ToastProvider} from './components/toast/ToastProvider.tsx';
      window.opened = [];
      const root = createRoot(document.querySelector('#root'));
      window.render = selectedViewId => root.render(<ToastProvider><WorkspaceSidebar spaceName="Space" spaceId="s"
        spaces={[{spaceId:'s',displayName:'Space'}]} folders={[]} selectedViewId={selectedViewId}
        onOpenView={id => window.opened.push(id)} /></ToastProvider>);
      window.created = [];
      window.pane = viewId => root.render(<ToastProvider><ViewPane model={{ selectPane() {}, create(...args) { window.created.push(args); }, openDailyNote(day) { window.created.push(day); } }} tabId="t" paneId="p" viewId={viewId} visible active /></ToastProvider>);
      window.render(null);
    ` }, bundle: true, write: false, outdir: '/clutter-ui-test', format: 'iife', platform: 'browser',
  });
  const errors = [], virtual = new VirtualConsole(); virtual.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtual });
  Object.assign(dom.window, { ResizeObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  const doc = dom.window.document;
  const wait = async check => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(r => setTimeout(r, 10)); } assert.ok(check(), JSON.stringify({ body: doc.body.textContent, errors })); };
  const row = label => [...doc.querySelectorAll('.sidebar__navigation')].find(node => node.querySelector('.entry__content')?.textContent.startsWith(label));
  const selected = label => (row(label).closest('.entry') ?? row(label)).classList.contains('entry-selected');
  try {
    dom.window.eval(output.outputFiles.find(file => file.path.endsWith('.js')).text);
    await wait(() => row('Inbox'));
    assert.equal(row('Task inbox'), undefined, 'the task inbox is on the Tasks sidebar');
    for (const label of ['Inbox', 'Templates', 'Assets']) row(label).click();
    assert.equal(JSON.stringify(dom.window.opened), JSON.stringify(['unsorted', 'templates', 'assets']));
    assert.equal(selected('Inbox'), false);
    dom.window.render('templates');
    await wait(() => selected('Templates'));
    assert.equal(selected('Inbox') || selected('Assets'), false, 'only the open view is selected');
    // Tasks has Inbox, Today, Week and Tasks; only its page layouts are deferred.
    dom.window.opened.length = 0;
    doc.querySelector('[role="tab"][aria-label^="Tasks"]').click();
    await wait(() => row('Tasks'));
    assert.match(doc.body.textContent, /Tasks are not available yet/);
    assert.doesNotMatch(doc.body.textContent, /all clear for today/);
    assert.ok(row('Week').querySelector('[data-icon="calendarDots"]'));
    row('Inbox').click(); row('Today').click(); row('Week').click(); row('Tasks').click();
    assert.equal(JSON.stringify(dom.window.opened), JSON.stringify(['task-inbox', 'task-today', 'task-week', 'tasks']));
    dom.window.render('tasks');
    await wait(() => selected('Tasks'));
    assert.equal(selected('Inbox'), false);
    assert.equal(row('New task').getAttribute('aria-disabled'), 'true');
    // The page is the shared shell with a title only.
    doc.querySelector('[role="tab"][aria-label="Tags"]').click();
    await wait(() => doc.body.textContent.includes('Tags are not available yet'));
    assert.doesNotMatch(doc.body.textContent, /No tags yet/);
    dom.window.pane('tasks');
    await wait(() => doc.querySelector('section[aria-label="Tasks pane"]'));
    assert.match(doc.body.textContent, /This view is coming soon/);
    dom.window.pane('unsorted');
    await wait(() => doc.querySelector('section[aria-label="Inbox pane"]'));
    assert.equal(doc.querySelector('[data-view="unsorted"]') !== null, true);
    assert.equal(doc.querySelector('.page-title-section')?.textContent.includes('Inbox'), true);
    assert.equal(doc.querySelector('[aria-label="More actions"], [aria-label="Change icon"]'), null, 'no icon or menu is drawn');
    const heading = () => doc.querySelector('h1.page-title-section__title').textContent;
    const button = label => doc.querySelector('button[aria-label="' + label + '"]');
    for (const [id, unit, reset, icon] of [['task-today','day','Go to today','calendarToday'], ['task-week','week','Go to this week','calendarDots']]) {
      dom.window.pane(id);
      await wait(() => button('Previous ' + unit));
      const controls = button(reset).closest('.task-period-controls');
      assert.ok(controls);
      assert.equal(controls.querySelectorAll('.button-group--raised').length, 2);
      assert.equal(button(reset).parentElement, controls);
      assert.equal(button(reset).closest('.button-group--raised'), null);
      assert.ok(button(reset).classList.contains('button--ghost'));
      const previousGroup = button('Previous ' + unit).parentElement;
      const nextGroup = button('Next ' + unit).parentElement;
      assert.ok(previousGroup.classList.contains('button-group--raised'));
      assert.ok(nextGroup.classList.contains('button-group--raised'));
      assert.notEqual(previousGroup, nextGroup);
      assert.ok(button(reset).querySelector('[data-icon="' + icon + '"]'));
      const current = heading(), originalBody = doc.querySelector('.collection-body').innerHTML;
      button('Previous ' + unit).click();
      await wait(() => heading() !== current);
      button('Next ' + unit).click();
      await wait(() => heading() === current);
      button('Next ' + unit).click();
      await wait(() => heading() !== current);
      button(reset).click();
      await wait(() => heading() === current);
      assert.equal(doc.querySelector('.collection-body').innerHTML, originalBody, 'navigation changes the header only');
    }
    assert.deepEqual(Array.from(dom.window.created), [], 'period browsing does not create notes or mutate tasks');
    dom.window.pane('new-tab');
    await wait(() => doc.querySelector('[data-card="new-task"]'));
    const task = doc.querySelector('[data-card="new-task"]');
    assert.ok(task.hasAttribute('data-disabled'));
    assert.match(task.textContent, /Coming soon/);
    assert.equal(task.querySelector('[role="button"], [tabindex="0"]'), null);
    task.querySelector('.card').click();
    assert.deepEqual(Array.from(dom.window.created), []);
    const search = doc.querySelector('input[type="search"]');
    assert.equal(search.disabled, true);
    assert.match(search.placeholder, /Coming soon/);
    assert.equal(doc.querySelectorAll('.create-cards [role="button"]').length, 3, 'real create actions remain available');
    dom.window.pane('nope');
    await wait(() => doc.querySelector('section[aria-label="View not found pane"]'));
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});
