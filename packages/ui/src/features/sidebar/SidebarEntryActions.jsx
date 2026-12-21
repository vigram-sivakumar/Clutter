import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenu } from '../../components/menu/OverflowMenu';

export function SidebarEntryActions({
  addLabel,
  onAdd,
  triggerRef,
  moreLabel = 'More actions',
  menu,
  active = false,
}) {
  return (
    <>
      {addLabel && (
        <Button size="xs" isIconOnly aria-label={addLabel} onClick={onAdd} disabled={!onAdd}>
          <AppIcon icon="plus" />
        </Button>
      )}
      <OverflowMenu
        {...menu}
        triggerRef={triggerRef}
        buttonSize="xs"
        alignment="start"
        handoffOpen={active}
        buttonProps={{ 'aria-label': moreLabel, isActive: menu.open || active }}
      />
    </>
  );
}
