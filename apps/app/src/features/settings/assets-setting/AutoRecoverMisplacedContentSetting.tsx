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
  const title = note ? 'Automatically move misplaced notes to Inbox' : 'Automatically move misplaced assets to Assets';
  return (
    <SettingsEntry
      title={title}
      description={note ? 'Move notes found in Assets to Inbox when opening this Space' : 'Move assets found in regular folders to Assets when opening this Space, unless assets are allowed in those folders'}
      trailing={
        <Switch aria-label={title} isChecked={enabled}
          onCheckedChange={checked => note ? source?.setAutoRecoverMisplacedNotes(checked) : source?.setAutoRecoverMisplacedAssets(checked)} />
      }
    />
  );
}
