import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether a note's References section shows itself when the note has at least one reference and the user has made no
 * choice for that note. On by default. App-wide, not per-Space, like the Date format and the assets-in-folders choice: raw
 * per-value localStorage with a change notification so open pages follow a change made in Settings.
 *
 * Only the automatic case. A note's own saved Show or Hide (`ReferencesDisplayStore`) always wins over this, and this never
 * writes it: turning this off leaves every saved choice as it is, and the top-bar "Show/Hide references" still works either way.
 */
export const DEFAULT_SHOW_REFERENCES_AUTOMATICALLY = true;

const STORAGE_KEY = 'clutter-show-references-automatically';

export const {
  read: readShowReferencesAutomatically,
  write: writeShowReferencesAutomatically,
  subscribe: subscribeShowReferencesAutomatically,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_SHOW_REFERENCES_AUTOMATICALLY);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function useShowReferencesAutomatically(): boolean {
  return useSyncExternalStore(subscribeShowReferencesAutomatically, readShowReferencesAutomatically);
}
