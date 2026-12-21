import React, { useState } from 'react';
import { OverflowMenu } from '../../../packages/ui/src/components/menu/OverflowMenu';

const items = [
  { id: 'rename', label: 'Rename' },
  {
    id: 'sort',
    label: 'Sort by',
    panel: { title: 'Sort by', items: [{ id: 'name', label: 'Name' }] },
  },
  { id: 'trash', label: 'Move to Trash', variant: 'danger' },
];

function MenuExample() {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState('');
  return (
    <div style={{ minHeight: '240px', padding: '16px' }}>
      <OverflowMenu
        open={open}
        onOpenChange={setOpen}
        items={items}
        onSelect={setSelection}
        menuLabel="More actions"
        alignment="start"
      />
      <output aria-live="polite">{selection}</output>
    </div>
  );
}

export default { title: 'Components/OverflowMenu', component: OverflowMenu };

export const Panel = { render: () => <MenuExample /> };
export const Dark = { ...Panel, globals: { theme: 'dark' } };
