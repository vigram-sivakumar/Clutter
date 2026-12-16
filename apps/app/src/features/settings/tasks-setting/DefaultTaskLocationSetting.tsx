import { useSyncExternalStore } from 'react';
import {
  readDefaultTaskLocation,
  subscribeDefaultTaskLocation,
  writeDefaultTaskLocation,
} from '@shared/preferences/defaultTaskLocationPreference';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';

const OPTIONS = [
  { value: 'inbox', label: 'Inbox' },
  { value: 'today', label: 'Today’s Daily Note' },
  { value: 'due-date', label: 'Due-date Daily Note' },
] as const;

export function DefaultTaskLocationSetting() {
  const choice = useSyncExternalStore(subscribeDefaultTaskLocation, readDefaultTaskLocation);
  return (
    <SettingsChoice
      title="Default location for new tasks"
      description="Tasks without a due date use today’s Daily Note unless Inbox is selected"
      choice={choice}
      options={OPTIONS}
      onChange={writeDefaultTaskLocation}
    />
  );
}
