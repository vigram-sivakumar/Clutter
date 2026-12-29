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
  const noteId = item.id?.startsWith('view:') || item.id?.startsWith('folder:') ? undefined : item.id;
  const fallback = <AppIcon icon={item.icon} emoji={item.emoji} noteId={noteId} day={item.day} />;
  if (!item.image) return fallback;

  return (
    <AppThumbnail src={item.image.src} pending={item.image.pending} fallback={fallback}
      referrerPolicy="no-referrer" />
  );
}

/** A crumb with no icon, emoji or image reserves no icon space at all, so its title sits at the edge. */
const hasIcon = (item) => Boolean(item.icon || item.emoji || item.image || item.iconSource);

function BreadcrumbLabel({ item }) {
  return (
    <>
      {hasIcon(item) && (
        <span className="page-breadcrumb__icon" aria-hidden="true">
          <BreadcrumbIcon item={item} />
        </span>
      )}
      <span className="page-breadcrumb__title">{item.title}</span>
    </>
  );
}

/**
 * The page's location in the top bar, shown only when it has a parent.
 * - `variant="dropdown"` (default): shows only the current item; if it has parents, it opens a menu of the full path.
 * - `variant="path"`: shows every segment inline (`Parent / Current`), with clickable parents.
 */
export function PageBreadcrumb({ items, variant = 'dropdown' }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const current = items.at(-1);
  if (items.length < 2) return null;

  if (variant === 'path') {
    const collapsed = items.length > 3;
    const renderSegment = (item) => {
      const isCurrent = item === current;
      return isCurrent || !item.onClick ? (
        <span
          className={`page-breadcrumb${isCurrent ? ' page-breadcrumb--current' : ''}`}
          aria-current={isCurrent ? 'page' : undefined}
          title={item.title}
        >
          <BreadcrumbLabel item={item} />
        </span>
      ) : (
        <button type="button" className="page-breadcrumb" title={item.title} onClick={item.onClick}>
          <BreadcrumbLabel item={item} />
        </button>
      );
    };
    const hidden = collapsed ? items.slice(1, -2) : [];
    const trailing = collapsed ? items.slice(-2) : items;
    return (
      <nav className="page-breadcrumb-path" aria-label="Breadcrumb">
        <ol className="page-breadcrumb-path__list">
          {collapsed && (
            <>
              <li className="page-breadcrumb-path__item">{renderSegment(items[0])}</li>
              <li className="page-breadcrumb-path__item">
                <span className="page-breadcrumb-path__separator" aria-hidden="true">
                  <AppIcon icon="caretRight" size={12} slotSize={12} />
                </span>
                <button
                  ref={anchorRef}
                  type="button"
                  className="page-breadcrumb page-breadcrumb--ellipsis"
                  aria-label="Show hidden path segments"
                  aria-haspopup="menu"
                  aria-expanded={open}
                  title={hidden.map(({ title }) => title).join(' / ')}
                  onClick={() => setOpen((value) => !value)}
                >
                  <AppIcon icon="moreHorizontal" />
                </button>
                <Overlay
                  open={open}
                  onClose={() => setOpen(false)}
                  anchorRef={anchorRef}
                  side="bottom"
                  alignment="start"
                >
                  <Menu size="medium" aria-label="Hidden path segments">
                    {hidden.map((item) => (
                      <MenuItem
                        key={item.id}
                        onClick={() => { setOpen(false); item.onClick?.(); }}
                        leading={hasIcon(item) ? <BreadcrumbIcon item={item} /> : undefined}
                      >
                        {item.title}
                      </MenuItem>
                    ))}
                  </Menu>
                </Overlay>
              </li>
            </>
          )}
          {trailing.map((item, index) => (
            <li key={item.id} className="page-breadcrumb-path__item">
              {(collapsed || index > 0) && (
                <span className="page-breadcrumb-path__separator" aria-hidden="true">
                  <AppIcon icon="caretRight" size={12} slotSize={12} />
                </span>
              )}
              {renderSegment(item)}
            </li>
          ))}
        </ol>
      </nav>
    );
  }

  const path = items.map(({ title }) => title).join(' / ');
  const label = <BreadcrumbLabel item={current} />;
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
