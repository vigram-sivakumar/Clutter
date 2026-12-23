/**
 * The global collection property registry: the ONE place a property of a collection item is defined. A property is a
 * piece of information an item exposes (a note's Name, Description, dates, Cover image). Which of them a collection
 * shows is the user's choice; this file owns only:
 *  - each property's id (the object key, and what is saved);
 *  - the canonical order: the DECLARATION ORDER of `COLLECTION_PROPERTIES`. There is no second ordering list, so the
 *    Properties menu, a table's columns and the Sort by choices all take their order from here;
 *  - the label, the semantic `type` and, when the property can order a collection, the Core sort key it stands for.
 *
 * It never owns which collections offer a property or which are on by default (a `CollectionDefinition`), how a
 * property is drawn (widths, cells, CSS), or anything about notes. A caller fills the values.
 */
export type CollectionPropertyType = 'text' | 'date' | 'media';

/** The Core sort keys a property can stand for (the contract adds `manual`, which is a saved order and not a property). */
export type CollectionSortKey = 'name' | 'created' | 'updated' | 'opened';

export interface CollectionPropertyDefinition {
  readonly label: string;
  readonly type: CollectionPropertyType;
  /** The Core sort key the property orders by. Absent: the property cannot be sorted by. */
  readonly sort?: CollectionSortKey;
}

/** THE registry. Reorder it here and every menu, column and Sort by list follows. */
export const COLLECTION_PROPERTIES = {
  name: { label: 'Name', type: 'text', sort: 'name' },
  // Drawn under the title inside the Name cell, so it has no column of its own.
  description: { label: 'Description', type: 'text' },
  created: { label: 'Created', type: 'date', sort: 'created' },
  updated: { label: 'Last edited', type: 'date', sort: 'updated' },
  opened: { label: 'Last opened', type: 'date', sort: 'opened' },
  cover: { label: 'Cover image', type: 'media' },
} as const satisfies Record<string, CollectionPropertyDefinition>;

export type PropertyId = keyof typeof COLLECTION_PROPERTIES;

/** Every property id in canonical order, derived from the registry and never maintained by hand. */
export const PROPERTY_IDS = Object.keys(COLLECTION_PROPERTIES) as readonly PropertyId[];

export const isPropertyId = (value: unknown): value is PropertyId =>
  typeof value === 'string' && Object.hasOwn(COLLECTION_PROPERTIES, value);

export const propertyLabel = (id: PropertyId): string => COLLECTION_PROPERTIES[id].label;

export const propertyType = (id: PropertyId): CollectionPropertyType => COLLECTION_PROPERTIES[id].type;

/** The Core sort key a property orders by, or undefined when it cannot be sorted by. */
export const propertySortKey = (id: PropertyId): CollectionSortKey | undefined =>
  (COLLECTION_PROPERTIES[id] as CollectionPropertyDefinition).sort;

/** The property a sort key belongs to (the column a header sort marks), or undefined for Manual. */
export const propertyForSortKey = (key: string): PropertyId | undefined =>
  PROPERTY_IDS.find(id => propertySortKey(id) === key);

export type CollectionLayout = 'list' | 'table' | 'card';

/** The layouts in the order the Layout menu lists them. */
export const COLLECTION_LAYOUTS: readonly CollectionLayout[] = ['list', 'table', 'card'];

/** The layout a collection draws when the user has chosen none, or has saved one the collection does not offer. */
export function resolveLayout(definition: CollectionDefinition, saved: CollectionLayout | undefined): CollectionLayout {
  return saved && definition.layouts.includes(saved) ? saved : definition.defaultLayout;
}

/**
 * What a user has chosen for one layout: `true` shows a property, `false` hides it. USER INTENT ONLY: a property
 * returned to its default has no entry, and a default is never copied here, so changing a default in the definition
 * reaches everyone who has not chosen.
 */
export type PropertyOverrides = Partial<Record<PropertyId, boolean>>;

/** The order the user gave a layout's properties: property ids, first to last. Intent only, like the overrides: a layout
 * left in its canonical order has none, and ids the collection no longer offers are ignored when it is resolved. */
export type PropertyOrders = Partial<Record<CollectionLayout, readonly PropertyId[]>>;

/** A collection's saved property choices: the overrides of each layout the user has customized, and (under `order`) the
 * order each layout shows its properties in. */
export type PropertySettings = Partial<Record<CollectionLayout, PropertyOverrides>> & { order?: PropertyOrders };

/** The settings without empty layouts or orders, or `undefined` when nothing is left, so "no choices" has one stored form. */
export function normalizePropertySettings(settings: PropertySettings | undefined): PropertySettings | undefined {
  const kept: [string, unknown][] = COLLECTION_LAYOUTS.flatMap(layout => {
    const overrides = settings?.[layout];
    return overrides && Object.keys(overrides).length ? [[layout, overrides] as [string, unknown]] : [];
  });
  const orders = COLLECTION_LAYOUTS.flatMap(layout => {
    const ids = [...new Set(settings?.order?.[layout] ?? [])];
    return ids.length ? [[layout, ids] as [string, unknown]] : [];
  });
  if (orders.length) kept.push(['order', Object.fromEntries(orders)]);
  return kept.length ? Object.fromEntries(kept) as PropertySettings : undefined;
}

/**
 * What a kind of collection is, as policy: a selection from the registry, never another copy of it (no labels, types or
 * sorting). `properties` is membership only; its order means nothing, because the default order comes from the registry
 * (the user's own order is a choice, saved per layout).
 */
export interface CollectionDefinition {
  /** The layouts this collection can be drawn in, in the order the Layout menu lists them. */
  readonly layouts: readonly CollectionLayout[];
  /** The layout it opens in until the user chooses one. */
  readonly defaultLayout: CollectionLayout;
  /** The properties this collection offers. */
  readonly properties: readonly PropertyId[];
  /** The offered properties that are shown until the user says otherwise. */
  readonly defaultVisible: readonly PropertyId[];
  /** A layout's own default where it differs from `defaultVisible`. */
  readonly defaultVisibleByLayout?: Partial<Record<CollectionLayout, readonly PropertyId[]>>;
  /** Properties a layout always shows and the user cannot hide. */
  readonly required: Partial<Record<CollectionLayout, readonly PropertyId[]>>;
  /** Properties a layout keeps in their canonical place: the user cannot move them, and the others move around them. */
  readonly pinned?: Partial<Record<CollectionLayout, readonly PropertyId[]>>;
  /** Offered properties a layout has nowhere to draw (a card has no Last opened line): left out of that layout's choices. */
  readonly omitted?: Partial<Record<CollectionLayout, readonly PropertyId[]>>;
}

/** A folder's notes. The table starts as Name, Description, Cover image and Last edited; Created and Last opened are
 * offered but off until turned on. Name anchors every layout and cannot be hidden. In a table Description is drawn under the
 * title, so it has no column or place of its own to move to (pinned); in a list it is an ordinary property, and Name moves
 * too: what is above it in the order is the row's leading slot and what is below it the trailing slot. A card draws Name,
 * Description, the two dates and the cover in fixed places, so it has no Last opened and nothing to reorder. */
export const FOLDER_COLLECTION: CollectionDefinition = {
  layouts: ['list', 'table', 'card'],
  defaultLayout: 'table',
  properties: ['name', 'description', 'created', 'updated', 'opened', 'cover'],
  defaultVisible: ['name', 'description', 'cover', 'updated'],
  defaultVisibleByLayout: { list: ['name'], card: ['name', 'cover'] },
  required: { list: ['name'], table: ['name'], card: ['name'] },
  // A card's header stacks Name, Description and the dates in the user's order; the cover banner has one place, so it only shows or hides.
  pinned: { table: ['description'], card: ['cover'] },
};

export interface ResolvedProperties {
  /** Everything the collection offers, in the layout's order (the user's, else canonical). Properties lists these. */
  readonly available: readonly PropertyId[];
  /** What the layout shows now, in the layout's order, required ones included. */
  readonly visible: readonly PropertyId[];
  /** The visible properties the layout requires: shown, and not toggleable. */
  readonly locked: readonly PropertyId[];
  /** The available properties the user cannot move in this layout. */
  readonly pinned: readonly PropertyId[];
  /** The available properties that can be sorted by, in canonical order. Sort by lists these. */
  readonly sortable: readonly PropertyId[];
}

/** What `layout` shows when the user has chosen nothing. */
export const defaultVisibleFor = (definition: CollectionDefinition, layout: CollectionLayout): readonly PropertyId[] =>
  definition.defaultVisibleByLayout?.[layout] ?? definition.defaultVisible;

/**
 * The one place a layout's properties are resolved, a pure function of the registry, the definition and the user's
 * choices. Rules: membership comes from the definition; the order is the registry's until the user gave one (a saved id
 * the collection does not offer is ignored, and an offered one the user never placed follows in registry order); a pinned
 * property keeps its registry place; default visibility comes from the definition and the user's overrides modify it; a
 * required property is always visible, whatever was saved.
 */
export function resolveProperties(
  definition: CollectionDefinition, layout: CollectionLayout, overrides?: PropertyOverrides, order?: readonly PropertyId[]
): ResolvedProperties {
  const offered = PROPERTY_IDS.filter(id => definition.properties.includes(id) && !definition.omitted?.[layout]?.includes(id));
  const pinned = offered.filter(id => definition.pinned?.[layout]?.includes(id));
  const locked = offered.filter(id => definition.required[layout]?.includes(id));
  const movable = offered.filter(id => !pinned.includes(id));
  const placed = [...new Set(order ?? [])].filter(id => movable.includes(id));
  const sequence = [...placed, ...movable.filter(id => !placed.includes(id))];
  let next = 0;
  const available = offered.map(id => (pinned.includes(id) ? id : sequence[next++]!));
  const defaults = defaultVisibleFor(definition, layout);
  return {
    available,
    pinned,
    locked,
    visible: available.filter(id => locked.includes(id) || (overrides?.[id] ?? defaults.includes(id))),
    sortable: offered.filter(id => propertySortKey(id) !== undefined),
  };
}

/**
 * The overrides after the user turns one property on or off. A locked or unoffered property changes nothing, and a
 * choice equal to the layout's default is removed rather than stored. No overrides left is `undefined`.
 */
export function setPropertyVisible(
  definition: CollectionDefinition, layout: CollectionLayout, overrides: PropertyOverrides | undefined,
  id: PropertyId, visible: boolean
): PropertyOverrides | undefined {
  const { available, locked } = resolveProperties(definition, layout, overrides);
  if (!available.includes(id) || locked.includes(id)) return overrides;
  const { [id]: _previous, ...rest } = overrides ?? {};
  const next: PropertyOverrides = visible === defaultVisibleFor(definition, layout).includes(id) ? rest : { ...rest, [id]: visible };
  return Object.keys(next).length ? next : undefined;
}

/**
 * The saved order after the user arranges a layout's properties as `ids`. Pinned properties keep their place and
 * unknown ids are dropped, so any input resolves to a valid order; an arrangement equal to the canonical one is removed
 * rather than stored. No order left is `undefined`.
 */
export function setPropertyOrder(
  definition: CollectionDefinition, layout: CollectionLayout, ids: readonly PropertyId[]
): readonly PropertyId[] | undefined {
  const { available } = resolveProperties(definition, layout, undefined, ids);
  const canonical = resolveProperties(definition, layout).available;
  return available.every((id, index) => id === canonical[index]) ? undefined : available;
}
