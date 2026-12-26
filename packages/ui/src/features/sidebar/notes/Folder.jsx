import React, { useRef, useState } from 'react';
import { useMenuHandoff } from '../../../components/menu/useMenuHandoff';
import { useResourceIconSource } from '../../../components/icon/useResourceIconSource';
import { IconPicker } from '../../../components/icon-picker/IconPicker.jsx';
import { avatarInput } from '../../../components/space-avatar/spaceAvatarInput';
import { CountBadge } from '../../../components/count-badge/CountBadge.jsx';
import { Entry } from '../../../components/entry/Entry.jsx';
import { TreeEntryLeading } from '../../../components/entry/TreeEntryLeading.jsx';
import { IdentityImageContext } from '../../../components/icon/IdentityImageContext';
import { SidebarEntryActions } from '../SidebarEntryActions.jsx';

// Main's folder row, using Structured's existing tree leading and menu controls.
export function Folder({ title, icon, folderId, revision, onEdit, onMove, onNewSubfolder, onEmptyNote, onFromTemplate, onUpdateIcon, count, addLabel, onAddClick, menu, isEmpty,
  hasCaret = true, isExpanded, onExpandToggle, ...entryProps }) {
  const menuTrigger = useRef(null);
  const [iconTarget, setIconTarget] = useState(null);
  const [iconError, setIconError] = useState();
  const iconBusy = useRef(false);
  async function changeIcon(choice) {
    if (iconBusy.current || !iconTarget) return;
    iconBusy.current = true;
    setIconError(undefined);
    try {
      await onUpdateIcon(folderId, iconTarget.revision, async () => ({ icon: await avatarInput(choice) }));
      setIconTarget(null);
      iconTarget.handoff.onClose();
    } catch (error) {
      setIconError(error instanceof Error ? error.message : 'Could not update the folder icon.');
    } finally {
      iconBusy.current = false;
      if (choice?.file) URL.revokeObjectURL(choice.src);
    }
  }
  const folderMenu = menu({
    'empty-note': onEmptyNote ? () => onEmptyNote(folderId) : undefined,
    'from-template': onFromTemplate ? () => handoff.openChild(context => onFromTemplate(folderId, context)) : undefined,
    'new-subfolder': onNewSubfolder ? () => onNewSubfolder(folderId, menuTrigger.current) : undefined,
    'move-to': onMove ? () => handoff.openChild(context => onMove(folderId, context)) : undefined,
    'edit': onEdit ? () => onEdit(folderId, menuTrigger.current) : undefined,
    'change-icon': onUpdateIcon ? () => handoff.openChild(context => {
      if (iconBusy.current) return false;
      setIconError(undefined);
      setIconTarget({ revision, icon, handoff: context });
    }) : undefined,
  });
  const handoff = useMenuHandoff(folderMenu, menuTrigger);
  const iconImage = useResourceIconSource(icon, { kind: 'folder-icon', folderId });
  return (
    <>
    <Entry
      {...entryProps}
      forceHover={entryProps.forceHover || handoff.active}
      trailing={count > 0 && <CountBadge size="small" count={count} className="count-badge--on-sidebar-hover" />}
      leading={(
        <IdentityImageContext.Provider value={() => iconImage}>
          <TreeEntryLeading icon="folder" itemType="folder" emoji={icon?.emoji}
            hasCaret={hasCaret}
            iconImage={icon?.hash ?? icon?.src} isEmpty={isEmpty} isExpanded={isExpanded}
            onExpandToggle={onExpandToggle} />
        </IdentityImageContext.Provider>
      )}
      actions={<SidebarEntryActions addLabel={addLabel} onAdd={onAddClick} menu={folderMenu} active={handoff.active} triggerRef={menuTrigger} />}
    >
      <span className="folder__title truncate sidebar__note-title">{title}</span>
    </Entry>
    {onUpdateIcon && <IconPicker
      anchorRef={menuTrigger}
      open={Boolean(iconTarget)}
      onClose={() => { iconTarget?.handoff.onClose(); setIconTarget(null); }}
      onEscape={() => { iconTarget?.handoff.onEscape(); setIconTarget(null); }}
      hasIcon={Boolean(iconTarget?.icon)}
      error={iconError}
      onSelect={(emoji) => void changeIcon({ type: 'emoji', emoji })}
      onSelectImage={(image, file) => void changeIcon({ type: 'image', src: image.src, file })}
      onRemove={() => void changeIcon(null)}
    />}
    </>
  );
}
