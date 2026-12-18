import React, { useState } from 'react';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildResourceMenu } from '../resource-actions/buildResourceMenu.ts';

export function PageMoreActions({ resource }) {
  const [open, setOpen] = useState(false);
  const menu = buildResourceMenu(resource);

  return (
    <OverflowMenu
      {...menu}
      open={open}
      onOpenChange={setOpen}
      menuLabel="Page actions"
      buttonSize="medium"
      buttonProps={{ isActive: open }}
    />
  );
}
