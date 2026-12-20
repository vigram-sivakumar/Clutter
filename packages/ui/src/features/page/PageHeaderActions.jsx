import React from 'react';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildPageHeaderMenu } from '../resource-actions/buildResourceMenu.ts';

export function PageHeaderActions({ resource, handlers, hasCover, hasDescription, triggerRef, open, onOpenChange }) {

  return (
    <OverflowMenu
      {...buildPageHeaderMenu(resource, handlers, hasCover, hasDescription)}
      triggerRef={triggerRef}
      open={open}
      onOpenChange={onOpenChange}
      alignment="start"
      icon="moreHorizontal"
      buttonSize="large"
      menuLabel="Title section actions"
      buttonProps={{
        className: 'page-header-controls__menu',
        variant: 'outline-fill',
        'aria-label': 'More actions',
        isActive: open,
      }}
    />
  );
}
