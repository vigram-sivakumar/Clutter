import { useNavigationRow } from '@shared/interaction/rowNavigation';
import { useRovingNavigation, type RovingRowProps } from '@shared/interaction/useRovingNavigation';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import type { ItemSelection } from '@components/selection/useItemSelection';

/** Creation is reachable, but is not a selectable resource identity. */
export const COLLECTION_CREATE_ID = 'create';
export const collectionNavigationId = (id: string) => 'item:' + id;

/** The actual PageBody composes navigation with selection only when that
 * surface supports it. Tasks use the same real-focus owner without a
 * resource bulk-selection store. */
export function useCollectionNavigation(ids: readonly string[], selectedId: string | undefined, selection?: ItemSelection, scopeKey?: string) {
  const navigation = useRovingNavigation(ids, selectedId ?? '', 'spatial', {
    rowControls: true, recoverFocus: { enabled: () => !hasModalOverlay(), scopeKey },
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
  const row = useNavigationRow(interactive ? id : undefined);
  return row?.id !== undefined ? row : undefined;
}

export function collectionRowAttributes(row?: RovingRowProps) {
  return row ? { 'data-roving-navigation-item': row.id, 'data-collection-navigation-row': '', tabIndex: row.tabIndex } : {};
}
