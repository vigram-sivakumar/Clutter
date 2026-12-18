import React, { useState } from 'react';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildCreateMenu } from '../resource-actions/buildResourceMenu.ts';

export function SidebarCreateMenu({ onCreate }) {
  const [open, setOpen] = useState(false);
  const createMenu = buildCreateMenu({ 'new-note': onCreate });

  return (
    <OverflowMenu
      {...createMenu}
      open={open}
      onOpenChange={setOpen}
      icon="notePencil"
      buttonSize="medium"
      alignment="start"
      buttonProps={{ 'aria-label': 'Create', title: 'Create', isActive: open }}
    />
  );
}
