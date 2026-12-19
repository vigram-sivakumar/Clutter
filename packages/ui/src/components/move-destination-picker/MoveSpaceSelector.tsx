import React, { useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { Entry } from '../entry/Entry.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Menu } from '../menu/Menu';
import { MenuItem } from '../menu/MenuItem';
import { Popover } from '../popover/Popover';
import { SpaceAvatar } from '../space-avatar/SpaceAvatar';
import type { ReadSpaceAvatar } from '../space-avatar/SpaceAvatar';

export interface MoveSpaceOption {
  readonly id: string;
  readonly name: string;
  readonly avatar?: ComponentProps<typeof SpaceAvatar>['avatar'];
}

/** Same Entry/Menu/SpaceAvatar composition as the existing Space selector.
 * This controlled choice changes a destination, never the window's workspace. */
export function MoveSpaceSelector({ spaces, value, onChange, readAvatar }: {
  spaces: readonly MoveSpaceOption[];
  value: string;
  onChange: (id: string) => void;
  readAvatar?: ReadSpaceAvatar;
}) {
  const trigger = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const current = spaces.find(space => space.id === value);
  const avatar = (space: MoveSpaceOption) => <SpaceAvatar name={space.name}
    avatar={space.avatar} spaceId={space.id} readImage={readAvatar} />;
  return <>
    <Entry ref={trigger} className="move-space-selector" leading={current && avatar(current)}
      trailing={<AppIcon icon="caretDown" size={12} />} hideTrailingOnHover={false}
      aria-label="Destination Space" aria-haspopup="menu" aria-expanded={open}
      forceHover={open} onClick={() => setOpen(previous => !previous)}>
      <span className="move-space-selector__title truncate">{current?.name ?? 'Choose a Space'}</span>
    </Entry>
    <Popover anchorRef={trigger} open={open} onClose={() => setOpen(false)} side="bottom" alignment="start">
      <Menu size="medium" aria-label="Destination Spaces" preferredActiveId={value}>
        {spaces.map(space => <MenuItem key={space.id} id={space.id}
          aria-current={space.id === value ? 'true' : undefined}
          leading={avatar(space)} trailing={space.id === value ? <AppIcon icon="tick" /> : undefined}
          onClick={() => { setOpen(false); if (space.id !== value) onChange(space.id); }}>
          {space.name}
        </MenuItem>)}
      </Menu>
    </Popover>
  </>;
}
