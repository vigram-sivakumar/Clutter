import React from 'react';
import { useMenuContext } from './menuContext';
import { Entry } from '../entry/Entry.jsx';

type EntryProps = React.ComponentProps<typeof Entry>;
import { useId } from 'react';
import { ownsActivationTarget } from '../../interaction/buildActivationProps';
export interface MenuItemProps extends EntryProps {
  variant?: 'default' | 'muted' | 'danger';
}

export function MenuItem({
  variant = 'default',
  id: idProp,
  children,
  ...props
}: MenuItemProps) {
  const generatedId = useId();
  // A caller that needs to correlate keyboard activity back to a specific
  // item (OverflowMenu resolving ArrowRight against its own item configs)
  // supplies a stable id itself; everyone else keeps the auto-generated one.
  const id = idProp ?? generatedId;
  const { activeId, setActiveId } = useMenuContext();
  const unavailable = props.disabled || !props.onClick;
  const isKeyboardActive = !unavailable && activeId === id;
  return (
    <Entry
      className={['menu__item', `menu__item--${variant}`]
        .filter(Boolean)
        .join(' ')}
      id={id}
      role="menuitem"
      // The keyboard-navigated item should look hovered, the same
      // mechanism a sidebar row's open menu uses to stay visibly hovered —
      // one "force the hover appearance" concept, not two.
      forceHover={isKeyboardActive}
      {...props}
      // A menu is an active-descendant composite: only its container (or
      // the external search input) participates in sequential navigation.
      tabIndex={-1}
      aria-disabled={unavailable || undefined}
      onMouseDown={(event) => {
        props.onMouseDown?.(event);
        // A pointer choice that keeps the menu open must not move DOM
        // focus off its container/input. Nested native controls own their
        // own focus; click activation remains unchanged.
        if (
          event.button === 0 &&
          ownsActivationTarget(event.currentTarget, event.target)
        ) {
          event.preventDefault();
        }
      }}
      onMouseEnter={(event) => {
        if (!unavailable) setActiveId(id);
        props.onMouseEnter?.(event);
      }}
    >
      <span className="menu__item-label">{children}</span>
    </Entry>
  );
}
