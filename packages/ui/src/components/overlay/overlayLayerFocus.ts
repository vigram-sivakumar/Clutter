import { isFocusAvailable } from '../../interaction/focusAvailability';
import {
  captureRovingFocusPosition,
  classifyFocusChange,
  isRovingFocusAvailable,
  observeFocusChanges,
  rovingRecoveryCandidates,
  sequentialFocusStops,
  sequentialRecoveryNeighbours,
} from '../../interaction/focusNavigation';
import {
  activeModal,
  contains,
  hasModalOverlay,
  inModalFamily,
  interactionLayers,
  isRegisteredPortal,
  layerForTarget,
  nearestPortal,
  surface,
  topOverlay,
  type OpenOverlay,
} from './overlayLayers';

// Focus memory belongs to the registered layer, not a second registry.
// One scoped observation follows the actual focused surface.
type FocusRepair = 'restored' | 'neighbour' | 'none';

function isRememberedFocusAvailable(entry: OpenOverlay): boolean {
  const target = entry.lastFocus;
  if (!target || !contains(entry, target)) return false;
  const position = entry.rowPosition;
  return position
    ? isRovingFocusAvailable(position.root, target, position.id)
    : isFocusAvailable(target);
}

function repairFocus(entry: OpenOverlay, allowSurface = true): FocusRepair {
  const root = surface(entry);
  if (!root) return 'none';
  const last = entry.lastFocus;
  const position = entry.rowPosition;
  // Resolve actual row identities at recovery time, just as ordinary
  // groups and overlay return do. The modal still owns outside fallback.
  const rows =
    position && contains(entry, position.root)
      ? rovingRecoveryCandidates(
          position.root,
          position.id,
          position.ids
        ).filter((target) => target !== position.root)
      : [];
  for (const target of [
    isRememberedFocusAvailable(entry) ? last : null,
    ...rows,
    ...entry.neighbours,
  ]) {
    if (!target || !contains(entry, target) || !isFocusAvailable(target))
      continue;
    target.focus({ preventScroll: true });
    if (target === document.activeElement)
      return target === last ? 'restored' : 'neighbour';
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
  if (
    !modal ||
    (active instanceof HTMLElement &&
      inModalFamily(active) &&
      isFocusAvailable(active))
  )
    return 'none';
  // A newly mounted modal must choose its own initial focus; the closing
  // menu's return lifecycle must not park focus there first.
  if (!modal.ready) return 'none';
  // The actually focused layer may be underneath a nonmodal child.
  // Recover its invalid target before consulting another layer's older
  // focus memory, including when a key arrives before mutation delivery.
  const observed = observedEntry;
  if (
    observed?.ready &&
    observed.lastFocus &&
    interactionLayers().includes(observed) &&
    !isRememberedFocusAvailable(observed)
  ) {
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

export function tabStops(root: HTMLElement): HTMLElement[] {
  const owner = nearestPortal(root);
  return sequentialFocusStops(
    root,
    (target) => nearestPortal(target) === owner
  );
}

/** Composite entry points are ordinary tabindex stops. The modal does
 * not know which feature owns them or which item is selected. */
export function nextTabStop(
  root: HTMLElement,
  stops: HTMLElement[],
  reverse: boolean,
  active: Element | null
): HTMLElement {
  const index = stops.indexOf(active as HTMLElement);
  const next =
    index < 0
      ? reverse
        ? stops.length - 1
        : 0
      : (index + (reverse ? -1 : 1) + stops.length) % stops.length;
  return stops[next] ?? root;
}

// Observe only the surface that actually holds focus, while a modal is
// present. This is the existing dispatcher's focus memory, not a second
// owner or a document-wide mutation monitor.
let observedEntry: OpenOverlay | undefined;
let focusObserver: MutationObserver | undefined;

export function stopObservingFocus(): void {
  focusObserver?.disconnect();
  focusObserver = undefined;
  observedEntry = undefined;
}

function rememberNeighbours(entry: OpenOverlay, target: HTMLElement): void {
  const root = surface(entry);
  const position = captureRovingFocusPosition(target);
  entry.rowPosition =
    position && contains(entry, position.root) ? position : undefined;
  entry.neighbours =
    root && root !== target
      ? sequentialRecoveryNeighbours(target, tabStops(root), entry.rowPosition)
      : [];
}

function reconcileFocusedControl(
  entry: OpenOverlay,
  records: readonly MutationRecord[]
): void {
  if (observedEntry !== entry) return;
  const modal = activeModal();
  if (!modal || !interactionLayers().includes(entry)) {
    stopObservingFocus();
    return;
  }
  if (!entry.ready || !modal.ready) return;
  const last = entry.lastFocus;
  if (!last) return;
  const change = classifyFocusChange(
    last,
    isRememberedFocusAvailable(entry),
    records
  );
  if (change === 'retained') {
    rememberNeighbours(entry, last);
    return;
  }
  if (change === 'handoff' || change === 'blurred') {
    stopObservingFocus();
    return;
  }
  if (change === 'moved') {
    last.focus({ preventScroll: true });
    return;
  }
  const recovered = repairFocus(entry, entry === modal);
  if (recovered === 'none') repairRemainingModalFocus();
}

function rememberFocus(entry: OpenOverlay, target: HTMLElement): void {
  entry.lastFocus = target;
  if (!hasModalOverlay() || !interactionLayers().includes(entry)) {
    entry.rowPosition = undefined;
    entry.neighbours = [];
    stopObservingFocus();
    return;
  }
  rememberNeighbours(entry, target);
  const root = surface(entry);
  if (!root || observedEntry === entry) return;
  stopObservingFocus();
  observedEntry = entry;
  focusObserver = observeFocusChanges(root, (records) =>
    reconcileFocusedControl(entry, records)
  );
}

export function onFocusOut(event: FocusEvent): void {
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

export function onFocusIn(event: FocusEvent): void {
  const target = event.target;
  if (target instanceof HTMLElement) {
    const owner = layerForTarget(target);
    if (owner && isFocusAvailable(target)) rememberFocus(owner, target);
  }
  if (
    !hasModalOverlay() ||
    (target instanceof HTMLElement &&
      inModalFamily(target) &&
      isFocusAvailable(target))
  )
    return;
  // React's autofocus can run during the commit of a new portal before
  // its layout registration. Do not steal that pending child's focus.
  const pendingPortal = nearestPortal(target);
  if (
    pendingPortal &&
    !pendingPortal.closest('[inert]') &&
    !isRegisteredPortal(pendingPortal)
  )
    return;
  repairRemainingModalFocus();
}

/** Called by the single registration lifecycle, after the layer leaves. */
export function releaseLayerFocus(entry: OpenOverlay): void {
  if (observedEntry === entry || !hasModalOverlay()) stopObservingFocus();
}

/** Modal eligibility can change without remounting a layer. */
export function synchroniseLayerFocus(): void {
  if (!hasModalOverlay()) {
    stopObservingFocus();
    return;
  }
  const active = document.activeElement;
  const owner =
    active instanceof HTMLElement && isFocusAvailable(active)
      ? interactionLayers().find((layer) => contains(layer, active))
      : undefined;
  if (owner && active instanceof HTMLElement) rememberFocus(owner, active);
  else if (observedEntry && !interactionLayers().includes(observedEntry))
    stopObservingFocus();
}

/** Preserve explicit child autofocus; otherwise choose neutral modal entry. */
export function initialiseLayerFocus(entry: OpenOverlay): void {
  const root = surface(entry);
  if (!root) return;
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    contains(entry, active) &&
    isFocusAvailable(active)
  ) {
    rememberFocus(entry, active);
    return;
  }
  if (!entry.options().modal || topOverlay() !== entry) return;
  // Neutral opening is independent of input modality. A declared
  // default is an Enter action, not an instruction to focus a button.
  root.focus({ preventScroll: true });
}
