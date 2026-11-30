import { useSyncExternalStore } from 'react';
import {
  readDateFormatChoice,
  subscribeDateFormatChoice,
  writeDateFormatChoice,
  type DateFormatChoice,
} from '@shared/helpers/time/dateFormatPreference';
import { formatDateFormatExample } from '@shared/helpers/time/dateDisplay';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';

interface DateFormatOption {
  readonly value: DateFormatChoice;
  readonly label: string;
}

const OPTIONS: readonly DateFormatOption[] = [
  { value: 'relative', label: 'Relative' },
  { value: 'full', label: 'Full date' },
  { value: 'short', label: 'Short date' },
  { value: 'weekday', label: 'Date with day' },
  { value: 'mdy', label: 'Month/Day/Year' },
  { value: 'dmy', label: 'Day/Month/Year' },
  { value: 'ymd', label: 'Year/Month/Day' },
];

/**
 * What a row, and the button, shows for a format: its own example date — except Relative, whose example ("Today")
 * would read as a date rather than the format, so it is called what it is.
 */
function displayFor(format: DateFormatChoice): string {
  return format === 'relative' ? 'Relative' : formatDateFormatExample(format);
}

export function DateFormatSetting() {
  const choice = useSyncExternalStore(subscribeDateFormatChoice, readDateFormatChoice);
  return (
    <SettingsChoice
      title="Date format"
      description="Choose how dates are displayed throughout Clutter"
      choice={choice}
      options={OPTIONS.map((option) => ({ ...option, content: displayFor(option.value) }))}
      onChange={writeDateFormatChoice}
    />
  );
}
