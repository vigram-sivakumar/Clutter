import React from 'react';
import { sortResources } from '@clutter/core';
import { Card } from '../../components/card/Card.jsx';
import { CardGrid } from '../../components/card-grid/CardGrid.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { IdentityImageContext } from '../../components/icon/IdentityImageContext';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';

/** A folder card is a compact header-only card (title row and one count line), one row high, as in main. */
const FOLDER_CARD_COLUMNS = { min: 200, max: 5 };
const FOLDER_CARD_ROW_HEIGHT = 64;

/** A folder's subfolders as plain data, in the folder's saved order (the same sort the sidebar level uses). Active folders
 * only. Each carries its counts: its own subfolders and the active notes filed in it (Daily Notes belong to their own view).
 * `folders` is the Core folder list; the rest is what the model already holds. */
export function childFolders({ folderId, folders = [], pages = [], pageMetadata = [], resourceMetadata = [], view }) {
  const active = folders.filter(folder => folder.status !== 'trashed');
  const dates = new Map(resourceMetadata.filter(item => item.resourceType === 'folder').map(item => [item.resourceId, item]));
  const noteCount = new Map();
  const pageIds = new Set(pages.filter(page => page.kind === 'note').map(page => page.pageId));
  for (const item of pageMetadata) {
    if (!pageIds.has(item.pageId) || !item.parentFolderId || item.status === 'trashed' || item.role === 'daily-note') continue;
    noteCount.set(item.parentFolderId, (noteCount.get(item.parentFolderId) ?? 0) + 1);
  }
  const subfolders = new Map();
  for (const folder of active) if (folder.parentFolderId) subfolders.set(folder.parentFolderId, (subfolders.get(folder.parentFolderId) ?? 0) + 1);
  const children = active.filter(folder => folder.parentFolderId === folderId).map(folder => ({
    resourceType: 'folder', resourceId: folder.folderId, folderId: folder.folderId,
    title: folder.name, icon: folder.icon ?? undefined,
    createdAt: dates.get(folder.folderId)?.createdAt ?? null,
    lastEditedAt: dates.get(folder.folderId)?.lastEditedAt ?? null,
    lastOpenedAt: dates.get(folder.folderId)?.lastOpenedAt ?? null,
    subfolderCount: subfolders.get(folder.folderId) ?? 0, noteCount: noteCount.get(folder.folderId) ?? 0,
  }));
  return sortResources(children, view?.sort, view?.manualOrder ?? []);
}

/** "2 Subfolders" and "3 Notes", the wording and casing main's folder card uses, as two parts with a gap between them (no dot). */
export const folderSummary = folder => (
  <span className="folder-summary">
    <span>{folder.subfolderCount} Subfolders</span>
    <span>{folder.noteCount} Notes</span>
  </span>
);

/** The folder's emoji or image icon (the folder icon when it has none). */
function FolderLeading({ folder }) {
  const image = useResourceIconSource(folder.icon, { kind: 'folder-icon', folderId: folder.folderId });
  if (folder.icon?.type !== 'image') return <AppIcon icon="folder" emoji={folder.icon?.emoji} />;
  return (
    <IdentityImageContext.Provider value={() => image}>
      <AppIcon icon="folder" iconImage={folder.icon.hash ?? folder.icon.src} />
    </IdentityImageContext.Provider>
  );
}

/** Subfolders (from `childFolders`) as a row of compact cards above a folder's notes, in every layout. There is no create
 * card: a folder is made from the header. `onOpen(folderId)` opens one; `onContextMenu(event, folder)` is its right-click. */
export function FolderCardGrid({ folders, label, onOpen, onContextMenu, selectionFor, dragFor }) {
  return (
    <CardGrid label={label} columns={FOLDER_CARD_COLUMNS} rowHeight={FOLDER_CARD_ROW_HEIGHT}>
      {folders.map(folder => (
        <Card
          key={folder.folderId}
          title={folder.title}
          leading={<FolderLeading folder={folder} />}
          description={folderSummary(folder)}
          onOpen={onOpen ? () => onOpen(folder.folderId) : undefined}
          onContextMenu={onContextMenu ? event => onContextMenu(event, folder) : undefined}
          selection={selectionFor?.(folder)}
          {...dragFor?.('folder', folder.folderId)}
          aria-label={folder.title}
        />
      ))}
    </CardGrid>
  );
}
