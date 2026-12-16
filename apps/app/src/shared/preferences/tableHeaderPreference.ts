import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

// App-wide visual preferences only. Markdown retains its structural header row.
export const DEFAULT_TABLE_HEADER_ROW = false;
export const DEFAULT_TABLE_HEADER_COLUMN = false;
const ROW_STORAGE_KEY = 'clutter-table-header-row';
const COLUMN_STORAGE_KEY = 'clutter-table-header-column';

export const {
  read: readTableHeaderRow,
  write: writeTableHeaderRow,
  subscribe: subscribeTableHeaderRow,
} = createBooleanPreference(ROW_STORAGE_KEY, DEFAULT_TABLE_HEADER_ROW);

export const {
  read: readTableHeaderColumn,
  write: writeTableHeaderColumn,
  subscribe: subscribeTableHeaderColumn,
} = createBooleanPreference(COLUMN_STORAGE_KEY, DEFAULT_TABLE_HEADER_COLUMN);

export function useTableHeaderRow(): boolean {
  return useSyncExternalStore(subscribeTableHeaderRow, readTableHeaderRow);
}

export function useTableHeaderColumn(): boolean {
  return useSyncExternalStore(subscribeTableHeaderColumn, readTableHeaderColumn);
}

/** Apply before first paint and on each independent preference change,
 * following the existing Markdown presentation preference sync pattern. */
export function installTableHeaderSync(): () => void {
  const root = document.documentElement;
  const row = () => root.toggleAttribute('data-table-header-row', readTableHeaderRow());
  const column = () => root.toggleAttribute('data-table-header-column', readTableHeaderColumn());
  row();
  column();
  const stopRow = subscribeTableHeaderRow(row);
  const stopColumn = subscribeTableHeaderColumn(column);
  return () => {
    stopRow();
    stopColumn();
  };
}
