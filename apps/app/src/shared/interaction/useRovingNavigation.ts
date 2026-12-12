import { useState, type FocusEvent, type KeyboardEvent } from 'react';
import { isFocusAvailable } from './focusAvailability';

const GROUP = '[data-roving-navigation]';
const ITEM = '[data-roving-navigation-item]';

function ownedItem(root: HTMLElement, target: EventTarget | null): HTMLElement | null {
  return target instanceof HTMLElement && root.contains(target) &&
    target.matches(ITEM) && target.closest(GROUP) === root ? target : null;
}

/**
 * Local, manual-activation navigation for a linear group of real focusable
 * controls. The caller supplies the rendered identities and selected entry;
 * this hook never selects, activates, or owns feature data.
 *
 * The selected valid item is the group's entry point while focus is outside.
 * While inside, the actual focused item is its only sequential Tab stop.
 * Arrow keys move real focus in DOM order; Tab and activation stay with
 * the existing sequential traversal and control activation owners.
 */
export function useRovingNavigation(ids: readonly string[], selectedId: string) {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const entryId = focusedId !== null && ids.includes(focusedId) ? focusedId
    : ids.includes(selectedId) ? selectedId : ids[0];

  function onFocus(event: FocusEvent<HTMLDivElement>) {
    const item = ownedItem(event.currentTarget, event.target);
    if (item) setFocusedId(item.dataset.rovingNavigationItem ?? null);
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    // React can bubble events from portaled descendants. They do not own
    // this group's focus, nor may a nested group become one of its rows.
    if (!event.currentTarget.contains(event.target)) return;
    if (!ownedItem(event.currentTarget, event.relatedTarget)) setFocusedId(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing ||
        event.nativeEvent.keyCode === 229 || event.altKey || event.ctrlKey ||
        event.metaKey || event.shiftKey) return;
    const current = ownedItem(event.currentTarget, event.target);
    if (!current) return;
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(ITEM))
      .filter(item => ownedItem(event.currentTarget, item) && isFocusAvailable(item));
    const index = items.indexOf(current);
    if (index < 0 || items.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }

  return {
    groupProps: { 'data-roving-navigation': '', onFocus, onBlur, onKeyDown },
    itemProps: (id: string) => ({
      'data-roving-navigation-item': id,
      tabIndex: id === entryId ? 0 : -1,
    }),
  };
}
