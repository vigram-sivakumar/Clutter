import React, { useState, useSyncExternalStore } from 'react';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { useDateClock } from '../../../components/calendar/dates/dateClock.mjs';
import { formatDailyTitle, formatTaskDue } from '../../../components/calendar/dates/dateDisplay.mjs';
import { Checkbox } from '../../../components/checkbox/Checkbox.jsx';
import { EmptyEntry } from '../../../components/entry/EmptyEntry.jsx';
import { Entry } from '../../../components/entry/Entry.jsx';
import { ShowMoreEntry } from '../../../components/entry/ShowMoreEntry.jsx';
import { InlineMessage } from '../../../components/inline-message/InlineMessage.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { IdentityImageContext } from '../../../components/icon/IdentityImageContext';
import { useResourceIconSource } from '../../../components/icon/useResourceIconSource';
import { SidebarNavigation } from '../SidebarNavigation';
import { SidebarSection } from '../SidebarSection';
import { SidebarView } from '../SidebarView';
import { useSidebarTasks } from './useSidebarTasks.mjs';

const shortcuts = [
  { title: 'New task', icon: 'plus' },
  { title: 'Inbox', icon: 'tray', view: 'task-inbox' },
  { title: 'Today', icon: 'calendarToday', view: 'task-today' },
  { title: 'Week', icon: 'calendar', view: 'task-week' },
  { title: 'Tasks', icon: 'circleTick', view: 'tasks' },
];
const groupLimit = 10;

function NoteLeading({ note }) {
  const image = useResourceIconSource(note.icon, { kind: 'page-icon', pageId: note.pageId });
  return <IdentityImageContext.Provider value={() => image}>
    <AppIcon icon={note.role === 'daily-note' ? 'calendarToday' : note.role === 'template' ? 'template' : 'note'}
      noteId={note.pageId} day={note.day ? Number(note.day.slice(-2)) : undefined}
      emoji={note.icon?.emoji} iconImage={note.icon?.hash ?? note.icon?.src} />
  </IdentityImageContext.Provider>;
}

/** Checkbox and page opener are siblings: each has its own native/Entry activation and focus. */
function TaskRow({ task, sectionId, now, selectedPageId, onOpen, onComplete, isBusy = false, disabled }) {
  const title = task.title || 'New task';
  const due = formatTaskDue(task.task.due, now);
  return <div className="task-row" data-task-id={task.pageId} aria-busy={isBusy || undefined}>
    <Checkbox navigationId={`${sectionId}:complete:${task.pageId}`} ariaLabel={`Complete task: ${title}`} disabled={disabled || isBusy || !onComplete}
      onCheckedChange={() => onComplete(task)} />
    <Entry navigationId={`${sectionId}:${task.pageId}`} disabled={disabled || isBusy || !onOpen}
      selected={selectedPageId === task.pageId} onClick={onOpen ? () => onOpen(task) : undefined}
      hideTrailingOnHover={false}
      trailing={due && <span className="task__due-date" data-overdue={task.overdue || undefined}>{due}</span>}>
      <span className="task-title" title={title}>{title}</span>
    </Entry>
  </div>;
}

export function TasksSidebarView({ note, noteTasks, focusTasks, now, state, setState,
  selectedPageId, selectedViewId, onOpenView, onOpen, onComplete, onRefresh, isBusy = () => false,
  disabled = false, unavailable = false, actionError }) {
  const sections = [
    ...(note ? [{ id: 'note', title: note.title || 'New note', leading: <NoteLeading note={note} />, read: noteTasks }] : []),
    { id: 'focus', title: 'Focus', read: focusTasks },
  ].map(section => {
    const rows = section.id === 'focus'
      ? [...(section.read?.rows ?? [])].sort((a, b) => Number(b.overdue) - Number(a.overdue))
      : section.read?.rows ?? [];
    const expanded = !state.collapsed[section.id];
    const showAll = state.showAll[section.id] === true;
    return { ...section, expanded, showAll, rows: showAll ? rows : rows.slice(0, groupLimit),
      hiddenCount: Math.max(0, rows.length - groupLimit), capId: `cap:${section.id}` };
  });
  const rowNavigation = useRovingNavigation(sections.flatMap(({ id, rows, expanded, hiddenCount, capId }) =>
    expanded ? [...rows.flatMap(task => [`${id}:complete:${task.pageId}`, `${id}:${task.pageId}`]), ...(hiddenCount ? [capId] : [])] : []),
  '', 'vertical', { rowControls: true, recoverFocus: { enabled: () => true } });
  return <SidebarView rowNavigation={rowNavigation} navigation={<SidebarSection>
    {shortcuts.map(({ title, icon, view }) => <SidebarNavigation key={title} title={title}
      leading={<AppIcon icon={icon} />} selected={view !== undefined && selectedViewId === view}
      disabled={disabled || !view || !onOpenView} tooltip={!view ? 'Task creation is coming soon' : undefined} aria-description={!view ? 'Task creation is coming soon' : undefined}
      onClick={view && onOpenView ? () => onOpenView(view) : undefined} />)}
  </SidebarSection>}>
    {unavailable ? <SidebarSection><EmptyEntry>Tasks are not available yet</EmptyEntry></SidebarSection> : <>
      {actionError && <SidebarSection><InlineMessage>{actionError.message}</InlineMessage>
        <Entry onClick={actionError.retry ?? onRefresh}>{actionError.retry ? 'Retry task change' : 'Refresh tasks'}</Entry></SidebarSection>}
      {sections.map(({ id, title, leading, read, expanded, showAll, rows, hiddenCount, capId }) =>
        <SidebarSection key={id === 'note' ? note.pageId : id} hasHeader title={title} leading={leading}
          isCollapsible isTitleToggle isExpanded={expanded}
          contentProps={{ 'data-task-section': id }}
          onExpandedChange={open => setState(value => ({ ...value, collapsed: { ...value.collapsed, [id]: !open } }))}>
          {read?.status === 'error' ? <><InlineMessage>{read.error}</InlineMessage>
            <Entry onClick={onRefresh}>Retry loading tasks</Entry></> : <>
            {rows.length === 0 && <EmptyEntry>{read?.status !== 'ready' ? 'Loading tasks…'
              : id === 'note' ? 'No open tasks' : 'You’re all clear for today'}</EmptyEntry>}
            {rows.map(task => <TaskRow key={task.pageId} task={task} sectionId={id} now={now}
              selectedPageId={selectedPageId} onOpen={onOpen} onComplete={onComplete}
              isBusy={isBusy(task.pageId)} disabled={disabled} />)}
            {hiddenCount > 0 && <ShowMoreEntry navigationId={capId} hiddenCount={hiddenCount} isExpanded={showAll}
              onToggle={() => setState(value => ({ ...value, showAll: { ...value.showAll, [id]: !value.showAll[id] } }))} />}
          </>}
        </SidebarSection>)}
    </>}
  </SidebarView>;
}

export function LiveTasksSidebarView({ workspace, pages, pageMetadata, selectedPageId, ...props }) {
  useSyncExternalStore(workspace.subscribe, workspace.snapshot, workspace.snapshot);
  const time = useDateClock();
  const now = new Date(time);
  const selected = pages.find(page => page.pageId === selectedPageId);
  const noteId = selected?.kind === 'note' ? selected.pageId : workspace.ownerNoteId(selectedPageId);
  const metadata = pageMetadata.find(item => item.pageId === noteId);
  const page = pages.find(item => item.pageId === noteId);
  const note = page && metadata?.status !== 'trashed' ? { ...metadata, ...page,
    title: metadata?.role === 'daily-note' ? formatDailyTitle(metadata.day, now) : page.title } : undefined;
  const reads = useSidebarTasks({ workspace, noteId: note?.pageId, pages: workspace.pages, pageMetadata,
    now: time, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const [actionError, setActionError] = useState(null);
  function run(task, change) {
    setActionError(null);
    return change().then(() => { reads.refresh(); }, error => {
      reads.refresh();
      setActionError({ message: error.message, retry: error.retryChange ? () => run(task, error.retryChange) : error.uncertain ? () => run(task, change) : undefined });
    });
  }
  return <TasksSidebarView {...props} note={note} noteTasks={reads.note} focusTasks={reads.focus} now={now}
    selectedPageId={selectedPageId} disabled={!workspace.canNavigate}
    onOpen={task => run(task, () => workspace.openSidebarTask(task))}
    onComplete={task => run(task, () => workspace.changeSidebarTask(task, { completed: true }))}
    onRefresh={() => { setActionError(null); reads.refresh(); }} isBusy={id => workspace.sidebarTaskActions?.has(id) === true} actionError={actionError} />;
}
