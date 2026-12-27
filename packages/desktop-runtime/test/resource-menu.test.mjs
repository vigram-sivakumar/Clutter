import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCollectionItemMenu, buildCollectionCreateMenu, buildCollectionPreferencesMenu, buildCreateMenu, buildHelpMenu, buildResourceMenu, buildSpaceMenu } from '../../ui/src/features/resource-actions/buildResourceMenu.ts';
import { folderSortMenu, sortKeyFromAction, sortKeys } from '../../ui/src/features/resource-actions/sortChoices.mjs';
import { menuActions } from '../../ui/src/features/resource-actions/resourceActions.ts';
import { createMenuProfile, resourceMenuProfiles } from '../../ui/src/features/resource-actions/resourceMenuProfiles.ts';

test('resource menu derives note items, dividers and availability from one action list', () => {
  const calls = [];
  const note = { kind: 'note', id: 'clicked-note', favorite: true };
  const handlers = { 'toggle-favorite': (id) => calls.push(id) };
  const menu = buildResourceMenu(note, handlers);
  assert.deepEqual(
    menu.items.map(({ id }) => id),
    [
      'edit',
      'change-icon',
      'toggle-favorite',
      'duplicate',
      'move-to',
      'create-template',
      'copy-path',
      'trash',
    ]
  );
  assert.deepEqual(
    menu.items
      .filter(({ separatorBefore }) => separatorBefore)
      .map(({ id }) => id),
    ['toggle-favorite', 'copy-path', 'trash']
  );
  assert.deepEqual(
    menu.items.filter(({ disabled }) => !disabled).map(({ label }) => label),
    ['Remove from favorites']
  );
  assert.equal(
    buildResourceMenu({ ...note, favorite: false }, handlers).items.find(
      ({ id }) => id === 'toggle-favorite'
    ).label,
    'Add to favorites'
  );
  assert.deepEqual(
    buildResourceMenu({ ...note, id: 'open-note' }, handlers).items,
    menu.items
  );
  menu.onSelect('trash');
  menu.onSelect('sort-by');
  menu.onSelect('toggle-favorite');
  assert.deepEqual(calls, ['clicked-note']);
});

test('folder sorting is supplied by the caller and runs only enabled choices for the bound folder', () => {
  const folder = { kind: 'folder', id: 'projects' };
  const calls = [];
  const editMenu = buildResourceMenu(folder, { 'edit': id => calls.push(id) });
  assert.deepEqual(editMenu.items.slice(0, 3).map(item => item.label), ['Empty note', 'New subfolder', 'From template']);
  assert.equal(editMenu.items[0].icon, 'note');
  assert.equal(editMenu.items[1].icon, 'plus');
  assert.equal(editMenu.items[3].label, 'Edit');
  assert.ok(editMenu.items[3].separatorBefore);
  assert.equal(editMenu.items.find(item => item.id === 'copy-path').label, 'Copy link');
  const create = buildResourceMenu(folder, { 'new-subfolder': id => calls.push(id) });
  create.onSelect('new-subfolder');
  assert.deepEqual(calls.splice(0), ['projects']);
  assert.ok(!editMenu.items.some(item => item.id === 'rename'));
  editMenu.onSelect('edit');
  assert.deepEqual(calls.splice(0), ['projects']);
  const inactive = buildResourceMenu(folder);
  assert.ok(inactive.items.every(({ disabled }) => disabled));
  assert.ok(!inactive.items.some(({ id }) => id === 'sort-by'));

  const menu = buildResourceMenu(folder, {
    'sort-by': {
      panel: {
        title: 'Sort by',
        items: [
          { id: 'sort:name', label: 'Name' },
          { id: 'sort:created', label: 'Created', disabled: true },
        ],
      },
      onSelect: (folderId, actionId) => calls.push([folderId, actionId]),
    },
  });
  assert.equal(menu.items.find(({ id }) => id === 'duplicate').disabled, true);
  assert.ok(!menu.items.some(({ id }) => id === 'create-template'));
  const sort = menu.items.find(({ id }) => id === 'sort-by');
  assert.equal(sort.panel.title, 'Sort by');
  assert.ok(sort.separatorBefore);
  menu.onSelect(sort.id);
  menu.onSelect(sort.panel.items[1].id);
  menu.onSelect(sort.panel.items[0].id);
  assert.deepEqual(calls, [['projects', 'sort:name']]);
});

test('resource menu profiles share catalog order and offer only their own actions', () => {
  const ids = menuActions.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  for (const profile of Object.values(resourceMenuProfiles)) {
    assert.equal(new Set(profile).size, profile.length);
    assert.ok(profile.every((id) => ids.includes(id)));
  }

  const cases = [
    [
      'daily-note',
      [
        'change-icon',
        'create-template',
        'copy-path',
        'trash',
      ],
    ],
    [
      'task',
      ['edit', 'open-in-note', 'change-due-date', 'duplicate', 'delete'],
    ],
    ['tag', ['rename', 'change-icon', 'toggle-pin', 'delete']],
    ['tag-line', ['open-in-note']],
    [
      'asset',
      ['rename', 'move-to', 'copy-path', 'trash'],
    ],
  ];
  for (const [kind, expected] of cases) {
    const { items } = buildResourceMenu({ kind, id: 'sample' });
    assert.deepEqual(
      items.map(({ id }) => id),
      expected
    );
    assert.ok(items.every(({ disabled }) => disabled));
    assert.ok(!items[0].separatorBefore);
  }

  assert.equal(buildResourceMenu({kind:'folder',id:'sample'}).items.find(item=>item.id==='trash').icon,'trash');
  const task = buildResourceMenu({
    kind: 'task',
    id: 'task',
    dueDateLabel: 'Tomorrow',
  });
  assert.equal(task.items.find(item=>item.id==='delete').icon,'delete');
  assert.equal(
    task.items.find(({ id }) => id === 'change-due-date').trailing,
    'Tomorrow'
  );
  assert.deepEqual(
    task.items
      .filter(({ separatorBefore }) => separatorBefore)
      .map(({ id }) => id),
    ['change-due-date', 'delete']
  );
  const pinned = buildResourceMenu({ kind: 'tag', id: 'tag', pinned: true });
  assert.equal(
    pinned.items.find(({ id }) => id === 'toggle-pin').label,
    'Unpin'
  );

  const downloads = [];
  const asset = buildResourceMenu(
    { kind: 'asset', id: 'image' },
    {
      download: (id) => downloads.push(id),
    }
  );
  assert.deepEqual(
    asset.items.slice(-2).map(({ id }) => id),
    ['download', 'trash']
  );
  asset.onSelect('download');
  assert.deepEqual(downloads, ['image']);
});

test('Create uses shared action definitions and dispatches only available launcher actions', () => {
  const calls = [];
  const menu = buildCreateMenu({
    'new-note': (...args) => calls.push(args),
    rename: () => assert.fail('Create must not dispatch a resource action'),
  });
  const catalogOrder = menuActions.filter(({ id }) => createMenuProfile.actions.includes(id));
  assert.deepEqual(menu.items.map(({ id, label, icon }) => ({ id, label, icon })),
    catalogOrder.map(({ id, label, icon }) => ({ id, label, icon })));
  assert.equal(menu.items[0].groupTitle, menu.menuLabel);
  assert.deepEqual(menu.items.filter(({ separatorBefore }) => separatorBefore).map(({ id }) => id), ['new-template']);
  assert.ok(buildCreateMenu().items.every(({ disabled }) => disabled));
  assert.deepEqual(menu.items.filter(({ disabled }) => !disabled).map(({ id }) => id), ['new-note']);
  menu.onSelect('new-note');
  menu.onSelect('new-task');
  menu.onSelect('rename');
  assert.deepEqual(calls, [[]]);
});

test('the Space launcher groups its own actions and only dispatches available choices', () => {
  const calls = [];
  const menu = buildSpaceMenu({
    'open-settings': () => calls.push('settings'),
    'new-note': () => assert.fail('Space must not dispatch a Create action'),
  });
  assert.deepEqual(menu.items, [
    { id: 'new-space', label: 'New space', icon: 'plus', disabled: true },
    { id: 'open-settings', label: 'Settings', icon: 'settings', separatorBefore: true },
    { id: 'open-trash', label: 'Trash', icon: 'trash', disabled: true },
    { id: 'open-help', label: 'Help', icon: 'question', separatorBefore: true,
      panel: { title: 'Help', items: buildHelpMenu().items, closeOnSelect: true } },
  ]);
  menu.onSelect('new-space');
  menu.onSelect('new-note');
  menu.onSelect('open-settings');
  assert.deepEqual(calls, ['settings']);
});

test('trashed notes and folders share Restore then permanent deletion and bind the clicked resource', () => {
  for (const kind of ['note', 'folder']) {
    const calls = [], menu = buildResourceMenu({ kind, id: 'trashed-clicked', status: 'trashed', favorite: true }, {
      restore: id => calls.push(['restore', id]),
      'delete-permanently': id => calls.push(['purge', id]),
      trash: () => assert.fail('Trash is unavailable'),
      'copy-path': () => assert.fail('Copy link is unavailable'),
    });
    assert.deepEqual(menu.items.map(item => [item.id, item.label]), [['restore', 'Restore'], ['delete-permanently', 'Delete permanently']]);
    assert.equal(menu.items[1].separatorBefore, true);
    menu.onSelect('copy-path'); menu.onSelect('trash');
    menu.onSelect('restore'); menu.onSelect('delete-permanently');
    assert.deepEqual(calls, [['restore', 'trashed-clicked'], ['purge', 'trashed-clicked']]);
  }
});

test('collection Preferences and Create menus take their actions, order and dividers from the one catalog', () => {
  const calls = [];
  const target = { kind: 'folder', id: 'fruit' };
  const preferences = buildCollectionPreferencesMenu(target, {
    'layout-table': id => calls.push(['table', id]),
    'view-properties': { panel: { title: 'Properties', items: [] }, onSelect() {} },
    'sort-by': { panel: { title: 'Sort by', items: [{ id: 'sort:name', label: 'Name' }] }, onSelect: (id, action) => calls.push(['sort', id, action]) },
  }, 'table');
  assert.deepEqual(preferences.items.map(item => [item.id, item.label, item.disabled === true, item.separatorBefore === true]), [
    ['layout-table', 'Table', false, false],
    ['layout-gallery', 'Gallery', true, false],
    ['layout-list', 'List', true, false],
    ['view-properties', 'Properties', false, true],
    ['sort-by', 'Sort by', false, true],
    ['reset-view', 'Reset view', true, true],
  ]);
  assert.equal(preferences.items[0].groupTitle, 'Layout');
  assert.deepEqual(preferences.items.filter(item => item.selected).map(item => item.id), ['layout-table']);
  assert.equal(preferences.items[4].panel.items[0].id, 'sort-by:sort:name');
  preferences.onSelect('layout-table'); preferences.onSelect('sort-by:sort:name'); preferences.onSelect('layout-list');
  assert.deepEqual(calls, [['table', 'fruit'], ['sort', 'fruit', 'sort:name']]);

  const create = buildCollectionCreateMenu(target, { 'add-folder': id => calls.push(['folder', id]) });
  assert.deepEqual(create.items.map(item => [item.id, item.label, item.disabled === true, item.separatorBefore === true]), [
    ['empty-note', 'Empty note', true, false],
    ['add-folder', 'New folder', false, false],
    ['from-template', 'From template', true, false],
    ['select-default-template', 'Select template', true, true],
  ]);
  assert.equal(create.items[3].groupTitle, 'Default template');
  // A Templates page creates templates only, and has no Default template group.
  assert.deepEqual(buildCollectionCreateMenu(target, { 'add-folder': () => {} }, true).items.map(item => item.label), ['Empty template', 'New folder', 'From template']);
  const withDefault = buildCollectionCreateMenu(target, { 'empty-note': id => calls.push(['blank', id]) }, false, { name: 'Meeting notes' });
  assert.equal(withDefault.items[0].id, 'empty-note');
  withDefault.onSelect('empty-note');
  assert.deepEqual(calls.at(-1), ['blank', 'fruit']);
  create.onSelect('add-folder'); create.onSelect('from-template');
  assert.deepEqual(calls.at(-1), ['folder', 'fruit']);
});

test('Sort by choices live beside the catalog: one key list, one parser, the saved sort drives tick and trailing text', () => {
  assert.deepEqual(sortKeys, ['name', 'created', 'updated', 'opened', 'manual']);
  assert.equal(sortKeyFromAction('sort:created'), 'created');
  assert.equal(sortKeyFromAction('sort:other'), undefined);
  assert.equal(sortKeyFromAction('rename'), undefined);
  const items = folderSortMenu({ key: 'updated', descending: true }, true);
  assert.deepEqual(items.map(item => item.id), sortKeys.map(key => 'sort:' + key));
  assert.equal(items[0].groupTitle, 'Sort by');
  assert.deepEqual(items.filter(item => item.icon === 'tick').map(item => [item.id, item.trailing]), [['sort:updated', 'Newest first']]);
  // No saved choice: Core's default (Last edited, newest first).
  assert.equal(folderSortMenu().find(item => item.icon === 'tick').id, 'sort:updated');
});

test('folder creation actions share one catalogue order across tree, favourites and cards, independent of defaults', () => {
  const calls = [];
  const actions = { 'empty-note': id => calls.push(['empty', id]), 'new-subfolder': id => calls.push(['folder', id]), 'from-template': id => calls.push(['template', id]) };
  for (const build of [buildResourceMenu, buildCollectionItemMenu]) {
    for (const favorite of [false, true]) {
      const menu = build({ kind: 'folder', id: 'target', area: 'notes', favorite }, actions);
      assert.deepEqual(menu.items.slice(0, 3).map(item => [item.label, Boolean(item.disabled)]), [['Empty note', false], ['New subfolder', false], ['From template', false]]);
      assert.equal(menu.items[3].label, 'Edit');
      assert.ok(menu.items[3].separatorBefore);
      menu.onSelect('empty-note'); menu.onSelect('new-subfolder'); menu.onSelect('from-template');
      assert.deepEqual(calls.splice(0), [['empty', 'target'], ['folder', 'target'], ['template', 'target']]);
    }
    const template = build({ kind: 'folder', id: 'templates', area: 'templates' }, actions);
    assert.deepEqual(template.items.slice(0, 3).map(item => item.label), ['Empty template', 'New subfolder', 'From template']);
    template.onSelect('empty-note');
    assert.deepEqual(calls.splice(0), [['empty', 'templates']]);
    assert.deepEqual(build({ kind: 'folder', id: 'trash', status: 'trashed' }, actions).items.map(item => item.id), ['restore', 'delete-permanently']);
  }
  for (const defaultTemplate of [undefined, { name: 'Agenda' }]) {
    const menu = buildCollectionCreateMenu({ kind: 'folder', id: 'target' }, { ...actions, 'add-folder': actions['new-subfolder'] }, false, defaultTemplate);
    assert.deepEqual(menu.items.slice(0, 3).map(item => [item.label, Boolean(item.disabled)]), [['Empty note', false], ['New folder', false], ['From template', false]]);
    assert.equal(menu.items[3].groupTitle, 'Default template');
    menu.onSelect('empty-note');
    assert.deepEqual(calls.splice(0), [['empty', 'target']]);
  }
});
