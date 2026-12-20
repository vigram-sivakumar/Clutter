import React from 'react';
import { Entry } from '../../components/entry/Entry.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { IdentityImageContext } from '../../components/icon/IdentityImageContext';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';
import { SidebarEntryActions } from './SidebarEntryActions';

export function SidebarNoteEntry({
  item,
  navigationId = item.id,
  level,
  selected,
  onSelect,
  menu,
  readIcon,
}) {
  const image = useResourceIconSource(item.id, item.icon, readIcon);
  return (
    <Entry
      navigationId={navigationId}
      level={level}
      selected={selected}
      onClick={onSelect}
      forceHover={menu?.open}
      leading={<IdentityImageContext.Provider value={() => image ?? null}><AppIcon icon="note" emoji={item.icon?.emoji ?? item.emoji} iconImage={image} /></IdentityImageContext.Provider>}
      actions={<SidebarEntryActions menu={menu} />}
    >
      <span className="sidebar__note-title">{item.title}</span>
    </Entry>
  );
}
