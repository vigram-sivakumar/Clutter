// @vitest-environment jsdom

import { expect, it } from 'vitest';
import { focusFromTab, getLastInputModality, isSequentialFocusEntry, trackInputModality } from './inputModality';

it('preserves pointer focus for modifiers and genuine sequential keyboard entry', () => {
  const row = document.createElement('button');
  const action = document.createElement('button');
  document.body.append(row, action);
  trackInputModality();
  const sequential: boolean[] = [];
  const onFocus = (event: FocusEvent) => sequential.push(isSequentialFocusEntry(event));
  document.addEventListener('focusin', onFocus);
  const key = (key: string, options: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
    document.activeElement!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    return event;
  };
  const pointerFocus = () => {
    row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    row.focus();
  };
  try {
    for (const modifier of ['Meta', 'Control', 'Alt', 'AltGraph', 'Shift']) {
      pointerFocus(); key(modifier);
      expect(getLastInputModality()).toBe('pointer');
      expect(document.documentElement.dataset.overlayInput).toBe('pointer');
      expect(document.activeElement).toBe(row);
    }
    for (const navigation of ['Tab', 'ArrowDown', 'ArrowRight', 'Enter', ' ']) {
      pointerFocus(); key(navigation);
      expect(getLastInputModality()).toBe('keyboard');
    }
    key('Meta');
    expect(getLastInputModality()).toBe('keyboard');
    focusFromTab(action, key('Tab'));
    expect(document.activeElement).toBe(action);
    expect(sequential.at(-1)).toBe(true);
    focusFromTab(row, key('Tab', { shiftKey: true }));
    expect(document.activeElement).toBe(row);
    expect(sequential.at(-1)).toBe(true);
    key('Tab'); key('Meta'); action.focus();
    expect(sequential.at(-1)).toBe(false);
    pointerFocus(); key('k', { metaKey: true });
    expect(getLastInputModality()).toBe('keyboard');
  } finally {
    document.removeEventListener('focusin', onFocus);
    row.remove(); action.remove();
  }
});
