import { useSyncExternalStore } from 'react';
import { createStoredPreference } from '@shared/preferences/storedPreference';
import type { StartupBehavior } from '@core/application/Application';

const STORAGE_KEY = 'clutter-startup-behavior';

export const DEFAULT_STARTUP_BEHAVIOR: StartupBehavior = 'todays-note';

/**
 * App-global (not per-Space) like the theme and the sidebar width: the same raw per-value localStorage
 * convention as `useTheme`, read when a Space opens (`AppShell`) and written from Settings.
 */
export const {
  read: readStartupBehavior,
  write: writeStartupBehavior,
  subscribe: subscribeStartupBehavior,
  reset: resetStartupBehavior,
} = createStoredPreference<StartupBehavior>(
  STORAGE_KEY,
  DEFAULT_STARTUP_BEHAVIOR,
  (stored) => stored === 'todays-note' || stored === 'last-opened-note' ? stored : DEFAULT_STARTUP_BEHAVIOR,
  true // Preserve the existing explicit-write format, including choosing the default.
);

export function useStartupBehavior(): StartupBehavior {
  return useSyncExternalStore(subscribeStartupBehavior, readStartupBehavior);
}
