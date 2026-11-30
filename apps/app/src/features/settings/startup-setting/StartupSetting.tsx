import type { StartupBehavior } from '@core/application/Application';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';
import { useStartupBehavior, writeStartupBehavior } from './startupPreference';

const OPTIONS: { value: StartupBehavior; label: string }[] = [
  { value: 'last-opened-note', label: 'Last opened note' },
  { value: 'todays-note', label: "Today's note" },
];

export function StartupSetting() {
  const behavior = useStartupBehavior();
  return (
    <SettingsChoice
      title="Open on launch"
      description="Choose which note to open when you start Clutter"
      choice={behavior}
      options={OPTIONS}
      onChange={writeStartupBehavior}
    />
  );
}
