export type InputModality = 'pointer' | 'keyboard';

/**
 * The most recent kind of user input, tracked once for the whole document (capture phase, so nothing can stop
 * it): a pointer press or right-click, or a key. The same modality is exposed to overlay focus styling because
 * programmatic Tab navigation cannot depend on WebKit inferring :focus-visible. This is not another focus
 * owner or selected-control state: CSS still uses the real DOM :focus.
 */
let lastInputModality: InputModality = 'keyboard';
let modalityTracked = false;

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
  const pointer = () => setModality('pointer');
  const keyboard = () => setModality('keyboard');
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('mousedown', pointer, true);
  document.addEventListener('contextmenu', pointer, true);
  // The modal dispatcher guards background keys at window capture.
  // Modality must be observed before that guard can consume the key.
  window.addEventListener('keydown', keyboard, true);
}

