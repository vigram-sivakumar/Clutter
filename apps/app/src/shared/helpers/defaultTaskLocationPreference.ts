import { useSyncExternalStore } from 'react';
import { createStoredPreference } from './storedPreference';
export type DefaultTaskLocation = 'today' | 'due-date' | 'inbox';
export const DEFAULT_TASK_LOCATION: DefaultTaskLocation = 'inbox';
const STORAGE_KEY = 'clutter-default-task-location';
export const {
  read: readDefaultTaskLocation,
  write: writeDefaultTaskLocation,
  subscribe: subscribeDefaultTaskLocation,
} = createStoredPreference<DefaultTaskLocation>(STORAGE_KEY, DEFAULT_TASK_LOCATION, (stored) =>
  stored === 'inbox' || stored === 'today' || stored === 'due-date' ? stored : DEFAULT_TASK_LOCATION
);
export function useDefaultTaskLocation(): DefaultTaskLocation {
  return useSyncExternalStore(
    subscribeDefaultTaskLocation,
    readDefaultTaskLocation
  );
}
