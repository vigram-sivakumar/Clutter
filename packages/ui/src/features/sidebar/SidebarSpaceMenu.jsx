import React, { useRef, useState } from 'react';
import { Entry } from '../../components/entry/Entry.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenuBody } from '../../components/menu/OverflowMenu';
import { MenuItem } from '../../components/menu/MenuItem';
import { Overlay } from '../../components/overlay/Overlay';
import { OverlayPresence } from '../../components/overlay/OverlayPresence';
import { buildSpaceMenu } from '../resource-actions/buildResourceMenu.ts';
import { CreateSpaceDialog } from '../space-creation/CreateSpaceDialog';
import { SettingsDialog } from '../settings/SettingsDialog';
import { SpaceAvatar } from '../../components/space-avatar/SpaceAvatar';

export function SidebarSpaceMenu({ name, activeSpaceId, spaces, onSwitchSpace, onCreateSpace, onUpdateSpace, onRenameSpace, onDeleteSpace }) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const anchorRef = useRef(null);
  const suppressReturnFocusRef = useRef(false);
  const currentSpace = spaces?.find(({ spaceId }) => spaceId === activeSpaceId) ??
    { spaceId: activeSpaceId, displayName: name };
  const entries = spaces?.length ? spaces : [currentSpace];

  function openDialog(mode) {
    suppressReturnFocusRef.current = true;
    setDialog(mode);
  }
  const spaceMenu = buildSpaceMenu({
    'new-space': onCreateSpace && (() => openDialog('in-app')),
    'open-settings': onUpdateSpace && (() => openDialog('settings')),
  });

  async function saveSpace(name, operationId, avatar) {
    const result = await onCreateSpace(name, operationId, avatar);
    if (!result) setDialog(null);
    return result;
  }

  const renderAvatar = (space) => (
    <span className="sidebar__space-avatar" aria-hidden="true">
      <SpaceAvatar avatar={space.avatar} name={space.displayName} spaceId={space.spaceId} />
    </span>
  );
  const title = <span className="sidebar__space-title">{currentSpace.displayName}</span>;

  return (
    <>
      <Entry
        ref={anchorRef}
        className="sidebar__space"
        leading={renderAvatar(currentSpace)}
        trailing={<AppIcon icon="caretDown" size={12} />}
        forceHover={open}
        aria-haspopup="menu"
        aria-expanded={open}
        hideTrailingOnHover={false}
        onClick={() => setOpen((value) => !value)}
      >
        {title}
      </Entry>
      <Overlay
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        side="top"
        alignment="start"
        suppressReturnFocusRef={suppressReturnFocusRef}
      >
        <OverflowMenuBody
          {...spaceMenu}
          onOpenChange={setOpen}
          suppressReturnFocusRef={suppressReturnFocusRef}
        >
          {entries.map((space) => {
            const { spaceId, displayName } = space;
            const current = spaceId === activeSpaceId;
            const select = !current && onSwitchSpace ? () => {
              setOpen(false);
              onSwitchSpace(space);
            } : undefined;
            return (
              <MenuItem key={spaceId ?? 'active-space'} className="space-menu__current"
                aria-current={current ? 'true' : undefined} disabled={!current && !select}
                leading={renderAvatar(space)} onClick={select}
                trailing={current ? <AppIcon icon="tick" /> : undefined}>
                <span className="sidebar__space-title">{displayName}</span>
              </MenuItem>
            );
          })}
        </OverflowMenuBody>
      </Overlay>
      <OverlayPresence>
        {dialog === 'in-app' && (
          <CreateSpaceDialog
            variant="in-app"
            onSave={saveSpace}
            onClose={() => setDialog(null)}
            returnFocusRef={anchorRef}
          />
        )}
      </OverlayPresence>
      <OverlayPresence>
        {dialog === 'settings' && (
          <SettingsDialog
            spaces={entries}
            activeSpaceId={activeSpaceId}
            onUpdateSpace={onUpdateSpace}
            onRenameSpace={onRenameSpace}
            onDeleteSpace={onDeleteSpace}
            onClose={() => setDialog(null)}
            returnFocusRef={anchorRef}
          />
        )}
      </OverlayPresence>
    </>
  );
}
