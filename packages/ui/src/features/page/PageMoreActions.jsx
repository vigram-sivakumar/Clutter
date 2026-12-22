import React, { useRef, useState } from 'react';
import { useMenuHandoff } from '../../components/menu/useMenuHandoff';
import { useNoteIconPicker } from './useNoteIconPicker.jsx';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildPageMenu, buildResourceMenu } from '../resource-actions/buildResourceMenu.ts';

export function PageMoreActions({ resource, handlers, prepareIcon, onIconChange, onMove, onEdit }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const iconPicker = useNoteIconPicker({ resource, triggerRef, prepareIcon, onIconChange });
  const actions = { ...handlers,
    'edit': onEdit ? () => onEdit(resource.id, triggerRef.current) : undefined,
    'change-icon': iconPicker.openPicker && (() => handoff.openChild(iconPicker.openPicker)),
    'move-to': onMove && (() => handoff.openChild(context => onMove(resource.id, context))),
  };
  const menu = buildPageMenu(resource, actions);
  // Favorite is the star button, not a menu item; it still comes from the shared list.
  const starMenu = buildResourceMenu(resource, actions);
  const handoff = useMenuHandoff({ onOpenChange: setOpen }, triggerRef, 'end');
  const favorite = starMenu.items.find(item => item.id === 'toggle-favorite' && !item.disabled);

  return (
    <>
      {favorite && (
        <Button size="medium" isIconOnly aria-label={favorite.label} onClick={() => starMenu.onSelect(favorite.id)}>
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
        handoffOpen={handoff.active}
        buttonProps={{ isActive: open || handoff.active }}
      />
      {iconPicker.picker}
    </>
  );
}
