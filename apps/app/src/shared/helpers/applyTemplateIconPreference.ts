import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether choosing a template suggestion on a note or Daily Note applies the template's icon. On by default, which is
 * how templates have always applied. App-wide, not per-Space, like the Date format and the assets-in-folders choice: raw
 * per-value localStorage with a change notification so open pages follow a change made in Settings.
 *
 * Only the choice of whether to apply it: nothing is written to a template or its frontmatter, and the target note's own
 * icon is never changed by this being off (applyTemplateToNote leaves it as it is).
 */
export const DEFAULT_APPLY_TEMPLATE_ICON = true;

const STORAGE_KEY = 'clutter-apply-template-icon';

export const {
  read: readApplyTemplateIcon,
  write: writeApplyTemplateIcon,
  subscribe: subscribeApplyTemplateIcon,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_APPLY_TEMPLATE_ICON);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function useApplyTemplateIcon(): boolean {
  return useSyncExternalStore(subscribeApplyTemplateIcon, readApplyTemplateIcon);
}
