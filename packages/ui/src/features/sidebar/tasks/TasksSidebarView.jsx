import React, { useState, useSyncExternalStore } from 'react';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { navigateTreeRow } from '../../../interaction/navigateTreeRow';
import { TreeEntryLeading } from '../../../components/entry/TreeEntryLeading.jsx';
import { useDateClock } from '../../../components/calendar/dates/dateClock.mjs';
import { formatTaskDue } from '../../../components/calendar/dates/dateDisplay.mjs';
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
import { taskNoteGroups } from './taskNoteGroups.mjs';

const shortcuts = [
  { title: 'New task', icon: 'plus' },
  { title: 'Inbox', icon: 'tray', view: 'task-inbox' },
  { title: 'Today', icon: 'calendarToday', view: 'task-today' },
  { title: 'Week', icon: 'calendarDots', view: 'task-week' },
  { title: 'Tasks', icon: 'circleTick', view: 'tasks' },
];
const groupLimit = 10;

function NoteLeading({ note, expanded, onExpandToggle, disabled }) {
  const image = useResourceIconSource(note.icon, { kind: 'page-icon', pageId: note.pageId });
  return <IdentityImageContext.Provider value={() => image}>
    <TreeEntryLeading icon={note.role === 'daily-note' ? 'calendarToday' : 'note'}
      noteId={note.pageId} day={note.day ? Number(note.day.slice(-2)) : undefined}
      emoji={note.icon?.emoji} iconImage={note.icon?.hash ?? note.icon?.src}
      itemType={note.title} caretNavigationId={`caret:note:${note.pageId}`}
      isExpanded={expanded} onExpandToggle={onExpandToggle} disabled={disabled} />
  </IdentityImageContext.Provider>;
}

/** Checkbox and page opener are siblings: each has its own native/Entry activation and focus. */
function TaskRow({ task, sectionId, now, selectedPageId, onOpen, onComplete, isBusy = false, disabled, level = 0 }) {
  const title = task.title || 'New task';
  const due = formatTaskDue(task.task.due, now);
  return <div className="task-row" style={{ '--task-level': level }} data-task-id={task.pageId} aria-busy={isBusy || undefined}>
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

export function TasksSidebarView({ notes, focusTasks, now, state, setState,
  selectedPageId, selectedViewId, onOpenView, onOpenNote, onOpen, onComplete, onRefresh, isBusy = () => false,
  disabled = false, unavailable = false, actionError }) {
  const capRows = (rows, id) => ({ rows: state.showAll[id] ? rows : rows.slice(0, groupLimit),
    hiddenCount: Math.max(0, rows.length - groupLimit), showAll: state.showAll[id] === true, capId: `cap:${id}` });
  const toggleLimit = id => setState(value => ({ ...value, showAll: { ...value.showAll, [id]: !value.showAll[id] } }));
  const toggleNote = id => setState(value => ({ ...value, expanded: { ...value.expanded, [id]: !value.expanded?.[id] } }));
  const taskIds = (rows, id) => rows.flatMap(task => [`${id}:complete:${task.pageId}`, `${id}:${task.pageId}`]);
  const sections = [
    { id: 'focus', title: 'Focus', read: focusTasks,
      ...capRows([...(focusTasks?.rows ?? [])].sort((a, b) => Number(b.overdue) - Number(a.overdue)), 'focus') },
    { id: 'notes', title: 'Notes', read: notes, ...capRows(notes?.rows ?? [], 'notes') },
  ].map(section => ({ ...section, expanded: !state.collapsed[section.id] }));
  const ids = [], hierarchy = new Map();
  for (const section of sections) {
    if (!section.expanded) continue;
    if (section.id === 'focus') ids.push(...taskIds(section.rows, 'focus'));
    else for (const note of section.rows) {
      const rowId = `note:${note.pageId}`, caretId = `caret:${rowId}`;
      const expanded = state.expanded?.[note.pageId] === true;
      const children = capRows(note.tasks, rowId);
      const childIds = [...taskIds(children.rows, rowId), ...(children.hiddenCount ? [children.capId] : [])];
      ids.push(rowId, caretId, ...(expanded ? childIds : []));
      const branch = { parentId: null, childIds, expanded, toggle: () => toggleNote(note.pageId) };
      hierarchy.set(rowId, branch); hierarchy.set(caretId, branch);
      for (const id of childIds) hierarchy.set(id, { parentId: rowId, childIds: [], expanded: false, toggle: () => {} });
    }
    if (section.hiddenCount) ids.push(section.capId);
  }
  const rowNavigation = useRovingNavigation(ids, '', 'vertical', {
    rowControls: true, recoverFocus: { enabled: () => true },
    onHierarchyKey(id, key, focus) {
      const row = hierarchy.get(id);
      if (row) navigateTreeRow({ ...row, key, focus });
    },
  });
  const renderTask = (task, sectionId, level = 0) => <TaskRow key={task.pageId} task={task} sectionId={sectionId}
    level={level} now={now} selectedPageId={selectedPageId} onOpen={onOpen} onComplete={onComplete}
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
          {section.id === 'focus' ? section.rows.map(task => renderTask(task, 'focus')) : section.rows.map(note => {
            const rowId = `note:${note.pageId}`, expanded = state.expanded?.[note.pageId] === true;
            const children = capRows(note.tasks, rowId);
            return <React.Fragment key={note.pageId}>
              <Entry data-note-id={note.pageId} navigationId={rowId}
                leading={<NoteLeading note={note} expanded={expanded} disabled={disabled} onExpandToggle={() => toggleNote(note.pageId)} />}
                selected={selectedPageId === note.pageId}
                disabled={disabled || !onOpenNote} onClick={onOpenNote ? () => onOpenNote(note) : undefined}>
                <span className="sidebar__note-title" title={note.title}>{note.title}</span>
              </Entry>
              {expanded && <div data-note-tasks={note.pageId}>
                {children.rows.map(task => renderTask(task, rowId, 1))}
                {renderMore(rowId, children, 1)}
              </div>}
            </React.Fragment>;
          })}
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
  const notes = { ...reads.notes, rows: taskNoteGroups(reads.notes.rows.map(present), pages, pageMetadata, now) };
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
