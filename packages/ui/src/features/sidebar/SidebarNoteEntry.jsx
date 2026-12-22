import React, { useRef, useState } from 'react';
import { useMenuHandoff } from '../../components/menu/useMenuHandoff';
import { useNoteIconPicker } from '../page/useNoteIconPicker.jsx';
import { EditableText } from '../../components/editable-text/EditableText';
import { InlineMessage } from '../../components/inline-message/InlineMessage.jsx';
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
  prepareRename,
  onRename,
  onEdit,
  onRenameDraft,
  onRenameCancel,
}) {
  const triggerRef = useRef(null), saving = useRef(false), returnFocus = useRef(false);
  const [rename, setRename] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState();
  function beginRename() {
    if (!prepareRename || !onRename || saving.current) return;
    setError(undefined);
    returnFocus.current = false;
    const captured = Promise.resolve(prepareRename(item.id, item.rawTitle ?? item.title));
    captured.catch(() => {});
    setRename({ title: item.rawTitle ?? item.title, captured });
  }
  function commitRename(title) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true); setError(undefined);
    Promise.resolve().then(() => onRename(item.id, rename.captured, title)).then(() => {
      setRename(null);
      if (returnFocus.current) triggerRef.current?.focus();
    }).catch(failure => {
      setError(failure.message || 'Could not rename the note.');
    }).finally(() => { saving.current = false; setBusy(false); });
  }
  const iconPicker = useNoteIconPicker({ resource: item, triggerRef, prepareIcon, onIconChange });
  const noteMenu = menu({
    'rename': prepareRename && onRename ? beginRename : undefined,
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
      forceHover={handoff.active || Boolean(rename)}
      leading={<IdentityImageContext.Provider value={() => image}><AppIcon icon="note" emoji={item.icon?.emoji ?? item.emoji} iconImage={item.icon?.hash ?? item.icon?.src} /></IdentityImageContext.Provider>}
      actions={<SidebarEntryActions menu={noteMenu} active={handoff.active} triggerRef={triggerRef} />}
    >
      {rename ? <EditableText value={rename.title} placeholder="New note" ariaLabel="Note title"
        className="editable-text--nowrap" autoFocus isDisabled={busy} onCommit={commitRename}
        onEdit={title => onRenameDraft?.(item.id, rename.captured, title)}
        onSubmit={() => { returnFocus.current = true; }}
        onCancel={() => { onRenameCancel?.(item.id); returnFocus.current = false; triggerRef.current?.focus(); }}
        onEditingEnd={() => { if (!saving.current) { onRenameCancel?.(item.id); setRename(null); setError(undefined); } }} />
        : <span className="sidebar__note-title">{item.title}</span>}
      {error && <InlineMessage>{error}</InlineMessage>}
    </Entry>
    {iconPicker.picker}
    </>
  );
}
