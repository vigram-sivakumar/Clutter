import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenu } from '../../components/menu/OverflowMenu';

export function SidebarEntryActions({
  addLabel,
  moreLabel = 'More actions',
  menu,
}) {
  return (
    <>
      {addLabel && (
        <Button size="xs" isIconOnly aria-label={addLabel} disabled>
          <AppIcon icon="plus" />
        </Button>
      )}
      <OverflowMenu
        {...menu}
        buttonSize="xs"
        alignment="start"
        buttonProps={{ 'aria-label': moreLabel }}
      />
    </>
  );
}
