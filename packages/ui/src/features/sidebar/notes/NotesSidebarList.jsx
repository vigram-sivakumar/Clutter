import React, { useRef } from 'react';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { navigateTreeRow } from '../../../interaction/navigateTreeRow';
import { EmptyEntry } from '../../../components/entry/EmptyEntry.jsx';
import { Button } from '../../../components/button/Button.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { Folder } from './Folder.jsx';
import { ShowMoreEntry } from '../../../components/entry/ShowMoreEntry.jsx';
import { hasModalOverlay } from '../../../components/overlay/hooks/useOverlayInteractions';
import { buildResourceMenu } from '../../resource-actions/buildResourceMenu.ts';
import { folderSortMenu } from './folderSortMenu.mjs';
import { sortResources, pickCollectionSort } from '@clutter/core';
import { SidebarEntryActions } from '../SidebarEntryActions.jsx';
import { SidebarNoteEntry } from '../SidebarNoteEntry.jsx';
import { SidebarSection } from '../SidebarSection.jsx';
import { useSidebarMenus } from '../useSidebarMenus.ts';

const FOLDER_LIMIT = 10;

function visibleFolderRows(items, state, views, parent = null, level = 0) {
  const limitKey = parent ?? 'root';
  const expanded = state.limits[limitKey] === true;
  const view = views?.find(view => view.parentFolderId === parent);
  const sort = view?.sort ?? state.sorts[limitKey];
  const resources = items.map(item => ({ ...item, resourceType: item.children ? 'folder' : 'page', resourceId: item.id }));
  const ordered = sortResources(resources, sort, view?.manualOrder ?? (views ? [] : resources));
  const rows = (expanded ? ordered : ordered.slice(0, FOLDER_LIMIT)).flatMap(
    (item) => {
      const row = { ...item, parent, level };
      return item.children && state.folders[item.id]
        ? [row, ...visibleFolderRows(item.children, state, views, item.id, level + 1)]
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

export function NotesSidebarList({ folders, state, setState, buildNoteMenu, onNewFolder, onOpenNote, selectedPageId, readIcon, onEditFolder, onUpdateFolder, onMoveFolder, collectionViews, onSort }) {
  const favoritesHeader = useRef(null);
  const foldersHeader = useRef(null);
  const menu = useSidebarMenus();
  const { favorites, sorts } = state;
  const currentSort = parent => collectionViews?.find(view => view.parentFolderId === (parent === 'root' ? null : parent))?.sort ?? sorts[parent];
  const sortMenuSelection = (parent, action) => {
    const key = action.slice('sort:'.length);
    if (!['name', 'created', 'updated', 'opened', 'manual'].includes(key)) return;
    if (onSort) { onSort(parent === 'root' ? null : parent, key); return; }
    setState(value => ({ ...value, sorts: { ...value.sorts, [parent]: pickCollectionSort(value.sorts[parent], key) } }));
  };
  const noteMenu = (item, key) => menu(key, buildNoteMenu(item.id));
  const folderMenu = (folderId, handlers) =>
    menu(
      folderId,
      buildResourceMenu(
        { kind: 'folder', id: folderId },
        {
          ...handlers,
          'sort-by': {
            panel: {
              title: 'Sort by',
              items: folderSortMenu(currentSort(folderId)),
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
  const rows = visibleFolderRows(folders, state, collectionViews);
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
  const favoritesNavigation = useRovingNavigation(
    favorites.map(({ id }) => id),
    state.selected,
    'vertical',
    {
      rowControls: true,
      recoverFocus: {
        enabled: () => !hasModalOverlay(),
        fallback: () => favoritesHeader.current,
      },
    }
  );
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
          {favorites.map((item) => (
            <SidebarNoteEntry
              key={item.id}
              item={item}
              menu={noteMenu(item, `favorite:${item.id}`)}
              selected={state.selected === item.id}
              onSelect={() => select(item.id)}
            />
          ))}
        </SidebarSection>
      )}
      <SidebarSection
        hasHeader
        title="Folders"
        headerRef={foldersHeader}
        isCollapsible
        isTitleToggle
        isExpanded={state.sections.folders}
        onExpandedChange={(expanded) => setSection('folders', expanded)}
        rowNavigation={folderNavigation}
        forceHover={rootMenu.open}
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
                menu={noteMenu(row, row.id)}
                level={row.level}
                selected={onOpenNote ? selectedPageId === row.id : state.selected === row.id}
                onSelect={() => { select(row.id); onOpenNote?.(row.id); }}
              />
            );
          return (
            <Folder
              key={row.id}
              folderId={row.id}
              revision={row.revision}
              onEdit={onEditFolder}
              onMove={onMoveFolder}
              onUpdateIcon={onUpdateFolder}
              title={row.title}
              icon={row.icon}
              readIcon={readIcon}
              navigationId={row.id}
              level={row.level}
              selected={state.selected === row.id}
              onClick={() => select(row.id)}
              menu={(handlers) => folderMenu(row.id, handlers)}
              count={row.children.length}
              addLabel={onNewFolder ? 'New folder' : 'New note'}
              onAddClick={onNewFolder && ((event) => onNewFolder(row.id, event.currentTarget))}
              isEmpty={row.children.length === 0}
              isExpanded={state.folders[row.id]}
              onExpandToggle={() => toggleFolder(row.id)}
            />
          );
        })}
      </SidebarSection>
    </>
  );
}
