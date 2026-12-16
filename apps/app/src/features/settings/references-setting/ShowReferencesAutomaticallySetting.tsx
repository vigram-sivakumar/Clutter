import { Switch } from '@components/switch/Switch';
import {
  useShowReferencesAutomatically,
  writeShowReferencesAutomatically,
} from '@shared/preferences/showReferencesAutomaticallyPreference';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';

export function ShowReferencesAutomaticallySetting() {
  const show = useShowReferencesAutomatically();

  return (
    <SettingsEntry
      title="Show references"
      description="Automatically show references when a page has at least one reference"
      trailing={
        <Switch
          aria-label="Show references"
          isChecked={show}
          onCheckedChange={writeShowReferencesAutomatically}
        />
      }
    />
  );
}
