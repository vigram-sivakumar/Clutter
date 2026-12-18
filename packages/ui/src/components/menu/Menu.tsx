import React from 'react';
import { useEffect, useRef } from 'react';
import type { HTMLAttributes, ReactNode, RefObject } from 'react';

import { MenuContext } from './menuContext';
import { useMenuKeyboard } from './useMenuKeyboard';
import { useOverlayBackAction } from '../overlay/OverlayBackContext';
import { getLastInputModality } from '../../interaction/inputModality';
import { isComposingKey } from '../../interaction/keyboardEvent';

interface MenuProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  size?: 'small' | 'medium' | 'large';
  /**
   * Lets a caller hold onto this menu's own container — e.g. a submenu
   * returning keyboard ownership to its parent Menu on ArrowLeft/Escape
   * needs something focusable to hand focus back to. Same
   * controlled-ref-with-internal-fallback shape as OverflowMenu's own
   * `triggerRef`.
   */
  menuRef?: RefObject<HTMLDivElement>;
  /** See useMenuKeyboard's own doc comment — only ever supplied by OverflowMenu. */
  onArrowRight?: (activeId: string | undefined) => void;
  onArrowLeft?: () => void;
  /** An intentional replacement view returns to its parent before Escape closes the overlay. */
  onBack?: () => void;
  /**
   * Whether `Menu` focuses its own container on mount. Defaults to `true`
   * — every existing caller (`OverflowMenuBody`, `OverflowSubmenuTrigger`,
   * `Breadcrumbs`, `ImageOptionsMenu`) wants this unchanged, so it's opt
   * *out*, not opt-in. Set `false` when the caller needs something else
   * to hold initial focus instead (e.g. a search input rendered as this
   * menu's own child) — `Menu` still provides the full keyboard/roving-
   * active-item system via `MenuContext` either way; this only concerns
   * where DOM focus lands on open. Deliberately a plain boolean, not a
   * richer "focus target" API: `Menu` doesn't need to know *what* the
   * caller focuses instead, only that it should step out of the way — a
   * target-ref API would solve a need nobody has yet.
   */
  autoFocus?: boolean;
  /** Ordinary keyboard-opened menus start at the first available item.
   * True choice menus may name their current item. Input-driven views
   * retain their existing live preference (undefined is neutral). */
  preferredActiveId?: string | null;
  /** Automatic prompts and hover-opened submenus deliberately start
   * neutral even if the most recent input was a key. Ordinary menus
   * should omit this option. */
  initialActive?: 'auto' | 'neutral';
}

export function Menu({
  children,
  size = 'small',
  menuRef: externalMenuRef,
  onArrowRight,
  onArrowLeft,
  onBack,
  autoFocus = true,
  preferredActiveId,
  initialActive = 'auto',
  className,
  ...props
}: MenuProps) {
  const internalMenuRef = useRef<HTMLDivElement>(null);
  const menuRef = externalMenuRef ?? internalMenuRef;

  const openedByKeyboard = useRef(getLastInputModality() === 'keyboard');
  const preference = !autoFocus
    ? preferredActiveId
    : initialActive === 'auto' && openedByKeyboard.current
      ? (preferredActiveId ?? null)
      : undefined;
  useOverlayBackAction(onBack);
  const keyboard = useMenuKeyboard(menuRef, {
    onArrowRight,
    onArrowLeft: onBack ?? onArrowLeft,
    preferredActiveId: preference,
    reconciliation: autoFocus ? 'retain' : 'prefer',
  });

  useEffect(() => {
    if (autoFocus) {
      menuRef.current?.focus();
    }
    // menuRef is a stable ref object (identity never changes across
    // renders), so it's safe to omit — only autoFocus actually gates
    // whether this effect does anything, and it's the one dependency that
    // can meaningfully change across this component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  return (
    <MenuContext.Provider value={keyboard}>
      <div
        {...props}
        {...keyboard.listProps}
        ref={menuRef}
        role="menu"
        className={['menu', `menu--${size}`, className]
          .filter(Boolean)
          .join(' ')}
        tabIndex={autoFocus ? 0 : -1}
        aria-activedescendant={autoFocus ? keyboard.activeId : undefined}
        onKeyDown={(event) => {
          // Input-driven views use the same input adapter as Search,
          // PickerList and property suggestions. Native Back/clear
          // buttons and portaled events retain their own owners.
          if (!autoFocus) {
            if (
              event.target instanceof HTMLInputElement &&
              event.currentTarget.contains(event.target)
            )
              keyboard.handleInputKeyDown(event);
            return;
          }
          // A nested native control owns its own activation.
          if (
            event.target !== event.currentTarget ||
            event.defaultPrevented ||
            isComposingKey(event.nativeEvent) ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey
          )
            return;
          if (event.repeat && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          keyboard.handleKeyDown(event);
        }}
      >
        {children}
      </div>
    </MenuContext.Provider>
  );
}
