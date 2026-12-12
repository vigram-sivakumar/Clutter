import { isFocusAvailable } from './focusAvailability';

const GROUP = '[data-roving-navigation]';
const ITEM = '[data-roving-navigation-item]';

export function ownedRovingItem(root: HTMLElement, target: EventTarget | null): HTMLElement | null {
  return target instanceof HTMLElement && root.contains(target) &&
    target.matches(ITEM) && target.closest(GROUP) === root ? target : null;
}

/** A native control inside an owned row shares its focus identity, not its key handling. */
export function ownedRovingRow(root: HTMLElement, target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement) || !root.contains(target) || target.closest(GROUP) !== root) return null;
  return ownedRovingItem(root, target.closest<HTMLElement>(ITEM));
}

export function rovingItems(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(ITEM))
    .filter(item => ownedRovingItem(root, item) && isFocusAvailable(item));
}

export type LinearNavigationKey = 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

/** One ordered projection, with symmetric neutral entry and wrapping.
 * The caller decides which items are eligible and whether to focus a
 * real element or update an active descendant. */
export function linearDestination<T>(
  items: readonly T[], current: T | undefined, key: LinearNavigationKey, wrap = true
): T | undefined {
  if (!items.length) return undefined;
  if (key === 'Home') return items[0];
  if (key === 'End') return items[items.length - 1];
  const index = current === undefined ? -1 : items.indexOf(current);
  if (index < 0) return key === 'ArrowUp' ? items[items.length - 1] : items[0];
  const next = index + (key === 'ArrowDown' ? 1 : -1);
  return items[wrap ? (next + items.length) % items.length : Math.min(items.length - 1, Math.max(0, next))];
}

/** Remember identities, not a numerical index into a later projection. */
export function focusNeighbours<T>(items: readonly T[], current: T): T[] {
  const index = items.indexOf(current);
  if (index < 0) return [];
  return [...items.slice(index + 1), ...items.slice(0, index).reverse()];
}

/** A real-focus composite can recover to its other rows (including
 * tabindex=-1) before leaving the group for ordinary sequential controls.
 * The caller retains interaction ownership and validates candidates again
 * when recovery is actually needed. */
export function recoveryNeighbours(root: HTMLElement, current: HTMLElement,
  stops: readonly HTMLElement[]): HTMLElement[] {
  const group = current.closest<HTMLElement>(GROUP);
  if (!group || !root.contains(group) || !ownedRovingItem(group, current)) {
    return focusNeighbours(stops, current);
  }
  const entry = stops.find(stop => ownedRovingItem(group, stop));
  const outside = entry ? focusNeighbours(stops, entry).filter(stop => !ownedRovingItem(group, stop)) : [];
  return [...focusNeighbours(rovingItems(group), current), ...outside];
}
