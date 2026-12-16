import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether a Daily Note's emoji is shown on its row in the sidebar's Daily notes list. Off by default. App-wide, not
 * per-Space, like the Date format and the assets-in-folders choice: raw per-value localStorage with a change notification
 * so the sidebar follows a change made in Settings without a restart.
 *
 * Presentation only, and only that list: the emoji stays in the note's `icon` frontmatter, in the page's own title, and on
 * every other kind of sidebar item. This is never read for anything but that one row.
 */
export const DEFAULT_SHOW_DAILY_NOTE_EMOJI = false;

const STORAGE_KEY = 'clutter-show-daily-note-emoji';

export const {
  read: readShowDailyNoteEmoji,
  write: writeShowDailyNoteEmoji,
  subscribe: subscribeShowDailyNoteEmoji,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_SHOW_DAILY_NOTE_EMOJI);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function useShowDailyNoteEmoji(): boolean {
  return useSyncExternalStore(subscribeShowDailyNoteEmoji, readShowDailyNoteEmoji);
}
