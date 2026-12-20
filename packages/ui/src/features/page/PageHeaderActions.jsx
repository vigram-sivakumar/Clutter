import React, { useState } from 'react';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildPageHeaderMenu } from '../resource-actions/buildResourceMenu.ts';

export function PageHeaderActions({ resource, handlers, hasCover, hasDescription, triggerRef }) {
  const [open, setOpen] = useState(false);

  return (
    <OverflowMenu
      {...buildPageHeaderMenu(resource, handlers, hasCover, hasDescription)}
      triggerRef={triggerRef}
      open={open}
      onOpenChange={setOpen}
      alignment="start"
      icon="moreHorizontal"
      buttonSize="large"
      menuLabel="Title section actions"
      buttonProps={{
        className: 'page-header-controls__menu',
        variant: 'outline-fill',
        'aria-label': 'Title section actions',
        title: 'Title section actions',
        isActive: open,
      }}
    />
  );
}
