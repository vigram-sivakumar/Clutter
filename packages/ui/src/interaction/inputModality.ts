import { isComposingKey } from './keyboardEvent';

export type InputModality = 'pointer' | 'keyboard';

/**
 * The most recent kind of user input, tracked once for the whole document (capture phase, so nothing can stop
 * it): a pointer press or right-click, or a non-modifier key. The same modality is exposed to overlay focus styling because
 * programmatic Tab navigation cannot depend on WebKit inferring :focus-visible. This is not another focus
 * owner or selected-control state: CSS still uses the real DOM :focus.
 */
let lastInputModality: InputModality = 'keyboard';
let modalityTracked = false;
let pendingNativeTab: KeyboardEvent | undefined;
let explicitTabTarget: HTMLElement | undefined;
const sequentialFocusEvents = new WeakSet<FocusEvent>();

function isSequentialTab(event: KeyboardEvent): boolean {
  return (
    event.key === 'Tab' &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !isComposingKey(event)
  );
}

/** Only the focus event reached by sequential Tab, not keyboard modality
 * generally. Consumers keep their own editing and selection semantics. */
export function isSequentialFocusEntry(event: FocusEvent): boolean {
  return sequentialFocusEvents.has(event);
}

/** Existing modal/menu Tab traversal is programmatic. Scope the reason
 * to its actual destination and synchronous focus call, not later recovery. */
export function focusFromTab(target: HTMLElement, event: KeyboardEvent): void {
  const previous = explicitTabTarget;
  explicitTabTarget = isSequentialTab(event) ? target : undefined;
  try {
    target.focus();
  } finally {
    explicitTabTarget = previous;
  }
}

/** Read current modality without adding a listener or taking focus. */
export function getLastInputModality(): InputModality {
  return lastInputModality;
}

export function trackInputModality(): void {
  if (modalityTracked || typeof document === 'undefined') {
    return;
  }
  modalityTracked = true;
  const setModality = (modality: InputModality) => {
    lastInputModality = modality;
    document.documentElement.dataset.overlayInput = modality;
  };
  setModality(lastInputModality);
  const clearTab = () => {
    pendingNativeTab = undefined;
  };
  const pointer = () => {
    clearTab();
    setModality('pointer');
  };
  const keyboard = (event: KeyboardEvent) => {
    pendingNativeTab = isSequentialTab(event) ? event : undefined;
    // Holding a modifier does not start keyboard navigation. Keep the current
    // mode and native focus; the next actual key still follows the normal path.
    if (['Meta', 'Control', 'Alt', 'AltGraph', 'Shift'].includes(event.key)) return;
    setModality('keyboard');
  };
  const focus = (event: FocusEvent) => {
    const nativeTab = pendingNativeTab;
    clearTab();
    // Browser sequential focus follows dispatch of an unclaimed Tab.
    // Script focus during key handlers is not that native default action.
    if (
      event.target === explicitTabTarget ||
      (nativeTab &&
        nativeTab.eventPhase === Event.NONE &&
        !nativeTab.defaultPrevented)
    ) {
      sequentialFocusEvents.add(event);
    }
  };
  document.addEventListener('focusin', focus, true);
  window.addEventListener('keyup', clearTab, true);
  window.addEventListener('blur', clearTab);
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('mousedown', pointer, true);
  document.addEventListener(
    'contextmenu',
    (event) => {
      if (event.clientX !== 0 || event.clientY !== 0 || event.detail !== 0) {
        pointer();
      }
    },
    true
  );
  // The modal dispatcher guards background keys at window capture.
  // Modality must be observed before that guard can consume the key.
  window.addEventListener('keydown', keyboard, true);
}
