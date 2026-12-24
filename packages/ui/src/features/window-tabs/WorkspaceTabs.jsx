import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { AppThumbnail } from '../../components/icon/AppThumbnail.jsx';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';
import { WindowTab, WindowTabs } from '../../components/window-tabs/WindowTabs.jsx';
import { viewDescriptor } from '../collection/collectionDescriptors.mjs';
import { dailyTitle } from '../sidebar/daily-notes/dailyTitle.mjs';

/** A tab's icon: the saved emoji, or the saved image (resolved by the shared resource icon source, like the breadcrumb), else the glyph. */
function TabIcon({ icon, owner, glyph }) {
  const src = useResourceIconSource(icon, owner);
  const fallback = <AppIcon icon={glyph} emoji={icon?.emoji} />;
  if (icon?.type !== 'image') return fallback;
  return <AppThumbnail src={src ?? ''} pending={src === undefined} size={16} radius={3} fallback={fallback} referrerPolicy="no-referrer" />;
}

/**
 * The window's tab strip, above the page. It only draws `WindowNavigation.tabs`: the tabs, their panes and the active ones live in
 * the navigation owner, and every action calls a `WindowWorkspace` method (selectTab, selectPane, closeTab) or `onNewTab`.
 * Callers pass the saved lists so a title or icon change redraws it.
 */
export function WorkspaceTabs({ model, pages, pageMetadata, folderRecords, onNewTab }) {
  const { navigation } = model;
  const identity = (pane) => {
    const target = navigation.target(pane);
    if (target?.kind === 'folder') {
      const folder = folderRecords.find((item) => item.folderId === target.id);
      return { title: folder?.name ?? 'Folder', glyph: 'folder', saved: folder?.icon, owner: { kind: 'folder-icon', folderId: target.id } };
    }
    if (target?.kind === 'view') {
      const view = viewDescriptor(target.id);
      return { title: view.title, glyph: target.id === 'templates' ? 'template' : undefined };
    }
    if (target?.kind === 'page') {
      const saved = pageMetadata.find((item) => item.pageId === target.id);
      const summary = pages.find((item) => item.pageId === target.id);
      const title = saved?.role === 'daily-note' && saved.day ? dailyTitle(saved.day) : summary?.title || 'New note';
      return { title, glyph: saved?.role === 'template' ? 'template' : 'note', saved: saved?.icon, owner: { kind: 'page-icon', pageId: target.id } };
    }
    return { title: 'New tab', glyph: 'note' };
  };
  const leading = ({ glyph, saved, owner }) => (glyph || saved ? <TabIcon icon={saved} owner={owner ?? { kind: 'page-icon', pageId: null }} glyph={glyph} /> : null);
  const tabs = navigation.tabs;
  const frozen = model.frozen;
  return (
    <WindowTabs
      aria-label="Open tabs"
      value={navigation.activeTab?.id}
      onValueChange={(id) => { if (!frozen) void model.selectTab(id); }}
      actions={
        <Button variant="ghost" isIconOnly aria-label="New tab" disabled={frozen} onClick={onNewTab}>
          <AppIcon icon="plus" />
        </Button>
      }
    >
      {tabs.map((tab) => {
        const items = tab.panes.map((pane) => ({ id: pane.id, ...identity(pane) }));
        // The last tab has no close button: closing it would leave the window with no tab.
        const close = tabs.length > 1 && !frozen ? (
          <Button size="xs" isIconOnly aria-label={`Close ${items[0].title}`} onClick={() => void model.closeTab(tab.id)}>
            <AppIcon icon="dismiss" />
          </Button>
        ) : null;
        return items.length > 1 ? (
          <WindowTab
            key={tab.id}
            value={tab.id}
            panes={items.map((item) => ({ id: item.id, title: item.title, leading: leading(item), actions: close }))}
            activePane={tab.activePaneId}
            onPaneSelect={(paneId) => { if (!frozen) model.selectPane(tab.id, paneId, false, true); }}
          />
        ) : (
          <WindowTab key={tab.id} value={tab.id} leading={leading(items[0])} actions={close}>
            {items[0].title}
          </WindowTab>
        );
      })}
    </WindowTabs>
  );
}
