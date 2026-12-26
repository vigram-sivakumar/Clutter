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

export type CollectionLayout = 'list' | 'table' | 'gallery';

/** The layouts in the order the Layout menu lists them. */
export const COLLECTION_LAYOUTS: readonly CollectionLayout[] = ['table', 'gallery', 'list'];

/** The layout a collection draws when the user has chosen none, or has saved one the collection does not offer. */
export function resolveLayout(definition: CollectionDefinition, saved: CollectionLayout | undefined): CollectionLayout {
  return saved && definition.layouts.includes(saved) ? saved : definition.defaultLayout;
}

/**
 * What a user has chosen: `true` shows a property, `false` hides it. USER INTENT ONLY: a property returned to its default
 * has no entry, and a default is never copied here, so changing a default in the definition reaches everyone who has not
 * chosen.
 */
export type PropertyOverrides = Partial<Record<PropertyId, boolean>>;

/** A collection's saved property choices, shared by every layout: which properties are shown (`visibility`) and the order
 * they are in (`order`, property ids first to last). Intent only, like the overrides: the canonical order has none, and ids
 * the collection no longer offers are ignored when it is resolved. */
export interface PropertySettings {
  visibility?: PropertyOverrides;
  order?: readonly PropertyId[];
}

/** The established operation-request shape, before applying product policy.
 * Its old empty/duplicate handling is part of durable receipt identity.
 * Do not use it as the saved/effective collection policy. */
export function compactPropertyRequest(settings: PropertySettings | undefined): PropertySettings | undefined {
  const visibility = settings?.visibility && Object.keys(settings.visibility).length ? settings.visibility : undefined;
  const order = [...new Set(settings?.order ?? [])];
  return visibility || order.length ? { ...(visibility ? { visibility } : {}), ...(order.length ? { order } : {}) } : undefined;
}

/** One canonical representation of effective user choices: locked/default
 * visibility and the canonical order are never saved as overrides. */
export function normalizePropertySettings(settings: PropertySettings | undefined, definition = FOLDER_COLLECTION): PropertySettings | undefined {
  let visibility: PropertyOverrides | undefined;
  for (const id of PROPERTY_IDS) {
    const chosen = settings?.visibility?.[id];
    if (typeof chosen === 'boolean') visibility = setPropertyVisible(definition, visibility, id, chosen);
  }
  const order = settings?.order && setPropertyOrder(definition, settings.order);
  return visibility || order ? { ...(visibility ? { visibility } : {}), ...(order ? { order } : {}) } : undefined;
}

/** Apply explicitly supplied property choices to the accepted settings.
 * Omitted visibility IDs and order stay unchanged; an empty order returns
 * to the canonical order. Reuse the same normalizer as full replacement. */
export function applyPropertyPatch(settings: PropertySettings | undefined, patch: PropertySettings): PropertySettings | undefined {
  return normalizePropertySettings({
    visibility: { ...settings?.visibility, ...patch.visibility },
    order: patch.order ?? settings?.order,
  });
}

/**
 * Settings saved before the layouts shared them (`{ table: {...}, list: {...}, order: { table: [...] } }`) as shared
 * settings: the choices of the layout the folder was in (the default layout when none was chosen) are kept and the rest
 * dropped. Both shapes resolve to the same canonical effective settings.
 */
export function upgradePropertySettings(saved: unknown, layout?: string | null): PropertySettings | undefined {
  if (!saved || typeof saved !== 'object') return undefined;
  const value = saved as Record<string, unknown>;
  if ('visibility' in value || Array.isArray(value.order)) return normalizePropertySettings(value as PropertySettings);
  const current = (layout && (COLLECTION_LAYOUTS as readonly string[]).includes(layout) ? layout : FOLDER_COLLECTION.defaultLayout) as CollectionLayout;
  // The gallery was called `card` when these were saved.
  const chosen = current === 'gallery' ? 'card' : current;
  const orders = value.order && typeof value.order === 'object' ? value.order as Record<string, unknown> : {};
  const order = Array.isArray(orders[chosen]) ? (orders[chosen] as unknown[]).filter(isPropertyId) : [];
  const visibility = value[chosen] && typeof value[chosen] === 'object' ? value[chosen] as PropertyOverrides : undefined;
  return normalizePropertySettings({ ...(visibility ? { visibility } : {}), order });
}

/**
 * What a kind of collection is, as policy: a selection from the registry, never another copy of it (no labels, types or
 * sorting). `properties` is membership only; its order means nothing, because the default order comes from the registry
 * (the user's own order is a choice). Every layout offers the same properties with the same defaults; how a layout draws
 * one (a table puts Description under the title, the gallery draws the cover as its banner) is the layout's own business.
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
  /** Properties that are always shown and the user cannot hide. */
  readonly required: readonly PropertyId[];
}

/** A folder's notes. Every layout starts with Name, Description, Cover image and Last edited; Created and Last opened are
 * offered but off until turned on. Name anchors every layout and cannot be hidden. */
export const FOLDER_COLLECTION: CollectionDefinition = {
  layouts: ['table', 'gallery', 'list'],
  defaultLayout: 'table',
  properties: ['name', 'description', 'created', 'updated', 'opened', 'cover'],
  defaultVisible: ['name', 'description', 'cover', 'updated'],
  required: ['name'],
};

export interface ResolvedProperties {
  /** Everything the collection offers, in the user's order (else canonical). Properties lists these. */
  readonly available: readonly PropertyId[];
  /** What is shown now, in that order, required ones included. */
  readonly visible: readonly PropertyId[];
  /** The visible properties that are required: shown, and not toggleable. */
  readonly locked: readonly PropertyId[];
  /** The available properties that can be sorted by, in canonical order. Sort by lists these. */
  readonly sortable: readonly PropertyId[];
}

/**
 * The one place a collection's properties are resolved, a pure function of the registry, the definition and the user's
 * choices. Rules: membership comes from the definition; the order is the registry's until the user gave one (a saved id
 * the collection does not offer is ignored, and an offered one the user never placed follows in registry order); default
 * visibility comes from the definition and the user's overrides modify it; a required property is always visible, whatever
 * was saved.
 */
export function resolveProperties(definition: CollectionDefinition, settings?: PropertySettings): ResolvedProperties {
  const offered = PROPERTY_IDS.filter(id => definition.properties.includes(id));
  const placed = [...new Set(settings?.order ?? [])].filter(id => offered.includes(id));
  const available = [...placed, ...offered.filter(id => !placed.includes(id))];
  const locked = available.filter(id => definition.required.includes(id));
  const overrides = settings?.visibility;
  return {
    available,
    locked,
    visible: available.filter(id => locked.includes(id) || (overrides?.[id] ?? definition.defaultVisible.includes(id))),
    sortable: offered.filter(id => propertySortKey(id) !== undefined),
  };
}

/**
 * The overrides after the user turns one property on or off. A locked or unoffered property changes nothing, and a
 * choice equal to the default is removed rather than stored. No overrides left is `undefined`.
 */
export function setPropertyVisible(
  definition: CollectionDefinition, overrides: PropertyOverrides | undefined, id: PropertyId, visible: boolean
): PropertyOverrides | undefined {
  const { available, locked } = resolveProperties(definition, overrides ? { visibility: overrides } : undefined);
  if (!available.includes(id) || locked.includes(id)) return overrides;
  const { [id]: _previous, ...rest } = overrides ?? {};
  const next: PropertyOverrides = visible === definition.defaultVisible.includes(id) ? rest : { ...rest, [id]: visible };
  return Object.keys(next).length ? next : undefined;
}

/**
 * The saved order after the user arranges the properties as `ids`. Unknown ids are dropped and any offered one left out
 * follows in registry order, so any input resolves to a valid order; an arrangement equal to the canonical one is removed
 * rather than stored. No order left is `undefined`.
 */
export function setPropertyOrder(definition: CollectionDefinition, ids: readonly PropertyId[]): readonly PropertyId[] | undefined {
  const { available } = resolveProperties(definition, { order: ids });
  const canonical = resolveProperties(definition).available;
  return available.every((id, index) => id === canonical[index]) ? undefined : available;
}
