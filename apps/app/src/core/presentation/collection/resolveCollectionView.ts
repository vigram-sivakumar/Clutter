/**
 * The one place a collection's configuration is resolved — a pure function of three inputs
 * and nothing else:
 *
 *   property registry   (what properties exist, in what order, which can sort)
 * + CollectionDefinition (which of them this collection offers and shows by default, its
 *                         layouts, default sort, and which properties each layout requires)
 * + CollectionViewConfig (what this user chose)
 * ─────────────────────────────────────────────────────────────────────────────────────────
 *   → ResolvedCollectionView
 *
 * Configure → Properties, Configure → Sort and every layout read this result; none of them
 * resolves anything itself. Rules, in order:
 *  - membership comes from the definition; ORDER comes from the registry — a definition's
 *    `properties` array order never reaches the UI;
 *  - default visibility comes from the definition, and the user's overrides modify it;
 *  - a property the layout REQUIRES is always visible and locked, whatever was persisted
 *    (a stored `false` for it is ignored, and `setPropertyVisibility` never writes one);
 *  - an unsupported layout or an invalid sort (a property the collection doesn't offer, or one
 *    that can't be sorted) falls back to the definition's default.
 */
import {
  PROPERTY_IDS,
  isSortableProperty,
  type PropertyId,
} from '@core/properties/collectionProperties';
import type { CollectionSort } from '@core/properties/collectionSort';
import { type SidebarSort } from '@core/properties/sidebarSort';
import type {
  CollectionLayout,
  CollectionGroupBy,
  CollectionGroupingField,
  CollectionViewConfig,
  LegacyCollectionProperties,
  PersistedCollectionViewConfig,
  PropertyOverrides,
} from '@core/properties/collectionViewConfig';

import { DEFAULT_REQUIRED, type CollectionDefinition } from './collectionDefinitions';

export interface ResolvedCollectionView {
  /** False when the collection does not offer a Properties menu. */
  readonly configurableProperties?: boolean;
  /** Present only for collections offering date grouping. */
  readonly groupBy?: CollectionGroupBy;
  readonly groupByOptions?: readonly CollectionGroupBy[];
  readonly groupByField?: CollectionGroupingField;
  /** Temporarily unavailable properties; their saved visibility choices are preserved. */
  readonly disabled?: readonly PropertyId[];
  /** The layouts the collection offers, in menu order. */
  readonly layouts: readonly CollectionLayout[];
  readonly layout: CollectionLayout;
  /** Every property the collection offers, in canonical (registry) order. */
  readonly available: readonly PropertyId[];
  /** The properties currently shown, in canonical order — required ones included. */
  readonly visible: readonly PropertyId[];
  /** The visible properties the current layout requires: shown, and not toggleable. */
  readonly locked: readonly PropertyId[];
  /** The available properties that can be sorted by, in canonical order: Sort by's rows. */
  readonly sortable: readonly PropertyId[];
  /** Effective ordering, including the default when no preference was selected. */
  readonly sort: CollectionSort;
  /** Only a valid, explicitly saved choice; absent for default ordering. */
  readonly explicitSort?: CollectionSort;
}

/** The properties `layout` requires of a collection that offers them. */
export function requiredProperties(definition: CollectionDefinition, layout: CollectionLayout): readonly PropertyId[] {
  return (definition.required ?? DEFAULT_REQUIRED)[layout] ?? [];
}

/** The properties `layout` shows when the user has chosen nothing: the layout's own default, else the collection's. */
export function defaultVisibleFor(definition: CollectionDefinition, layout: CollectionLayout): readonly PropertyId[] {
  return definition.defaultVisibleByLayout?.[layout] ?? definition.defaultVisible;
}

/**
 * The overrides that apply to `layout` — every layout keeps its own and none inherits another's.
 * The Table's are `propertyOverrides`, the List's `listPropertyOverrides`, and any other layout's (the
 * Card, a layout added later) are its entry in `layoutPropertyOverrides`. A collection whose own default
 * layout is not the Table (the Tasks' List, the Assets' Card) also reads `propertyOverrides` for that
 * layout until it is customized, so choices saved before layouts had their own survive. No other layout
 * ever inherits the Table's.
 */
export function propertyOverridesFor(
  definition: CollectionDefinition,
  config: CollectionViewConfig,
  layout: CollectionLayout
): PropertyOverrides | undefined {
  if (layout === 'table') {
    return config.propertyOverrides;
  }

  const own = layout === 'list' ? config.listPropertyOverrides : config.layoutPropertyOverrides?.[layout];

  return own ?? (definition.defaultLayout === layout ? config.propertyOverrides : undefined);
}

/**
 * The config patch that stores `overrides` for `layout`, written onto `config` (the current intent):
 * only that layout's own field changes. For a layout kept in `layoutPropertyOverrides` the other
 * layouts' entries are carried over, since a patch replaces the whole field.
 */
export function propertyOverridesPatch(
  layout: CollectionLayout,
  overrides: PropertyOverrides | undefined,
  config: CollectionViewConfig
): Pick<CollectionViewConfig, 'propertyOverrides' | 'listPropertyOverrides' | 'layoutPropertyOverrides'> {
  if (layout === 'table') {
    return { propertyOverrides: overrides };
  }

  if (layout === 'list') {
    return { listPropertyOverrides: overrides };
  }

  const others = Object.fromEntries(Object.entries(config.layoutPropertyOverrides ?? {}).filter(([key]) => key !== layout));
  const next = { ...others, ...(overrides !== undefined && { [layout]: overrides }) };

  return { layoutPropertyOverrides: Object.keys(next).length > 0 ? next : undefined };
}

export function availableProperties(definition: CollectionDefinition): readonly PropertyId[] {
  return PROPERTY_IDS.filter((id) => definition.properties.includes(id) && !definition.hiddenProperties?.includes(id));
}

export function resolveCollectionView(
  definition: CollectionDefinition,
  config: CollectionViewConfig = {}
): ResolvedCollectionView {
  const layout =
    config.layout !== undefined && definition.layouts.includes(config.layout) ? config.layout : definition.defaultLayout;

  const available = availableProperties(definition);
  // Only the definition's offered grouping choices are valid for this dataset.
  const groupByOptions = definition.groupByOptions;
  const groupByField = definition.groupByField ?? 'groupBy';
  const storedGrouping = config[groupByField];
  const groupBy: CollectionGroupBy | undefined = groupByOptions
    ? (storedGrouping !== undefined && groupByOptions.includes(storedGrouping)
        ? storedGrouping : definition.defaultGroupBy ?? 'none')
    : undefined;
  const disabled: readonly PropertyId[] = groupBy === 'dueDate' ? ['dueDate'] : [];
  const required = requiredProperties(definition, layout);
  const locked = available.filter((id) => required.includes(id));
  const overrides = propertyOverridesFor(definition, config, layout);
  const layoutDefault = defaultVisibleFor(definition, layout);
  const visible = available.filter((id) => !disabled.includes(id) && (locked.includes(id) || (overrides?.[id] ?? layoutDefault.includes(id))));
  const sortable = available.filter(isSortableProperty);
  const explicitSort =
    config.sort !== undefined && sortable.includes(config.sort.property) ? config.sort : undefined;
  const sort = explicitSort ?? definition.defaultSort;

  return {
    layouts: definition.layouts, layout, available, visible, locked, sortable, sort,
    ...(explicitSort !== undefined && { explicitSort }),
    ...(groupBy !== undefined && { groupBy, groupByOptions, groupByField }),
    ...(definition.configurableProperties === false && { configurableProperties: false }),
    ...(disabled.length > 0 && { disabled }),
  };
}

/**
 * Reset is meaningful when an explicit sort exists or the effective view differs from its defaults, including
 * choices in other supported layouts and visibility hidden temporarily by grouping.
 * A folder uses its shared level sort, not its retired collection-specific sort.
 * Pass null for a shared folder level without an explicit sort, undefined for an independent collection.
 * The saved manual arrangement is not itself a view override.
 */
export function hasCustomCollectionView(
  definition: CollectionDefinition,
  config: CollectionViewConfig,
  levelSort?: SidebarSort | null
): boolean {
  const current = resolveCollectionView(definition, config);
  const defaults = resolveCollectionView(definition);

  if (current.layout !== defaults.layout || current.groupBy !== defaults.groupBy) {
    return true;
  }
  if (levelSort !== undefined ? levelSort !== null : current.explicitSort !== undefined) {
    return true;
  }

  return definition.layouts.some((layout) => {
    const flat = { layout, [current.groupByField ?? 'groupBy']: 'none' } as const;
    const selected = resolveCollectionView(definition, { ...config, ...flat }).visible;
    const baseline = resolveCollectionView(definition, flat).visible;
    return selected.length !== baseline.length || selected.some((id, index) => id !== baseline[index]);
  });
}

/**
 * The overrides that result from the user turning `id` on or off in `layout`. A property that
 * is not offered, or that the layout requires, can't be toggled: the overrides come back
 * unchanged, so a required property can never be persisted as hidden. Turning a property to
 * its default removes its override (no opinion), so the collection keeps following its default.
 * `undefined` when no override is left.
 */
export function setPropertyVisibility(
  definition: CollectionDefinition,
  layout: CollectionLayout,
  overrides: PropertyOverrides | undefined,
  id: PropertyId,
  visible: boolean
): PropertyOverrides | undefined {
  if (!availableProperties(definition).includes(id) || requiredProperties(definition, layout).includes(id)) {
    return overrides;
  }

  const next: Partial<Record<PropertyId, boolean>> = { ...overrides };

  if (visible === defaultVisibleFor(definition, layout).includes(id)) {
    delete next[id];
  } else {
    next[id] = visible;
  }

  return Object.keys(next).length > 0 ? next : undefined;
}

/**
 * The retired snapshot's keys, as the property each one now is. `title` was the Asset card's
 * name; `preview` is dead and has no property.
 */
const LEGACY_KEY_TO_PROPERTY: Readonly<Record<Exclude<keyof LegacyCollectionProperties, 'preview'>, PropertyId>> = {
  description: 'description',
  cover: 'cover',
  size: 'size',
  created: 'created',
  updated: 'updated',
  archived: 'archived',
  title: 'name',
};

/**
 * Converts a retired full snapshot into overrides against THIS collection's defaults. Only a
 * value that differs from the default is an override — the snapshot recorded every default
 * too, and a default is not a choice. A property the collection doesn't offer is ignored
 * (the snapshot held eight keys whatever the collection), `preview` is dropped, and `title`
 * becomes the name's override. Required-ness is not applied here: it is a property of a
 * layout, enforced at resolve time.
 */
export function migrateLegacyProperties(
  definition: CollectionDefinition,
  legacy: LegacyCollectionProperties | undefined
): PropertyOverrides | undefined {
  if (legacy === undefined) {
    return undefined;
  }

  const overrides: Partial<Record<PropertyId, boolean>> = {};

  for (const [key, property] of Object.entries(LEGACY_KEY_TO_PROPERTY) as Array<
    [keyof typeof LEGACY_KEY_TO_PROPERTY, PropertyId]
  >) {
    const stored = legacy[key];

    if (stored !== undefined && definition.properties.includes(property) && stored !== definition.defaultVisible.includes(property)) {
      overrides[property] = stored;
    }
  }

  return Object.keys(overrides).length > 0 ? overrides : undefined;
}

/**
 * A stored entry as plain intent: its new-shape overrides, or — for an entry written before
 * the migration — its legacy snapshot converted against `definition`. New wins when an entry
 * somehow has both.
 */
export function toCollectionViewConfig(
  definition: CollectionDefinition,
  persisted: PersistedCollectionViewConfig | undefined
): CollectionViewConfig {
  if (persisted === undefined) {
    return {};
  }

  const { legacyProperties, ...config } = persisted;
  const propertyOverrides = config.propertyOverrides ?? migrateLegacyProperties(definition, legacyProperties);

  return propertyOverrides === undefined ? config : { ...config, propertyOverrides };
}
