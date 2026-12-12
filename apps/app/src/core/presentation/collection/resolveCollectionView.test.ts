import { describe, expect, it } from 'vitest';
import { featureFlags } from '@core/featureFlags';

import { PROPERTY_IDS, type PropertyId } from '@core/properties/collectionProperties';

import {
  ARCHIVE_COLLECTION,
  ASSETS_COLLECTION,
  FOLDER_COLLECTION,
  TASKS_COLLECTION,
  TASKS_COMPLETED_COLLECTION,
  TASK_INBOX_COLLECTION,
  type CollectionDefinition,
} from './collectionDefinitions';
import {
  migrateLegacyProperties,
  hasCustomCollectionView,
  requiredProperties,
  resolveCollectionView,
  setPropertyVisibility,
  toCollectionViewConfig,
} from './resolveCollectionView';

/** A definition whose membership array is deliberately in a different order from the registry's. */
const SCRAMBLED: CollectionDefinition = {
  ...FOLDER_COLLECTION,
  properties: ['updated', 'cover', 'name', 'created', 'description'],
  defaultVisible: ['updated', 'name', 'description'],
};

describe('resolveCollectionView — order and membership', () => {
  it('makes Tasks and Inbox list-only without mutating saved layout or visibility intent', () => {
    for (const definition of [TASKS_COLLECTION, TASK_INBOX_COLLECTION]) {
      const config = { layout: 'table' as const, listPropertyOverrides: { dueDate: false } };
      const resolved = resolveCollectionView(definition, config);
      expect(resolved.layout).toBe('list');
      expect(resolved.layouts).toEqual(['list']);
      expect(resolved.configurableProperties).toBe(false);
      expect(resolved.visible).not.toContain('dueDate');
      expect(config.layout).toBe('table');
      expect(config.listPropertyOverrides.dueDate).toBe(false);
    }
    expect(resolveCollectionView(FOLDER_COLLECTION, { layout: 'table' }).layout).toBe('table');
    expect(resolveCollectionView(FOLDER_COLLECTION).configurableProperties).not.toBe(false);
  });
  it.each(['list', 'table'] as const)('%s preserves the due-date action and saved visibility through grouping', (layout) => {
    const config = { layout, groupBy: 'dueDate' as const, propertyOverrides: { dueDate: true }, listPropertyOverrides: { dueDate: true } };
    const grouped = resolveCollectionView(TASKS_COLLECTION, config);
    expect(grouped.visible).toContain('dueDate');
    expect(grouped.disabled).toBeUndefined();
    expect(resolveCollectionView(TASKS_COLLECTION, { ...config, listPropertyOverrides: { dueDate: false } }).visible).not.toContain('dueDate');
    const flat = resolveCollectionView(TASKS_COLLECTION, { ...config, groupBy: 'none' });
    expect(flat.visible).toContain('dueDate');
    expect(flat.disabled).toBeUndefined();
    expect(config.propertyOverrides.dueDate).toBe(true);
  });

  it('offers grouping only for task collections and keeps it across layouts', () => {
    expect(resolveCollectionView(TASKS_COLLECTION).groupBy).toBe('dueDate');
    expect(resolveCollectionView(TASK_INBOX_COLLECTION).groupBy).toBe('none');
    for (const definition of [TASKS_COLLECTION, TASK_INBOX_COLLECTION]) {
      expect(resolveCollectionView(definition, { groupBy: 'none' }).groupBy).toBe('none');
      for (const layout of ['list', 'table'] as const) {
        expect(resolveCollectionView(definition, { layout, groupBy: 'dueDate' }).groupBy).toBe('dueDate');
      }
    }
    for (const definition of [FOLDER_COLLECTION, ASSETS_COLLECTION, ARCHIVE_COLLECTION]) {
      expect(resolveCollectionView(definition, { groupBy: 'dueDate' }).groupBy).toBeUndefined();
    }
  });

  it('resolves Completed grouping independently, without introducing a completion sort property', () => {
    const config = { groupBy: 'none', completedGroupBy: 'completedDate', sort: { property: 'dueDate', direction: 'up' } } as const;
    const completed = resolveCollectionView(TASKS_COMPLETED_COLLECTION, config);
    expect(completed.groupByOptions).toEqual(['none', 'dueDate', 'completedDate']);
    expect(completed.groupBy).toBe('completedDate');
    expect(completed.visible).toContain('dueDate');
    expect(completed.sortable).toEqual(resolveCollectionView(TASKS_COLLECTION).sortable);
    expect(completed.sort).toEqual(config.sort);
    expect(resolveCollectionView(TASKS_COMPLETED_COLLECTION, { groupBy: 'none' }).groupBy).toBe('dueDate');
    expect(resolveCollectionView(TASKS_COLLECTION, config).groupBy).toBe('none');
    expect(resolveCollectionView(TASKS_COLLECTION, { groupBy: 'completedDate' }).groupBy).toBe('dueDate');
    expect(resolveCollectionView(TASK_INBOX_COLLECTION, config).groupByOptions).toEqual(['none', 'dueDate']);
    expect(hasCustomCollectionView(TASKS_COLLECTION, { completedGroupBy: 'completedDate' })).toBe(false);
    expect(hasCustomCollectionView(TASKS_COMPLETED_COLLECTION, { completedGroupBy: 'completedDate' })).toBe(true);
  });

  it('canonical (registry) order wins over the definition\'s array order', () => {
    const view = resolveCollectionView(SCRAMBLED);

    expect(view.available).toEqual(['name', 'description', 'cover', 'created', 'updated']);
    expect(view.visible).toEqual(['name', 'description', 'updated']);
    expect(view.sortable).toEqual(['name', 'description', 'cover', 'created', 'updated']);
  });

  it('every resolved list is a registry-ordered subsequence', () => {
    for (const definition of [FOLDER_COLLECTION, ARCHIVE_COLLECTION, ASSETS_COLLECTION, SCRAMBLED]) {
      const view = resolveCollectionView(definition, {
        propertyOverrides: { size: true, archived: true, cover: false, created: false },
      });
      const inRegistryOrder = (ids: readonly PropertyId[]) => [...ids].sort((a, b) => PROPERTY_IDS.indexOf(a) - PROPERTY_IDS.indexOf(b));

      expect(view.available).toEqual(inRegistryOrder(view.available));
      expect(view.visible).toEqual(inRegistryOrder(view.visible));
      expect(view.locked).toEqual(inRegistryOrder(view.locked));
      expect(view.sortable).toEqual(inRegistryOrder(view.sortable));
    }
  });

  it('a property the collection does not offer never appears, even if the config mentions it', () => {
    const view = resolveCollectionView(ASSETS_COLLECTION, { propertyOverrides: { archived: true, description: true, cover: true } });

    expect(view.available).toEqual(['name', 'size', 'created']);
    expect(view.visible).toEqual(['name', 'size']);
  });

  it('Sort by is the sortable subset of the available properties — the same list, filtered', () => {
    const view = resolveCollectionView(ARCHIVE_COLLECTION);

    expect(view.available).toEqual(['name', 'type', 'description', 'archived']);
    expect(view.sortable).toEqual(view.available.filter((id) => view.sortable.includes(id)));
    expect(view.sortable).toEqual(['name', 'type', 'description', 'archived']);
  });
});

describe('resolveCollectionView — defaults and overrides', () => {
  it('with no config: the definition\'s default layout, visible set and sort', () => {
    const notes = resolveCollectionView(FOLDER_COLLECTION);
    expect(notes.layout).toBe('table');
    expect(notes.visible).toEqual(['name', 'description', 'cover', 'updated']);
    expect(notes.sort).toEqual({ property: 'name', direction: 'down' });

    const assets = resolveCollectionView(ASSETS_COLLECTION);
    expect(assets.layout).toBe('card');
    expect(assets.visible).toEqual(['name', 'size']);
  });

  it('each layout has its own default: notes List/Table/Card, assets List/Table/Card', () => {
    expect(resolveCollectionView(FOLDER_COLLECTION, { layout: 'list' }).visible).toEqual(['name']);
    expect(resolveCollectionView(FOLDER_COLLECTION, { layout: 'card' }).visible).toEqual(['name', 'cover', 'updated']);
    expect(resolveCollectionView(ASSETS_COLLECTION, { layout: 'list' }).visible).toEqual(['name']);
    expect(resolveCollectionView(ASSETS_COLLECTION, { layout: 'table' }).visible).toEqual(['name', 'size']);
    expect(resolveCollectionView(ARCHIVE_COLLECTION).visible).toEqual(['name', 'archived']);
  });

  it('`false` hides a default-visible property and `true` shows a default-hidden one', () => {
    expect(resolveCollectionView(FOLDER_COLLECTION, { propertyOverrides: { cover: false } }).visible).toEqual([
      'name',
      'description',
      'updated',
    ]);
    expect(resolveCollectionView(FOLDER_COLLECTION, { propertyOverrides: { created: true } }).visible).toEqual([
      'name',
      'description',
      'cover',
      'created',
      'updated',
    ]);
    expect(resolveCollectionView(ASSETS_COLLECTION, { layout: 'table', propertyOverrides: { created: true } }).visible).toEqual([
      'name',
      'size',
      'created',
    ]);
  });

  it('an unsupported persisted layout falls back to the default layout', () => {
    const noCard: CollectionDefinition = { ...FOLDER_COLLECTION, layouts: ['list', 'table'] };

    expect(resolveCollectionView(noCard, { layout: 'card' }).layout).toBe('table');
    expect(resolveCollectionView(noCard, { layout: 'list' }).layout).toBe('list');
  });

  it('a persisted sort the collection offers (and can sort) is kept', () => {
    expect(resolveCollectionView(ASSETS_COLLECTION, { sort: { property: 'size', direction: 'up' } }).sort).toEqual({
      property: 'size',
      direction: 'up',
    });
    expect(resolveCollectionView(ARCHIVE_COLLECTION, { sort: { property: 'archived', direction: 'down' } }).sort).toEqual({
      property: 'archived',
      direction: 'down',
    });
  });

  it('an invalid persisted sort falls back to the definition\'s defaultSort — a property not offered…', () => {
    expect(resolveCollectionView(ASSETS_COLLECTION, { sort: { property: 'description', direction: 'up' } }).sort).toEqual(
      ASSETS_COLLECTION.defaultSort
    );
    expect(resolveCollectionView(FOLDER_COLLECTION, { sort: { property: 'size', direction: 'up' } }).sort).toEqual(
      FOLDER_COLLECTION.defaultSort
    );
  });

  it('…and the fallback is the DEFINITION\'s, not a global one', () => {
    const byCreated: CollectionDefinition = { ...FOLDER_COLLECTION, defaultSort: { property: 'created', direction: 'up' } };

    expect(resolveCollectionView(byCreated, { sort: { property: 'size', direction: 'down' } }).sort).toEqual({
      property: 'created',
      direction: 'up',
    });
  });
});

describe('resolveCollectionView — required properties', () => {
  it('Name is required, visible and locked in List, Table and Card for a note collection', () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      const view = resolveCollectionView(FOLDER_COLLECTION, { layout });

      expect(view.locked, layout).toEqual(['name']);
      expect(view.visible, layout).toContain('name');
    }
  });

  it('a persisted `false` for a required property cannot hide it', () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      const view = resolveCollectionView(FOLDER_COLLECTION, { layout, propertyOverrides: { name: false } });

      expect(view.visible, layout).toContain('name');
      expect(view.locked, layout).toEqual(['name']);
    }
  });

  it('the Asset card is the exception: Name is optional there (hideable), required in List and Table', () => {
    const card = resolveCollectionView(ASSETS_COLLECTION, { layout: 'card', propertyOverrides: { name: false } });
    expect(card.locked).toEqual([]);
    expect(card.visible).toEqual(['size']);
    expect(resolveCollectionView(ASSETS_COLLECTION, { layoutPropertyOverrides: { card: { name: false, size: false } } }).visible).toEqual([]);

    for (const layout of ['list', 'table'] as const) {
      const view = resolveCollectionView(ASSETS_COLLECTION, { layout, propertyOverrides: { name: false } });
      expect(view.locked, layout).toEqual(['name']);
      expect(view.visible, layout).toEqual(layout === 'table' ? ['name', 'size'] : ['name']);
    }
  });

  it('the same stored `name: false` hides the asset name in the Card and not in the List — required is per layout', () => {
    const overrides = { name: false };

    expect(resolveCollectionView(ASSETS_COLLECTION, { layout: 'card', propertyOverrides: overrides }).visible).not.toContain('name');
    expect(resolveCollectionView(ASSETS_COLLECTION, { layout: 'list', propertyOverrides: overrides }).visible).toContain('name');
  });

  it('a required property the collection does not offer is ignored rather than invented', () => {
    const nameless: CollectionDefinition = { ...FOLDER_COLLECTION, properties: ['description'], defaultVisible: ['description'], defaultSort: { property: 'description', direction: 'down' } };

    expect(resolveCollectionView(nameless).locked).toEqual([]);
    expect(requiredProperties(nameless, 'table')).toEqual(['name']);
  });
});

describe('setPropertyVisibility — what a toggle writes', () => {
  it('records an override only when the choice differs from the default', () => {
    expect(setPropertyVisibility(FOLDER_COLLECTION, 'table', undefined, 'cover', false)).toEqual({ cover: false });
    expect(setPropertyVisibility(FOLDER_COLLECTION, 'table', undefined, 'cover', true)).toBeUndefined();
    expect(setPropertyVisibility(ASSETS_COLLECTION, 'table', undefined, 'size', true)).toBeUndefined();
    expect(setPropertyVisibility(ASSETS_COLLECTION, 'table', undefined, 'created', true)).toEqual({ created: true });
    expect(setPropertyVisibility(ASSETS_COLLECTION, 'list', undefined, 'size', true)).toEqual({ size: true });
  });

  it('returning a property to its default REMOVES its override (no opinion), keeping the others', () => {
    const next = setPropertyVisibility(FOLDER_COLLECTION, 'table', { cover: false, created: false }, 'cover', true);

    expect(next).toEqual({ created: false });
  });

  it('never creates an override for a required property — a locked toggle changes nothing', () => {
    expect(setPropertyVisibility(FOLDER_COLLECTION, 'table', undefined, 'name', false)).toBeUndefined();
    expect(setPropertyVisibility(FOLDER_COLLECTION, 'card', { cover: false }, 'name', false)).toEqual({ cover: false });
  });

  it('the Asset card can hide Name (it starts shown); the Asset table cannot hide it', () => {
    expect(setPropertyVisibility(ASSETS_COLLECTION, 'card', undefined, 'name', true)).toBeUndefined();
    expect(setPropertyVisibility(ASSETS_COLLECTION, 'card', undefined, 'name', false)).toEqual({ name: false });
    expect(setPropertyVisibility(ASSETS_COLLECTION, 'card', undefined, 'size', false)).toEqual({ size: false });
    expect(setPropertyVisibility(ASSETS_COLLECTION, 'table', undefined, 'name', false)).toBeUndefined();
  });

  it('ignores a property the collection does not offer', () => {
    expect(setPropertyVisibility(ASSETS_COLLECTION, 'card', undefined, 'description', true)).toBeUndefined();
  });
});

describe('legacy snapshot → overrides', () => {
  const SNAPSHOT_ALL_TRUE = { description: true, created: true, updated: true, archived: true, cover: true, preview: true, title: true, size: true } as const;

  // Created is offered by the note collections but off by default; a snapshot that had it on is a real choice.
  const NOTE_DEFAULTS = { ...SNAPSHOT_ALL_TRUE, created: false } as const;

  it('a snapshot that is only defaults produces no override at all', () => {
    expect(migrateLegacyProperties(FOLDER_COLLECTION, NOTE_DEFAULTS)).toBeUndefined();
    expect(migrateLegacyProperties(FOLDER_COLLECTION, SNAPSHOT_ALL_TRUE)).toEqual({ created: true });
    // The Archive does not offer Created or Last edited, so an old snapshot's choices about them are ignored.
    // It offers Description off by default, so a snapshot that had it on is a real choice and is kept.
    expect(migrateLegacyProperties(ARCHIVE_COLLECTION, SNAPSHOT_ALL_TRUE)).toEqual({ description: true });
  });

  it('keeps what the user hid: only differences from the collection\'s default become overrides', () => {
    expect(migrateLegacyProperties(FOLDER_COLLECTION, { ...NOTE_DEFAULTS, cover: false, updated: false })).toEqual({
      cover: false,
      updated: false,
    });
  });

  it('ignores properties the collection does not offer (the snapshot always held all eight)', () => {
    expect(migrateLegacyProperties(FOLDER_COLLECTION, { ...NOTE_DEFAULTS, size: false, archived: false })).toBeUndefined();
  });

  it('drops `preview`', () => {
    expect(migrateLegacyProperties(FOLDER_COLLECTION, { ...NOTE_DEFAULTS, preview: false })).toBeUndefined();
  });

  it('assets: size / created / updated are default-OFF, so a snapshot of "on" is a choice and "off" is not', () => {
    expect(
      migrateLegacyProperties(ASSETS_COLLECTION, { ...SNAPSHOT_ALL_TRUE, size: true, created: false, updated: true })
    ).toEqual({ size: true, updated: true });
  });

  it('title becomes the name override', () => {
    expect(migrateLegacyProperties(ASSETS_COLLECTION, { ...SNAPSHOT_ALL_TRUE, size: false, created: false, updated: false, title: false })).toEqual({
      name: false,
    });
    expect(migrateLegacyProperties(ASSETS_COLLECTION, { ...SNAPSHOT_ALL_TRUE, size: false, created: false, updated: false, title: true })).toBeUndefined();
  });

  it('a legacy name override still cannot hide a required Name once resolved', () => {
    const config = toCollectionViewConfig(FOLDER_COLLECTION, { legacyProperties: { ...SNAPSHOT_ALL_TRUE, title: false } });

    // `title` is not a property a note collection offers a toggle for, but even a stored name:false is clamped.
    expect(resolveCollectionView(FOLDER_COLLECTION, { ...config, propertyOverrides: { name: false } }).visible).toContain('name');
  });

  it('keys absent from an older entry are simply not overrides', () => {
    expect(migrateLegacyProperties(FOLDER_COLLECTION, { description: true, created: true, updated: false })).toEqual({ created: true, updated: false });
    expect(migrateLegacyProperties(FOLDER_COLLECTION, undefined)).toBeUndefined();
  });
});

describe('toCollectionViewConfig — a stored entry as plain intent', () => {
  it('passes new-shape intent through and converts a legacy snapshot', () => {
    expect(toCollectionViewConfig(FOLDER_COLLECTION, undefined)).toEqual({});
    expect(toCollectionViewConfig(FOLDER_COLLECTION, { layout: 'list', propertyOverrides: { cover: false } })).toEqual({
      layout: 'list',
      propertyOverrides: { cover: false },
    });
    expect(
      toCollectionViewConfig(FOLDER_COLLECTION, {
        layout: 'card',
        sort: { property: 'created', direction: 'up' },
        legacyProperties: { description: true, created: false, updated: false },
      })
    ).toEqual({ layout: 'card', sort: { property: 'created', direction: 'up' }, propertyOverrides: { updated: false } });
  });

  it('new-shape overrides win over a legacy snapshot an entry somehow still carries', () => {
    expect(
      toCollectionViewConfig(FOLDER_COLLECTION, {
        propertyOverrides: { cover: false },
        legacyProperties: { description: true, created: false, updated: true },
      })
    ).toEqual({ propertyOverrides: { cover: false } });
  });

  it('a stored entry with no property intent leaves the defaults alone', () => {
    expect(toCollectionViewConfig(FOLDER_COLLECTION, { layout: 'table' })).toEqual({ layout: 'table' });
  });
});

describe('hasCustomCollectionView', () => {
  it('ignores default layout/visibility, unsupported settings and saved manual positions alone', () => {
    expect(hasCustomCollectionView(FOLDER_COLLECTION, {
      layout: 'table', propertyOverrides: { name: false, updated: true },
      sidebarOrder: ['n:second', 'n:first'],
      sort: { property: 'created', direction: 'up' },
    }, null)).toBe(false);
    expect(hasCustomCollectionView(TASKS_COLLECTION, {
      layout: 'table', groupBy: 'dueDate', sort: { property: 'size', direction: 'up' },
    })).toBe(false);
  });

  it('distinguishes default ordering from an explicit choice equal to the default', () => {
    const sort = { property: 'name', direction: 'down' } as const;
    expect(resolveCollectionView(ASSETS_COLLECTION).sort).toEqual(sort);
    expect(resolveCollectionView(ASSETS_COLLECTION).explicitSort).toBeUndefined();
    expect(resolveCollectionView(ASSETS_COLLECTION, { sort }).explicitSort).toEqual(sort);
    expect(hasCustomCollectionView(ASSETS_COLLECTION, { sort })).toBe(true);
    expect(hasCustomCollectionView(FOLDER_COLLECTION, {}, { key: 'name', direction: 'down' })).toBe(true);
    expect(hasCustomCollectionView(FOLDER_COLLECTION, { sidebarOrder: ['n:a'] }, null)).toBe(false);
    expect(resolveCollectionView(ASSETS_COLLECTION, { sort: { property: 'description', direction: 'up' } }).explicitSort).toBeUndefined();
  });

  it('detects a changed layout or collection sort', () => {
    expect(hasCustomCollectionView(FOLDER_COLLECTION, { layout: 'card' })).toBe(true);
    expect(hasCustomCollectionView(ASSETS_COLLECTION, { sort: { property: 'size', direction: 'up' } })).toBe(true);
  });

  it('detects saved choices in inactive layouts', () => {
    expect(hasCustomCollectionView(FOLDER_COLLECTION, { listPropertyOverrides: { created: true } })).toBe(true);
    expect(hasCustomCollectionView(FOLDER_COLLECTION, { layoutPropertyOverrides: { card: { cover: false } } })).toBe(true);
  });

  it('uses the shared folder sort, including Manual, instead of an obsolete independent sort', () => {
    expect(hasCustomCollectionView(FOLDER_COLLECTION, {}, { key: 'manual', direction: 'down' })).toBe(true);
    expect(hasCustomCollectionView(FOLDER_COLLECTION, {}, { key: 'name', direction: 'up' })).toBe(true);
  });

  it('detects changed grouping and saved visibility', () => {
    expect(hasCustomCollectionView(TASKS_COLLECTION, { groupBy: 'none' })).toBe(true);
    expect(hasCustomCollectionView(TASKS_COLLECTION, { listPropertyOverrides: { dueDate: false } })).toBe(true);
    expect(hasCustomCollectionView(TASK_INBOX_COLLECTION, { groupBy: 'none' })).toBe(false);
  });
});

describe('asset edited-date feature flag', () => {
  it('hides the property and sorting without losing stored choices and restores them when enabled', () => {
    const previous = featureFlags.assetEditedDate;
    const sort = { property: 'updated', direction: 'up' } as const;
    const overrides = { updated: true };
    try {
      for (const layout of ['card', 'list', 'table'] as const) {
        const config = { layout, sort, propertyOverrides: overrides, listPropertyOverrides: overrides };
        featureFlags.assetEditedDate = false;
        const hidden = resolveCollectionView(ASSETS_COLLECTION, config);
        expect(hidden.available).not.toContain('updated');
        expect(hidden.visible).not.toContain('updated');
        expect(hidden.sortable).not.toContain('updated');
        expect(hidden.sort).toEqual(ASSETS_COLLECTION.defaultSort);
        expect(setPropertyVisibility(ASSETS_COLLECTION, layout, overrides, 'updated', false)).toBe(overrides);
        expect(resolveCollectionView(FOLDER_COLLECTION).available).toContain('updated');
        featureFlags.assetEditedDate = true;
        const restored = resolveCollectionView(ASSETS_COLLECTION, config);
        expect(restored.available).toContain('updated');
        expect(restored.visible).toContain('updated');
        expect(restored.sortable).toContain('updated');
        expect(restored.sort).toEqual(sort);
      }
    } finally {
      featureFlags.assetEditedDate = previous;
    }
  });
});
