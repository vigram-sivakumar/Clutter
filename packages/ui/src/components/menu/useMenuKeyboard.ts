import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { allowsInputCommand } from '../../interaction/keyboardEvent';
import { isFocusAvailable } from '../../interaction/focusAvailability';
import {
  focusNeighbours,
  linearDestination,
} from '../../interaction/focusNavigation';

const LIST = '[data-active-navigation]';
const ITEM = '[role="menuitem"], [role="menuitemcheckbox"]';

interface UseMenuKeyboardOptions {
  onArrowRight?: (activeId: string | undefined) => void;
  onArrowLeft?: () => void;
  /** Undefined starts neutral, null prefers first, a string prefers that
   * item when available. Filtered results re-resolve on projection change. */
  preferredActiveId?: string | null;
  /** Ordinary menus retain a surviving active identity across updates;
   * input-driven results retain the existing live preference policy. */
  reconciliation?: 'retain' | 'prefer';
}

interface Projection {
  ids: string[];
  preference: string | null | undefined;
  policy: 'retain' | 'prefer';
}

export function useMenuKeyboard(
  menuRef: RefObject<HTMLDivElement | null>,
  {
    onArrowRight,
    onArrowLeft,
    preferredActiveId,
    reconciliation = 'prefer',
  }: UseMenuKeyboardOptions = {}
) {
  const [activeId, updateActiveId] = useState<string>();
  const projection = useRef<Projection | undefined>(undefined);
  const getItems = useCallback(() => {
    const root = menuRef.current;
    return root
      ? Array.from(root.querySelectorAll<HTMLElement>(ITEM)).filter(
          (item) =>
            item.id && item.closest(LIST) === root && isFocusAvailable(item)
        )
      : [];
  }, [menuRef]);

  const setActiveId = useCallback(
    (id: string | undefined) => {
      if (id === undefined || getItems().some((item) => item.id === id))
        updateActiveId(id);
    },
    [getItems]
  );

  // Reconcile after the overlay's layout registration and portal attachment.
  // A newly mounted child can otherwise be measured before its layer is eligible.
  useEffect(() => {
    const root = menuRef.current;
    function reconcile() {
      // A temporarily suspended layer is not an empty list. Its own
      // active identity remains meaningful when interaction resumes.
      if (root && !isFocusAvailable(root)) return;
      const ids = getItems().map((item) => item.id);
      const previous = projection.current;
      const preferenceChanged =
        !previous ||
        previous.preference !== preferredActiveId ||
        previous.policy !== reconciliation;
      const changed =
        !previous ||
        ids.length !== previous.ids.length ||
        ids.some((id, index) => id !== previous.ids[index]);
      projection.current = {
        ids,
        preference: preferredActiveId,
        policy: reconciliation,
      };
      const preferred =
        preferredActiveId === undefined
          ? undefined
          : preferredActiveId !== null && ids.includes(preferredActiveId)
            ? preferredActiveId
            : ids[0];

      // Reconciliation is not activation, selection, or a focus transfer.
      // A functional update respects a newer explicit navigation update.
      if (
        !preferenceChanged &&
        !changed &&
        (!activeId || ids.includes(activeId))
      )
        return;
      updateActiveId((current) => {
        // A key can navigate the committed list before its first passive
        // reconciliation. Do not replace that live intent with the mount
        // preference; later preference changes retain their existing policy.
        if (!previous && current && ids.includes(current)) return current;
        if (preferenceChanged)
          return preferredActiveId !== undefined
            ? preferred
            : current && ids.includes(current)
              ? current
              : undefined;
        if (reconciliation === 'prefer') {
          if (preferredActiveId !== undefined && changed) return preferred;
          return current && ids.includes(current) ? current : undefined;
        }
        if (current && ids.includes(current)) return current;
        if (current) {
          return (
            focusNeighbours(previous?.ids ?? [], current).find((id) =>
              ids.includes(id)
            ) ?? ids[0]
          );
        }
        // A neutral pointer opening remains neutral. If a keyboard-opened
        // menu initially had no eligible rows, use its entry preference
        // when rows first become available.
        return previous?.ids.length === 0 ? preferred : undefined;
      });
    }
    reconcile();
    if (!root) return;
    // Observe only the owned list, not the document. A child can change
    // visibility/availability independently of its parent's React render.
    const observer = new MutationObserver(reconcile);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'hidden',
        'aria-hidden',
        'disabled',
        'aria-disabled',
        'inert',
        'class',
        'style',
      ],
    });
    return () => observer.disconnect();
  });

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const items = getItems();
      const current = items.find((item) => item.id === activeId);
      function consume() {
        event.preventDefault();
        // React portal ancestry is not DOM interaction ownership.
        event.stopPropagation();
      }
      switch (event.key) {
        case 'ArrowDown':
        case 'ArrowUp':
        case 'Home':
        case 'End':
          if (!items.length) return;
          consume();
          updateActiveId(linearDestination(items, current, event.key)?.id);
          return;
        case 'Enter':
        case ' ':
          if (!items.length) return;
          consume();
          current?.click();
          return;
        case 'ArrowRight':
          if (onArrowRight && items.length) {
            consume();
            onArrowRight(current?.id);
          }
          return;
        case 'ArrowLeft':
          // Returning from a submenu is valid even if all its rows vanish.
          if (onArrowLeft) {
            consume();
            onArrowLeft();
          }
          return;
        default:
          return;
      }
    },
    [activeId, getItems, onArrowLeft, onArrowRight]
  );

  const handleInputKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      if (!allowsInputCommand(event)) return false;
      if (
        event.key !== 'ArrowDown' &&
        event.key !== 'ArrowUp' &&
        event.key !== 'Enter'
      )
        return false;
      handleKeyDown(event);
      return true;
    },
    [handleKeyDown]
  );

  return {
    // The actual list boundary is independent of its presentation role.
    listProps: { 'data-active-navigation': '' },
    activeId,
    setActiveId,
    handleKeyDown,
    handleInputKeyDown,
  };
}
