import React, { useRef, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { OverflowMenu } from '../../../packages/ui/src/components/menu/OverflowMenu';
import { EditableText } from '../../../packages/ui/src/components/editable-text/EditableText';
import { useMenuHandoff } from '../../../packages/ui/src/components/menu/useMenuHandoff';
import { IconPicker } from '../../../packages/ui/src/components/icon-picker/IconPicker.jsx';
import { MoveDestinationPicker } from '../../../packages/ui/src/components/move-destination-picker/MoveDestinationPicker';
import { OverlayStage } from '../storyHelpers.jsx';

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

const richItems = [
  { id: 'open', label: 'Open', icon: 'note' },
  { id: 'rename', label: 'Rename', icon: 'edit', opensInlineEdit: true },
  { id: 'move', label: 'Move to…', icon: 'move', trailing: 'Inbox' },
  { id: 'locked', label: 'Locked action', icon: 'lock', disabled: true },
  { id: 'fav', label: 'Favourite', icon: 'favouriteOutline', selected: true, separatorBefore: true, groupTitle: 'Organise' },
  { id: 'tag', label: 'Tag', icon: 'tag' },
  { id: 'trash', label: 'Move to Trash', icon: 'trash', variant: 'danger', separatorBefore: true },
];

function Example({ items, initialOpen = false, onSelect, ...props }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <OverlayStage height={380}>
      <OverflowMenu open={open} onOpenChange={setOpen} items={items} onSelect={(id) => onSelect?.(id)} menuLabel="Actions" {...props} />
    </OverlayStage>
  );
}

export const RichItems = { render: () => <Example items={richItems} initialOpen /> };
export const SubmenuItem = {
  render: () => (
    <Example initialOpen items={[
      { id: 'share', label: 'Share', submenu: [{ id: 'link', label: 'Copy link' }, { id: 'pdf', label: 'Export PDF', disabled: true }] },
      { id: 'rename', label: 'Rename' },
    ]} />
  ),
};
export const SmallMenuAndTriggerSizes = {
  render: () => (
    <div style={{ display: 'flex', gap: 24 }}>
      {['xs', 'small', 'medium', 'large'].map((size) => (
        <Example key={size} items={richItems.slice(0, 3)} buttonSize={size} size="small" />
      ))}
    </div>
  ),
};

export const KeyboardNavigation = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Example items={richItems} onSelect={onSelect} />,
  play: async ({ canvasElement, args }) => {
    const trigger = within(canvasElement).getByRole('button', { name: 'More actions' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('menu', { name: 'Actions' });
    const active = () => menu.getAttribute('aria-activedescendant');
    const idOf = (name) => screen.getByRole('menuitem', { name }).id;
    await waitFor(() => expect(active()).toBe(idOf('Open')));
    await userEvent.keyboard('{ArrowDown}');
    expect(active()).toBe(idOf('Rename'));
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    // The disabled row is skipped.
    expect(active()).toBe(idOf('Favourite'));
    await userEvent.keyboard('{End}');
    expect(active()).toBe(idOf('Move to Trash'));
    await userEvent.keyboard('{Home}');
    expect(active()).toBe(idOf('Open'));
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(args.onSelect).toHaveBeenCalledWith('rename');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  },
};

export const DisabledItemIsInert = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Example items={richItems} onSelect={onSelect} initialOpen />,
  play: async ({ args, canvasElement }) => {
    const locked = await screen.findByRole('menuitem', { name: 'Locked action' });
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(screen.getByRole('menu')).toBeVisible());
    await userEvent.click(locked);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(args.onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(within(canvasElement).getByRole('button', { name: 'More actions' })).toHaveAttribute('aria-expanded', 'true');
  },
};

export const PanelOpen = {
  name: 'Replacement panel open (title with back button)',
  render: () => <Example initialOpen items={[{ id: 'sort', label: 'Sort by', panel: { title: 'Sort by', items: [{ id: 'name', label: 'Name', selected: true }, { id: 'date', label: 'Date' }] } }]} />,
  play: async () => {
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sort by' }));
    await screen.findByRole('menuitem', { name: 'Date' });
  },
};

// ── Behaviour contracts: expanded state, focus ownership and keyboard paths ───────────────────────────────
// Rule under test (useOverlayFocus): an overlay hands focus back to its trigger only when it was opened and
// closed with the keyboard. A menu opened with the pointer never draws a keyboard focus ring on its trigger.

const triggerOf = (canvasElement) => within(canvasElement).getByRole('button', { name: 'More actions' });
const menuGone = () => waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
const activeId = () => screen.getAllByRole('menu').at(-1).getAttribute('aria-activedescendant');

export const TriggerAdvertisesAndTracksExpandedState = {
  render: () => <Example items={richItems} />,
  play: async ({ canvasElement }) => {
    const trigger = triggerOf(canvasElement);
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu', { name: 'Actions' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // Opening by keyboard moves focus into the menu, which owns it until it closes.
    await waitFor(() => expect(screen.getByRole('menu', { name: 'Actions' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await menuGone();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  },
};

export const SpaceOpensTheMenuLikeEnter = {
  render: () => <Example items={richItems} />,
  play: async ({ canvasElement }) => {
    const trigger = triggerOf(canvasElement);
    trigger.focus();
    await userEvent.keyboard(' ');
    await screen.findByRole('menu', { name: 'Actions' });
    await userEvent.keyboard('{Escape}');
    await menuGone();
    expect(trigger).toHaveFocus();
  },
};

export const PointerOpenedMenuDoesNotReturnFocus = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Example items={richItems} onSelect={onSelect} />,
  play: async ({ canvasElement, args }) => {
    const trigger = triggerOf(canvasElement);
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Open' }));
    expect(args.onSelect).toHaveBeenCalledWith('open');
    await menuGone();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveFocus();
  },
};

export const SelectingByKeyboardReturnsFocusToTrigger = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Example items={richItems} onSelect={onSelect} />,
  play: async ({ canvasElement, args }) => {
    const trigger = triggerOf(canvasElement);
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu', { name: 'Actions' });
    await userEvent.keyboard('{Enter}');
    expect(args.onSelect).toHaveBeenCalledWith('open');
    await menuGone();
    expect(trigger).toHaveFocus();
  },
};

function RenameExample({ onSelect }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  return (
    <OverlayStage height={260}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {editing
          ? <EditableText ariaLabel="Name" value="Plan" autoFocus onCommit={() => {}} onEditingEnd={() => setEditing(false)} />
          : <span>Plan</span>}
        <OverflowMenu
          open={open}
          onOpenChange={setOpen}
          menuLabel="Actions"
          items={[{ id: 'rename', label: 'Rename', opensInlineEdit: true }, { id: 'open', label: 'Open' }]}
          onSelect={(id) => { onSelect?.(id); if (id === 'rename') setEditing(true); }}
        />
      </div>
    </OverlayStage>
  );
}

// An item flagged opensInlineEdit hands focus to the field it mounts; closing the menu must not pull it back.
export const InlineEditKeepsItsOwnFocus = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <RenameExample onSelect={onSelect} />,
  play: async ({ canvasElement }) => {
    const trigger = triggerOf(canvasElement);
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu', { name: 'Actions' });
    await userEvent.keyboard('{Enter}');
    await menuGone();
    const field = await within(canvasElement).findByLabelText('Name');
    await waitFor(() => expect(field).toHaveFocus());
    expect(trigger).not.toHaveFocus();
    // The one-shot suppression is spent: an ordinary later close restores focus again.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(within(canvasElement).queryByLabelText('Name')).toBeNull());
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu', { name: 'Actions' });
    await userEvent.keyboard('{Escape}');
    await menuGone();
    expect(trigger).toHaveFocus();
  },
};

const shareItems = [
  { id: 'share', label: 'Share', submenu: [{ id: 'link', label: 'Copy link' }, { id: 'pdf', label: 'Export PDF', disabled: true }, { id: 'md', label: 'Copy Markdown' }] },
  { id: 'rename', label: 'Rename' },
];

export const SubmenuKeyboardOwnership = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Example items={shareItems} onSelect={onSelect} />,
  play: async ({ canvasElement, args }) => {
    const trigger = triggerOf(canvasElement);
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const root = await screen.findByRole('menu', { name: 'Actions' });
    const share = screen.getByRole('menuitem', { name: 'Share' });
    await waitFor(() => expect(root.getAttribute('aria-activedescendant')).toBe(share.id));
    expect(share).toHaveAttribute('aria-haspopup', 'menu');
    expect(share).toHaveAttribute('aria-expanded', 'false');

    // ArrowRight opens the submenu and gives it keyboard ownership, starting on its first enabled row.
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getAllByRole('menu')).toHaveLength(2));
    const submenu = screen.getAllByRole('menu')[1];
    expect(share).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(submenu).toHaveFocus());
    expect(activeId()).toBe(screen.getByRole('menuitem', { name: 'Copy link' }).id);
    await userEvent.keyboard('{ArrowDown}');
    // The disabled row is skipped.
    expect(activeId()).toBe(screen.getByRole('menuitem', { name: 'Copy Markdown' }).id);

    // ArrowLeft returns ownership to the opening row of the parent, which stays open.
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(screen.getAllByRole('menu')).toHaveLength(1));
    await waitFor(() => expect(root).toHaveFocus());
    expect(root.getAttribute('aria-activedescendant')).toBe(share.id);
    expect(share).toHaveAttribute('aria-expanded', 'false');

    // Escape from a keyboard-entered submenu is one step back, not a full dismissal.
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getAllByRole('menu')).toHaveLength(2));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.getAllByRole('menu')).toHaveLength(1));
    await waitFor(() => expect(root).toHaveFocus());

    // A leaf selection dispatches once and closes the whole chain, returning focus to the trigger.
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getAllByRole('menu')).toHaveLength(2));
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(args.onSelect).toHaveBeenCalledTimes(1);
    expect(args.onSelect).toHaveBeenCalledWith('md');
    await menuGone();
    expect(trigger).toHaveFocus();
  },
};

const panelItems = [
  { id: 'rename', label: 'Rename' },
  { id: 'sort', label: 'Sort by', panel: { title: 'Sort by', items: [{ id: 'name', label: 'Name', selected: true }, { id: 'date', label: 'Date' }] } },
];

export const PanelKeepsMenuOpenAndStepsBackBeforeClosing = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Example items={panelItems} onSelect={onSelect} />,
  play: async ({ canvasElement, args }) => {
    const trigger = triggerOf(canvasElement);
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu', { name: 'Actions' });
    await userEvent.keyboard('{ArrowDown}{Enter}');

    // The panel REPLACES the menu's rows rather than opening a second floating menu.
    await screen.findByRole('menuitem', { name: 'Date' });
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBeNull();
    // The current choice is where keyboard navigation starts.
    await waitFor(() => expect(activeId()).toBe(screen.getByRole('menuitem', { name: 'Name' }).id));

    // Choosing inside a panel dispatches and leaves the menu open.
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(args.onSelect).toHaveBeenCalledWith('date');
    expect(screen.getByRole('menu')).toBeInTheDocument();

    // ArrowLeft and Escape step back to the parent view, landing on the row that opened the panel.
    await userEvent.keyboard('{ArrowLeft}');
    await screen.findByRole('menuitem', { name: 'Rename' });
    await waitFor(() => expect(activeId()).toBe(screen.getByRole('menuitem', { name: 'Sort by' }).id));
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menuitem', { name: 'Date' });
    await userEvent.keyboard('{Escape}');
    await screen.findByRole('menuitem', { name: 'Rename' });
    expect(screen.getByRole('menu')).toBeInTheDocument();

    // Only then does Escape dismiss the menu and return focus.
    await userEvent.keyboard('{Escape}');
    await menuGone();
    expect(trigger).toHaveFocus();
  },
};

export const OutsideClickClosesWithoutSelecting = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Example items={richItems} onSelect={onSelect} initialOpen />,
  play: async ({ canvasElement, args }) => {
    await screen.findByRole('menu', { name: 'Actions' });
    await waitFor(() => expect(screen.getByRole('menu')).toBeVisible());
    await userEvent.click(document.elementFromPoint(4, 4));
    await menuGone();
    expect(args.onSelect).not.toHaveBeenCalled();
    expect(triggerOf(canvasElement)).toHaveAttribute('aria-expanded', 'false');
  },
};

const handoffFolders = ['Recipes', 'Groceries', 'Meal plans'].map((title) => ({ id: title, title, level: 0, parentId: null }));
function HandoffExample() {
  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState(null);
  const triggerRef = useRef(null);
  const handoff = useMenuHandoff({ onOpenChange: setOpen }, triggerRef);
  const show = (id) => handoff.openChild((context) => setPicker({ id, context }));
  const shared = (id) => ({
    anchorRef: triggerRef,
    open: picker?.id === id,
    alignment: 'start',
    onClose: () => { picker?.context.onClose(); setPicker(null); },
    onEscape: () => { picker?.context.onEscape(); setPicker(null); },
  });
  return (
    <OverlayStage height={560}>
      <OverflowMenu open={open} onOpenChange={setOpen} triggerRef={triggerRef} alignment="start" handoffOpen={handoff.active}
        items={richItems.map((item) => item.id === 'rename' ? { id: 'icon', label: 'Change icon', icon: 'edit' } : item)}
        onSelect={(id) => { if (id === 'move' || id === 'icon') show(id); }} menuLabel="Actions" />
      <MoveDestinationPicker {...shared('move')} items={handoffFolders} onSelect={() => {}} />
      <IconPicker {...shared('icon')} onSelect={() => {}} onSelectImage={() => {}} />
    </OverlayStage>
  );
}
// Move to and Change icon take over the menu's surface: it resizes while the content changes. Escape returns the same way.
export const HandsOffToPicker = {
  render: () => <HandoffExample />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Move to…/ }));
    await screen.findByRole('dialog', { name: 'Move to' });
    // The outgoing content is only a picture: assistive technology never sees two surfaces.
    expect(screen.queryByRole('menu', { name: 'Actions' })).toBeNull();
    await waitFor(() => expect(document.querySelector('.overlay__morph')).toBeNull());
    await userEvent.keyboard('{Escape}');
    await screen.findByRole('menu', { name: 'Actions' });
    await waitFor(() => expect(document.querySelector('.overlay__morph')).toBeNull());
  },
};
