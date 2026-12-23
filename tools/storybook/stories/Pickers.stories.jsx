import React, { useRef, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { PickerList } from '../../../packages/ui/src/components/picker-list/PickerList';
import { PickerCard } from '../../../packages/ui/src/components/picker-card/PickerCard';
import { MoveDestinationPicker } from '../../../packages/ui/src/components/move-destination-picker/MoveDestinationPicker';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { OverlayStage } from '../storyHelpers.jsx';

export default { title: 'Components/Pickers' };

const folders = [
  { id: 'home', title: 'Home', level: 0, parentId: null, isRoot: true, secondaryLabel: 'Personal' },
  { id: 'work', title: 'Work', level: 1, parentId: 'home', emoji: '🥕' },
  { id: 'plans', title: 'Plans', level: 2, parentId: 'work' },
  { id: 'recipes', title: 'Recipes', level: 1, parentId: 'home', emoji: '🍅' },
  { id: 'archive', title: 'Archive', level: 1, parentId: 'home', pill: 'Default' },
];
const notes = [
  { id: 'n1', title: 'Grocery list', level: 0, parentId: null, ancestors: [{ id: 'recipes', title: 'Recipes' }], section: 'Recent' },
  { id: 'n2', title: 'Weekly plan', level: 0, parentId: null, ancestors: [{ id: 'work', title: 'Work' }], section: 'Recent' },
  { id: 'n3', title: 'Pasta', level: 0, parentId: null, ancestors: [{ id: 'recipes', title: 'Recipes' }], section: 'All notes' },
  { id: 'n4', title: 'Soup', level: 0, parentId: null, ancestors: [{ id: 'recipes', title: 'Recipes' }], section: 'All notes' },
  { id: 'n5', title: 'Salad', level: 0, parentId: null, ancestors: [{ id: 'recipes', title: 'Recipes' }], section: 'All notes' },
];

const Frame = ({ children }) => <div style={{ width: 320, height: 360, display: 'grid' }}>{children}</div>;

export const FolderTree = {
  render: () => <Frame><PickerList items={folders} onSelect={() => {}} /></Frame>,
};
export const FlatNotesWithSections = {
  render: () => <Frame><PickerList items={notes} leadingIcon="note" showPath sectionLimit={2} onSelect={() => {}} /></Frame>,
};
export const EmptyAndStatus = {
  render: () => <Frame><PickerList items={[]} status="No folders" onSelect={() => {}} /></Frame>,
};

export const SearchFiltersAndSelects = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Frame><PickerList items={folders} onSelect={onSelect} /></Frame>,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByRole('searchbox');
    await userEvent.type(search, 'plans');
    const row = await canvas.findByRole('menuitem', { name: /Plans/ });
    await userEvent.click(row);
    expect(args.onSelect).toHaveBeenCalledTimes(1);
    expect(args.onSelect.mock.calls[0][0].id).toBe('plans');
  },
};

export const KeyboardSelection = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Frame><PickerList items={folders} onSelect={onSelect} /></Frame>,
  play: async ({ canvasElement, args }) => {
    const search = within(canvasElement).getByRole('searchbox');
    search.focus();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(args.onSelect).toHaveBeenCalledTimes(1));
  },
};

export const Card = {
  render: () => (
    <div style={{ width: 340, height: 420, display: 'grid' }}>
      <PickerCard title="Move to" items={notes} leadingIcon="note" sectionLimit={2} onClose={() => {}} onSelect={() => {}} />
    </div>
  ),
};

function Move({ initialOpen = true, spaces, ...picker }) {
  const [open, setOpen] = useState(initialOpen);
  const ref = useRef(null);
  return (
    <OverlayStage height={460}>
      <Button ref={ref} onClick={() => setOpen(true)}>Move to…</Button>
      <MoveDestinationPicker open={open} onClose={() => setOpen(false)} anchorRef={ref} items={folders} spaces={spaces}
        spaceId={spaces?.[0]?.id} onSpaceChange={() => {}} onSelect={() => {}} {...picker} />
    </OverlayStage>
  );
}
export const MoveDestination = { render: () => <Move /> };
// The same picker as a template chooser: its own label, search placeholder and title, and a Dismiss that steps back (`onDismiss`).
export const MoveDestinationAsTemplatePicker = {
  render: () => <Move label="From template" placeholder="Search templates" title="Templates" onDismiss={() => {}} items={notes} />,
};
export const MoveDestinationWithSpaces = {
  render: () => <Move spaces={[{ id: 's1', name: 'Personal' }, { id: 's2', name: 'Recipes', avatar: { type: 'emoji', emoji: '🍐' } }]} />,
};
export const MoveDestinationEscape = {
  render: () => <Move initialOpen={false} />,
  play: async ({ canvasElement }) => {
    const opener = within(canvasElement).getByRole('button', { name: 'Move to…' });
    opener.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('searchbox');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('searchbox')).toBeNull());
    expect(opener).toHaveFocus();
  },
};
