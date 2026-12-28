import React, { useState, useSyncExternalStore } from 'react';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { useDateClock } from '../../../components/calendar/dates/dateClock.mjs';
import { EmptyEntry } from '../../../components/entry/EmptyEntry.jsx';
import { Entry } from '../../../components/entry/Entry.jsx';
import { ShowMoreEntry } from '../../../components/entry/ShowMoreEntry.jsx';
import { InlineMessage } from '../../../components/inline-message/InlineMessage.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { Progress } from '../../../components/progress/Progress.jsx';
import { SidebarNavigation } from '../SidebarNavigation';
import { SidebarNoteEntry } from '../SidebarNoteEntry.jsx';
import { SidebarTaskEntry } from '../SidebarTaskEntry.jsx';
import { SidebarSection } from '../SidebarSection';
import { SidebarView } from '../SidebarView';
import { useSidebarTasks } from './useSidebarTasks.mjs';
import { taskNoteGroups } from './taskNoteGroups.mjs';

const shortcuts = [
  { title: 'New task', icon: 'plus' },
  { title: 'Inbox', icon: 'tray', view: 'task-inbox' },
  { title: 'Today', icon: 'calendarToday', view: 'task-today' },
  { title: 'Week', icon: 'calendarDots', view: 'task-week' },
  { title: 'Tasks', icon: 'circleTick', view: 'tasks' },
];
const groupLimit = 10;

export function TasksSidebarView({ notes, focusTasks, now, state, setState,
  selectedPageId, selectedViewId, onOpenView, onOpenNote, onOpen, onComplete, onRefresh, isBusy = () => false,
  disabled = false, unavailable = false, actionError }) {
  const capRows = (rows, id) => ({ rows: state.showAll[id] ? rows : rows.slice(0, groupLimit),
    hiddenCount: Math.max(0, rows.length - groupLimit), showAll: state.showAll[id] === true, capId: `cap:${id}` });
  const toggleLimit = id => setState(value => ({ ...value, showAll: { ...value.showAll, [id]: !value.showAll[id] } }));
  const taskIds = (rows, id) => rows.map(task => `${id}:${task.pageId}`);
  const sections = [
    { id: 'focus', title: 'Focus', read: focusTasks,
      ...capRows([...(focusTasks?.rows ?? [])].sort((a, b) => Number(b.overdue) - Number(a.overdue)), 'focus') },
    { id: 'notes', title: 'Notes', read: notes, ...capRows(notes?.rows ?? [], 'notes') },
  ].map(section => ({ ...section, expanded: !state.collapsed[section.id] }));
  const ids = [];
  for (const section of sections) {
    if (!section.expanded) continue;
    if (section.id === 'focus') ids.push(...taskIds(section.rows, 'focus'));
    else ids.push(...section.rows.map(note => `note:${note.pageId}`));
    if (section.hiddenCount) ids.push(section.capId);
  }
  const rowNavigation = useRovingNavigation(ids, '', 'vertical', {
    rowControls: true, recoverFocus: { enabled: () => true },
  });
  const renderTask = task => <SidebarTaskEntry key={task.pageId} task={task} navigationId={`focus:${task.pageId}`}
    now={now} selected={selectedPageId === task.pageId} onOpen={onOpen} onComplete={onComplete}
    isBusy={isBusy(task.pageId)} disabled={disabled} />;
  const renderMore = (id, cap, level) => cap.hiddenCount > 0 && <ShowMoreEntry navigationId={cap.capId}
    hiddenCount={cap.hiddenCount} isExpanded={cap.showAll} level={level} onToggle={() => toggleLimit(id)} />;
  return <SidebarView rowNavigation={rowNavigation} navigation={<SidebarSection>
    {shortcuts.map(({ title, icon, view }) => <SidebarNavigation key={title} title={title}
      leading={<AppIcon icon={icon} />} selected={view !== undefined && selectedViewId === view}
      disabled={disabled || !view || !onOpenView} tooltip={!view ? 'Task creation is coming soon' : undefined} aria-description={!view ? 'Task creation is coming soon' : undefined}
      onClick={view && onOpenView ? () => onOpenView(view) : undefined} />)}
  </SidebarSection>}>
    {unavailable ? <SidebarSection><EmptyEntry>Tasks are not available yet</EmptyEntry></SidebarSection> : <>
      {actionError && <SidebarSection><InlineMessage>{actionError.message}</InlineMessage>
        <Entry onClick={actionError.retry ?? onRefresh}>{actionError.retry ? 'Retry task change' : 'Refresh tasks'}</Entry></SidebarSection>}
      {sections.map(section => <SidebarSection key={section.id} hasHeader title={section.title}
        isCollapsible isTitleToggle isExpanded={section.expanded} contentProps={{ 'data-task-section': section.id }}
        onExpandedChange={open => setState(value => ({ ...value, collapsed: { ...value.collapsed, [section.id]: !open } }))}>
        {section.read?.status === 'error' ? <><InlineMessage>{section.read.error}</InlineMessage>
          <Entry onClick={onRefresh}>Retry loading tasks</Entry></> : <>
          {section.rows.length === 0 && <EmptyEntry>{section.read?.status !== 'ready' ? 'Loading tasks…'
            : section.id === 'notes' ? 'No notes with open tasks' : 'You’re all clear for today'}</EmptyEntry>}
          {section.id === 'focus' ? section.rows.map(renderTask) : section.rows.map(note => (
            <SidebarNoteEntry key={note.pageId} item={note} data-note-id={note.pageId} navigationId={`note:${note.pageId}`}
              selected={selectedPageId === note.pageId} disabled={disabled || !onOpenNote}
              aria-description={`${note.completed} of ${note.total} tasks completed`}
              onSelect={onOpenNote ? () => onOpenNote(note) : undefined}
              hideTrailingOnHover={false}
              trailing={<Progress value={note.completed} max={note.total} label={`Tasks completed in ${note.title}`} />} />
          ))}
          {renderMore(section.id, section)}
        </>}
      </SidebarSection>)}
    </>}
  </SidebarView>;
}

export function LiveTasksSidebarView({ workspace, pages, pageMetadata, selectedPageId, ...props }) {
  useSyncExternalStore(workspace.subscribe, workspace.snapshot, workspace.snapshot);
  const time = useDateClock();
  const now = new Date(time);
  const reads = useSidebarTasks({ workspace, pages: workspace.pages, pageMetadata,
    now: time, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  // Titles are presentation only. Query heads, ownership and due facts remain
  // the Core read's values for command guards and discovery membership.
  const titles = new Map(pages.map(page => [page.pageId, page]));
  const present = task => {
    const page = titles.get(task.pageId);
    const summary = page && page.sequence >= task.sequence ? { ...task, title: page.title } : task;
    return workspace.presentPageSummary(summary);
  };
  const notes = { ...reads.notes, rows: taskNoteGroups(reads.notes.rows, pages, pageMetadata, now) };
  const focusTasks = { ...reads.focus, rows: reads.focus.rows.map(present) };
  const [actionError, setActionError] = useState(null);
  function run(task, change) {
    setActionError(null);
    return change().then(() => { reads.refresh(); }, error => {
      reads.refresh();
      setActionError({ message: error.message, retry: error.retryChange ? () => run(task, error.retryChange) : error.uncertain ? () => run(task, change) : undefined });
    });
  }
  return <TasksSidebarView {...props} notes={notes} focusTasks={focusTasks} now={now}
    selectedPageId={selectedPageId} disabled={!workspace.canNavigate}
    onOpenNote={note => run(note, () => workspace.open(note.pageId))}
    onOpen={task => run(task, () => workspace.openSidebarTask(task))}
    onComplete={task => run(task, () => workspace.changeSidebarTask(task, { completed: true }))}
    onRefresh={() => { setActionError(null); reads.refresh(); }} isBusy={id => workspace.sidebarTaskActions?.has(id) === true} actionError={actionError} />;
}
