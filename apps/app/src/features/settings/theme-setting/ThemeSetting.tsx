import { useTheme, type ThemePreference } from '@design-system/useTheme';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Use system theme' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function ThemeSetting() {
  const { preference, setPreference } = useTheme();
  return (
    <SettingsChoice
      title="Theme"
      description="Choose your default theme for Clutter"
      choice={preference}
      options={OPTIONS}
      onChange={setPreference}
    />
  );
}
