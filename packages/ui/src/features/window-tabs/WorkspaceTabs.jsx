import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { useContextMenu } from '../../components/context-menu/ContextMenu.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { AppThumbnail } from '../../components/icon/AppThumbnail.jsx';
import { IdentityImageContext } from '../../components/icon/IdentityImageContext';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';
import { useMediaUrlResolver } from '../../components/image-picker/mediaUrl';
import { WindowTab, WindowTabs } from '../../components/window-tabs/WindowTabs.jsx';
import { WindowTabsMenu } from '../../components/window-tabs/WindowTabsMenu.jsx';
import { viewDescriptor } from '../collection/collectionDescriptors.mjs';
import { formatDailyTitle } from '../../components/calendar/dates/dateDisplay.mjs';
import { useCalendarDay } from '../../components/calendar/dates/dateClock.mjs';
import { toDate } from '../../components/calendar/dates/toDate';
import { NEW_TAB_ENTRY } from '../../navigation.mjs';

/** The tab list's images are already display URLs (see `menuRow`), so its image context returns them as they are. */
const displayUrl = (src) => src;

/** A tab's icon: the saved emoji, or the saved image (resolved by the shared resource icon source, like the breadcrumb), else the glyph. */
function TabIcon({ icon, owner, glyph, day }) {
  const src = useResourceIconSource(icon, owner);
  const fallback = <AppIcon icon={glyph} emoji={icon?.emoji} noteId={owner?.pageId} day={day} />;
  if (icon?.type !== 'image') return fallback;
  return <AppThumbnail src={src ?? ''} pending={src === undefined} fallback={fallback} referrerPolicy="no-referrer" />;
}

/**
 * The window's tab strip, above the page. It only draws `WindowNavigation.tabs`: the tabs, their panes and the active ones live in
 * the navigation owner, and every action calls a `WindowWorkspace` method (selectTab, selectPane, closeTab, closePane) or `onNewTab`.
 * Callers pass the saved lists so a title or icon change redraws it.
 */
export function WorkspaceTabs({ model, pages, pageMetadata, folderRecords, onNewTab, variant = 'default', showMenu = false }) {
  const { navigation } = model;
  const today = useCalendarDay();
  const mediaUrl = useMediaUrlResolver();
  const { show: showTabMenu, element: tabMenuElement } = useContextMenu();
  const identity = (pane) => {
    const target = navigation.target(pane);
    if (target?.kind === 'folder') {
      const folder = folderRecords.find((item) => item.folderId === target.id);
      return { title: folder?.name ?? 'Folder', glyph: 'folder', saved: folder?.icon, owner: { kind: 'folder-icon', folderId: target.id } };
    }
    if (target?.kind === 'view') {
      const view = viewDescriptor(target.id);
      return { title: view.title, glyph: view.glyph };
    }
    if (target?.kind === 'page') {
      const saved = pageMetadata.find((item) => item.pageId === target.id);
      const summary = pages.find((item) => item.pageId === target.id);
      const title = saved?.role === 'daily-note' && saved.day ? formatDailyTitle(saved.day, toDate(today)) : summary?.title || 'New note';
      const glyph = saved?.role === 'daily-note' ? 'calendarToday' : saved?.role === 'template' ? 'template' : 'note';
      const day = saved?.role === 'daily-note' && saved.day ? Number(saved.day.slice(-2)) : undefined;
      return { title, glyph, day, saved: saved?.icon, owner: { kind: 'page-icon', pageId: target.id } };
    }
    return { title: 'New tab', glyph: 'note' };
  };
  const leading = ({ glyph, day, saved, owner }) => (glyph || saved ? <TabIcon icon={saved} owner={owner ?? { kind: 'page-icon', pageId: null }} glyph={glyph} day={day} /> : null);
  const isNewTab = (tab) => tab.panes.every((pane) => navigation.entry(pane) === NEW_TAB_ENTRY);
  // New tab is a launcher, not a page: keep it out of the tab strip and tab menu so `+` stays a plain button.
  const tabs = navigation.tabs.filter((tab) => !isNewTab(tab));
  const frozen = model.frozen;
  // The tab list's rows: a tab's titles joined (a split tab has one per pane), and its first pane's icon.
  const menuRow = (entry) => {
    const parts = entry.panes.map(identity);
    const { glyph, day, saved, owner } = parts[0];
    // An uploaded image is stored by hash and resolves to a URL; a linked one keeps its own.
    const iconImage = saved?.hash ? mediaUrl({ ...owner, hash: saved.hash }) : saved?.src;
    return { id: entry.id, title: parts.map((part) => part.title).join(' + '), icon: glyph, noteId: owner?.pageId, day, emoji: saved?.emoji, iconImage };
  };
  // The last open tab has no dismiss: closing it would leave the window with no tab.
  const onClose = tabs.length > 1 && !frozen ? (id) => void model.closeTab(id) : undefined;
  const closeButton = (title, close) => (
    <Button size="xs" isIconOnly aria-label={`Close ${title}`} onClick={() => void close()}>
      <AppIcon icon="dismiss" />
    </Button>
  );
  // Only the active tab's panes can be selected, so a pane of another tab waits for its tab.
  const selectPane = async (tabId, paneId) => {
    if (frozen) return;
    if (navigation.activeTab?.id !== tabId && !(await model.selectTab(tabId))) return;
    model.selectPane(tabId, paneId, false, true);
  };
  const onTabContextMenu = (event, tab, index) => {
    if (frozen) return;
    const others = tabs.filter((item) => item.id !== tab.id).map((item) => item.id);
    const toRight = tabs.slice(index + 1).map((item) => item.id);
    const toLeft = tabs.slice(0, index).map((item) => item.id);
    showTabMenu(event, {
      menuLabel: 'Tab actions',
      items: [
        { id: 'close', label: 'Close', disabled: tabs.length <= 1 },
        { id: 'close-others', label: 'Close others', disabled: others.length === 0 },
        { id: 'close-right', label: 'Close tabs to the right', disabled: toRight.length === 0 },
        { id: 'close-left', label: 'Close tabs to the left', disabled: toLeft.length === 0 },
      ],
      onSelect: (action) => {
        if (action === 'close') void model.closeTab(tab.id);
        else if (action === 'close-others') void model.closeTabs(others);
        else if (action === 'close-right') void model.closeTabs(toRight);
        else if (action === 'close-left') void model.closeTabs(toLeft);
      },
    });
  };
  return (
    <>
    <WindowTabs
      aria-label="Open tabs"
      variant={variant}
      value={navigation.activeTab?.id}
      onValueChange={(id) => { if (!frozen) void model.selectTab(id); }}
      actions={
        <Button variant="ghost" isIconOnly aria-label="New tab" disabled={frozen} onClick={onNewTab}>
          <AppIcon icon="plus" />
        </Button>
      }
      overflowAction={
        showMenu ? (
          <IdentityImageContext.Provider value={displayUrl}>
            <WindowTabsMenu
              tabs={tabs.map(menuRow)}
              closedTabs={navigation.closedTabs.map(menuRow)}
              onSelect={(id) => { if (!frozen) void model.selectTab(id); }}
              onClose={onClose}
              onReopen={(index) => { if (!frozen) void model.reopenClosedTab(index); }}
            />
          </IdentityImageContext.Provider>
        ) : null
      }
    >
      {tabs.map((tab, index) => {
        const items = tab.panes.map((pane) => ({ id: pane.id, ...identity(pane) }));
        const handleContextMenu = frozen ? undefined : (event) => onTabContextMenu(event, tab, index);
        return items.length > 1 ? (
          <WindowTab
            key={tab.id}
            value={tab.id}
            onContextMenu={handleContextMenu}
            panes={items.map((item) => ({
              id: item.id,
              title: item.title,
              leading: leading(item),
              // Closes this pane only; the tab stays open with the others.
              actions: frozen ? null : closeButton(item.title, () => model.closePane(tab.id, item.id)),
            }))}
            activePane={tab.activePaneId}
            onPaneSelect={(paneId) => void selectPane(tab.id, paneId)}
          />
        ) : (
          <WindowTab key={tab.id} value={tab.id} leading={leading(items[0])} actions={onClose ? closeButton(items[0].title, () => model.closeTab(tab.id)) : null} onContextMenu={handleContextMenu}>
            {items[0].title}
          </WindowTab>
        );
      })}
    </WindowTabs>
    {tabMenuElement}
    </>
  );
}
