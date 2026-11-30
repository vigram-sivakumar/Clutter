import { useSyncExternalStore } from 'react';
import { DEFAULT_SPACE_SETTINGS, type SpaceSettingsSource } from '../space-settings/SpaceSettingsSource';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';

// The note's own layout names are `'above'` and `'side'`; the cover menu on a note calls them Top and Right.
const OPTIONS: readonly { value: 'side' | 'above'; label: string }[] = [
  { value: 'above', label: 'Top' },
  { value: 'side', label: 'Right' },
];

const noopSubscribe = () => () => {};

export function CoverPositionSetting({ source }: { source?: SpaceSettingsSource }) {
  const choice = useSyncExternalStore(
    source?.subscribe ?? noopSubscribe,
    () => source?.getCoverPosition() ?? DEFAULT_SPACE_SETTINGS.coverPosition
  );
  return (
    <SettingsChoice
      title="Default cover position"
      description="Choose where cover images appear on notes"
      choice={choice}
      options={OPTIONS}
      onChange={(position) => source?.setCoverPosition(position)}
    />
  );
}
