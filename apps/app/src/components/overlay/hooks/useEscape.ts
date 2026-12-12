import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { isFocusAvailable } from '@shared/interaction/focusAvailability';
import { recoveryNeighbours } from '@shared/interaction/focusNavigation';

interface UseEscapeOptions {
  open: boolean;
  onClose: () => void;
  dismissible: boolean;
  dismissOnContextMenu?: boolean;
  hasBackdrop?: boolean;
  anchorRef?: RefObject<HTMLElement>;
  returnFocusRef?: RefObject<HTMLElement>;
  /** Scoped placement and dispatch share the same opening relationship. */
  openingParentPortal?: HTMLElement | null;
  blocksBackgroundEscape: boolean;
  modal: boolean;
  portalRef: RefObject<HTMLDivElement>;
  surfaceRef: RefObject<HTMLDivElement>;
}

interface OpenOverlay {
  options: () => UseEscapeOptions;
  lastFocus: HTMLElement | null;
  neighbours: HTMLElement[];
  ready: boolean;
  // Stable opening relationship, independent of the live positioning anchor.
  // Undefined means the opening ref was not attached yet.
  parentPortal: HTMLElement | null | undefined;
}

// One stack, one document dispatcher. Editor portal ownership remains a
// distinct relationship (overlayFocusScope), not another interaction stack.
const openOverlays: OpenOverlay[] = [];
const portal = (entry: OpenOverlay) => entry.options().portalRef.current;
const surface = (entry: OpenOverlay) => entry.options().surfaceRef.current;
const origin = (options: UseEscapeOptions) => options.anchorRef?.current ??
  options.returnFocusRef?.current ?? null;

function nearestPortal(target: EventTarget | null): HTMLElement | null {
  const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  return element?.closest<HTMLElement>('.overlay') ?? null;
}

/** A coordinate-only anchor may declare the actual interaction origin
 * separately. Missing opening refs get one commit to attach, not the
 * whole overlay lifetime to acquire a different owner. */
export function captureOverlayOrigin(anchorRef?: RefObject<HTMLElement>,
  returnFocusRef?: RefObject<HTMLElement>): HTMLElement | null | undefined {
  const anchor = anchorRef?.current;
  const fallback = returnFocusRef?.current;
  if (anchor?.isConnected && (anchor.getAttribute('aria-hidden') !== 'true' ||
      nearestPortal(anchor) || !fallback?.isConnected)) return anchor;
  if (fallback?.isConnected) return fallback;
  return anchorRef || returnFocusRef ? undefined : null;
}

function captureParentPortal(options: UseEscapeOptions): HTMLElement | null | undefined {
  const origin = captureOverlayOrigin(options.anchorRef, options.returnFocusRef);
  return origin === undefined ? undefined : nearestPortal(origin);
}

const parentPortal = (entry: OpenOverlay) => entry.parentPortal ?? null;
const sameLayer = (root: HTMLElement, target: EventTarget | null) =>
  nearestPortal(root) === nearestPortal(target);
const contains = (entry: OpenOverlay, target: EventTarget | null) => {
  const root = surface(entry);
  return !!root && target instanceof Node && root.contains(target) && sameLayer(root, target);
};
const close = (entry: OpenOverlay) => entry.options().onClose();

// Equal-z-index portals paint in DOM order, including the entire subtree
// of a scoped outlet before a later body sibling. Registration order alone
// is no longer stacking order. The stack remains the only registry.
function orderedOverlays(): OpenOverlay[] {
  return [...openOverlays].sort((left, right) => {
    const a = portal(left), b = portal(right);
    if (!a?.isConnected || !b?.isConnected) return 0;
    const order = a.compareDocumentPosition(b);
    if (order & Node.DOCUMENT_POSITION_DISCONNECTED) return 0;
    return order & Node.DOCUMENT_POSITION_FOLLOWING ? -1
      : order & Node.DOCUMENT_POSITION_PRECEDING ? 1 : 0;
  });
}

function activeModal(layers = orderedOverlays()): OpenOverlay | undefined {
  for (let i = layers.length - 1; i >= 0; i--) {
    if (layers[i]!.options().modal) return layers[i];
  }
  return undefined;
}

function ownedBy(entry: OpenOverlay, owner: HTMLElement): boolean {
  let parent = parentPortal(entry);
  for (let i = 0; parent && i < openOverlays.length; i++) {
    if (parent === owner) return true;
    const layer = openOverlays.find(candidate => portal(candidate) === parent);
    parent = layer ? parentPortal(layer) : null;
  }
  return false;
}

function interactionLayers(layers = orderedOverlays()): OpenOverlay[] {
  const modal = activeModal(layers);
  if (!modal) return layers;
  const root = portal(modal);
  return layers.slice(layers.indexOf(modal)).filter(entry => {
    const node = portal(entry);
    // Registration owns command eligibility even before a DOM ref is
    // available. DOM order only refines the stacking of mounted layers.
    if (!node) return true;
    // Retain the existing later independent body-layer contract.
    // A scoped layer under a suspended older modal cannot become active
    // merely because it registered later. A same-opening ownership
    // relationship also covers a modal eligibility change in place.
    return !nearestPortal(node.parentElement) ||
      !!root && (root.contains(node) || ownedBy(entry, root));
  });
}

const topOverlay = () => {
  const layers = interactionLayers();
  return layers[layers.length - 1];
};

export function hasOpenOverlay(): boolean {
  return openOverlays.length > 0;
}

export function hasModalOverlay(): boolean {
  return activeModal() !== undefined;
}

function inModalFamily(target: EventTarget | null): boolean {
  return hasModalOverlay() && target instanceof Node && interactionLayers().some(entry => {
    const node = portal(entry);
    return !!node && node.contains(target) && sameLayer(node, target);
  });
}

// Native inert remains the actual interaction boundary. Never inert an
// ancestor of an active scoped portal. Suspend only branches outside the
// active roots and preserve caller-owned inert attributes.
const inertBackground = new Set<HTMLElement>();
function reconcileModalBackground(): void {
  const layers = orderedOverlays();
  const blocked = new Set<HTMLElement>();
  if (activeModal(layers)) {
    const active = new Set<HTMLElement>(interactionLayers(layers).map(portal)
      .filter((node): node is HTMLDivElement => node !== null));
    const registered = new Set<HTMLElement>(layers.map(portal)
      .filter((node): node is HTMLDivElement => node !== null));
    const activeRoots = [...active];
    const blockOutside = (node: HTMLElement): void => {
      if (active.has(node) || node.matches('script, style, link, template')) return;
      // React may mount an explicitly autofocused portal before layout
      // registration. Reconcile it on registration, not on its first focus.
      if (node.matches('.overlay') && !registered.has(node)) return;
      if (activeRoots.some(root => node.contains(root))) {
        for (const child of Array.from(node.children)) {
          if (child instanceof HTMLElement) blockOutside(child);
        }
      } else blocked.add(node);
    };
    for (const node of Array.from(document.body.children)) {
      if (node instanceof HTMLElement) blockOutside(node);
    }
    // An active root's own content remains interactive, but an older
    // nested portal is not admitted solely by DOM containment.
    for (const node of registered) {
      if (!active.has(node) && activeRoots.some(root => root.contains(node))) blockOutside(node);
    }
  }
  for (const node of inertBackground) {
    if (!blocked.has(node)) {
      node.removeAttribute('inert');
      inertBackground.delete(node);
    }
  }
  for (const node of blocked) {
    if (!node.hasAttribute('inert')) {
      node.setAttribute('inert', '');
      inertBackground.add(node);
    }
  }
}

export function mayRestoreOverlayFocus(target: HTMLElement): boolean {
  return !hasModalOverlay() || inModalFamily(target);
}

type FocusRepair = 'restored' | 'neighbour' | 'none';

function repairFocus(entry: OpenOverlay, allowSurface = true): FocusRepair {
  const root = surface(entry);
  if (!root) return 'none';
  const last = entry.lastFocus;
  for (const target of [last, ...entry.neighbours]) {
    if (!target || !contains(entry, target) || !isFocusAvailable(target)) continue;
    target.focus({ preventScroll: true });
    if (target === document.activeElement) return target === last ? 'restored' : 'neighbour';
  }
  if (allowSurface && isFocusAvailable(root)) {
    root.focus({ preventScroll: true });
    if (document.activeElement === root) return 'restored';
  }
  return 'none';
}

export function repairRemainingModalFocus(): FocusRepair {
  const modal = activeModal();
  const active = document.activeElement;
  if (!modal || (active instanceof HTMLElement && inModalFamily(active) && isFocusAvailable(active))) return 'none';
  // A newly mounted modal must choose its own initial focus; the closing
  // menu's return lifecycle must not park focus there first.
  if (!modal.ready) return 'none';
  // The actually focused layer may be underneath a nonmodal child.
  // Recover its invalid target before consulting another layer's older
  // focus memory, including when a key arrives before mutation delivery.
  const observed = observedEntry;
  if (observed?.ready && observed.lastFocus && interactionLayers().includes(observed) &&
      (!contains(observed, observed.lastFocus) || !isFocusAvailable(observed.lastFocus))) {
    const recovered = repairFocus(observed, observed === modal);
    if (recovered !== 'none') return recovered;
  }
  const top = topOverlay();
  if (top && top !== modal && top.ready) {
    const recovered = repairFocus(top, false);
    if (recovered !== 'none') return recovered;
  }
  return repairFocus(modal);
}

/** A backdrop-free submenu shares its parent's backdrop. Older independent
 * layers cannot dismiss a newer modal or non-dismissible child. */
export function ownsOverlayBackdrop(node: HTMLElement | null): boolean {
  if (!node) return false;
  const layers = interactionLayers();
  const index = layers.findIndex(entry => portal(entry) === node);
  if (index < 0 || !layers[index]!.options().dismissible) return false;
  for (let i = index + 1; i < layers.length; i++) {
    const child = layers[i]!;
    const options = child.options();
    const owner = parentPortal(child);
    if (options.modal || !options.dismissible || options.hasBackdrop !== false || !owner ||
        !layers.slice(index, i).some(parent => portal(parent) === owner)) return false;
  }
  return true;
}

const TABBABLE = 'button, input, select, textarea, a[href], [contenteditable="true"], [tabindex]';

function ownedElements<T extends Element>(root: HTMLElement, selector: string): T[] {
  return Array.from(root.querySelectorAll<T>(selector)).filter(element => sameLayer(root, element));
}

function tabStops(root: HTMLElement): HTMLElement[] {
  return ownedElements<HTMLElement>(root, TABBABLE)
    .filter(el => el.tabIndex >= 0 && isFocusAvailable(el))
    .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
}

/** Composite entry points are ordinary tabindex stops. The modal does
 * not know which feature owns them or which item is selected. */
function nextTabStop(root: HTMLElement, stops: HTMLElement[], reverse: boolean, active: Element | null): HTMLElement {
  const index = stops.indexOf(active as HTMLElement);
  const next = index < 0 ? (reverse ? stops.length - 1 : 0)
    : (index + (reverse ? -1 : 1) + stops.length) % stops.length;
  return stops[next] ?? root;
}

// Observe only the surface that actually holds focus, while a modal is
// present. This is the existing dispatcher's focus memory, not a second
// owner or a document-wide mutation monitor.
let observedEntry: OpenOverlay | undefined;
let focusObserver: MutationObserver | undefined;

function stopObservingFocus(): void {
  focusObserver?.disconnect();
  focusObserver = undefined;
  observedEntry = undefined;
}

function rememberNeighbours(entry: OpenOverlay, target: HTMLElement): void {
  const root = surface(entry);
  entry.neighbours = root && root !== target ? recoveryNeighbours(root, target, tabStops(root)) : [];
}

function reconcileFocusedControl(entry: OpenOverlay, records: readonly MutationRecord[]): void {
  if (observedEntry !== entry) return;
  const modal = activeModal();
  if (!modal || !interactionLayers().includes(entry)) {
    stopObservingFocus();
    return;
  }
  if (!entry.ready || !modal.ready) return;
  const last = entry.lastFocus;
  if (!last) return;
  const active = document.activeElement;
  const available = contains(entry, last) && isFocusAvailable(last);
  if (active === last && available) {
    // Reorders while the control remains focused change the neighbours,
    // not the focused identity.
    rememberNeighbours(entry, last);
    return;
  }
  // An explicit focus handoff (including an as-yet unregistered portal)
  // wins over recovery. No reactivation or key replay.
  if (active && active !== last && active !== document.body && active !== document.documentElement) {
    stopObservingFocus();
    return;
  }
  if (available) {
    // DOM reparent/reorder may drop focus even if the same node survives.
    // Only a mutation that actually removed that node/ancestor justifies
    // restoring it; an ordinary blur or unrelated update does not.
    const moved = records.some(record => record.type === 'childList' &&
      Array.from(record.removedNodes).some(node => node === last || node.contains(last)));
    if (moved) last.focus({ preventScroll: true });
    else stopObservingFocus();
    return;
  }
  const recovered = repairFocus(entry, entry === modal);
  if (recovered === 'none') repairRemainingModalFocus();
}

function rememberFocus(entry: OpenOverlay, target: HTMLElement): void {
  entry.lastFocus = target;
  if (!hasModalOverlay() || !interactionLayers().includes(entry)) {
    entry.neighbours = [];
    stopObservingFocus();
    return;
  }
  rememberNeighbours(entry, target);
  const root = surface(entry);
  if (!root || observedEntry === entry) return;
  stopObservingFocus();
  observedEntry = entry;
  focusObserver = new MutationObserver(records => reconcileFocusedControl(entry, records));
  focusObserver.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'aria-disabled', 'aria-hidden', 'inert', 'tabindex', 'class', 'style'],
  });
}

function onFocusOut(event: FocusEvent): void {
  const entry = observedEntry;
  const target = entry?.lastFocus;
  if (!entry || target !== event.target || event.relatedTarget) return;
  // Browsers can send focusout before removal/disable is committed, and
  // jsdom can omit it on removal. Inspect the settled DOM, sharing the
  // same mutation reconciliation path. A deliberate blur disarms it.
  queueMicrotask(() => {
    if (observedEntry === entry && entry.lastFocus === target) {
      reconcileFocusedControl(entry, focusObserver?.takeRecords() ?? []);
    }
  });
}

function defaultAction(root: HTMLElement): HTMLButtonElement | null {
  return ownedElements<HTMLButtonElement>(root, 'button[data-overlay-default-action]')[0] ?? null;
}

function consume(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

function onFocusIn(event: FocusEvent): void {
  const target = event.target;
  if (target instanceof HTMLElement) {
    const owner = openOverlays.find(entry => contains(entry, target));
    if (owner && isFocusAvailable(target)) rememberFocus(owner, target);
  }
  if (!hasModalOverlay() || (target instanceof HTMLElement && inModalFamily(target) && isFocusAvailable(target))) return;
  // React's autofocus can run during the commit of a new portal before
  // its layout registration. Do not steal that pending child's focus.
  const pendingPortal = nearestPortal(target);
  if (pendingPortal && !pendingPortal.closest('[inert]') &&
      !openOverlays.some(entry => portal(entry) === pendingPortal)) return;
  repairRemainingModalFocus();
}

function onContextMenu(event: MouseEvent): void {
  const top = topOverlay();
  if (!top || !top.options().dismissible || top.options().dismissOnContextMenu === false) return;
  if (event.target instanceof Element && contains(top, event.target) &&
      event.target.closest('input, textarea, [contenteditable="true"]')) return;
  consume(event);
  close(top);
}

// Snapshot ownership before target handlers can open or close a layer.
// The opening key must never be replayed as a new dialog's default.
const keyOwners = new WeakMap<KeyboardEvent, OpenOverlay>();

// Native WebKit can deliver an edit directly via beforeinput (including
// undo/redo and IME), without a keydown. Reject it at the same boundary
// before document-level editor listeners see it.
function onBackgroundEdit(event: Event): void {
  if (!hasModalOverlay() || inModalFamily(event.target)) return;
  consume(event);
  repairRemainingModalFocus();
}

function onKeyCapture(event: KeyboardEvent): void {
  const top = topOverlay();
  if (!top) return;
  keyOwners.set(event, top);
  const composing = event.isComposing || event.keyCode === 229;
  const target = event.target;
  const modal = hasModalOverlay();
  const background = modal && (!inModalFamily(target) ||
    (target === document.activeElement && target instanceof HTMLElement && !isFocusAvailable(target)));
  const escapeBehindBackdrop = event.key === 'Escape' &&
    openOverlays.some(entry => entry.options().blocksBackgroundEscape) &&
    (!(target instanceof Element) || !target.closest('.overlay') || background);
  if (!composing && escapeBehindBackdrop) {
    consume(event);
    if (top.options().dismissible) close(top);
    return;
  }
  if (background) {
    // A removed/disabled focused element may leave focus on body without
    // focusin. Recover ownership without sending the stale key to the editor
    // or activating an action the user could not see focused.
    consume(event);
    const recovered = repairRemainingModalFocus();
    if (event.key === 'Tab' && !composing && recovered !== 'neighbour') {
      const owner = activeModal();
      const root = owner ? surface(owner) : null;
      if (root) {
        const stops = tabStops(root);
        nextTabStop(root, stops, event.shiftKey, document.activeElement).focus();
      }
    }
    return;
  }
  if (!composing && event.key === 'Enter' && event.repeat &&
      top.options().modal && contains(top, target)) {
    const root = surface(top);
    if (root && (target === root || (target instanceof Element &&
        target.closest('button, input:not([type="button"]):not([type="reset"])')))) consume(event);
  }
}

function exitMenuChain(entry: OpenOverlay, event: KeyboardEvent): void {
  const chain = [entry];
  let root = entry;
  const layers = interactionLayers();
  for (let i = layers.indexOf(entry) - 1; i >= 0; i--) {
    const parent = layers[i]!;
    const owner = parentPortal(root);
    const parentSurface = surface(parent);
    if (parent.options().modal || !parent.options().dismissible || !owner ||
        portal(parent) !== owner || !parentSurface ||
        !ownedElements(parentSurface, '[role="menu"]').length) break;
    chain.push(parent);
    root = parent;
  }
  // Coordinate-only context anchors may have an explicit return target.
  const anchor = root.options().returnFocusRef?.current ?? origin(root.options());
  const modal = activeModal();
  const modalRoot = modal ? surface(modal) : null;
  const stops = tabStops(modalRoot ?? document.body);
  const index = anchor ? stops.indexOf(anchor) : -1;
  const next = index >= 0
    ? stops[index + (event.shiftKey ? -1 : 1)] ??
      (modalRoot ? stops[event.shiftKey ? stops.length - 1 : 0] : undefined)
    : stops[event.shiftKey ? stops.length - 1 : 0];
  consume(event);
  for (const layer of chain) close(layer);
  if (next?.isConnected) next.focus();
  else if (anchor?.isConnected && mayRestoreOverlayFocus(anchor)) anchor.focus();
  else repairRemainingModalFocus();
}

function onKeyDown(event: KeyboardEvent): void {
  const top = topOverlay();
  if (!top || keyOwners.get(event) !== top || event.defaultPrevented ||
      event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Escape') {
    if (top.options().dismissible || top.options().modal) {
      consume(event);
      if (top.options().dismissible) close(top);
    }
    return;
  }
  if (event.key === 'Tab' && !top.options().modal && top.options().dismissible &&
      contains(top, event.target) && event.target instanceof HTMLElement &&
      event.target.matches('[role="menu"][tabindex]')) {
    exitMenuChain(top, event);
    return;
  }
  const modal = activeModal();
  if (!modal) return;
  // An input-driven child may keep focus in the parent, or own an input
  // in its own portal. Preserve claimed keys; contain unclaimed Tab in
  // the active surface instead of leaking to the background.
  const owner = contains(top, event.target) ? top : modal;
  const root = surface(owner);
  if (!root || !contains(owner, event.target)) return;
  if (event.key === 'Tab') {
    const stops = tabStops(root);
    if (owner !== modal && !stops.length) {
      consume(event);
      repairRemainingModalFocus();
      return;
    }
    consume(event);
    nextTabStop(root, stops, event.shiftKey, document.activeElement).focus();
    return;
  }
  // Only the neutral modal surface invokes a declared default; all
  // focused controls keep their native or feature-specific Enter behavior.
  if (top === modal && event.key === 'Enter' && event.target === root &&
      !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    const action = defaultAction(root);
    if (!action) return;
    consume(event);
    if (!event.repeat && isFocusAvailable(action)) action.click();
  }
}

function listen(): void {
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  document.addEventListener('contextmenu', onContextMenu, true);
  window.addEventListener('keydown', onKeyCapture, true);
  window.addEventListener('beforeinput', onBackgroundEdit, true);
  window.addEventListener('compositionstart', onBackgroundEdit, true);
  window.addEventListener('paste', onBackgroundEdit, true);
  window.addEventListener('cut', onBackgroundEdit, true);
  window.addEventListener('drop', onBackgroundEdit, true);
  document.addEventListener('keydown', onKeyDown);
}

function unlisten(): void {
  document.removeEventListener('focusin', onFocusIn, true);
  document.removeEventListener('focusout', onFocusOut, true);
  stopObservingFocus();
  document.removeEventListener('contextmenu', onContextMenu, true);
  window.removeEventListener('keydown', onKeyCapture, true);
  window.removeEventListener('beforeinput', onBackgroundEdit, true);
  window.removeEventListener('compositionstart', onBackgroundEdit, true);
  window.removeEventListener('paste', onBackgroundEdit, true);
  window.removeEventListener('cut', onBackgroundEdit, true);
  window.removeEventListener('drop', onBackgroundEdit, true);
  document.removeEventListener('keydown', onKeyDown);
}

export function useEscape(options: UseEscapeOptions) {
  const { open, portalRef, surfaceRef } = options;
  const latest = useRef(options);
  latest.current = options;
  const entryRef = useRef<OpenOverlay | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const entry: OpenOverlay = {
      options: () => latest.current,
      lastFocus: null,
      neighbours: [],
      ready: false,
      parentPortal: latest.current.openingParentPortal !== undefined
        ? latest.current.openingParentPortal : captureParentPortal(latest.current),
    };
    entryRef.current = entry;
    if (!openOverlays.length) listen();
    openOverlays.push(entry);
    reconcileModalBackground();
    // A pending autofocus under a suspended owner must not survive
    // registration as the current interactive focus.
    if (hasModalOverlay() && !inModalFamily(document.activeElement)) repairRemainingModalFocus();
    return () => {
      const index = openOverlays.indexOf(entry);
      if (index !== -1) openOverlays.splice(index, 1);
      entryRef.current = null;
      if (observedEntry === entry || !hasModalOverlay()) stopObservingFocus();
      reconcileModalBackground();
      if (!openOverlays.length) unlisten();
    };
  }, [open, portalRef]);

  // Modal eligibility can change on an already-mounted surface.
  useLayoutEffect(() => {
    if (!open) return;
    reconcileModalBackground();
    if (!hasModalOverlay()) {
      stopObservingFocus();
      return;
    }
    const active = document.activeElement;
    const owner = active instanceof HTMLElement && isFocusAvailable(active)
      ? interactionLayers().find(layer => contains(layer, active)) : undefined;
    if (owner && active instanceof HTMLElement) rememberFocus(owner, active);
    else if (observedEntry && !interactionLayers().includes(observedEntry)) stopObservingFocus();
  }, [open, options.modal]);

  useEffect(() => {
    const entry = entryRef.current;
    if (!open || !entry) return;
    if (entry.parentPortal === undefined) entry.parentPortal = captureParentPortal(latest.current) ?? null;
    entry.ready = true;
    const root = surfaceRef.current;
    if (!root) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && contains(entry, active) && isFocusAvailable(active)) {
      rememberFocus(entry, active);
      return;
    }
    if (!latest.current.modal || topOverlay() !== entry) return;
    // Neutral opening is independent of input modality. A declared
    // default is an Enter action, not an instruction to focus a button.
    // Explicit child autofocus above remains authoritative.
    root.focus({ preventScroll: true });
  }, [open, surfaceRef]);
}
