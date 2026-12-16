import { Switch } from '@components/switch/Switch';
import { useShowDailyNoteEmoji, writeShowDailyNoteEmoji } from '@shared/preferences/showDailyNoteEmojiPreference';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';

export function ShowDailyNoteEmojiSetting() {
  const show = useShowDailyNoteEmoji();

  return (
    <SettingsEntry
      title="Show emoji"
      description="Show daily note emojis in the sidebar"
      trailing={<Switch aria-label="Show emoji" isChecked={show} onCheckedChange={writeShowDailyNoteEmoji} />}
    />
  );
}
