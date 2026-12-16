import { useSyncExternalStore } from 'react';
import { createBooleanPreference } from './storedPreference';

/**
 * Whether choosing a template suggestion on a note or Daily Note applies the template's cover image. On by default, which is
 * how templates have always applied. App-wide, not per-Space, like the Date format and the assets-in-folders choice: raw
 * per-value localStorage with a change notification so open pages follow a change made in Settings.
 *
 * Only the choice of whether to apply it: nothing is written to a template or its frontmatter, and the target note's own
 * cover image is never changed by this being off (applyTemplateToNote leaves it as it is).
 */
export const DEFAULT_APPLY_TEMPLATE_COVER = true;

const STORAGE_KEY = 'clutter-apply-template-cover';

export const {
  read: readApplyTemplateCover,
  write: writeApplyTemplateCover,
  subscribe: subscribeApplyTemplateCover,
} = createBooleanPreference(STORAGE_KEY, DEFAULT_APPLY_TEMPLATE_COVER);

/** The current choice, re-read (and the component re-rendered) whenever Settings changes it. */
export function useApplyTemplateCover(): boolean {
  return useSyncExternalStore(subscribeApplyTemplateCover, readApplyTemplateCover);
}
