import React, { useId, useState } from 'react';
import type { Space, SpaceAvatarInput } from '@clutter/core';
import { RoundIconButton } from '../../components/button/RoundIconButton';
import { SpaceAvatar, type ReadSpaceAvatar } from '../../components/space-avatar/SpaceAvatar';
import { SettingsSidebar } from './settings-sidebar/SettingsSidebar';
import { SettingsPage } from './settings-page/SettingsPage';
import { SpacePage } from './space-page/SpacePage';

export interface SettingsProps {
  spaces: readonly Space[];
  activeSpaceId: string;
  readAvatar?: ReadSpaceAvatar;
  onUpdateSpace: (spaceId: string, operationId: string, avatar: SpaceAvatarInput | null) => Promise<string | void>;
  onRenameSpace: (spaceId: string, name: string, operationId: string) => Promise<string | void>;
  onDeleteSpace: (spaceId: string, confirmationName: string, operationId: string) => Promise<string | void>;
  onClose: () => void;
}

export function Settings({ spaces, activeSpaceId, readAvatar, onUpdateSpace, onRenameSpace, onDeleteSpace, onClose }: SettingsProps) {
  const [selectedId, setSelectedId] = useState(activeSpaceId);
  const panelId = useId();
  const selected = spaces.find(space => space.spaceId === selectedId) ??
    spaces.find(space => space.spaceId === activeSpaceId) ?? spaces[0];
  const renderAvatar = (space: Space) => (
    <SpaceAvatar avatar={space.avatar} name={space.displayName} spaceId={space.spaceId} readImage={readAvatar} />
  );

  return (
    <div className="settings">
      <SettingsSidebar
        items={spaces.map(space => ({
          spaceId: space.spaceId,
          name: space.displayName,
          avatar: renderAvatar(space),
          active: space.spaceId === activeSpaceId,
        }))}
        selectedId={selected?.spaceId ?? activeSpaceId}
        onSelect={setSelectedId}
        panelId={panelId}
      />
      {selected && (
        <SettingsPage key={selected.spaceId} id={panelId} role="tabpanel"
          aria-label={selected.displayName} title="Space setting">
          <SpacePage
            spaceId={selected.spaceId}
            onRename={(name, operationId) => onRenameSpace(selected.spaceId, name, operationId)}
            onDelete={(confirmationName, operationId) => onDeleteSpace(selected.spaceId, confirmationName, operationId)}
            name={selected.displayName}
            avatar={renderAvatar(selected)}
            hasAvatar={Boolean(selected.avatar)}
            onChangeAvatar={(operationId, avatar) => onUpdateSpace(selected.spaceId, operationId, avatar)}
          />
        </SettingsPage>
      )}
      <RoundIconButton className="settings__close" icon="dismiss" aria-label="Close settings" onClick={onClose} />
    </div>
  );
}
