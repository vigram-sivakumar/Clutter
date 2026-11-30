import {
  useHeaderSeparatorMode,
  writeHeaderSeparatorMode,
  type HeaderSeparatorMode,
} from '@app/layouts/page/headerSeparator';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';

const OPTIONS: { value: HeaderSeparatorMode; label: string }[] = [
  { value: 'automatic', label: 'Automatic' },
  { value: 'show', label: 'Always show' },
  { value: 'hide', label: 'Always hide' },
];

/** The same dropdown as the Default tab setting: no segmented control exists in the design system. */
export function HeaderSeparatorSetting() {
  const mode = useHeaderSeparatorMode();
  return (
    <SettingsChoice
      title="Header separator"
      description="Show a line between a page's header and its content. Automatic shows it when the page has properties"
      choice={mode}
      options={OPTIONS}
      onChange={writeHeaderSeparatorMode}
    />
  );
}
