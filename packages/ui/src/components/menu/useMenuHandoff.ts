import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { OverflowMenuProps } from './OverflowMenu';
import type { OverlayAlignment } from '../overlay/Overlay.types';
import { captureOverlayHandoff } from '../overlay/hooks/useOverlayMorph';

export interface MenuHandoff {
  trigger: HTMLButtonElement;
  alignment: OverlayAlignment;
  onClose: () => void;
  onEscape: () => void;
}

/** Keep the invoking control stable while a picker replaces its menu.
 * Overlay still owns geometry, Escape admission and focus restoration. */
export function useMenuHandoff(
  menu: Pick<OverflowMenuProps, 'onOpenChange'>,
  triggerRef: RefObject<HTMLButtonElement>,
  alignment: OverlayAlignment = 'start'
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
    const finish = (back: boolean) => {
      if (opening.current !== token) return;
      opening.current = null;
      setActive(false);
      if (back && trigger.isConnected) {
        captureOverlayHandoff(trigger);
        menu.onOpenChange(true);
      }
    };
    const opened = show({ trigger, alignment, onClose: () => finish(false), onEscape: () => finish(true) });
    if (opened === false) finish(false);
  }
  return { active, openChild };
}
