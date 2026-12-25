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
  prepareIcon,
  onIconChange,
  onMove,
  onEdit,
}) {
  const triggerRef = useRef(null);
  const iconPicker = useNoteIconPicker({ resource: item, triggerRef, prepareIcon, onIconChange });
  const noteMenu = menu({
    'edit': onEdit ? () => onEdit(item.id, triggerRef.current) : undefined,
    'change-icon': iconPicker.openPicker && (() => handoff.openChild(iconPicker.openPicker)),
    'move-to': onMove && (() => handoff.openChild(context => onMove(item.id, context))),
  });
  const handoff = useMenuHandoff(noteMenu, triggerRef);
  const image = useResourceIconSource(item.icon, { kind: 'page-icon', pageId: item.id });
  return (
    <>
    <Entry
      navigationId={navigationId}
      level={level}
      selected={selected}
      onClick={onSelect}
      forceHover={handoff.active}
      leading={<IdentityImageContext.Provider value={() => image}><AppIcon icon={item.role === 'template' ? 'template' : 'note'} noteId={item.id} emoji={item.icon?.emoji ?? item.emoji} iconImage={item.icon?.hash ?? item.icon?.src} /></IdentityImageContext.Provider>}
      actions={<SidebarEntryActions menu={noteMenu} active={handoff.active} triggerRef={triggerRef} />}
    >
      <span className="sidebar__note-title">{item.title}</span>
    </Entry>
    {iconPicker.picker}
    </>
  );
}
