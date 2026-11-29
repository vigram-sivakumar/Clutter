import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether an empty note shows its "Start with template" suggestions (the suggested templates and the "+N more" entry).
 * On by default. App-wide, not per-Space, like Show references: raw per-value localStorage with a change notification so
 * open pages follow a change made in Settings.
 *
 * Only that section. The Templates page, the Add menu's From template, the template picker and applying a template to a
 * note are unaffected either way.
 */
export const DEFAULT_SHOW_TEMPLATE_SUGGESTIONS = true;

const STORAGE_KEY = 'clutter-show-template-suggestions';

export const {
  read: readShowTemplateSuggestions,
  write: writeShowTemplateSuggestions,
  subscribe: subscribeShowTemplateSuggestions,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_SHOW_TEMPLATE_SUGGESTIONS);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function useShowTemplateSuggestions(): boolean {
  return useSyncExternalStore(subscribeShowTemplateSuggestions, readShowTemplateSuggestions);
}
