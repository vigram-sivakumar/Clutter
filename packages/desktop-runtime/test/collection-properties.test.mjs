import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLECTION_PROPERTIES, FOLDER_COLLECTION, PROPERTY_IDS, isPropertyId, propertyForSortKey, propertyLabel, propertySortKey,
  resolveProperties, setPropertyVisible, defaultVisibleFor, setPropertyOrder, normalizePropertySettings,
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

test('a folder table starts as Name, Description, Cover image and Last edited, with Name locked', () => {
  const view = resolveProperties(FOLDER_COLLECTION, 'table');
  assert.deepEqual(view.available, ['name', 'description', 'created', 'updated', 'opened', 'cover']);
  assert.deepEqual(view.visible, ['name', 'description', 'updated', 'cover'], 'canonical order, not the order the default lists them');
  assert.deepEqual(view.locked, ['name']);
  assert.deepEqual(view.sortable, ['name', 'created', 'updated', 'opened']);
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, 'list').visible, ['name']);
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, 'card').visible, ['name', 'cover']);
  assert.deepEqual([...defaultVisibleFor(FOLDER_COLLECTION, 'table')], ['name', 'description', 'cover', 'updated']);
});

test('user choices modify the default, a required property cannot be hidden and a default is never stored', () => {
  const shown = setPropertyVisible(FOLDER_COLLECTION, 'table', undefined, 'opened', true);
  assert.deepEqual(shown, { opened: true });
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, 'table', shown).visible, ['name', 'description', 'updated', 'opened', 'cover']);
  const hidden = setPropertyVisible(FOLDER_COLLECTION, 'table', shown, 'cover', false);
  assert.deepEqual(hidden, { opened: true, cover: false });
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, 'table', hidden).visible, ['name', 'description', 'updated', 'opened']);
  // Back to the default removes the entry; nothing left is no overrides at all.
  assert.deepEqual(setPropertyVisible(FOLDER_COLLECTION, 'table', hidden, 'cover', true), { opened: true });
  assert.equal(setPropertyVisible(FOLDER_COLLECTION, 'table', shown, 'opened', false), undefined);
  // Name is locked: hiding it changes nothing, and a stored `false` for it is ignored.
  assert.equal(setPropertyVisible(FOLDER_COLLECTION, 'table', undefined, 'name', false), undefined);
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, 'table', { name: false }).visible.slice(0, 1), ['name']);
  // A property the collection does not offer is ignored.
  assert.equal(setPropertyVisible({ ...FOLDER_COLLECTION, properties: ['name'] }, 'table', undefined, 'created', true), undefined);
  assert.deepEqual(resolveProperties({ ...FOLDER_COLLECTION, properties: ['name', 'created'] }, 'table', { updated: true }).visible, ['name']);
  // Overrides are per layout: the table's choice does not reach the list.
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, 'list', undefined).visible, ['name']);
});

test('Sort by and the table columns take their order and labels from the registry', () => {
  const choices = folderSortMenu({ key: 'updated', descending: true });
  assert.deepEqual(choices.map(choice => choice.label), ['Name', 'Created', 'Last edited', 'Last opened', 'Manual']);
  assert.deepEqual(choices.map(choice => sortKeyFromAction(choice.id)), ['name', 'created', 'updated', 'opened', 'manual']);
  assert.deepEqual(noteTableColumns().map(column => column.label), ['Name', 'Created', 'Last edited', 'Last opened', 'Cover image'],
    'no visible set given: every property that has a column, in registry order');
  const resolved = resolveProperties(FOLDER_COLLECTION, 'table').visible;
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

test('a saved order moves the movable properties, a table keeps Description in place, and a stale or partial order still resolves', () => {
  const order = ['cover', 'updated', 'name'];
  // Table: Description is pinned (slot 1); the rest fill the other slots in the saved order, then any the user never placed.
  const table = resolveProperties(FOLDER_COLLECTION, 'table', undefined, order);
  assert.deepEqual(table.available, ['cover', 'description', 'updated', 'name', 'created', 'opened']);
  assert.deepEqual(table.pinned, ['description']);
  assert.deepEqual(table.visible, ['cover', 'description', 'updated', 'name'], 'what is shown follows the order');
  // List: nothing is pinned. Name moves like the rest (what is above it is the row's leading slot) and Description is ordinary.
  const list = resolveProperties(FOLDER_COLLECTION, 'list', undefined, order);
  assert.deepEqual(list.available, ['cover', 'updated', 'name', 'description', 'created', 'opened']);
  assert.deepEqual(list.pinned, []);
  // Unknown ids, duplicates and pinned ids in a saved order are ignored; nothing offered is lost or repeated.
  const messy = resolveProperties(FOLDER_COLLECTION, 'table', undefined, ['opened', 'size', 'opened', 'description', 'created']);
  assert.deepEqual(messy.available, ['opened', 'description', 'created', 'name', 'updated', 'cover']);
  assert.equal(new Set(messy.available).size, 6);
  // No order is the canonical one, and Sort by does not follow the user's order.
  assert.deepEqual(resolveProperties(FOLDER_COLLECTION, 'table').available, PROPERTY_IDS);
  assert.deepEqual(table.sortable, ['name', 'created', 'updated', 'opened']);
});

test('setPropertyOrder stores intent only: the canonical order is no choice, pinned ones cannot move', () => {
  assert.deepEqual(setPropertyOrder(FOLDER_COLLECTION, 'table', PROPERTY_IDS), undefined, 'the default order is not stored');
  assert.deepEqual(setPropertyOrder(FOLDER_COLLECTION, 'table', ['cover', 'name']), ['cover', 'description', 'name', 'created', 'updated', 'opened']);
  // Dragging Description (pinned) or Name in a list changes nothing.
  assert.equal(setPropertyOrder(FOLDER_COLLECTION, 'table', ['name', 'created', 'description']), undefined, 'Description cannot move');
  assert.deepEqual(setPropertyOrder(FOLDER_COLLECTION, 'list', ['description', 'name', 'created', 'updated', 'opened', 'cover']), ['description', 'name', 'created', 'updated', 'opened', 'cover'], 'in a list Name and Description move like the rest');
  assert.equal(setPropertyOrder(FOLDER_COLLECTION, 'list', PROPERTY_IDS), undefined);
});

test('normalizing property settings keeps orders, drops empty ones and repeated ids', () => {
  assert.equal(normalizePropertySettings({ order: { table: [] } }), undefined);
  assert.deepEqual(normalizePropertySettings({ table: {}, order: { table: ['cover', 'cover', 'name'] } }), { order: { table: ['cover', 'name'] } });
  assert.deepEqual(normalizePropertySettings({ list: { created: true }, order: { table: ['cover'] } }), { list: { created: true }, order: { table: ['cover'] } });
});

test('the table columns follow the order of the visible properties', () => {
  const visible = resolveProperties(FOLDER_COLLECTION, 'table', { created: true }, ['updated', 'name', 'created']).visible;
  assert.deepEqual(noteTableColumns(undefined, undefined, visible).map(column => column.id), ['updated', 'name', 'created', 'cover']);
});

test('a folder offers a card layout that stacks Name, Description and the dates in the user order, keeps the cover in one place, and offers every property', () => {
  assert.deepEqual(FOLDER_COLLECTION.layouts, ['list', 'table', 'card']);
  assert.equal(FOLDER_COLLECTION.defaultLayout, 'table', 'the card is offered, not the default');
  const card = resolveProperties(FOLDER_COLLECTION, 'card');
  assert.deepEqual(card.available, ['name', 'description', 'created', 'updated', 'opened', 'cover'], 'every property is offered on a card');
  assert.deepEqual(card.visible, ['name', 'cover'], 'the card default: Name and Cover image (Last edited is off until chosen)');
  assert.deepEqual(card.locked, ['name']);
  assert.deepEqual(card.pinned, ['cover'], 'only the cover banner has a single place; the header parts can be placed');
  // The header parts follow the saved order, unplaced ones after them in the registry order; the cover keeps its place.
  const placed = resolveProperties(FOLDER_COLLECTION, 'card', { opened: true, created: true, updated: true }, ['updated', 'name', 'created']);
  assert.deepEqual(placed.visible, ['updated', 'name', 'created', 'opened', 'cover']);
  assert.deepEqual(setPropertyOrder(FOLDER_COLLECTION, 'card', ['updated', 'name', 'cover']), ['updated', 'name', 'description', 'created', 'opened', 'cover']);
  // All three layouts offer the same properties.
  const offered = layout => resolveProperties(FOLDER_COLLECTION, layout).available.slice().sort().join();
  assert.equal(offered('table'), offered('card'));
  assert.equal(offered('list'), offered('card'));
});
