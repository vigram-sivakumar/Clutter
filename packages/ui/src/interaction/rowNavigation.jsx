import React from 'react';
import { createContext, useContext } from 'react';
/** The group's existing resolver is the only row-focus owner. A row
 * supplies its identity; its controls inherit the row's sequential eligibility. */
const NavigationRowsContext = createContext(undefined);
const RowControlContext = createContext(undefined);
export const NavigationRows = NavigationRowsContext.Provider;
export function useNavigationRow(id) {
  const resolve = useContext(NavigationRowsContext);
  return id === undefined ? undefined : resolve?.(id);
}
export function useRowControlTabIndex() {
  return useContext(RowControlContext);
}
/** Nested presentation-only cells inherit the outer row. No DOM wrapper,
 * registration, observer, focus state or keyboard handler is introduced. */
export function RowControls({ row, children }) {
  const inherited = useRowControlTabIndex();
  return (
    <RowControlContext.Provider value={row?.tabIndex ?? inherited}>
      {children}
    </RowControlContext.Provider>
  );
}
/** React context follows portals, while native sequential focus does not.
 * Overlay content starts a fresh interaction scope. */
export function RowNavigationBoundary({ children }) {
  return (
    <NavigationRows value={undefined}>
      <RowControlContext.Provider value={undefined}>
        {children}
      </RowControlContext.Provider>
    </NavigationRows>
  );
}
