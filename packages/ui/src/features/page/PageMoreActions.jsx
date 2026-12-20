import React, { useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildResourceMenu } from '../resource-actions/buildResourceMenu.ts';

export function PageMoreActions({ resource, handlers }) {
  const [open, setOpen] = useState(false);
  const menu = buildResourceMenu(resource, handlers);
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
        open={open}
        onOpenChange={setOpen}
        menuLabel="Page actions"
        buttonSize="medium"
        buttonProps={{ isActive: open }}
      />
    </>
  );
}
