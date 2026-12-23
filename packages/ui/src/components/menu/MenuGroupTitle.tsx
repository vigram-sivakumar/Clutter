import React from 'react';
import type { ReactNode } from 'react';

import { Entry } from '../entry/Entry.jsx';
import { RoundIconButton } from '../button/RoundIconButton';

export interface MenuGroupTitleProps {
  readonly children: ReactNode;
  /** Independently-clickable content pinned to the right edge (e.g. a dismiss button) — `Entry`'s own `trailing` slot, reused as-is. */
  readonly trailing?: ReactNode;
  /** Draws the one dismiss control every menu panel and picker shares (`RoundIconButton`: round, filled, dismiss icon) in the trailing slot. Use this, not a custom button in `trailing`. */
  readonly onDismiss?: () => void;
  /** The dismiss button's name; "Dismiss" by default. */
  readonly dismissLabel?: string;
}

/**
 * A non-interactive menu header row — visually and structurally an
 * `Entry` (so it aligns with `MenuItem` rows below it for free: same
 * height, same horizontal inset, same `trailing`-pinned-right layout via
 * `Entry`'s own `flex: 1` content column), but deliberately NOT a
 * `MenuItem`. A title isn't a choice a user makes: no `role="menuitem"`,
 * no `id` participating in `useMenuKeyboard`'s roving-active-item
 * bookkeeping, no click handler, no hover highlight. `Entry`'s own
 * default behavior already gives this for free — `role`/`tabIndex`
 * default to `undefined` and the `entry-interactive`/hover-background
 * class never applies when no `onClick` prop is passed — so this
 * component is deliberately a thin wrapper, not a parallel
 * reimplementation of anything `MenuItem` already owns.
 */
export function MenuGroupTitle({ children, trailing, onDismiss, dismissLabel = 'Dismiss' }: MenuGroupTitleProps) {
  return (
    <Entry className="menu__group-title"
      trailing={onDismiss ? <RoundIconButton icon="dismiss" aria-label={dismissLabel} onClick={onDismiss} /> : trailing}>
      {children}
    </Entry>
  );
}
