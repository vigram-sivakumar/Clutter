import React, { useState } from 'react';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildCreateMenu } from '../resource-actions/buildResourceMenu.ts';

const createMenu = buildCreateMenu();

export function SidebarCreateMenu() {
  const [open, setOpen] = useState(false);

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
