import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { ReorderList } from '../../../packages/ui/src/components/reorder-list/ReorderList.jsx';
import { MenuGroupTitle } from '../../../packages/ui/src/components/menu/MenuGroupTitle.tsx';
import { Table } from '../../../packages/ui/src/components/table/Table.jsx';
import { PROPERTY_IDS, propertyLabel } from '@clutter/core';
import { propertyIcon } from '../../../packages/ui/src/features/resource-actions/propertyIcons.mjs';
import { Case } from '../storyHelpers.jsx';

export default { title: 'Components/ReorderList', component: ReorderList };

// The registry's own properties and labels, so the story shows what a folder's Properties panel would hold.
const ALL = PROPERTY_IDS.map((id) => ({ id, label: propertyLabel(id), icon: propertyIcon(id) }));
const SHOWN = ['name', 'description', 'updated', 'cover'];

/** Story state: the order and the shown set. The real panel would save these through Core. */
function usePanelState(initialOrder = ALL.map((item) => item.id), initialShown = SHOWN) {
  const [order, setOrder] = useState(initialOrder);
  const [shown, setShown] = useState(initialShown);
  const items = order.map((id) => ({ id, label: propertyLabel(id), icon: propertyIcon(id), checked: shown.includes(id), locked: id === 'name' }));
  return {
    items, order, shown,
    onToggle: (id) => setShown((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id])),
    onReorder: (ids) => setOrder(ids),
  };
}

/** Presentation only: the menu surface a panel sits in, with its title row. */
const Panel = ({ children }) => (
  <div className="menu menu--medium">
    <MenuGroupTitle>Properties</MenuGroupTitle>
    {children}
  </div>
);

function Standalone() {
  const state = usePanelState();
  return <Panel><ReorderList label="Properties" items={state.items} onToggle={state.onToggle} onReorder={state.onReorder} /></Panel>;
}

export const Default = {
  render: () => <Standalone />,
};

export const Dark = { ...Default, globals: { theme: 'dark' } };

export const Variants = {
  render: () => {
    const items = ALL.map((item) => ({ ...item, checked: SHOWN.includes(item.id), locked: item.id === 'name' }));
    return (
      <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
        <Case name="toggle only (no onReorder: no handles, rows do not move)">
          <Panel><ReorderList label="Toggle only" items={items} onToggle={() => {}} /></Panel>
        </Case>
        <Case name="reorder only (no onToggle: rows do not toggle)">
          <Panel><ReorderList label="Reorder only" items={items.map(({ checked, ...item }) => item)} onReorder={() => {}} /></Panel>
        </Case>
        <Case name="read only (neither)">
          <Panel><ReorderList label="Read only" items={items} /></Panel>
        </Case>
      </div>
    );
  },
};

// The effect of the panel on a real Table: the columns follow the order and the shown set, as a folder's table would.
const SAMPLE = [
  { name: 'Fruit', created: 'Dec 2', updated: 'Dec 21', opened: 'Dec 22' },
  { name: 'Garden plan', created: 'Nov 28', updated: 'Dec 20', opened: 'Dec 20' },
  { name: 'Reading list', created: 'Oct 3', updated: 'Dec 14', opened: '' },
];
const WIDTH = { name: 'minmax(160px, 1fr)', cover: '110px' };

function WithPreview() {
  const state = usePanelState();
  // Description has no column (it is drawn under the title), so it is not a header.
  const columns = state.order.filter((id) => state.shown.includes(id) && id !== 'description')
    .map((id) => ({ id, label: propertyLabel(id), width: WIDTH[id] ?? 'max-content' }));
  const rows = SAMPLE.map((note) => ({ id: note.name, cells: { ...note, cover: undefined } }));
  return (
    <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
      <Panel><ReorderList label="Properties" items={state.items} onToggle={state.onToggle} onReorder={state.onReorder} /></Panel>
      <div style={{ width: 560 }}><Table label="Preview" columns={columns} rows={rows} /></div>
    </div>
  );
}

export const WithTablePreview = {
  render: () => <WithPreview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const headers = () => canvas.getAllByRole('columnheader').map((header) => header.textContent);
    const labels = () => within(canvas.getByRole('group', { name: 'Properties' })).getAllByRole('checkbox').map((row) => row.textContent);
    expect(headers()).toEqual(['Name', 'Last edited', 'Cover image']);
    // Showing a property adds its column in the property's place.
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Created' }));
    expect(headers()).toEqual(['Name', 'Created', 'Last edited', 'Cover image']);
    // Name is locked: it cannot be switched off, but it can be moved.
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Name' }));
    expect(headers()).toContain('Name');
    // Alt+ArrowUp / Alt+ArrowDown moves the focused row; the columns follow and focus stays on the row.
    canvas.getByRole('checkbox', { name: 'Cover image' }).focus();
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    expect(labels()).toEqual(['Name', 'Description', 'Created', 'Last edited', 'Cover image', 'Last opened']);
    await userEvent.keyboard('{Alt>}{ArrowUp}{ArrowUp}{ArrowUp}{/Alt}');
    expect(labels()).toEqual(['Name', 'Cover image', 'Description', 'Created', 'Last edited', 'Last opened']);
    expect(headers()).toEqual(['Name', 'Cover image', 'Created', 'Last edited']);
    expect(canvas.getByRole('checkbox', { name: 'Cover image' })).toHaveFocus();
    // Name is movable too: a row can go above it, and Name can go down.
    await userEvent.keyboard('{Alt>}{ArrowUp}{ArrowUp}{/Alt}');
    expect(labels().slice(0, 2)).toEqual(['Cover image', 'Name']);
    expect(headers()).toEqual(['Cover image', 'Name', 'Created', 'Last edited']);
    canvas.getByRole('checkbox', { name: 'Name' }).focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(labels()).toEqual(['Cover image', 'Description', 'Name', 'Created', 'Last edited', 'Last opened']);
    expect(headers()).toEqual(['Cover image', 'Name', 'Created', 'Last edited']);
  },
};
