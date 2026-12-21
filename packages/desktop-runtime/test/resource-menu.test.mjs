import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCreateMenu, buildResourceMenu, buildSpaceMenu } from '../../ui/src/features/resource-actions/buildResourceMenu.ts';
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
      'rename',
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
  assert.equal(editMenu.items[0].label, 'New subfolder');
  assert.equal(editMenu.items[0].icon, 'plus');
  assert.equal(editMenu.items[1].label, 'Edit');
  assert.ok(editMenu.items[1].separatorBefore);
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
