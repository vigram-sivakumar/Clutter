import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether typing `> ` (a `>` and then the space that completes the marker) starts a Clutter-native quote (`" `) instead
 * of a standard Markdown blockquote. Off by default. App-wide, not per-Space, like the Show tag emojis and Italic font
 * choices: raw per-value localStorage with a change notification, so open pages follow a change made in Settings
 * without a restart.
 *
 * A typing preference, not a migration: it is read at the moment the space is typed (`closeBracketsQuoteMarker.ts`) and
 * nothing else ever consults it. Existing `>` quotes, pasted text, programmatic edits and the saved files are never
 * rewritten, and turning it off leaves any `" ` quotes already written exactly as they are.
 */
export const DEFAULT_PREFER_CLUTTER_QUOTE_SYNTAX = false;

const STORAGE_KEY = 'clutter-prefer-clutter-quote-syntax';

export const {
  read: readPreferClutterQuoteSyntax,
  write: writePreferClutterQuoteSyntax,
  subscribe: subscribePreferClutterQuoteSyntax,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_PREFER_CLUTTER_QUOTE_SYNTAX);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function usePreferClutterQuoteSyntax(): boolean {
  return useSyncExternalStore(subscribePreferClutterQuoteSyntax, readPreferClutterQuoteSyntax);
}
