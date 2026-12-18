import { createContext, useContext } from 'react';
/**
 * @typedef {{ x: number, y: number, seq: number, returnTarget: HTMLElement }} EntryMenuRequest
 * @typedef {{ register(): () => void, request: EntryMenuRequest | null }} EntryMenuState
 */
export const EntryMenuContext = createContext(
  /** @type {EntryMenuState | null} */ (null)
);
/**
 * Whether rows below are right-clickable into their More actions menu. Provided by the Sidebar around its
 * rows; everywhere else (page property rows, pickers) `Entry` keeps the platform's own behavior.
 */
export const RowContextMenuEnabledContext = createContext(false);
export const RowContextMenuEnabled = RowContextMenuEnabledContext.Provider;
export function useEntryMenu() {
  return useContext(EntryMenuContext);
}
