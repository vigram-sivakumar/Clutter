import type { FolderItemLimitChoice } from '@shared/preferences/folderItemLimitPreference';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';

const OPTIONS: readonly { value: FolderItemLimitChoice; label: string }[] = [
  { value: 5, label: '5 items' },
  { value: 10, label: '10 items' },
  { value: 15, label: '15 items' },
  { value: 20, label: '20 items' },
  { value: 'all', label: 'Show all' },
];

/** The "Show" setting's dropdown — one list of counts, shared by every list that caps its rows (folders, tasks). */
interface ItemLimitSettingProps {
  description: string;
  choice: FolderItemLimitChoice;
  onChange: (choice: FolderItemLimitChoice) => void;
}

export function ItemLimitSetting({ description, choice, onChange }: ItemLimitSettingProps) {
  return <SettingsChoice title="Show" description={description} choice={choice} options={OPTIONS} onChange={onChange} />;
}
