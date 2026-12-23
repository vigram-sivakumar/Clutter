import { Fault } from './contracts.ts';
import type { CollectionSort, ResourceRef } from './contracts.ts';

/** A level with no saved choice is ordered by Last edited, newest first. Dragging an item saves Manual. */
export const defaultCollectionSort: CollectionSort = { key: 'updated', descending: true };
export const resourceOrderId = (resource: ResourceRef): string => `${resource.resourceType}:${resource.resourceId}`;
export function pickCollectionSort(previous: CollectionSort = defaultCollectionSort, key: CollectionSort['key']): CollectionSort {
  return { key, descending: key === 'manual' ? false
    : previous.key === key ? !previous.descending : key !== 'name' };
}

/** One order policy for every container/peer. Null dates stay last in either
 * direction; ties always use name then typed stable ID. Manual never overwrites
 * its saved sequence when another sort is selected. */
export function sortResources<T extends ResourceRef & {
  title: string; createdAt?: string | null; lastEditedAt?: string | null; lastOpenedAt?: string | null;
}>(items: readonly T[], sort: CollectionSort = defaultCollectionSort, manualOrder: readonly ResourceRef[] = []): T[] {
  const ranks = new Map(manualOrder.map((item, index) => [resourceOrderId(item), index]));
  const byName = (a: T, b: T) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
    || resourceOrderId(a).localeCompare(resourceOrderId(b));
  return [...items].sort((a, b) => {
    if (sort.key === 'manual')
      return (ranks.get(resourceOrderId(a)) ?? Infinity) - (ranks.get(resourceOrderId(b)) ?? Infinity) || byName(a, b);
    if (sort.key === 'name') return (sort.descending ? -1 : 1) * a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
      || resourceOrderId(a).localeCompare(resourceOrderId(b));
    const field = sort.key === 'created' ? 'createdAt' : sort.key === 'updated' ? 'lastEditedAt' : 'lastOpenedAt';
    const left = a[field], right = b[field];
    if (!left || !right) return left ? -1 : right ? 1 : byName(a, b);
    return (sort.descending ? -1 : 1) * left.localeCompare(right) || byName(a, b);
  });
}

/** Insert against the currently drawn sibling sequence, preserving all other positions. */
export function placeResource<T extends ResourceRef & { title: string; createdAt?: string | null; lastEditedAt?: string | null; lastOpenedAt?: string | null }>(
  siblings: readonly T[], resource: ResourceRef, anchor: ResourceRef, edge: 'before' | 'after',
  sort: CollectionSort = defaultCollectionSort, manualOrder: readonly ResourceRef[] = []
): ResourceRef[] {
  const ordered = sortResources(siblings, sort, manualOrder)
    .filter(item => resourceOrderId(item) !== resourceOrderId(resource));
  const index = ordered.findIndex(item => resourceOrderId(item) === resourceOrderId(anchor));
  if (index < 0 || resourceOrderId(resource) === resourceOrderId(anchor)) throw new Fault('INVALID_ORDER');
  const result: ResourceRef[] = ordered.map(({ resourceType, resourceId }) => ({ resourceType, resourceId }));
  result.splice(index + (edge === 'after' ? 1 : 0), 0, resource);
  return result;
}
