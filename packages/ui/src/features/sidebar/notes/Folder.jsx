import React, { useEffect, useRef, useState } from 'react';
import { IconPicker } from '../../../components/icon-picker/IconPicker.jsx';
import { avatarInput } from '../../../components/space-avatar/spaceAvatarInput';
import { CountBadge } from '../../../components/count-badge/CountBadge.jsx';
import { Entry } from '../../../components/entry/Entry.jsx';
import { TreeEntryLeading } from '../../../components/entry/TreeEntryLeading.jsx';
import { IdentityImageContext } from '../../../components/icon/IdentityImageContext';
import { SidebarEntryActions } from '../SidebarEntryActions.jsx';

// Main's folder row, using Structured's existing tree leading and menu controls.
export function Folder({ title, icon, folderId, revision, onEdit, onMove, onUpdateIcon, readIcon, count, addLabel, onAddClick, menu, isEmpty,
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
    } catch (error) {
      setIconError(error instanceof Error ? error.message : 'Could not update the folder icon.');
    } finally {
      iconBusy.current = false;
      if (choice?.file) URL.revokeObjectURL(choice.src);
    }
  }
  const folderMenu = menu({
    'move-to': onMove ? () => onMove(folderId, menuTrigger.current) : undefined,
    'edit': onEdit ? () => onEdit(folderId, menuTrigger.current) : undefined,
    'change-icon': onUpdateIcon ? () => {
      setIconError(undefined);
      setIconTarget({ revision, icon });
    } : undefined,
  });
  const hash = icon?.hash;
  const [loaded, setLoaded] = useState();
  useEffect(() => {
    if (!hash || !readIcon) return;
    let active = true;
    let url;
    void readIcon(folderId, hash).then(blob => {
      if (!active || !blob) return;
      url = URL.createObjectURL(blob);
      setLoaded({ hash, url });
    }).catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [folderId, hash, readIcon]);

  const iconImage = icon?.src ?? (loaded?.hash === hash ? loaded?.url : undefined);
  return (
    <>
    <Entry
      {...entryProps}
      forceHover={folderMenu.open || Boolean(iconTarget)}
      trailing={count > 0 && <CountBadge size="small" count={count} className="count-badge--on-sidebar-hover" />}
      leading={(
        <IdentityImageContext.Provider value={() => iconImage ?? null}>
          <TreeEntryLeading icon="folder" itemType="folder" emoji={icon?.emoji}
            hasCaret={hasCaret}
            iconImage={iconImage} isEmpty={isEmpty} isExpanded={isExpanded}
            onExpandToggle={onExpandToggle} />
        </IdentityImageContext.Provider>
      )}
      actions={<SidebarEntryActions addLabel={addLabel} onAdd={onAddClick} menu={folderMenu} triggerRef={menuTrigger} />}
    >
      <span className="folder__title truncate sidebar__note-title">{title}</span>
    </Entry>
    {onUpdateIcon && <IconPicker
      anchorRef={menuTrigger}
      open={Boolean(iconTarget)}
      onClose={() => setIconTarget(null)}
      hasIcon={Boolean(iconTarget?.icon)}
      error={iconError}
      onSelect={(emoji) => void changeIcon({ type: 'emoji', emoji })}
      onSelectImage={(image, file) => void changeIcon({ type: 'image', src: image.src, file })}
      onRemove={() => void changeIcon(null)}
    />}
    </>
  );
}
