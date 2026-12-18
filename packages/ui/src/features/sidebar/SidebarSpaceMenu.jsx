import React, { useRef, useState } from 'react';
import { Entry } from '../../components/entry/Entry.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenuBody } from '../../components/menu/OverflowMenu';
import { MenuItem } from '../../components/menu/MenuItem';
import { Overlay } from '../../components/overlay/Overlay';
import { buildSpaceMenu } from '../resource-actions/buildResourceMenu.ts';

const spaceMenu = buildSpaceMenu();

function spaceInitial(name) {
  return (
    <span className="sidebar__space-initial" aria-hidden="true">
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  );
}

export function SidebarSpaceMenu({ name, activeSpaceId, spaces }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const suppressReturnFocusRef = useRef(false);
  const avatar = spaceInitial(name);
  const title = <span className="sidebar__space-title">{name}</span>;
  const entries = spaces?.length ? spaces : [{ spaceId: activeSpaceId, displayName: name }];

  return (
    <>
      <Entry
        ref={anchorRef}
        className="sidebar__space"
        leading={avatar}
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
          {entries.map(({ spaceId, displayName }) => {
            const current = spaceId === activeSpaceId;
            return (
              <MenuItem key={spaceId ?? 'active-space'} aria-current={current ? 'true' : undefined}
                disabled={!current} leading={spaceInitial(displayName)}
                trailing={current ? <AppIcon icon="tick" /> : undefined}>
                <span className="sidebar__space-title">{displayName}</span>
              </MenuItem>
            );
          })}
        </OverflowMenuBody>
      </Overlay>
    </>
  );
}
