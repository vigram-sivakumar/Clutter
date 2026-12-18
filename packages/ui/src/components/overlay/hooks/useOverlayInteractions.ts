import { useEffect, useLayoutEffect, useRef } from 'react';
import { isFocusAvailable } from '../../../interaction/focusAvailability';
import { isComposingKey } from '../../../interaction/keyboardEvent';
import { focusFromTab } from '../../../interaction/inputModality';
import {
  activeModal,
  blocksBackgroundEscape,
  close,
  completeOpening,
  contains,
  hasModalOverlay,
  hasOpenOverlay,
  inModalFamily,
  mayRestoreOverlayFocus,
  menuExitChain,
  origin,
  ownedElements,
  reconcileModalBackground,
  registerLayer,
  surface,
  topOverlay,
  unregisterLayer,
  type OpenOverlay,
  type OverlayInteractionOptions,
} from '../overlayLayers';
import {
  initialiseLayerFocus,
  nextTabStop,
  onFocusIn,
  onFocusOut,
  releaseLayerFocus,
  repairRemainingModalFocus,
  stopObservingFocus,
  synchroniseLayerFocus,
  tabStops,
} from '../overlayLayerFocus';

// The existing public overlay interaction entry point. Consumers must not
// register another dispatcher or reach into the internal layer registry.
export {
  captureOverlayOrigin,
  captureActiveOverlayReturnTarget,
  hasModalOverlay,
  hasOpenOverlay,
  mayRestoreOverlayFocus,
  ownsOverlayBackdrop,
} from '../overlayLayers';
export { repairRemainingModalFocus } from '../overlayLayerFocus';

function defaultAction(root: HTMLElement): HTMLButtonElement | null {
  return (
    ownedElements<HTMLButtonElement>(
      root,
      'button[data-overlay-default-action]'
    )[0] ?? null
  );
}

function consume(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

/** Preserve the root's existing Escape-specific cleanup when dismissing
 * a hover preview. Intentional in-place navigation consumes one back step
 * without releasing the actual overlay or its editor/focus scope. */
function dismissEscape(top: OpenOverlay): void {
  const options = top.options();
  if (!options.dismissible) return;
  if (options.escapeToMenuRoot) {
    const chain = menuExitChain(top);
    const root = chain[chain.length - 1]!.options();
    (root.onEscape ?? root.onClose)();
    return;
  }
  const back = options.backActionRef?.current;
  if (back) back();
  else (options.onEscape ?? options.onClose)();
}

function onContextMenu(event: MouseEvent): void {
  const top = topOverlay();
  if (
    !top ||
    !top.options().dismissible ||
    top.options().dismissOnContextMenu === false
  )
    return;
  if (
    event.target instanceof Element &&
    contains(top, event.target) &&
    event.target.closest('input, textarea, [contenteditable="true"]')
  )
    return;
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
  const composing = isComposingKey(event);
  const target = event.target;
  const modal = hasModalOverlay();
  const background =
    modal &&
    (!inModalFamily(target) ||
      (target === document.activeElement &&
        target instanceof HTMLElement &&
        !isFocusAvailable(target)));
  const escapeBehindBackdrop =
    event.key === 'Escape' &&
    blocksBackgroundEscape() &&
    (!(target instanceof Element) || !target.closest('.overlay') || background);
  if (!composing && escapeBehindBackdrop) {
    consume(event);
    dismissEscape(top);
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
        focusFromTab(
          nextTabStop(root, stops, event.shiftKey, document.activeElement),
          event
        );
      }
    }
    return;
  }
  if (
    !composing &&
    event.key === 'Enter' &&
    event.repeat &&
    top.options().modal &&
    contains(top, target)
  ) {
    const root = surface(top);
    if (
      root &&
      (target === root ||
        (target instanceof Element &&
          target.closest(
            'button, input:not([type="button"]):not([type="reset"])'
          )))
    )
      consume(event);
  }
}

function exitMenuChain(entry: OpenOverlay, event: KeyboardEvent): void {
  const chain = menuExitChain(entry);
  const root = chain[chain.length - 1]!;
  // Coordinate-only context anchors may have an explicit return target.
  const anchor =
    root.options().returnFocusRef?.current ?? origin(root.options());
  const modal = activeModal();
  const modalRoot = modal ? surface(modal) : null;
  const stops = tabStops(modalRoot ?? document.body);
  const index = anchor ? stops.indexOf(anchor) : -1;
  const next =
    index >= 0
      ? (stops[index + (event.shiftKey ? -1 : 1)] ??
        (modalRoot ? stops[event.shiftKey ? stops.length - 1 : 0] : undefined))
      : stops[event.shiftKey ? stops.length - 1 : 0];
  consume(event);
  for (const layer of chain) close(layer);
  if (next?.isConnected) focusFromTab(next, event);
  else if (anchor?.isConnected && mayRestoreOverlayFocus(anchor))
    anchor.focus();
  else repairRemainingModalFocus();
}

function onKeyDown(event: KeyboardEvent): void {
  const top = topOverlay();
  if (
    !top ||
    keyOwners.get(event) !== top ||
    event.defaultPrevented ||
    isComposingKey(event)
  )
    return;
  if (event.key === 'Escape') {
    if (top.options().dismissible || top.options().modal) {
      consume(event);
      dismissEscape(top);
    }
    return;
  }
  if (
    event.key === 'Tab' &&
    !top.options().modal &&
    top.options().dismissible &&
    contains(top, event.target) &&
    event.target instanceof HTMLElement &&
    event.target.matches('[role="menu"][tabindex]')
  ) {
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
    focusFromTab(
      nextTabStop(root, stops, event.shiftKey, document.activeElement),
      event
    );
    return;
  }
  // Only the neutral modal surface invokes a declared default; all
  // focused controls keep their native or feature-specific Enter behavior.
  if (
    top === modal &&
    event.key === 'Enter' &&
    event.target === root &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  ) {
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

export function useOverlayInteractions(options: OverlayInteractionOptions) {
  const { open, portalRef, surfaceRef } = options;
  const latest = useRef(options);
  latest.current = options;
  const entryRef = useRef<OpenOverlay | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    if (!hasOpenOverlay()) listen();
    const entry = registerLayer(() => latest.current);
    entryRef.current = entry;
    reconcileModalBackground();
    // A pending autofocus under a suspended owner must not survive
    // registration as the current interactive focus.
    if (hasModalOverlay() && !inModalFamily(document.activeElement))
      repairRemainingModalFocus();
    return () => {
      unregisterLayer(entry);
      entryRef.current = null;
      releaseLayerFocus(entry);
      reconcileModalBackground();
      if (!hasOpenOverlay()) unlisten();
    };
  }, [open, portalRef]);

  // Modal eligibility can change on an already-mounted surface.
  useLayoutEffect(() => {
    if (!open) return;
    reconcileModalBackground();
    // A menu can replace its contents with a modal picker without
    // reopening the layer. Reuse neutral entry (or retained child focus)
    // for that transition, just as for a newly opened modal.
    const entry = entryRef.current;
    if (options.modal && entry?.ready) initialiseLayerFocus(entry);
    synchroniseLayerFocus();
  }, [open, options.modal]);

  useEffect(() => {
    const entry = entryRef.current;
    if (!open || !entry) return;
    completeOpening(entry);
    initialiseLayerFocus(entry);
  }, [open, surfaceRef]);
}
