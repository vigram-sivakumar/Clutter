/** The same IME key test at native and React boundaries. Some WebKit
 * composition key events report 229 without setting isComposing. */
export function isComposingKey(event: Pick<KeyboardEvent, 'isComposing' | 'keyCode'>): boolean {
  return event.isComposing || event.keyCode === 229;
}
