import React from 'react';
import { Menu } from '../../../packages/ui/src/components/menu/Menu';
import { MenuItem } from '../../../packages/ui/src/components/menu/MenuItem';
import { MenuGroupTitle } from '../../../packages/ui/src/components/menu/MenuGroupTitle';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { Case } from '../storyHelpers.jsx';

export default { title: 'Components/Menu parts' };

// Menu, MenuItem and MenuGroupTitle rendered in place; OverflowMenu stories cover them inside an overlay.
function Surface({ size, children }) {
  return (
    <Case name={`size="${size}"`}>
      <div style={{ width: 240 }}><Menu size={size} autoFocus={false} aria-label={`${size} menu`}>{children}</Menu></div>
    </Case>
  );
}

const rows = (
  <>
    <MenuGroupTitle>Group title</MenuGroupTitle>
    <MenuItem leading={<AppIcon icon="note" />} onClick={() => {}}>Default</MenuItem>
    <MenuItem variant="muted" onClick={() => {}}>Muted</MenuItem>
    <MenuItem variant="danger" leading={<AppIcon icon="trash" />} onClick={() => {}}>Danger</MenuItem>
    <MenuItem selected onClick={() => {}}>Selected</MenuItem>
    <MenuItem disabled onClick={() => {}}>Disabled</MenuItem>
    <MenuItem trailing="Meta" onClick={() => {}}>With trailing</MenuItem>
  </>
);

export const Sizes = {
  render: () => (
    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
      {['small', 'medium', 'large'].map((size) => <Surface key={size} size={size}>{rows}</Surface>)}
    </div>
  ),
};

export const GroupTitleWithAction = {
  render: () => (
    <div style={{ width: 240 }}>
      <Menu autoFocus={false} aria-label="Titled menu">
        <MenuGroupTitle trailing={<Button isIconOnly size="xs" aria-label="Close panel"><AppIcon icon="dismiss" /></Button>}>
          Sort by
        </MenuGroupTitle>
        <MenuItem onClick={() => {}}>Name</MenuItem>
      </Menu>
    </div>
  ),
};
