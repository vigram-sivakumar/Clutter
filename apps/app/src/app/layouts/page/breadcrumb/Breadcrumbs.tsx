import { BreadcrumbItem } from './BreadcrumbItem';
import { AppIcon } from '@shared/icon';
import { Menu } from '@components/menu/Menu';
import { MenuItem } from '@components/menu/MenuItem';
import { Overlay } from '@components/overlay/Overlay';
import { useOverlay } from '@components/overlay/hooks/useOverlay';

import type { Breadcrumb } from '@core/presentation/Breadcrumb';

export type { Breadcrumb };

export interface BreadcrumbsProps {
  items: Breadcrumb[];
}

export function Breadcrumbs({ items }: BreadcrumbsProps) {
  const overflow = useOverlay<HTMLButtonElement>();

  if (items.length === 0) {
    return null;
  }

  const current = items.at(-1)!;
  const hasAncestors = items.length > 1;

  return (
    <>
      <BreadcrumbItem
        id={current.id}
        title={current.title}
        icon={current.icon}
        emoji={current.emoji}
        iconImage={current.iconImage}
        isSpaceRoot={current.isSpaceRoot}
        isCurrentPage
        menuOpen={hasAncestors ? overflow.open : undefined}
        ref={overflow.anchorRef}
        onClick={hasAncestors ? overflow.toggle : undefined}
      />

      {hasAncestors && (
        <Overlay
          open={overflow.open}
          onClose={overflow.hide}
          anchorRef={overflow.anchorRef}
          side="bottom"
          alignment="start"
        >
          <Menu size="medium">
            {items.slice(0, -1).map((item) => (
              <MenuItem
                key={item.id}
                onClick={() => {
                  item.onClick?.();
                  overflow.hide();
                }}
                leading={
                  item.icon ? (
                    <AppIcon icon={item.icon} emoji={item.emoji} iconImage={item.iconImage} />
                  ) : undefined
                }
              >
                {item.title}
              </MenuItem>
            ))}
            <MenuItem
              disabled
              aria-current="page"
              leading={current.icon ? <AppIcon icon={current.icon} emoji={current.emoji} iconImage={current.iconImage} /> : undefined}
              trailing={<AppIcon icon="tick" />}
            >
              {current.title}
            </MenuItem>
          </Menu>
        </Overlay>
      )}
    </>
  );
}
