import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether a tag's assigned emoji is shown in the editor — on its pill in a note's Tags property, and on a `#tag` reference
 * in the Markdown body — in place of the `#`. On by default.
 * App-wide, not per-Space, like the Show emoji and Date format choices: raw per-value localStorage with a change
 * notification so open pages follow a change made in Settings without a restart.
 *
 * Presentation only, and only those two surfaces: the emoji stays assigned to the tag (`.clutter/tags.json`), and the Tags
 * sidebar, the autocomplete rows and every other surface keep showing it. Nothing is written to a tag or a note, and the
 * Markdown on disk keeps its `#tag`.
 */
export const DEFAULT_SHOW_TAG_EMOJIS = true;

const STORAGE_KEY = 'clutter-show-tag-emojis';

export const {
  read: readShowTagEmojis,
  write: writeShowTagEmojis,
  subscribe: subscribeShowTagEmojis,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_SHOW_TAG_EMOJIS);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function useShowTagEmojis(): boolean {
  return useSyncExternalStore(subscribeShowTagEmojis, readShowTagEmojis);
}
