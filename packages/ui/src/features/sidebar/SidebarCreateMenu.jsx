import React, { useRef, useState } from 'react';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildCreateMenu } from '../resource-actions/buildResourceMenu.ts';

export function SidebarCreateMenu({ onCreate, onNewFolder, onOpenToday }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const createMenu = buildCreateMenu({
    'new-note': onCreate,
    'open-todays-daily-note': onOpenToday,
    'new-folder': onNewFolder && (() => onNewFolder(trigger.current)),
  });

  return (
    <OverflowMenu
      {...createMenu}
      triggerRef={trigger}
      open={open}
      onOpenChange={setOpen}
      icon="notePencil"
      buttonSize="medium"
      side="top"
      alignment="end"
      buttonProps={{ 'aria-label': 'Create', title: 'Create', isActive: open }}
    />
  );
}
