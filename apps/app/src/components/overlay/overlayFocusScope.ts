/** Portal ownership is separate from Escape stack and positioning.
 * A scope is an opt-in DOM owner, not a global "some menu is open" flag.
 * Bind the scope at open time so a trigger rebuilt by a document edit
 * cannot transfer an existing menu to another editor.
 */
const scopes = new Map<HTMLElement, HTMLElement>();
const listeners = new Set<(owner: HTMLElement) => void>();

export function overlayFocusScopeForTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const portal = target.closest<HTMLElement>('.overlay');
  if (portal) return scopes.get(portal) ?? null;
  return target.closest<HTMLElement>('[data-overlay-focus-scope]');
}

export function targetInOwnedOverlay(target: EventTarget | null, owner: HTMLElement): boolean {
  return target instanceof Element && !!target.closest('.overlay') &&
    overlayFocusScopeForTarget(target) === owner;
}

export function registerOverlayFocusScope(portal: HTMLElement, origin: HTMLElement | null,
  fallback?: HTMLElement | null): () => void {
  // Inherit through the actual anchored parent portal (nested menus).
  // A coordinate-only anchor may use an explicit return-focus target.
  const owner = overlayFocusScopeForTarget(origin) ?? overlayFocusScopeForTarget(fallback ?? null);
  if (!owner) return () => {};
  scopes.set(portal, owner);
  return () => {
    if (scopes.get(portal) !== owner) return;
    scopes.delete(portal);
    for (const listener of listeners) listener(owner);
  };
}

export function hasOwnedOverlayFocusScope(owner: HTMLElement): boolean {
  return [...scopes].some(([portal, scope]) => scope === owner && portal.isConnected);
}

export function subscribeOverlayFocusScopeClose(listener: (owner: HTMLElement) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
