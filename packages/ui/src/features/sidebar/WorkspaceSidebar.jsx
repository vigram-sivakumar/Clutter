import React, { useId, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { useCalendarDay } from '../../components/calendar/dates/dateClock.mjs';
import { toISODate } from '../../components/calendar/dates/toISODate';
import { formatDate } from '../../components/calendar/dates/format';
import { CountBadge } from '../../components/count-badge/CountBadge.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { Tab, Tabs, tabPanelProps } from '../../components/tabs/Tabs.jsx';
import { activeTemplates } from '../collection/templatePickerItems.mjs';
import { holdEditTime, recentNotes } from './notes/recentNotes.mjs';
import { buildResourceMenu } from '../resource-actions/buildResourceMenu.ts';
import { runResourceMenuChange } from '../resource-actions/resourceChangeToast.jsx';
import { DailyNotesView } from './daily-notes/DailyNotesView';
import { editFolderLabels } from './notes/NewFolderContent.jsx';
import { folderEditUpdate } from './notes/folderEditUpdate.mjs';
import { avatarInput } from '../../components/space-avatar/spaceAvatarInput';
import { sortResources } from '@clutter/core';
import { useToast } from '../../components/toast/ToastProvider';
import { NewFolderDialog } from './notes/NewFolderDialog.jsx';
import { showFolderTrashToast } from './notes/folderChangeToast.jsx';
import { OverlayPresence } from '../../components/overlay/OverlayPresence';
import { FolderMoveDialog } from './notes/FolderMoveDialog.jsx';
import { NotesSidebarList } from './notes/NotesSidebarList';
import { Sidebar } from './Sidebar';
import { SidebarCreateMenu } from './SidebarCreateMenu';
import { SidebarHistory } from './SidebarHistory.jsx';
import { SidebarNavigation } from './SidebarNavigation';
import { SidebarSection } from './SidebarSection';
import { SidebarSpaceMenu } from './SidebarSpaceMenu';
import { SidebarView } from './SidebarView';
import { TagsSidebarView } from './tags/TagsSidebarView';
import { LiveTasksSidebarView, TasksSidebarView } from './tasks/TasksSidebarView';
import {
  createSampleDailyNotes,
  createSampleTaskSidebar,
  sampleFavorites,
  sampleFolders,
  sampleTags,
  toggleSampleFavorite,
} from './samples/sidebarSamples.mjs';

const views = [
  { id: 'notes', label: 'Notes', icon: 'note' },
  { id: 'daily-notes', label: 'Daily Notes', icon: 'calendarToday' },
  { id: 'tasks', label: 'Tasks', icon: 'circleTick' },
  { id: 'tags', label: 'Tags', icon: 'tag' },
];

const shortcuts = [
  { label: 'New', icon: 'plus' },
  { label: 'Inbox', icon: 'tray', view: 'unsorted' },
  { label: 'Templates', icon: 'template', view: 'templates' },
  { label: 'Assets', icon: 'layers', view: 'assets' },
];

function SidebarAction({ label, icon, unavailable }) {
  return (
    <Button size="medium" isIconOnly aria-label={label} title={unavailable} disabled>
      <AppIcon icon={icon} />
    </Button>
  );
}

export function WorkspaceSidebar({ leadingControl, spaceName, spaceId, spaces, folders = [], templateFolders = [], templateViews, templateFolderActions, pages = [], pageMetadata = [], onFavoriteNote, onNoteAction, onEditNote, onNewNote, onEmptyNote, onFromTemplate, prepareNoteIcon, onNoteIconChange, onDuplicateFolder, onOpenFolderInNewTab, onCreateFolder, onUpdateFolder, onFavoriteFolder, onTrashFolder, onPrepareTrashUndo, onMoveFolder, onDropFolder, onPrepareMoveUndo, listFolders, resourceMetadata = [], collectionViews, onSort, sidebarState, onSidebarStateChange, taskWorkspace, canGoBack, canGoForward, onBack, onForward, selectedPageId, selectedFolderId, selectedViewId, onOpen, onOpenFolder, onOpenView, onCreate, onOpenDailyNote, showDailyNoteIcons = true, onSwitchSpace, onCreateSpace, onUpdateSpace, onRenameSpace, onDeleteSpace }) {
  const live = spaceName !== undefined;
  const toast = useToast();
  const [sampleActiveView, setSampleActiveView] = useState('notes');
  const activeView = sidebarState?.activeView ?? sampleActiveView;
  const setActiveView = value => onSidebarStateChange
    ? onSidebarStateChange(previous => ({ ...previous, activeView: value })) : setSampleActiveView(value);
  const [folderDialog, setFolderDialog] = useState(null);
  const folderTrigger = useRef(null);
  const [folderMove, setFolderMove] = useState(null);
  // Destination-use order lasts for this window; durable activity is separate.
  const [moveDestinationRecency, setMoveDestinationRecency] = useState({});
  function rememberMoveDestination(targetSpaceId, folderId) {
    setMoveDestinationRecency(previous => ({ ...previous,
      [targetSpaceId]: [folderId, ...(previous[targetSpaceId] ?? []).filter(id => id !== folderId)].slice(0, 100),
    }));
  }
  // A template folder's actions are the app's own, area aware ones (the same the Templates page runs): the sidebar's dialogs act on Notes.
  const templateActions = templateFolderActions && {
    ...templateFolderActions,
    moveFolder: (folderId, handoff) => {
      const record = templateFolders.find(item => item.folderId === folderId);
      return record ? templateFolderActions.moveFolder(record, handoff) : false;
    },
  };
  function showFolderMove(folderId, handoff) {
    const folder = folders.find(item => item.folderId === folderId);
    if (!folder) return false;
    setFolderMove({ folder, spaceId, ...handoff, recentDestinations: moveDestinationRecency });
    return true;
  }
  function showFolderDialog(parentFolderId, trigger) {
    folderTrigger.current = trigger;
    setFolderDialog({ parentFolderId });
  }
  function showEditDialog(folderId, trigger) {
    const folder = folders.find(item => item.folderId === folderId) ?? templateFolders.find(item => item.folderId === folderId);
    if (!folder) return;
    folderTrigger.current = trigger;
    setFolderDialog({ parentFolderId: folder.parentFolderId, folder });
  }
  // Recents holds the open page at the edit time it had when it was opened, so its row stays put while you edit it. The hold is
  // taken again when the selected page changes, so leaving the page re-sorts Recents with the live times.
  const editedAt = pageId => resourceMetadata.find(item => item.resourceType === 'page' && item.resourceId === pageId)?.lastEditedAt;
  const [recentHold, setRecentHold] = useState(() => ({ pageId: selectedPageId, lastEditedAt: editedAt(selectedPageId) }));
  if (recentHold.pageId !== selectedPageId) setRecentHold({ pageId: selectedPageId, lastEditedAt: editedAt(selectedPageId) });
  const { tree: liveFolders, favorites: liveFavorites, recent: liveRecent, inboxCount, templateCount } = useMemo(() => {
    const metadata = new Map(resourceMetadata.map(item => [item.resourceType + ':' + item.resourceId, item]));
    const rows = new Map(folders.map(folder => [folder.folderId, {
      ...metadata.get('folder:' + folder.folderId),
      id: folder.folderId, title: folder.name, icon: folder.icon, revision: folder.revision,
      favorite: folder.favorite === true, resourceType: 'folder', resourceId: folder.folderId, children: [],
    }]));
    const root = [];
    for (const folder of folders) {
      const siblings = folder.parentFolderId ? rows.get(folder.parentFolderId)?.children : root;
      siblings?.push(rows.get(folder.folderId));
    }
    const saved = new Map(pageMetadata.map(item => [item.pageId, item]));
    // Daily Notes belong to the Daily Notes view, never the Notes tree or Inbox.
    const notes=pages.filter(page=>page.kind==='note'&&saved.get(page.pageId)?.status!=='trashed'&&!['daily-note','template'].includes(saved.get(page.pageId)?.role))
      .map(page=>({...metadata.get('page:'+page.pageId),...saved.get(page.pageId),id:page.pageId,rawTitle:page.title,title:page.title||'New note',resourceType:'page',resourceId:page.pageId}));
    for(const note of notes)if(note.parentFolderId)rows.get(note.parentFolderId)?.children.push(note);
    // A favorite template note is a Favorites row like any note (the Notes tree and Inbox never list it); a favorite template
    // folder is a plain row that opens its Templates page. Neither is part of the Notes tree.
    const templates = activeTemplates(pageMetadata, pages);
    const templateRows = templates
      .map(({ page, metadata: entry }) => ({ ...metadata.get('page:' + page.pageId), ...entry, id: page.pageId, rawTitle: page.title, title: page.title || 'New note', resourceType: 'page', resourceId: page.pageId }));
    const favoriteTemplates = templateRows.filter(row => row.favorite);
    const favoriteTemplateFolders = templateFolders.filter(folder => folder.favorite === true && folder.status !== 'trashed').map(folder => ({
      ...metadata.get('folder:' + folder.folderId), id: folder.folderId, title: folder.name, icon: folder.icon, revision: folder.revision,
      favorite: true, resourceType: 'folder', resourceId: folder.folderId, children: [], area: 'templates' }));
    const favoriteNotes=notes.filter(note=>note.favorite).concat(favoriteTemplates);
    // Templates counts the template notes at every depth, never the template folders.
    const templateCount = templates.length;
    // Recent: the notes and templates last edited (never Daily Notes), capped; see recentNotes.
    const recent = recentNotes(holdEditTime(notes.concat(templateRows), recentHold));
    return { tree: root, templateCount, recent, inboxCount: notes.filter(note => !note.parentFolderId).length, favorites: sortResources([...rows.values()].filter(row => row.favorite).concat(favoriteTemplateFolders, favoriteNotes), { key: 'name', descending: false }) };
  }, [folders, templateFolders, resourceMetadata, pages, pageMetadata, recentHold]);
  function favoriteFolder(...input) {
    runResourceMenuChange(toast, () => onFavoriteFolder(...input), 'favouriteOutline');
  }
  function trashFolder(folderId, revision) {
    runResourceMenuChange(toast, async () => {
      const trashed = await onTrashFolder(folderId, revision);
      showFolderTrashToast(toast, trashed, onPrepareTrashUndo);
    }, 'trash');
  }
  const [switchError, setSwitchError] = useState();
  const [switching, setSwitching] = useState(false);

  async function selectSpace(space) {
    setSwitchError(undefined);
    setSwitching(true);
    try {
      setSwitchError(await onSwitchSpace(space));
    } finally {
      setSwitching(false);
    }
  }
  const [sampleNotesState, setSampleNotesState] = useState({
    sections: { favorites: true, recent: true, folders: true },
    folders: { 'sample-projects': true },
    limits: {},
    sorts: {},
    favorites: sampleFavorites,
    selected: null,
  });
  const notesState = sidebarState ? { ...sidebarState, sorts: {}, favorites: liveFavorites, recent: liveRecent }
    : live ? { ...sampleNotesState, favorites: liveFavorites, recent: liveRecent } : sampleNotesState;
  const setNotesState = update => {
    if (!onSidebarStateChange) { setSampleNotesState(update); return; }
    onSidebarStateChange(previous => {
      const next = typeof update === 'function' ? update({ ...previous, sorts: {}, favorites: liveFavorites, recent: liveRecent }) : update;
      return { ...previous, sections: next.sections, folders: next.folders, limits: next.limits, selected: next.selected };
    });
  };
  const [dailyState, setDailyState] = useState({
    earlier: false,
    upcoming: false,
    selected: undefined,
  });
  const [tasksState, setTasksState] = useState(() => ({
    collapsed: {},
    showAll: {},
    expanded: {},
  }));
  const [tagsState, setTagsState] = useState({
    collapsed: {},
    expanded: {},
    selectedNote: null,
  });
  const today = useCalendarDay();
  // Live: only saved Daily Notes that have had content are listed (empty ones stay hidden).
  // The row text is the description, else the weekday; the day number sits in the leading label.
  const dailyEntries = useMemo(() => live
    ? pageMetadata.filter(item => item.role === 'daily-note' && item.hasContent && item.status !== 'trashed')
      .map(item => ({ date: item.day, pageId: item.pageId, icon: item.icon, revision: item.revision, title: item.description?.trim() || formatDate(item.day, 'weekday') }))
    : createSampleDailyNotes(today), [today, live, pageMetadata]);
  const activeDay = live ? pageMetadata.find(item => item.pageId === selectedPageId && item.role === 'daily-note')?.day : undefined;
  const taskPreview = useMemo(() => live ? undefined : createSampleTaskSidebar(today), [today, live]);
  const hasDueTasks = Boolean(taskPreview?.focusTasks.rows.length);
  const buildNoteMenu = (noteId, handlers = {}) => {
    const saved = pageMetadata.find(item => item.pageId === noteId);
    return buildResourceMenu(
      {
        kind: saved?.role === 'template' ? 'template' : 'note',
        id: noteId, status:saved?.status,
        favorite: live ? saved?.favorite : notesState.favorites.some(({ id }) => id === noteId),
      },
      live ? { ...handlers, 'toggle-favorite': saved && onFavoriteNote ? () => onFavoriteNote(noteId, saved.revision, !saved.favorite) : undefined,
        'new-note-from-template': onNoteAction && (() => onNoteAction('new-from-template', noteId)),
        ...Object.fromEntries(['duplicate','trash','restore','delete-permanently','open-in-new-tab'].map(action=>[action,onNoteAction&&(()=>onNoteAction(action,noteId))])) } : {
        'toggle-favorite': (id) =>
          setNotesState((state) => ({
            ...state,
            favorites: toggleSampleFavorite(state.favorites, id),
          })),
      }
    );
  };
  // The two immediate creation actions expand the same Notes folder; Templates has no Notes tree row.
  const createInFolder = create => live && create ? (id, area = 'notes') => {
    if (area !== 'templates') setNotesState(state => ({ ...state, folders: { ...state.folders, [id]: true } }));
    create(id, area);
  } : undefined;
  const tabsId = useId();
  const panelId = tabsId + '-panel';
  return (
    <Sidebar
      controls={
        <>
          {leadingControl}
          <SidebarAction label="Search" icon="magnifyingGlass" unavailable="Search is not available yet" />
          <SidebarHistory canGoBack={canGoBack} canGoForward={canGoForward} onBack={onBack} onForward={onForward} />
        </>
      }
      tabs={
        <Tabs
          id={tabsId}
          value={activeView}
          onValueChange={setActiveView}
          panelId={panelId}
          aria-label="Sidebar views"
        >
          {views.map(({ id, label, icon }) => (
            <Tab
              key={id}
              value={id}
              aria-label={
                id === 'tasks' && hasDueTasks
                  ? 'Tasks, due today or overdue'
                  : label
              }
              hasIndicator={id === 'tasks' && hasDueTasks}
            >
              <AppIcon icon={icon} />
            </Tab>
          ))}
        </Tabs>
      }
      contentProps={tabPanelProps(tabsId, activeView, panelId)}
      footer={
        <>
          {switchError && <p className="sidebar__space-error" role="alert">{switchError}</p>}
          <SidebarSpaceMenu
            name={spaceName ?? 'Space'}
            activeSpaceId={spaceId}
            spaces={spaces}
            onSwitchSpace={onSwitchSpace && !switching ? selectSpace : undefined}
            onCreateSpace={!switching ? onCreateSpace : undefined}
            onUpdateSpace={!switching ? onUpdateSpace : undefined}
            onRenameSpace={onRenameSpace}
            onDeleteSpace={onDeleteSpace}
          />
          <div className="sidebar__footer-actions">
            <SidebarCreateMenu onCreate={onCreate} onOpenToday={live && onOpenDailyNote ? () => onOpenDailyNote(toISODate(new Date())) : undefined} onNewFolder={onCreateFolder && ((trigger) => showFolderDialog(null, trigger))} />
          </div>
        </>
      }
    >
      {activeView === 'notes' && (
        <SidebarView
          navigation={
            <SidebarSection>
              {shortcuts.map(({ label, icon, view }) => (
                <SidebarNavigation
                  key={label}
                  title={label}
                  trailing={live && (view === 'unsorted' || view === 'templates') && <CountBadge size="small" count={view === 'unsorted' ? inboxCount : templateCount} className="count-badge--on-sidebar-hover" />}
                  leading={<AppIcon icon={icon} />}
                  selected={live && view !== undefined && selectedViewId === view}
                  onClick={label === 'New' ? onCreate : view && live ? onOpenView && (() => onOpenView(view)) : undefined}
                />
              ))}
            </SidebarSection>
          }
        >
          <NotesSidebarList
            folders={live ? liveFolders : sampleFolders}
            state={notesState}
            setState={setNotesState}
            buildNoteMenu={buildNoteMenu}
            onEditNote={onEditNote}
            onMoveNote={onNoteAction && ((id, context) => onNoteAction('move-to', id, context))}
            onNewFolder={onCreateFolder && showFolderDialog}
            onNewNote={createInFolder(onNewNote)}
            onEmptyNote={createInFolder(onEmptyNote)}
            onFromTemplate={live ? onFromTemplate : undefined}
            onOpenNote={live ? onOpen : undefined}
            selectedPageId={selectedPageId}
            onOpenFolder={live ? onOpenFolder : undefined}
            selectedFolderId={selectedFolderId}
            prepareNoteIcon={prepareNoteIcon}
            onNoteIconChange={onNoteIconChange}
            onEditFolder={onUpdateFolder && showEditDialog}
            onUpdateFolder={onUpdateFolder}
            onFavoriteFolder={onFavoriteFolder && favoriteFolder}
            onTrashFolder={onTrashFolder && onPrepareTrashUndo && trashFolder}
            onDuplicateFolder={onDuplicateFolder}
            onOpenFolderInNewTab={live ? onOpenFolderInNewTab : undefined}
            onMoveFolder={listFolders && onMoveFolder && showFolderMove}
            dropFolders={folders}
            templateActions={templateActions} templateViews={live ? templateViews : undefined}
            onDropFolder={live ? onDropFolder : undefined}
            collectionViews={live ? collectionViews : undefined}
            onSort={onSort && (async (parent, key) => {
              try { await onSort(parent, key); }
              catch (error) { toast.show({ title: error.message, durationMs: 8000 }); }
            })}
          />
        </SidebarView>
      )}
      {activeView === 'daily-notes' && (
        <DailyNotesView
          entries={dailyEntries}
          today={today}
          state={live ? { ...dailyState, selected: activeDay } : dailyState}
          setState={setDailyState}
          onOpenDate={live ? onOpenDailyNote : undefined}
          showIcons={showDailyNoteIcons}
          prepareIcon={live ? prepareNoteIcon : undefined}
          onIconChange={live ? onNoteIconChange : undefined}
          buildEntryMenu={live ? (entry, handlers) => buildResourceMenu({ kind: 'daily-note', id: entry.pageId, status: 'active' },
            { ...handlers, ...(onNoteAction ? { trash: () => onNoteAction('trash', entry.pageId), 'open-in-new-tab': () => onNoteAction('open-in-new-tab', entry.pageId) } : {}) }) : undefined}
        />
      )}
      {activeView === 'tasks' && (live && taskWorkspace ?
        <LiveTasksSidebarView workspace={taskWorkspace} pages={pages} pageMetadata={pageMetadata}
          state={tasksState} setState={setTasksState} selectedPageId={selectedPageId}
          selectedViewId={selectedViewId} onOpenView={onOpenView} /> :
        <TasksSidebarView {...taskPreview} unavailable={live} now={new Date()}
          state={tasksState} setState={setTasksState} selectedViewId={live ? selectedViewId : undefined}
          onOpenView={live ? onOpenView : undefined} />
      )}
      {activeView === 'tags' && (
        <TagsSidebarView
          unavailable={live}
          tags={live ? [] : sampleTags}
          state={tagsState}
          setState={setTagsState}
          buildNoteMenu={buildNoteMenu}
        />
      )}
      <OverlayPresence>
        {folderDialog && (
          <NewFolderDialog open onClose={() => setFolderDialog(current => current === folderDialog ? null : current)} returnFocusRef={folderTrigger}
            labels={folderDialog.folder ? editFolderLabels : undefined}
            initialName={folderDialog.folder?.name}
            initialDescription={folderDialog.folder?.description}
            initialIcon={folderDialog.folder?.icon}
            folderId={folderDialog.folder?.folderId}
            withCancel={Boolean(folderDialog.folder)}
            onSubmit={async (name, icon, description) => {
              if (folderDialog.folder) {
                const original = folderDialog.folder;
                const update = folderEditUpdate(original, name, icon, description, avatarInput);
                if (update) await onUpdateFolder(original.folderId, original.revision, update);
                return;
              }
              const { parentFolderId } = folderDialog;
              const folder = await onCreateFolder(parentFolderId, name, () => icon && avatarInput(icon), description);
              setActiveView('notes');
              setNotesState(state => ({
                ...state,
                selected: folder.folderId,
                sections: { ...state.sections, folders: true },
                limits: { ...state.limits, [parentFolderId ?? 'root']: true },
                folders: parentFolderId ? { ...state.folders, [parentFolderId]: true } : state.folders,
              }));
            }}
          />
        )}
      </OverlayPresence>
      <OverlayPresence>{folderMove && <FolderMoveDialog source={folderMove} spaces={spaces?.length ? spaces : [{ spaceId, displayName: spaceName }]}
        listFolders={listFolders}
        recentDestinations={folderMove.recentDestinations} onUseDestination={rememberMoveDestination}
        onMoveFolder={onMoveFolder} onPrepareMoveUndo={onPrepareMoveUndo} onCreateFolder={onCreateFolder}
        onClose={() => { folderMove.onClose(); setFolderMove(null); }}
        onEscape={() => { folderMove.onEscape(); setFolderMove(null); }} />}</OverlayPresence>
    </Sidebar>
  );
}
