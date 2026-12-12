/** Portal ownership is separate from Escape stack and positioning.
 * A scope is an opt-in DOM owner, not a global "some menu is open" flag.
 * Bind the scope at open time so a trigger rebuilt by a document edit
 * cannot transfer an existing menu to another editor.
 */
import { nearestPortal } from './overlayLayers';

const scopes = new Map<HTMLElement, HTMLElement>();
const listeners = new Set<(owner: HTMLElement) => void>();

export function overlayFocusScopeForTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const portal = nearestPortal(target);
  if (portal) return scopes.get(portal) ?? null;
  const owner = target.closest<HTMLElement>('[data-overlay-focus-scope]');
  // A passive nested editor is a different interaction surface even
  // when it is mounted inside an opted-in selectable root.
  const editor = target.closest('.cm-editor');
  return owner && (!editor || editor === owner) ? owner : null;
}

export function targetInOwnedOverlay(target: EventTarget | null, owner: HTMLElement): boolean {
  return target instanceof Element && !!nearestPortal(target) &&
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
