import { useState } from 'react';
import type { OverflowMenuProps } from '../../components/menu/OverflowMenu.tsx';

/** Each sidebar view owns the open menu for its rendered rows. */
export function useSidebarMenus() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  return (
    key: string,
    config: Pick<OverflowMenuProps, 'items' | 'onSelect'>
  ) => ({
    ...config,
    open: openMenu === key,
    onOpenChange: (open: boolean) =>
      setOpenMenu((current) => (open ? key : current === key ? null : current)),
  });
}
