import React, { useRef, useState } from 'react';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { useMenuHandoff } from '../../components/menu/useMenuHandoff';
import { buildPageHeaderMenu } from '../resource-actions/buildResourceMenu.ts';

// Actions that open a picker hand off from this menu: Escape in the picker returns here, like every resource menu.
const pickerActions = ['add-cover-image', 'change-icon'];

export function PageHeaderActions({ resource, handlers, hasCover, hasDescription, triggerRef, profile }) {
  const [open, setOpen] = useState(false);
  const ownTrigger = useRef(null);
  const trigger = triggerRef ?? ownTrigger;
  const handoff = useMenuHandoff({ onOpenChange: setOpen }, trigger, 'start');
  const menuHandlers = { ...handlers };
  for (const id of pickerActions) {
    if (handlers[id]) menuHandlers[id] = () => handoff.openChild(handlers[id]);
  }

  const menu = buildPageHeaderMenu(resource, menuHandlers, hasCover, hasDescription, profile);
  // Nothing to offer (every item already lives on the page), so there is no button.
  if (!menu.items.length) return null;
  return (
    <OverflowMenu
      {...menu}
      triggerRef={trigger}
      open={open}
      onOpenChange={setOpen}
      alignment="start"
      handoffOpen={handoff.active}
      icon="moreHorizontal"
      buttonSize="large"
      menuLabel="Title section actions"
      buttonProps={{
        className: 'page-header-controls__menu',
        variant: 'outline-fill',
        'aria-label': 'Title section actions',
        title: 'Title section actions',
        isActive: open || handoff.active,
      }}
    />
  );
}
