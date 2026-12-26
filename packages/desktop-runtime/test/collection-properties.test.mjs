import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLECTION_PROPERTIES, FOLDER_COLLECTION, PROPERTY_IDS, isPropertyId, propertyForSortKey, propertyLabel, propertySortKey,
  resolveProperties, setPropertyVisible, setPropertyOrder, normalizePropertySettings, upgradePropertySettings,
} from '@clutter/core';
import { sortKeyFromAction, folderSortMenu } from '../../ui/src/features/resource-actions/sortChoices.mjs';
import { noteTableColumns } from '../../ui/src/features/collection/noteTableData.mjs';

test('the registry is the one canonical order and label list', () => {
  assert.deepEqual(PROPERTY_IDS, ['name', 'description', 'created', 'updated', 'opened', 'cover']);
  assert.deepEqual(PROPERTY_IDS.map(propertyLabel), ['Name', 'Description', 'Created', 'Last edited', 'Last opened', 'Cover image']);
  assert.equal(isPropertyId('cover'), true);
  assert.equal(isPropertyId('toString'), false, 'a prototype key is not a property');
  assert.equal(isPropertyId('size'), false);
  assert.equal(propertySortKey('updated'), 'updated');
  assert.equal(propertySortKey('cover'), undefined);
  assert.equal(propertySortKey('description'), undefined);
  assert.equal(propertyForSortKey('opened'), 'opened');
  assert.equal(propertyForSortKey('manual'), undefined, 'Manual is a sort mode, not a property');
  // Every sort key is claimed by at most one property.
  const keys = PROPERTY_IDS.map(propertySortKey).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(Object.isFrozen(COLLECTION_PROPERTIES) || typeof COLLECTION_PROPERTIES === 'object');
});

test('every layout starts as Name, Description, Cover image and Last edited, with Name locked', () => {
  const view = resolveProperties(FOLDER_COLLECTION);
  assert.deepEqual(view.available, ['name', 'description', 'created', 'updated', 'opened', 'cover']);
  assert.deepEqual(view.visible, ['name', 'description', 'updated', 'cover'], 'canonical order, not the order the default lists them');
  assert.deepEqual(view.locked, ['name']);
  assert.deepEqual(view.sortable, ['name', 'created', 'updated', 'opened']);
  assert.deepEqual([...FOLDER_COLLECTION.defaultVisible], ['name', 'description', 'cover', 'updated']);
  assert.deepEqual('pinned' in view, false, 'no property is held in place: every layout shares one list');
});

test('user choices modify the default, a required property cannot be hidden and a default is never stored', () => {
  const shown = setPropertyVisible(FOLDER_COLLECTION, undefined, 'opened', true);
  assert.deepEqual(shown, { opened: true });
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, { visibility: shown }).visible, ['name', 'description', 'updated', 'opened', 'cover']);
  const hidden = setPropertyVisible(FOLDER_COLLECTION, shown, 'cover', false);
  assert.deepEqual(hidden, { opened: true, cover: false });
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, { visibility: hidden }).visible, ['name', 'description', 'updated', 'opened']);
  // Back to the default removes the entry; nothing left is no overrides at all.
  assert.deepEqual(setPropertyVisible(FOLDER_COLLECTION, hidden, 'cover', true), { opened: true });
  assert.equal(setPropertyVisible(FOLDER_COLLECTION, shown, 'opened', false), undefined);
  // Name is locked: hiding it changes nothing, and a stored `false` for it is ignored.
  assert.equal(setPropertyVisible(FOLDER_COLLECTION, undefined, 'name', false), undefined);
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, { visibility: { name: false } }).visible.slice(0, 1), ['name']);
  // A property the collection does not offer is ignored.
  assert.equal(setPropertyVisible({ ...FOLDER_COLLECTION, properties: ['name'] }, undefined, 'created', true), undefined);
  assert.deepEqual(resolveProperties({ ...FOLDER_COLLECTION, properties: ['name', 'created'] }, { visibility: { updated: true } }).visible, ['name']);
});

test('Sort by and the table columns take their order and labels from the registry', () => {
  const choices = folderSortMenu({ key: 'updated', descending: true });
  assert.deepEqual(choices.map(choice => choice.label), ['Name', 'Created', 'Last edited', 'Last opened', 'Manual']);
  assert.deepEqual(choices.map(choice => sortKeyFromAction(choice.id)), ['name', 'created', 'updated', 'opened', 'manual']);
  assert.deepEqual(noteTableColumns().map(column => column.label), ['Name', 'Created', 'Last edited', 'Last opened', 'Cover image'],
    'no visible set given: every property that has a column, in registry order');
  const resolved = resolveProperties(FOLDER_COLLECTION).visible;
  assert.deepEqual(noteTableColumns(undefined, undefined, resolved).map(column => column.id), ['name', 'updated', 'cover'],
    'Description has no column of its own; hidden properties reserve no grid space');
  const withOpened = noteTableColumns({ key: 'opened', descending: false }, () => {}, ['name', 'opened']);
  assert.deepEqual(withOpened.map(column => [column.id, column.sort]), [['name', undefined], ['opened', 'ascending']]);
});

test('every property wears the icon of its type, and the Aa icon is in the shared registry', async () => {
  const { PROPERTY_IDS } = await import('@clutter/core');
  const { propertyIcon } = await import('../../ui/src/features/resource-actions/propertyIcons.mjs');
  const { readFileSync } = await import('node:fs');
  assert.deepEqual(PROPERTY_IDS.map(propertyIcon), ['textAa', 'description', 'clock', 'clock', 'clock', 'image']);
  const registry = readFileSync(new URL('../../ui/src/components/icon/iconRegistry.ts', import.meta.url), 'utf8');
  for (const icon of new Set(PROPERTY_IDS.map(propertyIcon))) assert.match(registry, new RegExp(`\\b${icon}: `), icon + ' is a registered icon');
});

test('a saved order moves every property, and a stale or partial order still resolves', () => {
  const settings = { order: ['cover', 'updated', 'name'] };
  const view = resolveProperties(FOLDER_COLLECTION, settings);
  assert.deepEqual(view.available, ['cover', 'updated', 'name', 'description', 'created', 'opened']);
  assert.deepEqual(view.visible, ['cover', 'updated', 'name', 'description'], 'what is shown follows the order');
  // Unknown ids and duplicates in a saved order are ignored; nothing offered is lost or repeated.
  const messy = resolveProperties(FOLDER_COLLECTION, { order: ['opened', 'size', 'opened', 'description', 'created'] });
  assert.deepEqual(messy.available, ['opened', 'description', 'created', 'name', 'updated', 'cover']);
  assert.equal(new Set(messy.available).size, 6);
  // No order is the canonical one, and Sort by does not follow the user's order.
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION).available, PROPERTY_IDS);
  assert.deepEqual(view.sortable, ['name', 'created', 'updated', 'opened']);
});

test('setPropertyOrder stores intent only: the canonical order is no choice', () => {
  assert.deepEqual(setPropertyOrder(FOLDER_COLLECTION, PROPERTY_IDS), undefined, 'the default order is not stored');
  assert.deepEqual(setPropertyOrder(FOLDER_COLLECTION, ['cover', 'name']), ['cover', 'name', 'description', 'created', 'updated', 'opened']);
  assert.deepEqual(setPropertyOrder(FOLDER_COLLECTION, ['description', 'name', 'created', 'updated', 'opened', 'cover']), ['description', 'name', 'created', 'updated', 'opened', 'cover']);
});

test('normalizing property settings drops empty choices, repeated ids and canonical defaults', () => {
  assert.equal(normalizePropertySettings({ order: [] }), undefined);
  assert.equal(normalizePropertySettings({ visibility: {}, order: [] }), undefined);
  assert.deepEqual(normalizePropertySettings({ visibility: {}, order: ['cover', 'cover', 'name'] }), { order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] });
  assert.deepEqual(normalizePropertySettings({ visibility: { created: true }, order: ['cover'] }), { visibility: { created: true }, order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] });
});

test('only effective nondefault property choices are canonical', () => {
  assert.equal(normalizePropertySettings({ visibility: { name: false, description: true, opened: false }, order: PROPERTY_IDS }), undefined);
  assert.deepEqual(normalizePropertySettings({ visibility: { name: false, description: false, cover: true, opened: true }, order: ['cover'] }),
    { visibility: { description: false, opened: true }, order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] });
});

test('choices saved per layout are read as the shared choices of the layout the folder was in', () => {
  const saved = { table: { opened: true }, list: { created: true }, order: { table: ['cover', 'name'], list: ['updated'] } };
  assert.deepEqual(upgradePropertySettings(saved, 'list'), { visibility: { created: true }, order: ['updated', 'name', 'description', 'created', 'opened', 'cover'] });
  assert.deepEqual(upgradePropertySettings(saved, null), { visibility: { opened: true }, order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] }, 'no saved layout is the default one, the table');
  assert.deepEqual(upgradePropertySettings({ card: { cover: false } }, 'list'), undefined, 'the other layouts are dropped');
  assert.deepEqual(upgradePropertySettings({ card: { cover: false }, order: { card: ['cover'] } }, 'gallery'), { visibility: { cover: false }, order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] }, 'the gallery was saved as card');
  assert.deepEqual(upgradePropertySettings({ visibility: { opened: true }, order: ['cover'] }, 'list'), { visibility: { opened: true }, order: ['cover', 'name', 'description', 'created', 'updated', 'opened'] }, 'shared settings canonicalize');
  assert.equal(upgradePropertySettings(null, 'list'), undefined);
});

test('the table columns follow the order of the visible properties', () => {
  const visible = resolveProperties(FOLDER_COLLECTION, { visibility: { created: true }, order: ['updated', 'name', 'created'] }).visible;
  assert.deepEqual(noteTableColumns(undefined, undefined, visible).map(column => column.id), ['updated', 'name', 'created', 'cover']);
});

test('a folder offers the gallery, table and list layouts, and every layout shares one property view', () => {
  assert.deepEqual(FOLDER_COLLECTION.layouts, ['table', 'gallery', 'list']);
  assert.equal(FOLDER_COLLECTION.defaultLayout, 'table', 'the gallery is offered, not the default');
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION).available, ['name', 'description', 'created', 'updated', 'opened', 'cover'], 'every property is offered, Last opened included');
});
