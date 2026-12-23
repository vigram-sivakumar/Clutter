import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Overlay } from '../overlay/Overlay';
import { OverflowMenuBody } from '../menu/OverflowMenu';
import { MenuPointAnchor } from '../menu/MenuAnchor';

/** Text the platform's own menu keeps (a rename in progress, a field): a right-click there opens no menu of ours. */
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/**
 * A right-click menu for any element, with the same items, submenus, keyboard and focus behavior as the "More actions" menu
 * (it is that menu's body, opened at the pointer). `const { show, element } = useContextMenu()`: render `element` once, and give
 * each target `onContextMenu={event => show(event, { items, onSelect, menuLabel })}`. `items` and `onSelect` are what
 * `buildResourceMenu` returns. The menu opens at the pointer (at the target's corner for a keyboard-invoked menu), closes on
 * choosing, Escape or an outside click, and returns focus to the target. A target the caller leaves `show` out of, or
 * one with no items, keeps the platform's own menu. The target carries `data-context-open` while its menu is open.
 */
export function useContextMenu() {
  const [request, setRequest] = useState(null);
  const anchorRef = useRef(null);
  const returnRef = useRef(null);
  const suppressReturnFocusRef = useRef(false);

  const show = useCallback((event, menu) => {
    if (!menu || menu.items.length === 0) return;
    const target = event.target;
    // A portaled menu's events bubble through the React tree; only this target's own DOM counts.
    if (!event.currentTarget.contains(target) || target.closest?.(EDITABLE)) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    // A keyboard-invoked context menu has no pointer: open at the target's corner.
    const keyboard = event.clientX === 0 && event.clientY === 0 && event.detail === 0;
    returnRef.current = event.currentTarget;
    setRequest({ point: { x: keyboard ? rect.left : event.clientX, y: keyboard ? rect.bottom : event.clientY }, ...menu });
  }, []);
  const close = useCallback(() => setRequest(null), []);
  // The item the menu was opened on shows it while the menu is open (`data-context-open`; each item's stylesheet gives it the
  // accent tint a checked item has), so it is clear what the menu acts on.
  useEffect(() => {
    const target = request ? returnRef.current : null;
    if (!target) return undefined;
    target.setAttribute('data-context-open', '');
    return () => target.removeAttribute('data-context-open');
  }, [request]);

  const element = request && (
    <>
      <MenuPointAnchor point={request.point} anchorRef={anchorRef} />
      <Overlay open onClose={close} anchorRef={anchorRef} returnFocusRef={returnRef} side="bottom" alignment="start" offset={0}
        suppressReturnFocusRef={suppressReturnFocusRef}>
        <OverflowMenuBody items={request.items} menuLabel={request.menuLabel} onSelect={request.onSelect}
          onOpenChange={open => { if (!open) close(); }} suppressReturnFocusRef={suppressReturnFocusRef} />
      </Overlay>
    </>
  );
  return { show, element };
}
