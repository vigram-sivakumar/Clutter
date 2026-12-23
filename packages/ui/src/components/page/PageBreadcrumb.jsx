import React, { useRef, useState } from 'react';
import { AppIcon } from '../icon/AppIcon.jsx';
import { useResourceIconSource } from '../icon/useResourceIconSource';
import { AppThumbnail } from '../icon/AppThumbnail.jsx';
import { Menu } from '../menu/Menu';
import { MenuItem } from '../menu/MenuItem';
import { Overlay } from '../overlay/Overlay';

/** A folder's own icon: emoji directly, image through the shared resource icon source. */
function SourcedBreadcrumbIcon({ item }) {
  const { icon, ref } = item.iconSource;
  const src = useResourceIconSource(icon, ref);
  return <PlainBreadcrumbIcon item={{ ...item, emoji: icon?.emoji,
    image: icon?.type === 'image' ? { src: src ?? '', pending: src === undefined } : undefined }} />;
}

function BreadcrumbIcon({ item }) {
  return item.iconSource ? <SourcedBreadcrumbIcon item={item} /> : <PlainBreadcrumbIcon item={item} />;
}

function PlainBreadcrumbIcon({ item }) {
  const fallback = <AppIcon icon={item.icon} emoji={item.emoji} />;
  if (!item.image) return fallback;

  return (
    <AppThumbnail src={item.image.src} pending={item.image.pending} size={20} radius={4} fallback={fallback}
      referrerPolicy="no-referrer" />
  );
}

/** A crumb with no icon, emoji or image reserves no icon space at all, so its title sits at the edge. */
const hasIcon = (item) => Boolean(item.icon || item.emoji || item.image || item.iconSource);

export function PageBreadcrumb({ items }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const current = items.at(-1);
  if (!current) return null;

  const path = items.map(({ title }) => title).join(' / ');
  const label = (
    <>
      {hasIcon(current) && (
        <span className="page-breadcrumb__icon" aria-hidden="true">
          <BreadcrumbIcon item={current} />
        </span>
      )}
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
              onClick={() => { setOpen(false); item.onClick?.(); }}
              aria-current={item === current ? 'page' : undefined}
              leading={hasIcon(item) ? <BreadcrumbIcon item={item} /> : undefined}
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
