import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { OverflowMenuProps } from './OverflowMenu';
import type { OverlayAlignment } from '../overlay/Overlay.types';
import { captureOverlayHandoff } from '../overlay/hooks/useOverlayMorph';
import { beginOverlayHandoff, endOverlayHandoff } from '../overlay/hooks/overlayOpenedBy';

export interface MenuHandoff {
  /** What the picker is placed against: the invoking control, or the point a right-click menu opened at. */
  trigger: HTMLElement;
  alignment: OverlayAlignment;
  /** The menu's own gap to `trigger`, when it is not the Overlay default. */
  offset?: number;
  /** Where focus returns when `trigger` cannot take it (a right-click point): the item the menu acts on. */
  returnFocus?: HTMLElement;
  onClose: () => void;
  onEscape: () => void;
}

/** Keep the invoking control stable while a picker replaces its menu.
 * Overlay still owns geometry, Escape admission and focus restoration. */
export function useMenuHandoff(
  menu: Pick<OverflowMenuProps, 'onOpenChange'>,
  triggerRef: RefObject<HTMLElement>,
  alignment: OverlayAlignment = 'start',
  { offset, returnFocusRef }: { offset?: number; returnFocusRef?: RefObject<HTMLElement> } = {}
) {
  const [active, setActive] = useState(false);
  const opening = useRef<object | null>(null);
  function openChild(show: (context: MenuHandoff) => void | boolean) {
    const trigger = triggerRef.current;
    if (!trigger?.isConnected) return;
    const token = {};
    opening.current = token;
    setActive(true);
    captureOverlayHandoff(trigger);
    beginOverlayHandoff(trigger);
    const finish = (back: boolean) => {
      if (opening.current !== token) return;
      opening.current = null;
      setActive(false);
      endOverlayHandoff(trigger, back && trigger.isConnected);
      if (back && trigger.isConnected) {
        captureOverlayHandoff(trigger);
        menu.onOpenChange(true);
      }
    };
    const opened = show({ trigger, alignment, offset, returnFocus: returnFocusRef?.current ?? undefined, onClose: () => finish(false), onEscape: () => finish(true) });
    if (opened === false) finish(false);
  }
  return { active, openChild };
}
