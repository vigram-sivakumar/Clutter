import React, { useRef, useState } from 'react';
import { AppIcon } from '../icon/AppIcon.jsx';
import { AppThumbnail } from '../icon/AppThumbnail.jsx';
import { Menu } from '../menu/Menu';
import { MenuItem } from '../menu/MenuItem';
import { Overlay } from '../overlay/Overlay';

function BreadcrumbIcon({ item }) {
  const fallback = <AppIcon icon={item.icon} emoji={item.emoji} />;
  if (!item.image) return fallback;

  return (
    <AppThumbnail src={item.image.src} pending={item.image.pending} size={20} radius={4} fallback={fallback}
      referrerPolicy="no-referrer" />
  );
}

export function PageBreadcrumb({ items }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const current = items.at(-1);
  if (!current) return null;

  const path = items.map(({ title }) => title).join(' / ');
  const label = (
    <>
      <span className="page-breadcrumb__icon" aria-hidden="true">
        <BreadcrumbIcon item={current} />
      </span>
      <span className="page-breadcrumb__title">{current.title}</span>
    </>
  );
  if (items.length === 1) {
    return <span className="page-breadcrumb" aria-current="page" title={path}>{label}</span>;
  }

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className="page-breadcrumb"
        aria-current="page"
        aria-haspopup="menu"
        aria-expanded={open}
        title={path}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
        <AppIcon icon="caretDown" size={12} slotSize={12} />
      </button>
      <Overlay
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        side="bottom"
        alignment="start"
      >
        <Menu size="medium" aria-label="Page location">
          {items.map((item) => (
            <MenuItem
              key={item.id}
              disabled
              aria-current={item === current ? 'page' : undefined}
              leading={<BreadcrumbIcon item={item} />}
              trailing={item === current ? <AppIcon icon="tick" /> : undefined}
            >
              {item.title}
            </MenuItem>
          ))}
        </Menu>
      </Overlay>
    </>
  );
}
