import React, { useRef, useState } from 'react';
import { useNoteIconPicker } from './useNoteIconPicker.jsx';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildResourceMenu } from '../resource-actions/buildResourceMenu.ts';

export function PageMoreActions({ resource, handlers, prepareIcon, onIconChange }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const iconPicker = useNoteIconPicker({ resource, triggerRef, prepareIcon, onIconChange });
  const menu = buildResourceMenu(resource, { ...handlers, 'change-icon': iconPicker.openPicker });
  const favorite = menu.items.find(item => item.id === 'toggle-favorite' && !item.disabled);

  return (
    <>
      {favorite && (
        <Button size="medium" isIconOnly aria-label={favorite.label} onClick={() => menu.onSelect(favorite.id)}>
          <AppIcon icon={favorite.icon} />
        </Button>
      )}
      <OverflowMenu
        {...menu}
        triggerRef={triggerRef}
        open={open}
        onOpenChange={setOpen}
        menuLabel="Page actions"
        buttonSize="medium"
        buttonProps={{ isActive: open || iconPicker.open }}
      />
      {iconPicker.picker}
    </>
  );
}
