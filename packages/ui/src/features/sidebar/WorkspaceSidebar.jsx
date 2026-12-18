import React, { useId, useMemo, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { toISODate } from '../../components/calendar/dates/toISODate';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { Tab, Tabs, tabPanelProps } from '../../components/tabs/Tabs.jsx';
import { buildResourceMenu } from '../resource-actions/buildResourceMenu.ts';
import { DailyNotesView } from './daily-notes/DailyNotesView';
import { NotesSidebarList } from './notes/NotesSidebarList';
import { Sidebar } from './Sidebar';
import { SidebarCreateMenu } from './SidebarCreateMenu';
import { SidebarHelpMenu } from './SidebarHelpMenu';
import { SidebarNavigation } from './SidebarNavigation';
import { SidebarSection } from './SidebarSection';
import { SidebarSpaceMenu } from './SidebarSpaceMenu';
import { SidebarView } from './SidebarView';
import { TagsSidebarView } from './tags/TagsSidebarView';
import { groupSidebarTasks, TasksSidebarView } from './tasks/TasksSidebarView';
import {
  createSampleDailyNotes,
  createSampleTasks,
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
  { label: 'Inbox', icon: 'tray' },
  { label: 'Templates', icon: 'template' },
  { label: 'Assets', icon: 'layers' },
];

function SidebarAction({ label, icon }) {
  return (
    <Button size="medium" isIconOnly aria-label={label} disabled>
      <AppIcon icon={icon} />
    </Button>
  );
}

export function WorkspaceSidebar({ spaceName, spaceId, spaces, pages = [], selectedPageId, onOpen, onCreate, onSwitchSpace, onCreateSpace, onUpdateSpace, onRenameSpace, onDeleteSpace, readAvatar }) {
  const live = spaceName !== undefined;
  const [activeView, setActiveView] = useState('notes');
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
  const [notesState, setNotesState] = useState({
    sections: { favorites: true, folders: true },
    folders: { 'sample-projects': true },
    limits: {},
    sorts: {},
    favorites: sampleFavorites,
    selected: null,
  });
  const [dailyState, setDailyState] = useState({
    earlier: false,
    upcoming: false,
    selected: undefined,
  });
  const [tasksState, setTasksState] = useState(() => ({
    collapsed: {},
    showAll: {},
    completed: new Set(),
  }));
  const [tagsState, setTagsState] = useState({
    collapsed: {},
    expanded: {},
    selectedNote: null,
  });
  const today = toISODate(new Date());
  const dailyEntries = useMemo(() => live ? [] : createSampleDailyNotes(today), [today, live]);
  const tasks = useMemo(
    () =>
      live ? [] : createSampleTasks(today).filter(
        ({ id }) => !tasksState.completed.has(id)
      ),
    [today, tasksState.completed, live]
  );
  const taskGroups = useMemo(
    () => groupSidebarTasks(tasks, today),
    [tasks, today]
  );
  const hasDueTasks = taskGroups.today.length + taskGroups.overdue.length > 0;
  const buildNoteMenu = (noteId) =>
    buildResourceMenu(
      {
        kind: 'note',
        id: noteId,
        favorite: notesState.favorites.some(({ id }) => id === noteId),
      },
      {
        'toggle-favorite': (id) =>
          setNotesState((state) => ({
            ...state,
            favorites: toggleSampleFavorite(state.favorites, id),
          })),
      }
    );
  const tabsId = useId();
  const panelId = tabsId + '-panel';
  return (
    <Sidebar
      controls={
        <>
          <SidebarAction label="Search" icon="magnifyingGlass" />
          <SidebarCreateMenu onCreate={onCreate} />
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
            readAvatar={readAvatar}
          />
          <div className="sidebar__footer-actions">
            <SidebarHelpMenu />
            <SidebarAction label="Archive" icon="archive" />
          </div>
        </>
      }
    >
      {activeView === 'notes' && (
        <SidebarView
          navigation={
            <SidebarSection>
              {shortcuts.map(({ label, icon }) => (
                <SidebarNavigation
                  key={label}
                  title={label}
                  leading={<AppIcon icon={icon} />}
                  onClick={label === 'New' ? onCreate : undefined}
                />
              ))}
            </SidebarSection>
          }
        >
          {live ? (
            <SidebarSection>
              {pages.filter(({ kind }) => kind === 'note').map(({ pageId, title }) => (
                <SidebarNavigation
                  key={pageId}
                  title={title || 'New note'}
                  leading={<AppIcon icon="note" />}
                  selected={selectedPageId === pageId}
                  onClick={() => onOpen(pageId)}
                />
              ))}
            </SidebarSection>
          ) : <NotesSidebarList
            folders={sampleFolders}
            state={notesState}
            setState={setNotesState}
            buildNoteMenu={buildNoteMenu}
          />}
        </SidebarView>
      )}
      {activeView === 'daily-notes' && (
        <DailyNotesView
          entries={dailyEntries}
          today={today}
          state={dailyState}
          setState={setDailyState}
        />
      )}
      {activeView === 'tasks' && (
        <TasksSidebarView
          groups={taskGroups}
          count={tasks.length}
          today={today}
          state={tasksState}
          setState={setTasksState}
        />
      )}
      {activeView === 'tags' && (
        <TagsSidebarView
          tags={live ? [] : sampleTags}
          state={tagsState}
          setState={setTagsState}
          buildNoteMenu={buildNoteMenu}
        />
      )}
    </Sidebar>
  );
}
