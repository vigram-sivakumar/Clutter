import type { RefObject } from 'react';
import type { RovingFocusPosition } from '../../interaction/focusNavigation';

export interface OverlayInteractionOptions {
  open: boolean;
  onClose: () => void;
  onEscape?: () => void;
  escapeToMenuRoot?: boolean;
  backActionRef?: RefObject<(() => void) | undefined>;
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

export interface OpenOverlay {
  options: () => OverlayInteractionOptions;
  lastFocus: HTMLElement | null;
  rowPosition?: RovingFocusPosition;
  neighbours: HTMLElement[];
  ready: boolean;
  // Stable opening relationship, independent of the live positioning anchor.
  // Undefined means the opening ref was not attached yet.
  parentPortal: HTMLElement | null | undefined;
}

// The only interaction-layer registry. The dispatcher owns event delivery;
// this module owns registration, order, opening ancestry and eligibility.
// No caller may manipulate the registry directly.
const openOverlays: OpenOverlay[] = [];
export const portal = (entry: OpenOverlay) => entry.options().portalRef.current;
export const surface = (entry: OpenOverlay) =>
  entry.options().surfaceRef.current;
export const origin = (options: OverlayInteractionOptions) =>
  options.anchorRef?.current ?? options.returnFocusRef?.current ?? null;

export function nearestPortal(target: EventTarget | null): HTMLElement | null {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  return element?.closest<HTMLElement>('.overlay') ?? null;
}

/** A coordinate-only anchor may declare the actual interaction origin
 * separately. Missing opening refs get one commit to attach, not the
 * whole overlay lifetime to acquire a different owner. */
export function captureOverlayOrigin(
  anchorRef?: RefObject<HTMLElement>,
  returnFocusRef?: RefObject<HTMLElement>
): HTMLElement | null | undefined {
  const anchor = anchorRef?.current;
  const fallback = returnFocusRef?.current;
  if (
    anchor?.isConnected &&
    (anchor.getAttribute('aria-hidden') !== 'true' ||
      nearestPortal(anchor) ||
      !fallback?.isConnected)
  )
    return anchor;
  if (fallback?.isConnected) return fallback;
  return anchorRef || returnFocusRef ? undefined : null;
}

function captureParentPortal(
  options: OverlayInteractionOptions
): HTMLElement | null | undefined {
  const origin = captureOverlayOrigin(
    options.anchorRef,
    options.returnFocusRef
  );
  return origin === undefined ? undefined : nearestPortal(origin);
}

export const parentPortal = (entry: OpenOverlay) => entry.parentPortal ?? null;
const sameLayer = (root: HTMLElement, target: EventTarget | null) =>
  nearestPortal(root) === nearestPortal(target);
export const contains = (entry: OpenOverlay, target: EventTarget | null) => {
  const root = surface(entry);
  return (
    !!root &&
    target instanceof Node &&
    root.contains(target) &&
    sameLayer(root, target)
  );
};
export const close = (entry: OpenOverlay) => entry.options().onClose();

// Equal-z-index portals paint in DOM order, including the entire subtree
// of a scoped outlet before a later body sibling. Registration order alone
// is no longer stacking order. The stack remains the only registry.
function orderedOverlays(): OpenOverlay[] {
  return [...openOverlays].sort((left, right) => {
    const a = portal(left),
      b = portal(right);
    if (!a?.isConnected || !b?.isConnected) return 0;
    const order = a.compareDocumentPosition(b);
    if (order & Node.DOCUMENT_POSITION_DISCONNECTED) return 0;
    return order & Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : order & Node.DOCUMENT_POSITION_PRECEDING
        ? 1
        : 0;
  });
}

export function activeModal(
  layers = orderedOverlays()
): OpenOverlay | undefined {
  for (let i = layers.length - 1; i >= 0; i--) {
    if (layers[i]!.options().modal) return layers[i];
  }
  return undefined;
}

function ownedBy(entry: OpenOverlay, owner: HTMLElement): boolean {
  let parent = parentPortal(entry);
  for (let i = 0; parent && i < openOverlays.length; i++) {
    if (parent === owner) return true;
    const layer = openOverlays.find(
      (candidate) => portal(candidate) === parent
    );
    parent = layer ? parentPortal(layer) : null;
  }
  return false;
}

export function interactionLayers(layers = orderedOverlays()): OpenOverlay[] {
  const modal = activeModal(layers);
  if (!modal) return layers;
  const root = portal(modal);
  return layers.slice(layers.indexOf(modal)).filter((entry) => {
    const node = portal(entry);
    // Registration owns command eligibility even before a DOM ref is
    // available. DOM order only refines the stacking of mounted layers.
    if (!node) return true;
    // Retain the existing later independent body-layer contract.
    // A scoped layer under a suspended older modal cannot become active
    // merely because it registered later. A same-opening ownership
    // relationship also covers a modal eligibility change in place.
    return (
      !nearestPortal(node.parentElement) ||
      (!!root && (root.contains(node) || ownedBy(entry, root)))
    );
  });
}

export const topOverlay = () => {
  const layers = interactionLayers();
  return layers[layers.length - 1];
};

export function hasOpenOverlay(): boolean {
  return openOverlays.length > 0;
}

export function hasModalOverlay(): boolean {
  return activeModal() !== undefined;
}

export function inModalFamily(target: EventTarget | null): boolean {
  return (
    hasModalOverlay() &&
    target instanceof Node &&
    interactionLayers().some((entry) => {
      const node = portal(entry);
      return !!node && node.contains(target) && sameLayer(node, target);
    })
  );
}

// Native inert remains the actual interaction boundary. Never inert an
// ancestor of an active scoped portal. Suspend only branches outside the
// active roots and preserve caller-owned inert attributes.
const inertBackground = new Set<HTMLElement>();
export function reconcileModalBackground(): void {
  const layers = orderedOverlays();
  const blocked = new Set<HTMLElement>();
  if (activeModal(layers)) {
    const active = new Set<HTMLElement>(
      interactionLayers(layers)
        .map(portal)
        .filter((node): node is HTMLDivElement => node !== null)
    );
    const registered = new Set<HTMLElement>(
      layers.map(portal).filter((node): node is HTMLDivElement => node !== null)
    );
    const activeRoots = [...active];
    const blockOutside = (node: HTMLElement): void => {
      // Window feedback is portaled above dialogs and must remain announced.
      if (active.has(node) || node.matches('script, style, link, template, .toast-host'))
        return;
      // React may mount an explicitly autofocused portal before layout
      // registration. Reconcile it on registration, not on its first focus.
      if (node.matches('.overlay') && !registered.has(node)) return;
      if (activeRoots.some((root) => node.contains(root))) {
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
      if (!active.has(node) && activeRoots.some((root) => root.contains(node)))
        blockOutside(node);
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

/** A backdrop-free submenu shares its parent's backdrop. Older independent
 * layers cannot dismiss a newer modal or non-dismissible child. */
export function ownsOverlayBackdrop(node: HTMLElement | null): boolean {
  if (!node) return false;
  const layers = interactionLayers();
  const index = layers.findIndex((entry) => portal(entry) === node);
  if (index < 0 || !layers[index]!.options().dismissible) return false;
  for (let i = index + 1; i < layers.length; i++) {
    const child = layers[i]!;
    const options = child.options();
    const owner = parentPortal(child);
    if (
      options.modal ||
      !options.dismissible ||
      options.hasBackdrop !== false ||
      !owner ||
      !layers.slice(index, i).some((parent) => portal(parent) === owner)
    )
      return false;
  }
  return true;
}

export function ownedElements<T extends Element>(
  root: HTMLElement,
  selector: string
): T[] {
  return Array.from(root.querySelectorAll<T>(selector)).filter((element) =>
    sameLayer(root, element)
  );
}

/** Registration is the command-eligibility authority, including a layer
 * whose React refs have not attached yet. Opening ancestry is bound once. */
export function registerLayer(
  options: () => OverlayInteractionOptions
): OpenOverlay {
  const current = options();
  const entry: OpenOverlay = {
    options,
    lastFocus: null,
    neighbours: [],
    ready: false,
    parentPortal:
      current.openingParentPortal !== undefined
        ? current.openingParentPortal
        : captureParentPortal(current),
  };
  openOverlays.push(entry);
  return entry;
}

export function unregisterLayer(entry: OpenOverlay): void {
  const index = openOverlays.indexOf(entry);
  if (index !== -1) openOverlays.splice(index, 1);
}

export function completeOpening(entry: OpenOverlay): void {
  if (entry.parentPortal === undefined)
    entry.parentPortal = captureParentPortal(entry.options()) ?? null;
  entry.ready = true;
}

export function layerForTarget(
  target: EventTarget | null
): OpenOverlay | undefined {
  return openOverlays.find((entry) => contains(entry, target));
}

/** A submenu chain closes as one menu interaction. Never cross a modal
 * or an independent layer. Used by Tab exit and successor confirmation. */
export function menuExitChain(entry: OpenOverlay): OpenOverlay[] {
  const chain = [entry];
  let root = entry;
  const layers = interactionLayers();
  for (let i = layers.indexOf(entry) - 1; i >= 0; i--) {
    const parent = layers[i]!;
    const owner = parentPortal(root);
    const parentSurface = surface(parent);
    if (
      parent.options().modal ||
      !parent.options().dismissible ||
      !owner ||
      portal(parent) !== owner ||
      !parentSurface ||
      !ownedElements(parentSurface, '[role="menu"]').length
    )
      break;
    chain.push(parent);
    root = parent;
  }
  return chain;
}

/** Capture a command menu's actual return control before the entire
 * menu interaction closes. Direct/modal requests keep their old policy. */
export function captureActiveOverlayReturnTarget(): HTMLElement | null {
  const entry = layerForTarget(document.activeElement);
  if (!entry || entry.options().modal || !interactionLayers().includes(entry))
    return null;
  const menuSurface = surface(entry);
  if (!menuSurface || !ownedElements(menuSurface, '[role="menu"]').length)
    return null;
  const chain = menuExitChain(entry);
  const options = chain[chain.length - 1]!.options();
  const target = options.returnFocusRef
    ? options.returnFocusRef.current
    : origin(options);
  return target?.isConnected && target.getAttribute('aria-hidden') !== 'true'
    ? target
    : null;
}

export function isRegisteredPortal(node: HTMLElement): boolean {
  return openOverlays.some((entry) => portal(entry) === node);
}

export function blocksBackgroundEscape(): boolean {
  return openOverlays.some((entry) => entry.options().blocksBackgroundEscape);
}
