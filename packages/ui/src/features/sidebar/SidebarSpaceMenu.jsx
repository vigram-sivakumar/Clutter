import React, { useRef, useState } from 'react';
import { Entry } from '../../components/entry/Entry.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenuBody } from '../../components/menu/OverflowMenu';
import { MenuItem } from '../../components/menu/MenuItem';
import { Overlay } from '../../components/overlay/Overlay';
import { buildSpaceMenu } from '../resource-actions/buildResourceMenu.ts';

const spaceMenu = buildSpaceMenu();

export function SidebarSpaceMenu({ name }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const suppressReturnFocusRef = useRef(false);
  const avatar = (
    <span className="sidebar__space-initial" aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  );
  const title = <span className="sidebar__space-title">{name}</span>;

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
          <MenuItem aria-current="true" leading={avatar} trailing={<AppIcon icon="tick" />}>
            {title}
          </MenuItem>
        </OverflowMenuBody>
      </Overlay>
    </>
  );
}
