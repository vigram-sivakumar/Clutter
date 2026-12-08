import { useSyncExternalStore } from 'react';
import { Switch } from '@components/switch/Switch';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';
import type { SpaceSettingsSource } from '../space-settings/SpaceSettingsSource';

const noopSubscribe = () => () => {};

export function AutoRecoverMisplacedContentSetting({ source, kind }: { source?: SpaceSettingsSource; kind: 'note' | 'asset' }) {
  const note = kind === 'note';
  const enabled = useSyncExternalStore(
    source?.subscribe ?? noopSubscribe,
    () => (note ? source?.getAutoRecoverMisplacedNotes() : source?.getAutoRecoverMisplacedAssets()) ?? false
  );
  const title = note ? 'Move notes to Inbox' : 'Move files to Assets';
  return (
    <SettingsEntry
      title={title}
      description={note ? 'Recover notes from Assets now and when the Space opens' : 'Recover files from regular folders now and when the Space opens'}
      trailing={
        <Switch aria-label={title} isChecked={enabled}
          onCheckedChange={checked => note ? source?.setAutoRecoverMisplacedNotes(checked) : source?.setAutoRecoverMisplacedAssets(checked)} />
      }
    />
  );
}
