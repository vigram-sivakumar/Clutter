import { createContext, useContext, type ReactNode } from 'react';
import type { RovingRowProps, useRovingNavigation } from './useRovingNavigation';

/** The group's existing resolver is the only row-focus owner. A row
 * supplies its identity; its controls inherit the row's sequential eligibility. */
const NavigationRowsContext = createContext<((id: string) => RovingRowProps) | undefined>(undefined);
const RowControlContext = createContext<0 | -1 | undefined>(undefined);
export const NavigationRows = NavigationRowsContext.Provider;
export type RowNavigationScope = Pick<ReturnType<typeof useRovingNavigation>, 'groupProps' | 'rowProps'>;

export function useNavigationRow(id: string | undefined): RovingRowProps | undefined {
  const resolve = useContext(NavigationRowsContext);
  return id === undefined ? undefined : resolve?.(id);
}

export function useRowControlTabIndex() {
  return useContext(RowControlContext);
}

/** Nested presentation-only cells inherit the outer row. No DOM wrapper,
 * registration, observer, focus state or keyboard handler is introduced. */
export function RowControls({ row, children }: { row?: RovingRowProps; children: ReactNode }) {
  const inherited = useRowControlTabIndex();
  return <RowControlContext.Provider value={row?.tabIndex ?? inherited}>{children}</RowControlContext.Provider>;
}

/** React context follows portals, while native sequential focus does not.
 * Overlay content starts a fresh interaction scope. */
export function RowNavigationBoundary({ children }: { children: ReactNode }) {
  return <NavigationRows value={undefined}>
    <RowControlContext.Provider value={undefined}>{children}</RowControlContext.Provider>
  </NavigationRows>;
}
