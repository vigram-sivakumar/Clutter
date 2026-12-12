import { useState, type FocusEvent, type KeyboardEvent } from 'react';
import { linearDestination, ownedRovingItem, rovingItems, type LinearNavigationKey } from './focusNavigation';
import { isComposingKey } from './keyboardEvent';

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
export function useRovingNavigation(ids: readonly string[], selectedId: string, orientation: 'vertical' | 'horizontal' = 'vertical') {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const entryId = focusedId !== null && ids.includes(focusedId) ? focusedId
    : ids.includes(selectedId) ? selectedId : ids[0];

  function onFocus(event: FocusEvent<HTMLDivElement>) {
    const item = ownedRovingItem(event.currentTarget, event.target);
    if (item) setFocusedId(item.dataset.rovingNavigationItem ?? null);
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    // React can bubble events from portaled descendants. They do not own
    // this group's focus, nor may a nested group become one of its rows.
    if (!event.currentTarget.contains(event.target)) return;
    if (!ownedRovingItem(event.currentTarget, event.relatedTarget)) setFocusedId(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || isComposingKey(event.nativeEvent) || event.altKey || event.ctrlKey ||
        event.metaKey || event.shiftKey) return;
    const current = ownedRovingItem(event.currentTarget, event.target);
    if (!current) return;
    const key = orientation === 'horizontal'
      ? event.key === 'ArrowLeft' ? 'ArrowUp' : event.key === 'ArrowRight' ? 'ArrowDown'
        : event.key === 'Home' || event.key === 'End' ? event.key : undefined
      : ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) ? event.key as LinearNavigationKey : undefined;
    if (!key) return;
    const items = rovingItems(event.currentTarget);
    const index = items.indexOf(current);
    if (index < 0 || items.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    linearDestination(items, current, key)?.focus();
  }

  return {
    groupProps: { 'data-roving-navigation': '', onFocus, onBlur, onKeyDown },
    itemProps: (id: string) => ({
      'data-roving-navigation-item': id,
      tabIndex: id === entryId ? 0 : -1,
    }),
  };
}
