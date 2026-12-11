import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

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
  options: () => UseEscapeOptions;
  lastFocus: HTMLElement | null;
  ready: boolean;
  // Stable opening relationship, independent of the live positioning anchor.
  // Undefined means the opening ref was not attached yet.
  parentPortal: HTMLElement | null | undefined;
}

// One stack, one document dispatcher. Editor portal ownership remains a
// distinct relationship (overlayFocusScope), not another interaction stack.
const openOverlays: OpenOverlay[] = [];
const topOverlay = () => openOverlays[openOverlays.length - 1];
const portal = (entry: OpenOverlay) => entry.options().portalRef.current;
const surface = (entry: OpenOverlay) => entry.options().surfaceRef.current;
const origin = (options: UseEscapeOptions) => options.anchorRef?.current ??
  options.returnFocusRef?.current ?? null;

function captureParentPortal(options: UseEscapeOptions): HTMLElement | null | undefined {
  const anchor = origin(options);
  if (!anchor?.isConnected) return options.anchorRef || options.returnFocusRef ? undefined : null;
  return anchor.closest<HTMLElement>('.overlay');
}

function parentPortal(entry: OpenOverlay): HTMLElement | null {
  // An opening ref can be attached later in the same commit. Bind it once
  // when available; neither a rebuilt trigger nor a new geometry anchor
  // may subsequently turn an existing layer into another layer's child.
  if (entry.parentPortal === undefined) entry.parentPortal = captureParentPortal(entry.options());
  return entry.parentPortal ?? null;
}
const contains = (entry: OpenOverlay, target: EventTarget | null) =>
  target instanceof Node && !!surface(entry)?.contains(target);
const close = (entry: OpenOverlay) => entry.options().onClose();

function modalIndex(): number {
  for (let i = openOverlays.length - 1; i >= 0; i--) {
    if (openOverlays[i]!.options().modal) return i;
  }
  return -1;
}

export function hasOpenOverlay(): boolean {
  return openOverlays.length > 0;
}

export function hasModalOverlay(): boolean {
  return modalIndex() !== -1;
}

function inModalFamily(target: EventTarget | null): boolean {
  const index = modalIndex();
  return index >= 0 && target instanceof Node &&
    openOverlays.slice(index).some(entry => portal(entry)?.contains(target));
}

// Native inert is the modal's actual interaction boundary. Track only
// attributes introduced here, never remove a caller's pre-existing inert.
// Portals are body siblings: the active modal and newer child layers stay
// interactive. Pending portals may mount autofocus before registration.
const inertBackground = new Set<HTMLElement>();
function reconcileModalBackground(): void {
  const index = modalIndex();
  const blocked = new Set<HTMLElement>();
  if (index >= 0) {
    const active = new Set(openOverlays.slice(index).map(portal));
    const older = new Set(openOverlays.slice(0, index).map(portal));
    for (const node of Array.from(document.body.children)) {
      if (!(node instanceof HTMLElement) || node.matches('script, style, link, template') ||
          active.has(node as HTMLDivElement)) continue;
      if (node.matches('.overlay') && !older.has(node as HTMLDivElement)) continue;
      blocked.add(node);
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

function repairFocus(entry: OpenOverlay): void {
  const root = surface(entry);
  if (!root) return;
  const last = entry.lastFocus;
  const target = last && root.contains(last) && isAvailable(last) ? last : root;
  target.focus({ preventScroll: true });
}

export function repairRemainingModalFocus(): void {
  const index = modalIndex();
  if (index < 0 || inModalFamily(document.activeElement)) return;
  const top = topOverlay();
  const modal = openOverlays[index]!;
  // A newly mounted modal must choose its own initial focus; the closing
  // menu's return lifecycle must not park focus there first.
  if (!modal.ready) return;
  if (top === modal) repairFocus(modal);
  else if (top?.lastFocus && contains(top, top.lastFocus) && isAvailable(top.lastFocus)) repairFocus(top);
  else repairFocus(modal);
}

/** A backdrop-free submenu shares its parent's backdrop. Older independent
 * layers cannot dismiss a newer modal or non-dismissible child. */
export function ownsOverlayBackdrop(node: HTMLElement | null): boolean {
  if (!node) return false;
  const index = openOverlays.findIndex(entry => portal(entry) === node);
  if (index < 0 || !openOverlays[index]!.options().dismissible) return false;
  for (let i = index + 1; i < openOverlays.length; i++) {
    const child = openOverlays[i]!;
    const options = child.options();
    const owner = parentPortal(child);
    if (options.modal || !options.dismissible || options.hasBackdrop !== false || !owner ||
        !openOverlays.slice(index, i).some(parent => portal(parent) === owner)) return false;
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

function tabStops(root: HTMLElement): HTMLElement[] {
  const scope = root.querySelector<HTMLElement>('[data-overlay-tab-scope]') ?? root;
  return Array.from(scope.querySelectorAll<HTMLElement>(TABBABLE))
    .filter(el => el.tabIndex >= 0 && isAvailable(el))
    .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
}

/** Actual focused control wins. A selected navigation row may declare a
 * logical starting point without receiving DOM focus on opening. */
function nextTabStop(root: HTMLElement, stops: HTMLElement[], reverse: boolean, active: Element | null): HTMLElement {
  let index = stops.indexOf(active as HTMLElement);
  if (index < 0) index = stops.findIndex(stop => stop.hasAttribute('data-overlay-tab-origin'));
  const next = index < 0 ? (reverse ? stops.length - 1 : 0)
    : (index + (reverse ? -1 : 1) + stops.length) % stops.length;
  return stops[next] ?? root;
}

function defaultAction(root: HTMLElement): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>('button[data-overlay-default-action]');
}

function consume(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

function onFocusIn(event: FocusEvent): void {
  const target = event.target;
  if (target instanceof HTMLElement) {
    const owner = openOverlays.find(entry => contains(entry, target));
    if (owner) owner.lastFocus = target;
  }
  if (!hasModalOverlay() || inModalFamily(target)) return;
  // React's autofocus can run during the commit of a new portal before
  // its layout registration. Do not steal that pending child's focus.
  const pendingPortal = target instanceof Element ? target.closest('.overlay') : null;
  if (pendingPortal && !openOverlays.some(entry => portal(entry) === pendingPortal)) return;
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
  const background = modal && !inModalFamily(target);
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
    repairRemainingModalFocus();
    if (event.key === 'Tab' && !composing) {
      const owner = openOverlays[modalIndex()];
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
  for (let i = openOverlays.indexOf(entry) - 1; i >= 0; i--) {
    const parent = openOverlays[i]!;
    const owner = parentPortal(root);
    if (parent.options().modal || !parent.options().dismissible || !owner ||
        portal(parent) !== owner || !surface(parent)?.querySelector('[role="menu"]')) break;
    chain.push(parent);
    root = parent;
  }
  // Coordinate-only context anchors may have an explicit return target.
  const anchor = root.options().returnFocusRef?.current ?? origin(root.options());
  const modal = openOverlays[modalIndex()];
  const modalRoot = modal ? surface(modal) : null;
  const stops = tabStops(modalRoot ?? document.body)
    .filter(stop => !stop.closest('.overlay') || !!modalRoot?.contains(stop));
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
  const modal = openOverlays[modalIndex()];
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
    if (!event.repeat && isAvailable(action)) action.click();
  }
}

function listen(): void {
  document.addEventListener('focusin', onFocusIn, true);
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
      ready: false,
      parentPortal: captureParentPortal(latest.current),
    };
    entryRef.current = entry;
    if (!openOverlays.length) listen();
    openOverlays.push(entry);
    reconcileModalBackground();
    return () => {
      const index = openOverlays.indexOf(entry);
      if (index !== -1) openOverlays.splice(index, 1);
      entryRef.current = null;
      reconcileModalBackground();
      if (!openOverlays.length) unlisten();
    };
  }, [open, portalRef]);

  // Modal eligibility can change on an already-mounted surface.
  useLayoutEffect(() => {
    if (open) reconcileModalBackground();
  }, [open, options.modal]);

  useEffect(() => {
    const entry = entryRef.current;
    if (!open || !entry) return;
    entry.ready = true;
    const root = surfaceRef.current;
    if (!root) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && root.contains(active)) {
      entry.lastFocus = active;
      return;
    }
    if (!latest.current.modal || topOverlay() !== entry) return;
    // Neutral opening is independent of input modality. A declared
    // default is an Enter action, not an instruction to focus a button.
    // Explicit child autofocus above remains authoritative.
    root.focus({ preventScroll: true });
  }, [open, surfaceRef]);
}
