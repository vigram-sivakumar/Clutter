import { Switch } from '@components/switch/Switch';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';
import {
  useTableHeaderRow, useTableHeaderColumn,
  writeTableHeaderRow, writeTableHeaderColumn,
} from '@shared/preferences/tableHeaderPreference';

export function TableHeaderSettings() {
  const row = useTableHeaderRow();
  const column = useTableHeaderColumn();
  return (
    <>
      <SettingsEntry
        title="Header row"
        description="Highlight the first row of tables"
        trailing={<Switch aria-label="Header row" isChecked={row} onCheckedChange={writeTableHeaderRow} />}
      />
      <SettingsEntry
        title="Header column"
        description="Highlight the first column of tables"
        trailing={<Switch aria-label="Header column" isChecked={column} onCheckedChange={writeTableHeaderColumn} />}
      />
    </>
  );
}
