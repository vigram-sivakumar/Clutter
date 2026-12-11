import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { wasKeyboardOverlayInput } from './useOverlayFocus';

interface UseEscapeOptions {
  open: boolean;
  onClose: () => void;
  dismissible: boolean;
  dismissOnContextMenu?: boolean;
  hasBackdrop?: boolean;
  anchorRef?: RefObject<HTMLElement>;
  returnFocusRef?: RefObject<HTMLElement>;
  blocksBackgroundEscape: boolean;
  modal: boolean;
  portalRef: RefObject<HTMLDivElement>;
  surfaceRef: RefObject<HTMLDivElement>;
}

interface OpenOverlay {
  dismissible: () => boolean;
  blocksBackgroundEscape: () => boolean;
  modal: () => boolean;
  portal: () => HTMLDivElement | null;
  surface: () => HTMLDivElement | null;
  origin: () => HTMLElement | null;
  close: () => void;
  hasBackdrop: () => boolean;
  repairFocus: () => void;
}

/** One stack for overlay keyboard ownership. Editor-owned portal scopes
 * are a separate relationship, not another dismissal or focus trap. */
const openOverlays: OpenOverlay[] = [];
const topOverlay = () => openOverlays[openOverlays.length - 1];
function modalIndex(): number {
  for (let i = openOverlays.length - 1; i >= 0; i--) {
    if (openOverlays[i]!.modal()) return i;
  }
  return -1;
}

export function hasOpenOverlay(): boolean {
  return openOverlays.length > 0;
}

/** The web shortcut dispatcher must not run behind a modal. */
export function hasModalOverlay(): boolean {
  return modalIndex() !== -1;
}

/** A focus return must not escape the currently active modal family. */
export function mayRestoreOverlayFocus(target: HTMLElement): boolean {
  const index = modalIndex();
  return index < 0 || openOverlays.slice(index).some(entry => entry.portal()?.contains(target));
}

export function repairRemainingModalFocus(): void {
  const index = modalIndex();
  if (index < 0 || document.activeElement && document.activeElement !== document.body &&
      document.activeElement !== document.documentElement &&
      openOverlays.slice(index).some(entry => entry.portal()?.contains(document.activeElement))) return;
  // A surviving non-modal child owns its own focus, not the parent.
  if (topOverlay() === openOverlays[index]) openOverlays[index]?.repairFocus();
}

/** A backdrop-free child submenu deliberately shares its parent's backdrop.
 * Never let an older backdrop (including a delayed drag-region dismissal)
 * close a newer independent/modal layer. */
export function ownsOverlayBackdrop(portal: HTMLElement | null): boolean {
  if (!portal) return false;
  const index = openOverlays.findIndex(entry => entry.portal() === portal);
  if (index < 0) return false;
  for (let i = index + 1; i < openOverlays.length; i++) {
    const child = openOverlays[i]!;
    const origin = child.origin();
    if (child.modal() || !child.dismissible() || child.hasBackdrop() || !origin ||
        !openOverlays.slice(index, i).some(parent => parent.portal()?.contains(origin))) return false;
  }
  return true;
}

const TABBABLE = 'button, input, select, textarea, a[href], [contenteditable="true"], [tabindex]';
function isAvailable(element: HTMLElement): boolean {
  if (element.matches(':disabled, [aria-disabled="true"], input[type="hidden"]')) return false;
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    if (node.hidden || node.hasAttribute('inert') || node.getAttribute('aria-hidden') === 'true') return false;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
  }
  return true;
}

function tabStops(surface: HTMLElement): HTMLElement[] {
  const scope = surface.querySelector<HTMLElement>('[data-overlay-tab-scope]') ?? surface;
  return Array.from(scope.querySelectorAll<HTMLElement>(TABBABLE))
    .filter(el => el.tabIndex >= 0 && isAvailable(el))
    .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
}

function defaultAction(surface: HTMLElement): HTMLButtonElement | null {
  return surface.querySelector<HTMLButtonElement>('button[data-overlay-default-action]');
}

function focusWithoutScroll(target: HTMLElement): void {
  target.focus({ preventScroll: true });
}

export function useEscape(options: UseEscapeOptions) {
  const { open, portalRef, surfaceRef } = options;
  const latest = useRef(options);
  latest.current = options;
  const entryRef = useRef<OpenOverlay | null>(null);
  const lastInsideRef = useRef<HTMLElement | null>(null);

  // Register every open overlay, including non-dismissible ones. Layout
  // registration precedes child passive autofocus and retains stack order
  // when a caller changes its dismissibility or callback.
  useLayoutEffect(() => {
    if (!open) return;
    const entry: OpenOverlay = {
      dismissible: () => latest.current.dismissible,
      blocksBackgroundEscape: () => latest.current.blocksBackgroundEscape,
      modal: () => latest.current.modal,
      portal: () => portalRef.current,
      surface: () => surfaceRef.current,
      origin: () => latest.current.anchorRef?.current ?? latest.current.returnFocusRef?.current ?? null,
      close: () => latest.current.onClose(),
      hasBackdrop: () => latest.current.hasBackdrop ?? true,
      repairFocus: () => {
        const surface = surfaceRef.current;
        if (!surface) return;
        const last = lastInsideRef.current;
        focusWithoutScroll(last && surface.contains(last) && isAvailable(last) ? last : surface);
      },
    };
    entryRef.current = entry;
    openOverlays.push(entry);
    lastInsideRef.current = null;
    return () => {
      const index = openOverlays.indexOf(entry);
      if (index !== -1) openOverlays.splice(index, 1);
      entryRef.current = null;
    };
  }, [open, portalRef]);

  // Child controls retain their existing deliberate autofocus (forms,
  // Search, menu inputs). Otherwise a keyboard opening focuses the
  // declared default or first meaningful control; a pointer opening
  // parks focus on the modal surface without a button focus ring.
  useEffect(() => {
    const surface = surfaceRef.current;
    const entry = entryRef.current;
    if (!open || !latest.current.modal || !surface || topOverlay() !== entry ||
        surface.contains(document.activeElement)) return;
    const action = defaultAction(surface);
    const target = wasKeyboardOverlayInput()
      ? action ? (isAvailable(action) ? action : surface) : (tabStops(surface)[0] ?? surface)
      : surface;
    focusWithoutScroll(target);
  }, [open, surfaceRef]);

  useEffect(() => {
    const entry = entryRef.current;
    if (!open || !entry) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && surfaceRef.current?.contains(active)) lastInsideRef.current = active;
    const ownsTop = () => topOverlay() === entry;
    const ownsModal = () => openOverlays[modalIndex()] === entry;
    const contains = (target: EventTarget | null) =>
      target instanceof Node && !!surfaceRef.current?.contains(target);
    const inModalFamily = (target: EventTarget | null) => target instanceof Node &&
      openOverlays.slice(modalIndex()).some(overlay => overlay.portal()?.contains(target));

    function keepFocusInside(event: FocusEvent) {
      if (!ownsModal()) return;
      if (contains(event.target) && event.target instanceof HTMLElement) {
        lastInsideRef.current = event.target;
        return;
      }
      // Anchored child portals may own focus while the modal stays open.
      if (inModalFamily(event.target)) return;
      entry.repairFocus();
    }

    function dismissOnRightClick(event: MouseEvent) {
      if (!ownsTop() || !entry.dismissible() || latest.current.dismissOnContextMenu === false) return;
      const target = event.target;
      // A native text context menu belongs to the top overlay's own field.
      if (target instanceof Element && contains(target) &&
          target.closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      entry.close();
    }

    function captureBackgroundEscape(event: KeyboardEvent) {
      if (!ownsTop() || event.key !== 'Escape' || event.isComposing || event.keyCode === 229 ||
          !openOverlays.some(overlay => overlay.blocksBackgroundEscape())) return;
      if (event.target instanceof Element && event.target.closest('.overlay') &&
          (modalIndex() < 0 || inModalFamily(event.target))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (entry.dismissible()) latest.current.onClose();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      // An anchored picker may leave DOM focus on its modal's input.
      // If the input did not claim Tab, the modal still owns containment.
      const modalTab = event.key === 'Tab' && ownsModal() && contains(event.target);
      if (!ownsTop() && !modalTab) return;
      if (event.key === 'Escape') {
        // Preserve target-phase handling and consume at most one layer.
        if (entry.dismissible() || entry.modal()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (entry.dismissible()) entry.close();
        }
        return;
      }
      // A roving Menu owns arrows/Enter but Tab exits its menu chain.
      // Input-driven pickers retain their input contract.
      if (event.key === 'Tab' && !entry.modal() && entry.dismissible() &&
          contains(event.target) && event.target instanceof HTMLElement &&
          event.target.matches('[role="menu"][aria-activedescendant], [role="menu"][tabindex]')) {
        const chain = [entry];
        let root = entry;
        for (let i = openOverlays.indexOf(entry) - 1; i >= 0; i--) {
          const parent = openOverlays[i]!;
          const origin = root.origin();
          if (parent.modal() || !parent.dismissible() || !origin || !parent.portal()?.contains(origin) ||
              !parent.surface()?.querySelector('[role="menu"]')) break;
          chain.push(parent);
          root = parent;
        }
        const origin = root.origin();
        const modal = openOverlays[modalIndex()]?.surface();
        // Compute the destination before any portal is removed; exclude the
        // whole closing chain from sequential focus. Within Settings use
        // its declared sidebar scope, not the page controls.
        const scope = modal ?? document.body;
        const stops = tabStops(scope).filter(stop => !stop.closest('.overlay') || !!modal?.contains(stop));
        const index = origin ? stops.indexOf(origin) : -1;
        const next = index >= 0
          ? stops[index + (event.shiftKey ? -1 : 1)] ?? (modal ? stops[event.shiftKey ? stops.length - 1 : 0] : undefined)
          : stops[event.shiftKey ? stops.length - 1 : 0];
        event.preventDefault();
        event.stopImmediatePropagation();
        for (const layer of chain) layer.close();
        if (next?.isConnected) next.focus();
        else if (origin?.isConnected && mayRestoreOverlayFocus(origin)) origin.focus();
        else repairRemainingModalFocus();
        return;
      }
      if (!entry.modal() || event.defaultPrevented || event.isComposing ||
          event.keyCode === 229 || !contains(event.target)) return;
      const surface = surfaceRef.current;
      if (!surface) return;
      if (event.key === 'Tab') {
        const stops = tabStops(surface);
        const index = stops.indexOf(document.activeElement as HTMLElement);
        const next = index < 0 ? (event.shiftKey ? stops.length - 1 : 0)
          : (index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
        event.preventDefault();
        // Tab is intentional navigation: let the browser reveal the
        // newly focused row in a scrolling dialog/sidebar.
        (stops[next] ?? surface).focus();
        return;
      }
      // Only the neutral surface invokes the declared default. Native
      // buttons, form submission, multiline text and custom input handlers
      // keep their existing Enter contracts. Never infer from visual style.
      if (event.key === 'Enter' && event.target === surface &&
          !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        const action = defaultAction(surface);
        if (!action) return;
        event.preventDefault();
        if (!event.repeat && isAvailable(action)) action.click();
      }
    }

    function preventRepeatedConfirmation(event: KeyboardEvent) {
      if (!ownsTop() || !entry.modal() || event.key !== 'Enter' || !event.repeat ||
          event.isComposing || !contains(event.target)) return;
      const surface = surfaceRef.current;
      if (surface && defaultAction(surface) &&
          (event.target === surface || (event.target instanceof Element && event.target.closest('button')))) {
        event.preventDefault();
        event.stopPropagation();
      }
    }

    document.addEventListener('contextmenu', dismissOnRightClick, true);
    document.addEventListener('focusin', keepFocusInside, true);
    document.addEventListener('keydown', captureBackgroundEscape, true);
    document.addEventListener('keydown', preventRepeatedConfirmation, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('contextmenu', dismissOnRightClick, true);
      document.removeEventListener('focusin', keepFocusInside, true);
      document.removeEventListener('keydown', captureBackgroundEscape, true);
      document.removeEventListener('keydown', preventRepeatedConfirmation, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, surfaceRef]);
}
