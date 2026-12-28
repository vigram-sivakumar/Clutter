import React, { useRef } from 'react';
import { useMenuHandoff } from '../../components/menu/useMenuHandoff';
import { useNoteIconPicker } from '../page/useNoteIconPicker.jsx';
import { Entry } from '../../components/entry/Entry.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { IdentityImageContext } from '../../components/icon/IdentityImageContext';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';
import { SidebarEntryActions } from './SidebarEntryActions';

/** The same note presentation supports navigation-only and menu-enabled rows. */
export function SidebarNoteEntry({ menu, ...props }) {
  return menu ? <MenuNoteEntry menu={menu} {...props} /> : <NoteEntry {...props} />;
}

function NoteEntry({
  item,
  navigationId = item.id,
  level,
  selected,
  onSelect,
  ...entryProps
}) {
  const image = useResourceIconSource(item.icon, { kind: 'page-icon', pageId: item.id });
  const daily = item.role === 'daily-note';
  return (
    <Entry
      {...entryProps}
      navigationId={navigationId}
      level={level}
      selected={selected}
      onClick={onSelect}
      leading={<IdentityImageContext.Provider value={() => image}><AppIcon
        icon={daily ? 'calendarToday' : item.role === 'template' ? 'template' : 'note'}
        noteId={item.id} day={daily && item.day ? Number(item.day.slice(-2)) : undefined}
        emoji={item.icon?.emoji ?? item.emoji} iconImage={item.icon?.hash ?? item.icon?.src}
      /></IdentityImageContext.Provider>}
    >
      <span className="sidebar__note-title" title={item.title}>{item.title}</span>
    </Entry>
  );
}

function MenuNoteEntry({
  item,
  menu,
  prepareIcon,
  onIconChange,
  onMove,
  onEdit,
  ...entryProps
}) {
  const triggerRef = useRef(null);
  const iconPicker = useNoteIconPicker({ resource: item, triggerRef, prepareIcon, onIconChange });
  const noteMenu = menu({
    'edit': onEdit ? () => onEdit(item.id, triggerRef.current) : undefined,
    'change-icon': iconPicker.openPicker && (() => handoff.openChild(iconPicker.openPicker)),
    'move-to': onMove && (() => handoff.openChild(context => onMove(item.id, context))),
  });
  const handoff = useMenuHandoff(noteMenu, triggerRef);
  return (
    <>
    <NoteEntry
      {...entryProps}
      item={item}
      forceHover={handoff.active}
      actions={<SidebarEntryActions menu={noteMenu} active={handoff.active} triggerRef={triggerRef} />}
    />
    {iconPicker.picker}
    </>
  );
}
