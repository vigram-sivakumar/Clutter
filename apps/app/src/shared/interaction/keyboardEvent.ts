import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/** The same IME key test at native and React boundaries. Some WebKit
 * composition key events report 229 without setting isComposing. */
export function isComposingKey(event: Pick<KeyboardEvent, 'isComposing' | 'keyCode'>): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Input composites may claim plain commands, not browser text editing
 * shortcuts or IME events. Consume held Enter without replaying it into
 * a newer result set or newly opened surface. Repeated arrows/Backspace
 * remain available to their existing owners. */
export function allowsInputCommand(event: ReactKeyboardEvent<HTMLElement>): boolean {
  if (event.defaultPrevented || isComposingKey(event.nativeEvent) ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (event.key === 'Enter' && event.repeat) {
    event.preventDefault();
    event.stopPropagation();
    return false;
  }
  return true;
}
