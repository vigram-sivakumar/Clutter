import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether asset files (images, PDFs) that sit in an ordinary folder are listed there, in the sidebar's folder
 * tree, next to its notes and subfolders. On by default, which is how folders always listed them; off hides them
 * from those listings only. App-wide, not per-Space, like the Date format: raw per-value localStorage with a change
 * notification so the sidebar follows a change made in Settings.
 *
 * Presentation only. A hidden asset is not moved, archived or changed: it stays in its folder, still resolves for
 * every note that embeds it, and is still listed in the Assets section, which this never reads.
 */
export const DEFAULT_SHOW_ASSETS_IN_FOLDERS = true;

const STORAGE_KEY = 'clutter-show-assets-in-folders';

export const {
  read: readShowAssetsInFolders,
  write: writeShowAssetsInFolders,
  subscribe: subscribeShowAssetsInFolders,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_SHOW_ASSETS_IN_FOLDERS);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function useShowAssetsInFolders(): boolean {
  return useSyncExternalStore(subscribeShowAssetsInFolders, readShowAssetsInFolders);
}
