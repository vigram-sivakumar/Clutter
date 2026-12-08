import { useSyncExternalStore } from 'react';
import type { TagDisplayStyle } from '@core/vault/models/Tag';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';
import type { SpaceSettingsSource } from '../space-settings/SpaceSettingsSource';

const OPTIONS: readonly { value: TagDisplayStyle; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: 'lowercase', label: 'lowercase' },
  { value: 'sentence', label: 'Sentence case' },
  { value: 'title', label: 'Title Case' },
];
const noopSubscribe = () => () => {};

export function TagDisplayStyleSetting({ source }: { source?: SpaceSettingsSource }) {
  const choice = useSyncExternalStore(source?.subscribe ?? noopSubscribe, () => source?.getTagDisplayStyle() ?? 'original');
  return <SettingsChoice<TagDisplayStyle>
    title="Tag style"
    description="Choose how tag names appear in this Space"
    choice={choice}
    options={OPTIONS}
    onChange={style => source?.setTagDisplayStyle(style)}
  />;
}
