import React, { type ReactNode } from 'react';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { SidebarSection } from '../../sidebar/SidebarSection.jsx';
import { Pill } from '../../../components/pill/Pill';
import { Entry } from '../../../components/entry/Entry.jsx';

interface SettingsSpaceItem {
  readonly spaceId: string;
  readonly name: string;
  readonly avatar: ReactNode;
  readonly active: boolean;
}

interface SettingsSidebarProps {
  items: readonly SettingsSpaceItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  panelId: string;
}

export function SettingsSidebar({ items, selectedId, onSelect, panelId }: SettingsSidebarProps) {
  const navigation = useRovingNavigation(items.map(item => item.spaceId), selectedId);

  return (
    <div className="settings-sidebar" role="tablist" aria-label="Settings sections"
      aria-orientation="vertical" {...navigation.groupProps}>
      <SidebarSection hasHeader title="Spaces">
        {items.map((item) => (
          <Entry
            key={item.spaceId}
            leading={item.avatar}
            selected={selectedId === item.spaceId}
            {...navigation.itemProps(item.spaceId)}
            role="tab"
            aria-label={item.name}
            aria-selected={selectedId === item.spaceId}
            aria-controls={panelId}
            trailing={item.active ? <Pill size="small">Current</Pill> : undefined}
            aria-current={item.active ? 'true' : undefined}
            onClick={() => onSelect(item.spaceId)}
          >
            <span className="settings-sidebar__name">{item.name}</span>
          </Entry>
        ))}
      </SidebarSection>
    </div>
  );
}
