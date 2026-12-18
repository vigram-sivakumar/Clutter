import React from 'react';
import { Entry } from '../../components/entry/Entry.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { SidebarEntryActions } from './SidebarEntryActions';

export function SidebarNoteEntry({
  item,
  navigationId = item.id,
  level,
  selected,
  onSelect,
  menu,
}) {
  return (
    <Entry
      navigationId={navigationId}
      level={level}
      selected={selected}
      onClick={onSelect}
      forceHover={menu?.open}
      leading={<AppIcon icon="note" emoji={item.emoji} />}
      actions={<SidebarEntryActions menu={menu} />}
    >
      <span className="sidebar__note-title">{item.title}</span>
    </Entry>
  );
}
