import { Switch } from '@components/switch/Switch';
import { usePreserveBulletStyle, writePreserveBulletStyle } from '@shared/preferences/preserveBulletStylePreference';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';

export function PreserveBulletStyleSetting() {
  const preserve = usePreserveBulletStyle();

  return (
    <SettingsEntry
      title="Preserve bullet style"
      description="Show the original Markdown bullet marker. Turn off to always display dots."
      trailing={
        <Switch aria-label="Preserve bullet style" isChecked={preserve} onCheckedChange={writePreserveBulletStyle} />
      }
    />
  );
}
