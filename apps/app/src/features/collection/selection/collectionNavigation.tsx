import { createContext, useContext, type ReactNode } from 'react';
import { useRovingNavigation, type RovingRowProps } from '@shared/interaction/useRovingNavigation';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import type { ItemSelection } from '@components/selection/useItemSelection';

/** Creation is reachable, but is not a selectable resource identity. */
export const COLLECTION_CREATE_ID = 'create';
export const collectionNavigationId = (id: string) => 'item:' + id;

const NavigationContext = createContext<((id: string) => RovingRowProps) | undefined>(undefined);
const ControlTabIndexContext = createContext<0 | -1 | undefined>(undefined);
export const CollectionNavigationProvider = NavigationContext.Provider;
export const useCollectionControlTabIndex = () => useContext(ControlTabIndexContext);

/** The actual PageBody composes navigation with selection only when that
 * surface supports it. Tasks use the same real-focus owner without a
 * resource bulk-selection store. */
export function useCollectionNavigation(ids: readonly string[], selectedId: string | undefined, selection?: ItemSelection) {
  const navigation = useRovingNavigation(ids, selectedId ?? '', 'spatial', {
    rowControls: true, recoverFocus: { enabled: () => !hasModalOverlay() },
  });
  return {
    rowProps: navigation.rowProps,
    scopeProps: {
      ...selection?.scopeProps,
      ...navigation.groupProps,
      onKeyDown: (event: Parameters<typeof navigation.groupProps.onKeyDown>[0]) => {
        selection?.scopeProps.onKeyDown(event);
        navigation.groupProps.onKeyDown(event);
      },
    },
  };
}

/** Only opted-in activatable outer rows participate; table name cells
 * inherit the outer row's controls, not another navigation identity. */
export function useCollectionRowNavigation(id: string | undefined, interactive: boolean) {
  const resolve = useContext(NavigationContext);
  const row = id !== undefined && interactive ? resolve?.(id) : undefined;
  return row?.id !== undefined ? row : undefined;
}

export function CollectionRowControls({ row, children }: { row?: RovingRowProps; children: ReactNode }) {
  const inherited = useCollectionControlTabIndex();
  return <ControlTabIndexContext.Provider value={row?.tabIndex ?? inherited}>{children}</ControlTabIndexContext.Provider>;
}

export function collectionRowAttributes(row?: RovingRowProps) {
  return row ? { 'data-roving-navigation-item': row.id, 'data-collection-navigation-row': '', tabIndex: row.tabIndex } : {};
}
