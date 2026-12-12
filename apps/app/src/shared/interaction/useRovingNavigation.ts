import { useState, type FocusEvent, type KeyboardEvent } from 'react';
import { linearDestination, ownedRovingItem, ownedRovingRow, rovingItems, spatialDestination, type LinearNavigationKey, type SpatialNavigationKey } from './focusNavigation';
import { isComposingKey } from './keyboardEvent';
import { useRovingFocusRecovery, type RovingFocusRecoveryOptions } from './useRovingFocusRecovery';

/**
 * Local, manual-activation navigation for a group of real focusable
 * controls. The caller supplies the rendered identities and selected entry;
 * this hook never selects, activates, or owns feature data.
 *
 * Ordinary groups enter at the selected valid item and use one sequential stop.
 * Ordinary row groups retain the last valid row for recovery and optional arrows;
 * every rendered row and its native controls remain in sequential DOM order.
 * Arrow keys move real focus in DOM order or the opted-in spatial layout; Tab and activation stay with
 * the existing sequential traversal and control activation owners.
 */
export interface RovingRowProps {
  readonly id?: string;
  readonly tabIndex: 0 | -1;
}

interface RovingNavigationOptions {
  /** Ordinary row groups expose all available rows and native controls to Tab.
   * Remember the last row across ordinary exit and a portaled menu's lifetime. */
  rowControls?: boolean;
  /** Explicit sequential admission, independent of nested row-control semantics. */
  sequential?: boolean;
  recoverFocus?: RovingFocusRecoveryOptions;
  /** The feature supplies hierarchy semantics; shared navigation owns eligibility and focus. */
  onHierarchyKey?(id: string, key: 'ArrowLeft' | 'ArrowRight', focusItem: (id: string) => void): void;
  /** A semantic composite (e.g. dates) resolves navigation from its own
   * identities, including destinations that require a new projection. */
  onNavigationKey?(id: string, key: string, shiftKey: boolean, focusItem: (id: string) => void): boolean;
}

export function useRovingNavigation(
  ids: readonly string[], selectedId: string, orientation: 'vertical' | 'horizontal' | 'spatial' = 'vertical',
  { rowControls = false, sequential = rowControls, onHierarchyKey, onNavigationKey, recoverFocus }: RovingNavigationOptions = {}
) {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const recovery = useRovingFocusRecovery(recoverFocus);
  const available = new Set(ids);
  const entryId = focusedId !== null && available.has(focusedId) ? focusedId
    : available.has(selectedId) ? selectedId : ids[0];
  const itemTabIndex = (id: string): 0 | -1 =>
    (sequential ? available.has(id) : id === entryId) ? 0 : -1;

  function onFocus(event: FocusEvent<HTMLDivElement>) {
    const item = rowControls ? ownedRovingRow(event.currentTarget, event.target)
      : ownedRovingItem(event.currentTarget, event.target);
    if (item) {
      setFocusedId(item.dataset.rovingNavigationItem ?? null);
      if (recoverFocus) recovery.remember(event.currentTarget, event.target, item.dataset.rovingNavigationItem);
    } else if (recoverFocus && event.target === event.currentTarget) {
      recovery.remember(event.currentTarget, event.currentTarget, undefined);
    } else if (event.currentTarget.contains(event.target)) {
      recovery.stop();
    }
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    // React can bubble events from portaled descendants. They do not own
    // this group's focus, nor may a nested group become one of its rows.
    if (!event.currentTarget.contains(event.target)) return;
    recovery.onBlur(event);
    if (rowControls) return;
    if (!ownedRovingItem(event.currentTarget, event.relatedTarget)) setFocusedId(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || isComposingKey(event.nativeEvent) || event.altKey || event.ctrlKey ||
        event.metaKey) return;
    const current = ownedRovingItem(event.currentTarget, event.target);
    // Selection may park focus on the actual group; never claim nested controls or rename fields.
    const parked = (rowControls || !!recoverFocus) && event.target === event.currentTarget;
    if (!current && !parked) return;
    if (event.shiftKey && !onNavigationKey) return;
    const key = orientation === 'horizontal'
      ? event.key === 'ArrowLeft' ? 'ArrowUp' : event.key === 'ArrowRight' ? 'ArrowDown'
        : event.key === 'Home' || event.key === 'End' ? event.key : undefined
      : ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) ? event.key as LinearNavigationKey : undefined;
    const spatial = orientation === 'spatial' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
      ? event.key as SpatialNavigationKey : undefined;
    const hierarchy = current && onHierarchyKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
      ? event.key : undefined;
    if (!key && !hierarchy && !spatial && !onNavigationKey) return;
    const items = rovingItems(event.currentTarget);
    if (!items.length || (current && !items.includes(current))) return;
    const focusItem = (id: string) => items.find(item => item.dataset.rovingNavigationItem === id)?.focus();
    if (onNavigationKey) {
      const id = current?.dataset.rovingNavigationItem ?? entryId;
      if (id && onNavigationKey(id, event.key, event.shiftKey, focusItem)) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (spatial) {
      const entry = items.find(item => item.dataset.rovingNavigationItem === entryId) ?? items[0]!;
      const destination = parked && spatial !== 'Home' && spatial !== 'End' ? entry
        : spatialDestination(items, current ?? entry, spatial, item => item.getBoundingClientRect());
      destination?.focus();
    } else if (hierarchy && current && onHierarchyKey) {
      onHierarchyKey(current.dataset.rovingNavigationItem!, hierarchy, focusItem);
    } else if (key) {
      const entry = items.find(item => item.dataset.rovingNavigationItem === entryId) ?? items[0];
      const destination = parked && (key === 'ArrowUp' || key === 'ArrowDown')
        ? entry : linearDestination(items, current ?? undefined, key, !rowControls);
      destination?.focus();
    }
  }

  return {
    groupProps: { 'data-roving-navigation': '', ...(recoverFocus ? { tabIndex: -1 } : {}), onFocus, onBlur, onKeyDown },
    rowProps: (id: string): RovingRowProps => ({
      id: available.has(id) ? id : undefined,
      tabIndex: itemTabIndex(id),
    }),
    itemProps: (id: string) => ({
      'data-roving-navigation-item': id,
      tabIndex: itemTabIndex(id),
    }),
  };
}
