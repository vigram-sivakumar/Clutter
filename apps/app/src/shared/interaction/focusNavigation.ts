import { isFocusAvailable } from './focusAvailability';

const GROUP = '[data-roving-navigation]';
const ITEM = '[data-roving-navigation-item]';
const TABBABLE = 'button, input, select, textarea, a[href], [contenteditable="true"], [tabindex]';

/** Live sequential candidates for explicit focus transfers. Ordinary Tab
 * remains native; the caller supplies any narrower ownership boundary. */
export function sequentialFocusStops(root: HTMLElement, owns: (target: HTMLElement) => boolean = () => true): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE))
    .filter(el => owns(el) && el.tabIndex >= 0 && isFocusAvailable(el))
    .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
}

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

/** Opening identity/order survives unmount of a row or one of its controls. */
export interface RovingFocusPosition {
  readonly root: HTMLElement;
  readonly id: string;
  readonly ids: readonly string[];
}

export function captureRovingFocusPosition(target: HTMLElement): RovingFocusPosition | undefined {
  const root = target.closest<HTMLElement>(GROUP);
  if (!root) return undefined;
  const row = ownedRovingRow(root, target);
  const id = row?.dataset.rovingNavigationItem;
  if (!id) return undefined;
  return { root, id, ids: rovingItems(root).map(item => item.dataset.rovingNavigationItem!) };
}

/** Shared stable-identity successor order for actual focus loss and overlay return.
 * The caller owns when focus may be transferred and any external fallback. */
export function rovingRecoveryCandidates(root: HTMLElement, id: string | undefined,
  previousIds: readonly string[]): HTMLElement[] {
  if (!isFocusAvailable(root)) return [];
  const items = rovingItems(root);
  const byId = new Map(items.map(item => [item.dataset.rovingNavigationItem!, item]));
  const ordered = id === undefined ? [] : [id, ...focusNeighbours(previousIds, id)];
  return [...new Set([
    ...ordered.map(key => byId.get(key)).filter((item): item is HTMLElement => item !== undefined),
    ...items.slice(0, 1),
    ...(root.hasAttribute('tabindex') ? [root] : []),
  ])];
}

/** Availability includes identity: a reused DOM node is not necessarily
 * still the same logical row. A parked group is its own focus target. */
export function isRovingFocusAvailable(root: HTMLElement, target: HTMLElement, id: string | undefined): boolean {
  if (!isFocusAvailable(target)) return false;
  if (target === root) return id === undefined;
  const row = ownedRovingRow(root, target);
  return !!row && row.dataset.rovingNavigationItem === id && isFocusAvailable(row);
}

/** Ordinary controls outside a remembered row group are the modal's
 * fallback after resolving the group's live identities. Never include
 * another nested control of the lost row as an outside neighbour. */
export function sequentialRecoveryNeighbours(current: HTMLElement,
  stops: readonly HTMLElement[], position?: RovingFocusPosition): HTMLElement[] {
  if (!position) return focusNeighbours(stops, current);
  const { root } = position;
  const entry = stops.includes(current) ? current : stops.find(stop => ownedRovingRow(root, stop));
  return entry ? focusNeighbours(stops, entry).filter(stop => !root.contains(stop)) : [];
}

/** BODY/documentElement can be the browser's neutral focus after loss. */
export function hasFocusHandoff(target: HTMLElement, active: EventTarget | null): boolean {
  const doc = target.ownerDocument;
  return !!active && active !== target && active !== doc.body && active !== doc.documentElement;
}

/** The same settled-DOM decision for modal surfaces and ordinary groups.
 * Losing focus to BODY alone does not justify taking it back. */
export function classifyFocusChange(
  target: HTMLElement, available: boolean, records: readonly MutationRecord[]
): 'retained' | 'handoff' | 'moved' | 'blurred' | 'unavailable' {
  const active = target.ownerDocument.activeElement;
  if (active === target && available) return 'retained';
  if (hasFocusHandoff(target, active)) return 'handoff';
  if (!available) return 'unavailable';
  return records.some(record => record.type === 'childList' &&
    Array.from(record.removedNodes).some(node => node === target || node.contains(target))) ? 'moved' : 'blurred';
}

/** Both owners observe their actual scope, never the whole document. */
export function observeFocusChanges(root: HTMLElement, reconcile: MutationCallback): MutationObserver {
  const observer = new MutationObserver(reconcile);
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'aria-disabled', 'aria-hidden', 'inert', 'tabindex', 'class', 'style', 'data-roving-navigation-item'],
  });
  return observer;
}

export type SpatialNavigationKey = LinearNavigationKey | 'ArrowLeft' | 'ArrowRight';

/** Local spatial navigation for top-aligned, row-major responsive layouts.
 * Read actual boxes at key time; do not cache columns or reorder Tab stops.
 * Full-width list rows and unequal card heights fit the same projection. */
export function spatialDestination<T>(items: readonly T[], current: T, key: SpatialNavigationKey,
  bounds: (item: T) => Pick<DOMRectReadOnly, 'top' | 'left' | 'width' | 'height'>): T | undefined {
  if (!items.includes(current)) return undefined;
  if (key === 'Home' || key === 'End') return linearDestination(items, current, key, false);
  const boxes = items.map(item => ({ item, rect: bounds(item) }));
  // Unlaid-out surfaces have no spatial evidence. Use bounded DOM order
  // vertically, rather than inventing a number of columns.
  if (boxes.some(({ rect }) => rect.width <= 0 || rect.height <= 0)) {
    return key === 'ArrowUp' || key === 'ArrowDown' ? linearDestination(items, current, key, false) : current;
  }
  const rows: typeof boxes[] = [];
  for (const box of boxes) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0]!.rect.top - box.rect.top) <= 1) row.push(box);
    else rows.push([box]);
  }
  const rowIndex = rows.findIndex(row => row.some(box => box.item === current));
  const row = rows[rowIndex];
  const source = row?.find(box => box.item === current);
  if (!row || !source) return undefined;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const ordered = [...row].sort((a, b) => a.rect.left - b.rect.left);
    return linearDestination(ordered, source, key === 'ArrowLeft' ? 'ArrowUp' : 'ArrowDown', false)?.item;
  }
  const destination = rows[rowIndex + (key === 'ArrowUp' ? -1 : 1)];
  if (!destination) return current;
  const center = source.rect.left + source.rect.width / 2;
  const distance = (box: typeof source) => Math.abs(box.rect.left + box.rect.width / 2 - center);
  return destination.reduce((nearest, box) => distance(box) < distance(nearest) ? box : nearest).item;
}
