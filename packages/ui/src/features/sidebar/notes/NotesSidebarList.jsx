import React, { useRef } from 'react';
import { useFolderDrag } from './useFolderDrag.jsx';
import { StoredDropFeedback } from '../../../components/drag-ghost/DropFeedback';
import { DragGhost } from '../../../components/drag-ghost/DragGhost';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { navigateTreeRow } from '../../../interaction/navigateTreeRow';
import { EmptyEntry } from '../../../components/entry/EmptyEntry.jsx';
import { Button } from '../../../components/button/Button.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { Folder } from './Folder.jsx';
import { ShowMoreEntry } from '../../../components/entry/ShowMoreEntry.jsx';
import { SIDEBAR_PREVIEW } from './recentNotes.mjs';
import { hasModalOverlay } from '../../../components/overlay/hooks/useOverlayInteractions';
import { buildResourceMenu } from '../../resource-actions/buildResourceMenu.ts';
import { folderSortMenu, sortKeyFromAction } from '../../resource-actions/sortChoices.mjs';
import { sortResources, pickCollectionSort } from '@clutter/core';
import { SidebarEntryActions } from '../SidebarEntryActions.jsx';
import { SidebarNoteEntry } from '../SidebarNoteEntry.jsx';
import { SidebarSection } from '../SidebarSection.jsx';
import { useSidebarMenus } from '../useSidebarMenus.ts';

const FOLDER_LIMIT = 10;

function visibleFolderRows(items, state, views, parent = null, level = 0, revealed = {}) {
  const limitKey = parent ?? 'root';
  const expanded = state.limits[limitKey] === true || revealed[limitKey] === true;
  const view = views?.find(view => view.parentFolderId === parent);
  // The static sample sidebar (no saved views) keeps its authored order; live levels default to Core's default sort.
  const sort = view?.sort ?? state.sorts[limitKey] ?? (views ? undefined : { key: 'manual', descending: false });
  const resources = items.map(item => ({ ...item, resourceType: item.children ? 'folder' : 'page', resourceId: item.id }));
  const ordered = sortResources(resources, sort, view?.manualOrder ?? (views ? [] : resources));
  const rows = (expanded ? ordered : ordered.slice(0, FOLDER_LIMIT)).flatMap(
    (item, index) => {
      const row = { ...item, parent, level, tailHidden: !expanded && items.length > FOLDER_LIMIT && index === FOLDER_LIMIT - 1 };
      return item.children && state.folders[item.id]
        ? [row, ...visibleFolderRows(item.children, state, views, item.id, level + 1, revealed)]
        : [row];
    }
  );
  if (items.length > FOLDER_LIMIT) {
    rows.push({
      id: `more:${limitKey}`,
      parent,
      level,
      limitKey,
      hiddenCount: items.length - FOLDER_LIMIT,
      expanded,
    });
  }
  return rows;
}

export function NotesSidebarList({ folders, state, setState, buildNoteMenu, onMoveNote, onNewFolder, onNewNote, onEmptyNote, onFromTemplate, onOpenNote, onOpenFolder, selectedFolderId, selectedPageId, prepareNoteIcon, onNoteIconChange, onEditNote, onEditFolder, onUpdateFolder, onFavoriteFolder, onTrashFolder, onDuplicateFolder, onOpenFolderInNewTab, onMoveFolder, collectionViews, onSort, onDropFolder, dropFolders, templateActions, templateViews }) {
  const favoritesHeader = useRef(null);
  const recentHeader = useRef(null);
  const foldersHeader = useRef(null);
  const menu = useSidebarMenus();
  const { favorites, sorts } = state;
  const recent = state.recent ?? [];
  const currentSort = parent => collectionViews?.find(view => view.parentFolderId === (parent === 'root' ? null : parent))?.sort ?? sorts[parent];
  const sortMenuSelection = (parent, action) => {
    const key = sortKeyFromAction(action);
    if (!key) return;
    if (onSort) { onSort(parent === 'root' ? null : parent, key); return; }
    setState(value => ({ ...value, sorts: { ...value.sorts, [parent]: pickCollectionSort(value.sorts[parent], key) } }));
  };
  // A template folder row (Favorites only) runs the area aware actions of the app, the same as its Templates page.
  const templateSortSelection = (parent, action) => {
    const key = sortKeyFromAction(action);
    if (key) templateActions?.sort(parent, key);
  };
  const favoriteKey = item => 'favorite:' + (item.children ? 'folder:' : 'page:') + item.id;
  const recentKey = item => 'recent:page:' + item.id;
  const noteMenu = (item, key) => handlers => menu(key, buildNoteMenu(item.id, handlers));
  const folderMenu = (row, handlers, favoriteRow) =>
    menu(
      favoriteRow ? favoriteKey(row) : row.id,
      buildResourceMenu(
        { kind: 'folder', id: row.id, area: row.area, favorite: row.favorite === true },
        {
          ...handlers,
          'duplicate': onDuplicateFolder ? () => onDuplicateFolder(row.id, row.revision) : undefined,
          'open-in-new-tab': onOpenFolderInNewTab ? () => onOpenFolderInNewTab(row.id) : undefined,
          'trash': onTrashFolder ? () => onTrashFolder(row.id, row.revision) : undefined,
          'toggle-favorite': onFavoriteFolder ? () => onFavoriteFolder(row.id, row.revision, !row.favorite) : undefined,
          'sort-by': row.area === 'templates'
            ? templateActions && { panel: { title: 'Sort by', items: folderSortMenu(templateViews?.find(view => view.parentFolderId === row.id)?.sort) }, onSelect: templateSortSelection }
            : {
              panel: {
                title: 'Sort by',
                items: folderSortMenu(currentSort(row.id)),
              },
              onSelect: sortMenuSelection,
            },
        }
      )
    );
  const rootMenu = menu('root', {
    items: folderSortMenu(currentSort('root'), true),
    onSelect: (action) => sortMenuSelection('root', action),
  });
  const drag = useFolderDrag({ folders: dropFolders, views: collectionViews, onDrop: onDropFolder });
  const rows = visibleFolderRows(folders, state, collectionViews, null, 0, drag.revealed);
  const select = (id) => setState((value) => ({ ...value, selected: id }));
  const toggleFolder = (id) =>
    setState((value) => ({
      ...value,
      folders: { ...value.folders, [id]: !value.folders[id] },
    }));
  const setSection = (id, expanded) =>
    setState((value) => ({
      ...value,
      sections: { ...value.sections, [id]: expanded },
    }));
  // Favorites and Recent show a few rows and end with the shared "N more" row (the same one the folder lists use); Recent never lists
  // more than RECENT_MAX notes, so it cannot grow into hundreds.
  const toggleLimit = id => setState(value => ({ ...value, limits: { ...value.limits, [id]: !value.limits[id] } }));
  const capped = (list, id) => list.length > SIDEBAR_PREVIEW && state.limits[id] !== true ? list.slice(0, SIDEBAR_PREVIEW) : list;
  const shownFavorites = capped(favorites, 'favorites');
  const shownRecent = capped(recent, 'recent');
  const selectedFavorite = favorites.find(item => item.children ? item.id === state.selected : item.id === (onOpenNote ? selectedPageId : state.selected));
  const useListNavigation = (ids, more, selected, header) => useRovingNavigation(
    more ? [...ids, more] : ids,
    selected,
    'vertical',
    {
      rowControls: true,
      recoverFocus: {
        enabled: () => !hasModalOverlay(),
        fallback: () => header.current,
      },
    }
  );
  const favoritesNavigation = useListNavigation(shownFavorites.map(favoriteKey), favorites.length > SIDEBAR_PREVIEW ? 'more:favorites' : null,
    selectedFavorite ? favoriteKey(selectedFavorite) : undefined, favoritesHeader);
  const selectedRecent = recent.find(item => item.id === (onOpenNote ? selectedPageId : state.selected));
  const recentNavigation = useListNavigation(shownRecent.map(recentKey), recent.length > SIDEBAR_PREVIEW ? 'more:recent' : null,
    selectedRecent ? recentKey(selectedRecent) : undefined, recentHeader);
  const folderNavigation = useRovingNavigation(
    rows.map(({ id }) => id),
    state.selected,
    'vertical',
    {
      rowControls: true,
      recoverFocus: {
        enabled: () => !hasModalOverlay(),
        fallback: () => foldersHeader.current,
      },
      onHierarchyKey(id, key, focusItem) {
        const row = rows.find((item) => item.id === id);
        if (!row) return;
        navigateTreeRow({ key, parentId: row.parent,
          childIds: state.folders[id] ? rows.filter(item => item.parent === id).map(item => item.id)
            : (row.children ?? []).map(item => item.id),
          expanded: Boolean(state.folders[id]), toggle: () => toggleFolder(id), focus: focusItem });
      },
    }
  );

  // A note row in Favorites or Recent: the same row, menu and selection in both, each with its own navigation key.
  const renderNote = (item, key) => (
    <SidebarNoteEntry
      key={key}
      navigationId={key}
      item={item}
      onEdit={onEditNote}
      onMove={onMoveNote}
      prepareIcon={prepareNoteIcon}
      onIconChange={onNoteIconChange}
      menu={noteMenu(item, key)}
      selected={onOpenNote ? selectedPageId === item.id : state.selected === item.id}
      onSelect={() => { select(onOpenNote ? null : item.id); onOpenNote?.(item.id); }}
    />
  );
  // Main's Favorites reuse the folder row without a disclosure or child count.
  // Both placements share resource actions, but each owns its own menu trigger.
  const renderFolder = (row, favoriteRow = false) => (
    <Folder
      key={favoriteRow ? favoriteKey(row) : row.id}
      {...(!favoriteRow ? drag.rowProps(row) : {})}
      folderId={row.id}
      revision={row.revision}
      onEdit={onEditFolder}
      onEmptyNote={onEmptyNote && (id => onEmptyNote(id, row.area))}
      onFromTemplate={onFromTemplate && ((id, handoff) => onFromTemplate(id, handoff, row.area))}
      onNewSubfolder={row.area === 'templates' ? templateActions?.newSubfolder : onNewFolder}
      onMove={row.area === 'templates' ? templateActions?.moveFolder : onMoveFolder}
      onUpdateIcon={onUpdateFolder}
      title={row.title}
      icon={row.icon}
      navigationId={favoriteRow ? favoriteKey(row) : row.id}
      level={favoriteRow ? 0 : row.level}
      // Live: the row is selected while its page is open, and a click opens that page. The chevron still
      // only expands and collapses.
      selected={onOpenFolder ? selectedFolderId === row.id : state.selected === row.id}
      onClick={() => { select(row.id); onOpenFolder?.(row.id); }}
      menu={handlers => folderMenu(row, handlers, favoriteRow)}
      count={favoriteRow ? undefined : row.children.length}
      addLabel={row.area === 'templates' ? 'New template' : 'New note'}
      onAddClick={row.area === 'templates' ? templateActions?.newTemplate && (() => templateActions.newTemplate(row.id)) : onNewNote && (()=>onNewNote(row.id))}
      hasCaret={!favoriteRow}
      isEmpty={row.children.length === 0}
      isExpanded={state.folders[row.id]}
      onExpandToggle={() => toggleFolder(row.id)}
    />
  );

  return (
    <>
      {favorites.length > 0 && (
        <SidebarSection
          hasHeader
          title="Favorites"
          headerRef={favoritesHeader}
          isCollapsible
          isTitleToggle
          isExpanded={state.sections.favorites}
          onExpandedChange={(expanded) => setSection('favorites', expanded)}
          rowNavigation={favoritesNavigation}
        >
          {shownFavorites.map((item) => item.children ? renderFolder(item, true) : renderNote(item, favoriteKey(item)))}
          {favorites.length > SIDEBAR_PREVIEW && (
            <ShowMoreEntry navigationId="more:favorites" hiddenCount={favorites.length - SIDEBAR_PREVIEW}
              isExpanded={state.limits.favorites === true} onToggle={() => toggleLimit('favorites')} />
          )}
        </SidebarSection>
      )}
      {recent.length > 0 && (
        <SidebarSection
          hasHeader
          title="Recents"
          headerRef={recentHeader}
          isCollapsible
          isTitleToggle
          isExpanded={state.sections.recent !== false}
          onExpandedChange={(expanded) => setSection('recent', expanded)}
          rowNavigation={recentNavigation}
        >
          {shownRecent.map((item) => renderNote(item, recentKey(item)))}
          {recent.length > SIDEBAR_PREVIEW && (
            <ShowMoreEntry navigationId="more:recent" hiddenCount={recent.length - SIDEBAR_PREVIEW}
              isExpanded={state.limits.recent === true} onToggle={() => toggleLimit('recent')} />
          )}
        </SidebarSection>
      )}
      <SidebarSection
        hasHeader
        title="Folders"
        // The tree is also where a folder page's folders are dropped, between rows like the tree's own reorder (useCollectionMoveDrag).
        contentProps={{ ref: drag.rootRef, 'data-folder-drop-root': onDropFolder ? '' : undefined }}
        headerRef={foldersHeader}
        isCollapsible
        isTitleToggle
        isExpanded={state.sections.folders}
        onExpandedChange={(expanded) => setSection('folders', expanded)}
        rowNavigation={folderNavigation}
        actions={
          <>
          <SidebarEntryActions
            addLabel="New folder"
            onAdd={onNewFolder && ((event) => onNewFolder(null, event.currentTarget))}
            moreLabel="Folders actions"
            menu={rootMenu}
          />
          </>
        }
      >
        {rows.length === 0 && (
          <EmptyEntry>Create a folder to keep your notes organized</EmptyEntry>
        )}
        {rows.map((row) => {
          if (row.hiddenCount)
            return (
              <ShowMoreEntry
                key={row.id}
                capKey={onDropFolder && !row.expanded ? row.limitKey : undefined}
                navigationId={row.id}
                level={row.level}
                hiddenCount={row.hiddenCount}
                isExpanded={row.expanded}
                onToggle={() =>
                  setState((value) => ({
                    ...value,
                    limits: {
                      ...value.limits,
                      [row.limitKey]: !value.limits[row.limitKey],
                    },
                  }))
                }
              />
            );
          if (!row.children)
            return (
              <SidebarNoteEntry
                key={row.id}
                item={row}
                navigationId={row.id}
                onEdit={onEditNote}
              onMove={onMoveNote}
                prepareIcon={prepareNoteIcon}
                onIconChange={onNoteIconChange}
                menu={noteMenu(row, row.id)}
                level={row.level}
                selected={onOpenNote ? selectedPageId === row.id : state.selected === row.id}
                onSelect={() => { select(row.id); onOpenNote?.(row.id); }}
              />
            );
          return renderFolder(row);
        })}
      </SidebarSection>
      {drag.drag && <DragGhost session={drag.drag.session} />}
      <StoredDropFeedback store={drag.store} />
    </>
  );
}
