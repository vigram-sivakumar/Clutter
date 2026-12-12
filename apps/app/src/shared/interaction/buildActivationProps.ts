import type { HTMLAttributes, KeyboardEvent, MouseEvent } from 'react';
import { isComposingKey } from './keyboardEvent';

/** What counts as "a control inside the element" — a click that lands on one belongs to that control, not to the element's own activation. */
export const NESTED_INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="button"]';

// Activation protects a wider set of semantic controls than the legacy
// pointer-gesture selector. Do not broaden drag/marquee/selection policy
// simply because a new control can activate itself.
const ACTIVATION_CONTROL_SELECTOR = [
  NESTED_INTERACTIVE_SELECTOR,
  'label, summary, [contenteditable]:not([contenteditable="false"])',
  '[role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="treeitem"], [role="option"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="textbox"], [role="combobox"], [role="listbox"], [role="slider"], [role="spinbutton"]',
].join(', ');

/** Real DOM ownership, not React ancestry. An interactive ancestor
 * outside the current element cannot veto that element's own action. */
export function ownsActivationTarget(root: HTMLElement, target: EventTarget | null): boolean {
  if (!(target instanceof Node) || !root.contains(target)) return false;
  const element = target instanceof Element ? target : target.parentElement;
  const nested = element?.closest(ACTIVATION_CONTROL_SELECTOR);
  return !nested || nested === root || !root.contains(nested);
}

export interface ActivationOptions<E extends HTMLElement> {
  /** Absent → the element is inert: nothing is returned, so it gets no role, no tabIndex and no key handling. */
  onActivate?: (event: MouseEvent<E>) => void;
  disabled?: boolean;
  /** Overrides the default `button`. */
  role?: string;
  /** Overrides the default `0` (a disabled element is not focusable by default). */
  tabIndex?: number;
}

export type ActivationProps<E extends HTMLElement> = Pick<
  HTMLAttributes<E>,
  'role' | 'tabIndex' | 'onClick' | 'onKeyDown' | 'aria-disabled'
>;

/**
 * The one definition of "an element that opens something when you click it":
 * a DOM-owned click, or unmodified non-repeated Enter / Space on the element itself. Native controls do not use this synthetic activation path.
 *
 * - A click that lands on a nested interactive element (a button, link,
 *   input…) is that control's own and never activates the element.
 * - Enter / Space dispatch a real click at the element, so keyboard and mouse
 *   activation take exactly the same path (and the same guards). A key
 *   pressed while a nested control has focus is left to that control.
 * - Nothing to activate, nothing returned: spread the result onto the element
 *   and an inert element stays inert.
 */
export function buildActivationProps<E extends HTMLElement>({
  onActivate,
  disabled = false,
  role,
  tabIndex,
}: ActivationOptions<E>): ActivationProps<E> {
  if (!onActivate) {
    return {};
  }

  const onClick = (event: MouseEvent<E>) => {
    if (disabled || event.defaultPrevented ||
        !ownsActivationTarget(event.currentTarget, event.target)) return;

    onActivate(event);
  };

  const onKeyDown = (event: KeyboardEvent<E>) => {
    if (disabled || event.defaultPrevented || isComposingKey(event.nativeEvent) ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.key !== 'Enter' && event.key !== ' ') ||
        event.target !== event.currentTarget) return;

    // A held activation key must neither repeat the action nor scroll.
    // Native buttons keep their browser-owned activation timing.
    event.preventDefault();
    if (!event.repeat) event.currentTarget.click();
  };

  return {
    role: role ?? 'button',
    tabIndex: tabIndex ?? (disabled ? undefined : 0),
    onClick,
    onKeyDown,
    'aria-disabled': disabled || undefined,
  };
}
