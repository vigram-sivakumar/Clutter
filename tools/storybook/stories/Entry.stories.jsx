import React, { useState } from 'react';
import { expect, fireEvent, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Entry } from '../../../packages/ui/src/components/entry/Entry.jsx';
import { EmptyEntry } from '../../../packages/ui/src/components/entry/EmptyEntry.jsx';
import { ShowMoreEntry } from '../../../packages/ui/src/components/entry/ShowMoreEntry.jsx';
import { TreeEntryLeading } from '../../../packages/ui/src/components/entry/TreeEntryLeading.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { CountBadge } from '../../../packages/ui/src/components/count-badge/CountBadge.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { OverflowMenu } from '../../../packages/ui/src/components/menu/OverflowMenu';
import { RowContextMenuEnabled } from '../../../packages/ui/src/components/entry/EntryMenuContext.jsx';
import { Case, OverlayStage } from '../storyHelpers.jsx';

export default { title: 'Components/Entry', component: Entry };

const Frame = ({ children }) => <div style={{ width: 280, display: 'grid', gap: 2 }}>{children}</div>;
const more = <Button isIconOnly size="xs" aria-label="More actions" interaction="subtle"><AppIcon icon="moreHorizontal" /></Button>;

export const States = {
  render: () => (
    <Frame>
      <Case name="static"><Entry leading={<AppIcon icon="note" />}>Static row</Entry></Case>
      <Case name="interactive"><Entry leading={<AppIcon icon="note" />} onClick={() => {}}>Interactive row</Entry></Case>
      <Case name="selected"><Entry selected leading={<AppIcon icon="note" />} onClick={() => {}}>Selected row</Entry></Case>
      <Case name="forceHover"><Entry forceHover leading={<AppIcon icon="note" />} onClick={() => {}}>Forced hover</Entry></Case>
      <Case name="plain (clickable, but paints no hover or selected surface: a wrapper paints it, as in a window tab)"><Entry plain leading={<AppIcon icon="note" />} onClick={() => {}}>Plain row</Entry></Case>
      <Case name="disabled"><Entry disabled leading={<AppIcon icon="note" />} onClick={() => {}}>Disabled row</Entry></Case>
      <Case name="trailing meta + actions">
        <Entry leading={<AppIcon icon="note" />} trailing={<CountBadge count={4} />} actions={more} onClick={() => {}}>With trailing</Entry>
      </Case>
      <Case name="hideTrailingOnHover={false}">
        <Entry hideTrailingOnHover={false} leading={<AppIcon icon="note" />} trailing={<CountBadge count={4} />} actions={more} onClick={() => {}}>Trailing stays</Entry>
      </Case>
      <Case name="truncation"><Entry leading={<AppIcon icon="note" />} onClick={() => {}}><span className="truncate">A very long row title that must be cut with an ellipsis at the end</span></Entry></Case>
      <Case name="subtitle (two-line)"><Entry leading={<AppIcon icon="note" />} subtitle="Today, 14:30" onClick={() => {}}>Two-line row</Entry></Case>
    </Frame>
  ),
};

export const TreeLevels = {
  render: () => (
    <Frame>
      {[0, 1, 2].map((level) => (
        <Entry key={level} level={level} onClick={() => {}}
          leading={<TreeEntryLeading icon="folder" itemType="folder" isExpanded={level < 2} />}>
          Folder level {level}
        </Entry>
      ))}
      <Entry level={1} onClick={() => {}} leading={<TreeEntryLeading icon="folder" itemType="folder" isEmpty />}>Empty folder (caret disabled)</Entry>
      <Entry level={1} onClick={() => {}} leading={<TreeEntryLeading icon="folder" itemType="folder" caretPlacement="beside" />}>Inline caret (expandable)</Entry>
      <Entry level={1} onClick={() => {}} leading={<TreeEntryLeading icon="folder" itemType="folder" caretPlacement="beside" isEmpty />}>Inline caret (empty, disabled)</Entry>
      <Entry level={1} onClick={() => {}} leading={<TreeEntryLeading icon="note" itemType="note" hasCaret={false} />}>Note (no caret)</Entry>
      <Entry level={1} onClick={() => {}} leading={<TreeEntryLeading emoji="🍎" itemType="note" hasCaret={false} />}>Emoji identity</Entry>
      <Entry onClick={() => {}} leading={<TreeEntryLeading icon="note" noteId="sample-note" itemType="Product review" />}>Note with tasks</Entry>
      <Entry onClick={() => {}} leading={<TreeEntryLeading icon="calendarToday" day={27} itemType="Daily Note" disabled />}>Daily Note, disabled disclosure</Entry>
    </Frame>
  ),
};

export const Specialised = {
  render: () => (
    <Frame>
      <EmptyEntry>No notes yet</EmptyEntry>
      <EmptyEntry level={1} onClick={() => {}}>Create the first note</EmptyEntry>
      <ShowMoreEntry hiddenCount={5} isExpanded={false} onToggle={() => {}} />
      <ShowMoreEntry hiddenCount={5} isExpanded onToggle={() => {}} />
    </Frame>
  ),
};

export const Activation = {
  args: { onClick: fn(), onAction: fn() },
  render: ({ onClick, onAction }) => (
    <Frame>
      <Entry onClick={onClick} actions={<Button size="xs" aria-label="Row action" onClick={onAction}>Go</Button>}>Open note</Entry>
      <Entry disabled onClick={onClick}>Disabled note</Entry>
    </Frame>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByText('Open note').closest('.entry');
    await userEvent.click(row);
    expect(args.onClick).toHaveBeenCalledTimes(1);
    row.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(args.onClick).toHaveBeenCalledTimes(3);
    // A nested control owns its own click.
    await userEvent.click(canvas.getByRole('button', { name: 'Row action' }));
    expect(args.onAction).toHaveBeenCalledTimes(1);
    expect(args.onClick).toHaveBeenCalledTimes(3);
    await userEvent.click(canvas.getByText('Disabled note'));
    expect(args.onClick).toHaveBeenCalledTimes(3);
  },
};

function TreeToggle() {
  const [open, setOpen] = useState(false);
  return (
    <Entry onClick={() => {}} leading={<TreeEntryLeading icon="folder" itemType="folder" isExpanded={open} onExpandToggle={() => setOpen(!open)} />}>Projects</Entry>
  );
}
// The caret replaces the icon only while the row is hovered or focus-visible, which synthetic events cannot
// produce: tools/playwright/interactions.spec.mjs drives it with a real pointer.
export const CaretToggleIsNotRowActivation = {
  render: () => <Frame><TreeToggle /></Frame>,
};

// ── Overflow menu hosted in an Entry's actions slot ───────────────────────────────────────────────────────
// Deliberately NO forceHover here: the Entry itself must keep an expanded trigger visible. The pointer-driven
// half of this contract is in tools/playwright/interactions.spec.mjs (CSS :hover needs a real pointer).
const menuItems = [{ id: 'rename', label: 'Rename' }, { id: 'trash', label: 'Move to Trash', variant: 'danger' }];

function HostedMenu({ onSelect, rowMenu = false }) {
  const [open, setOpen] = useState(false);
  const row = (
    <Entry onClick={() => {}} trailing="3"
      actions={<OverflowMenu open={open} onOpenChange={setOpen} items={menuItems} onSelect={(id) => onSelect?.(id)} menuLabel="Row actions" buttonSize="xs" alignment="start" />}>
      Project plan
    </Entry>
  );
  return (
    <OverlayStage height={240}>
      <Frame><RowContextMenuEnabled value={rowMenu}>{row}</RowContextMenuEnabled></Frame>
    </OverlayStage>
  );
}

export const HostedMenuTrigger = { render: () => <HostedMenu /> };

// A keyboard-invoked context menu (no pointer) opens the row's own menu at the row, and Escape hands focus back
// to the row rather than to an arbitrary element.
export const ContextMenuOpensRowMenuAndReturnsFocus = {
  render: () => <HostedMenu rowMenu />,
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByText('Project plan').closest('.entry');
    row.focus();
    await userEvent.keyboard('{Enter}');
    fireEvent.contextMenu(row);
    await screen.findByRole('menu', { name: 'Row actions' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(row).toHaveFocus();
  },
};

export const ContextMenuIsIgnoredWhereRowsAreNotMenuHosts = {
  render: () => <HostedMenu />,
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByText('Project plan').closest('.entry');
    // Outside the Sidebar provider the platform's own context menu is left alone.
    const notPrevented = fireEvent.contextMenu(row);
    expect(notPrevented).toBe(true);
    expect(screen.queryByRole('menu')).toBeNull();
  },
};
