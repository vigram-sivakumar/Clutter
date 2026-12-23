import React from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { List } from '../../../packages/ui/src/components/list/List.jsx';
import { useItemSelection } from '../../../packages/ui/src/interaction/useItemSelection';
import { SelectableLeading } from '../../../packages/ui/src/components/selectable-leading/SelectableLeading.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';

// An item's icon and its checkbox share one cell: the box shows on hover, stays while the item is checked, and shows on every
// item once any is checked (selection mode). A click on an item while selecting flips it instead of opening it.
const FRUIT = [
  { id: 'apple', emoji: '🍎', title: 'Apple' },
  { id: 'pear', emoji: '🍐', title: 'Pear' },
  { id: 'plum', emoji: '🍇', title: 'Plum' },
];

function Selectable() {
  const [opened, setOpened] = React.useState('');
  const selection = useItemSelection(FRUIT.map(item => item.id));
  const items = FRUIT.map(item => ({
    ...item,
    onOpen: () => setOpened(item.title),
    selection: {
      id: item.id, checked: selection.isChecked(item.id), active: selection.active, label: `Select ${item.title}`,
      onToggle: () => selection.toggle(item.id), onActivate: event => selection.handleItemClick(item.id, event),
    },
  }));
  // The list draws the icon; the selection swaps it for a box through the shared leading slot.
  return (
    <div style={{ width: 320 }} {...selection.scopeProps}>
      <List label="Fruit" items={items.map(item => ({ ...item, leading: <SwapIcon item={item} /> }))} />
      <output aria-live="polite">{opened}</output>
    </div>
  );
}

const SwapIcon = ({ item }) => <SelectableLeading leading={<AppIcon emoji={item.emoji} />} selection={item.selection} />;

export default { title: 'Components/SelectableLeading' };

export const Default = {
  render: () => <Selectable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvasElement.querySelector('[data-selecting]')).toBeNull();
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Select Apple' }));
    expect(canvasElement.querySelectorAll('[data-selecting="true"]')).toHaveLength(3);
    expect(canvasElement.querySelectorAll('[data-checked="true"]')).toHaveLength(1);
    // While selecting, a click on the row toggles it and does not open it.
    await userEvent.click(canvas.getByText('Pear'));
    expect(canvasElement.querySelectorAll('[data-checked="true"]')).toHaveLength(2);
    expect(canvas.getByRole('status')).toHaveTextContent('');
    await userEvent.keyboard('{Escape}');
    expect(canvasElement.querySelector('[data-selecting]')).toBeNull();
  },
};

export const Dark = { ...Default, globals: { theme: 'dark' }, play: undefined };
