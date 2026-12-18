import React, { useState } from 'react';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildHelpMenu } from '../resource-actions/buildResourceMenu.ts';

const helpMenu = buildHelpMenu();

export function SidebarHelpMenu() {
  const [open, setOpen] = useState(false);

  return (
    <OverflowMenu
      {...helpMenu}
      open={open}
      onOpenChange={setOpen}
      icon="question"
      buttonSize="medium"
      side="top"
      alignment="start"
      buttonProps={{ 'aria-label': helpMenu.menuLabel, isActive: open }}
    />
  );
}
