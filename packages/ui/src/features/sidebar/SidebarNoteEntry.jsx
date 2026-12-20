import React, { useRef } from 'react';
import { useMenuHandoff } from '../../components/menu/useMenuHandoff';
import { useNoteIconPicker } from '../page/useNoteIconPicker.jsx';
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
  prepareIcon,
  onIconChange,
  onMove,
}) {
  const triggerRef = useRef(null);
  const iconPicker = useNoteIconPicker({ resource: item, triggerRef, prepareIcon, onIconChange });
  const noteMenu = menu({
    'change-icon': iconPicker.openPicker && (() => handoff.openChild(iconPicker.openPicker)),
    'move-to': onMove && (() => handoff.openChild(context => onMove(item.id, context))),
  });
  const handoff = useMenuHandoff(noteMenu, triggerRef);
  const image = useResourceIconSource(item.id, item.icon, readIcon);
  return (
    <>
    <Entry
      navigationId={navigationId}
      level={level}
      selected={selected}
      onClick={onSelect}
      forceHover={noteMenu.open || handoff.active}
      leading={<IdentityImageContext.Provider value={() => image ?? null}><AppIcon icon="note" emoji={item.icon?.emoji ?? item.emoji} iconImage={image} /></IdentityImageContext.Provider>}
      actions={<SidebarEntryActions menu={noteMenu} active={handoff.active} triggerRef={triggerRef} />}
    >
      <span className="sidebar__note-title">{item.title}</span>
    </Entry>
    {iconPicker.picker}
    </>
  );
}
