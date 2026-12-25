import React, { useRef, useState } from 'react';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Popover } from '../popover/Popover';
import { PickerList } from '../picker-list/PickerList';

/**
 * The tab list: a button with the Tabs icon that opens a dropdown of every open tab (in view or scrolled away),
 * with a search box at the top. Choosing a tab selects it and closes the dropdown. It is a `Popover` around the shared
 * `PickerList`, the same searchable flat list the pickers use. `tabs` are `{ id, title, icon, noteId, day, emoji, iconImage }`. Pass it to
 * `WindowTabs` as `overflowAction`.
 *
 * Each open tab has a dismiss button, shown on hover, that calls `onClose(id)`; the dropdown stays open so several can be closed.
 *
 * `closedTabs` (same shape, newest first) are listed after the open tabs under a divider and a "Recently closed" title, and are
 * searched with them. Choosing one calls `onReopen(index)` (its place in `closedTabs`) and closes the dropdown.
 */
const CLOSED = 'closed:';
export function WindowTabsMenu({ tabs, onSelect, closedTabs = [], onReopen, onClose, label = 'All tabs' }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const row = tab => ({ title: tab.title, emoji: tab.emoji, iconImage: tab.iconImage, icon: tab.icon, noteId: tab.noteId, day: tab.day, level: 0, parentId: null });
  // The open tabs have no section; the closed ones start one, which draws the divider and the title above them.
  const items = [
    ...tabs.map(tab => ({
      ...row(tab),
      id: tab.id,
      action: onClose ? { label: `Close ${tab.title}`, icon: 'dismiss', onAction: () => onClose(tab.id) } : undefined,
    })),
    ...closedTabs.map((tab, index) => ({ ...row(tab), id: CLOSED + index, section: 'Recently closed' })),
  ];
  return (
    <>
      <Button ref={trigger} variant="ghost" isIconOnly aria-label={label} aria-haspopup="dialog" aria-expanded={open} isActive={open} onClick={() => setOpen(current => !current)}>
        <AppIcon icon="tabs" />
      </Button>
      <Popover anchorRef={trigger} open={open} onClose={() => setOpen(false)} returnFocusRef={trigger} size="small" side="bottom" alignment="end" modal aria-label={label}>
        <PickerList
          items={items}
          leadingIcon="note"
          placeholder="Search tabs"
          noResultsText="No match found"
          onSelect={item => {
            if (item.id.startsWith(CLOSED)) onReopen?.(Number(item.id.slice(CLOSED.length)));
            else onSelect?.(item.id);
            setOpen(false);
          }}
        />
      </Popover>
    </>
  );
}
