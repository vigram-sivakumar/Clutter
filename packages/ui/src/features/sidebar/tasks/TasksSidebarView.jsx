import React from 'react';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { addDays } from '../../../components/calendar/dates/math';
import { toDate } from '../../../components/calendar/dates/toDate';
import { Checkbox } from '../../../components/checkbox/Checkbox.jsx';
import { CountBadge } from '../../../components/count-badge/CountBadge.jsx';
import { EmptyEntry } from '../../../components/entry/EmptyEntry.jsx';
import { Entry } from '../../../components/entry/Entry.jsx';
import { ShowMoreEntry } from '../../../components/entry/ShowMoreEntry.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { buildResourceMenu } from '../../resource-actions/buildResourceMenu.ts';
import { SidebarEntryActions } from '../SidebarEntryActions';
import { SidebarNavigation } from '../SidebarNavigation';
import { SidebarSection } from '../SidebarSection';
import { SidebarView } from '../SidebarView';
import { useSidebarMenus } from '../useSidebarMenus.ts';

const shortcuts = [
  { title: 'New', icon: 'plus' },
  { title: 'Task inbox', icon: 'tray', view: 'task-inbox' },
  { title: 'Tasks', icon: 'circleTick', view: 'tasks' },
];
const sections = [
  { id: 'today', title: 'Today' },
  { id: 'overdue', title: 'Overdue' },
  { id: 'upcoming', title: 'Upcoming' },
  { id: 'unplanned', title: 'Unplanned' },
];
const groupLimit = 10;

function bySchedule(a, b) {
  return (
    a.date.localeCompare(b.date) ||
    (a.time ?? '24:00').localeCompare(b.time ?? '24:00') ||
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  );
}

export function groupSidebarTasks(tasks, today) {
  const groups = { today: [], overdue: [], upcoming: [], unplanned: [] };
  for (const task of tasks) {
    if (!task.date) groups.unplanned.push(task);
    else if (task.date < today) groups.overdue.push(task);
    else if (task.date > today) groups.upcoming.push(task);
    else groups.today.push(task);
  }
  groups.today.sort(bySchedule);
  groups.overdue.sort(bySchedule);
  groups.upcoming.sort(bySchedule);
  return groups;
}

function taskTimeLabel(time) {
  if (!time) return undefined;
  const [hours, minutes] = time.split(':').map(Number);
  return new Intl.DateTimeFormat(undefined, {
    timeStyle: 'short',
  }).format(new Date(2000, 0, 1, hours, minutes));
}

function taskDateLabel(date, today) {
  if (!date) return undefined;
  const relativeDay =
    date === today
      ? 0
      : date === addDays(today, 1)
        ? 1
        : date === addDays(today, -1)
          ? -1
          : null;
  if (relativeDay !== null) {
    const word = new Intl.RelativeTimeFormat(undefined, {
      numeric: 'auto',
    }).format(relativeDay, 'day');
    return word.charAt(0).toLocaleUpperCase() + word.slice(1);
  }
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: '2-digit' }),
  }).format(toDate(date));
}

function TaskRow({ task, today, onComplete, menu }) {
  const dueDateLabel = taskDateLabel(task.date, today);
  const due =
    task.date &&
    [task.date !== today && dueDateLabel, taskTimeLabel(task.time)]
      .filter(Boolean)
      .join(', ');
  const actions = menu(
    task.id,
    buildResourceMenu({ kind: 'task', id: task.id, dueDateLabel })
  );
  return (
    <Entry
      navigationId={task.id}
      leading={
        <Checkbox
          ariaLabel={`Complete task: ${task.title}`}
          onCheckedChange={() => onComplete(task.id)}
        />
      }
      trailing={due && <span className="task__due-date">{due}</span>}
      actions={<SidebarEntryActions menu={actions} />}
    >
      <span className="task-title">{task.title}</span>
    </Entry>
  );
}

export function TasksSidebarView({ groups, count, today, state, setState, selectedViewId, onOpenView, unavailable = false }) {
  const menu = useSidebarMenus();
  const visibleSections = sections
    .filter(({ id }) => id === 'today' || groups[id].length > 0)
    .map(({ id, title }) => {
      const tasks = groups[id];
      const expanded = !state.collapsed[id];
      const showAll = state.showAll[id] === true;
      return {
        id,
        title,
        expanded,
        showAll,
        rows: showAll ? tasks : tasks.slice(0, groupLimit),
        hiddenCount: Math.max(0, tasks.length - groupLimit),
        capId: `cap:${id}`,
      };
    });
  const rowNavigation = useRovingNavigation(
    visibleSections.flatMap(({ rows, expanded, hiddenCount, capId }) =>
      expanded
        ? [...rows.map(({ id }) => id), ...(hiddenCount ? [capId] : [])]
        : []
    ),
    '',
    'vertical',
    { rowControls: true, recoverFocus: { enabled: () => true } }
  );

  const completeTask = (id) =>
    setState((value) => ({
      ...value,
      completed: new Set(value.completed).add(id),
    }));

  return (
    <SidebarView
      rowNavigation={rowNavigation}
      navigation={
        <SidebarSection>
          {shortcuts.map(({ title, icon, view }) => (
            <SidebarNavigation
              key={title}
              title={title}
              leading={<AppIcon icon={icon} />}
              selected={view !== undefined && selectedViewId === view}
              onClick={view && onOpenView ? () => onOpenView(view) : undefined}
              trailing={
                !unavailable && title === 'Tasks' && (
                  <CountBadge
                    size="small"
                    count={count}
                    className="count-badge--on-sidebar-hover"
                  />
                )
              }
            />
          ))}
        </SidebarSection>
      }
    >
      {unavailable ? <SidebarSection><EmptyEntry>Tasks are not available yet</EmptyEntry></SidebarSection> : visibleSections.map(
        ({ id, title, expanded, showAll, rows, hiddenCount, capId }) => (
          <SidebarSection
            key={id}
            hasHeader
            title={title}
            data-section={id === 'today' || id === 'overdue' ? id : undefined}
            isCollapsible={id !== 'today'}
            isTitleToggle={id !== 'today'}
            isExpanded={expanded}
            onExpandedChange={(open) =>
              setState((value) => ({
                ...value,
                collapsed: { ...value.collapsed, [id]: !open },
              }))
            }
          >
            {id === 'today' && rows.length === 0 && (
              <EmptyEntry>You’re all clear for today</EmptyEntry>
            )}
            {rows.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                today={today}
                menu={menu}
                onComplete={completeTask}
              />
            ))}
            {hiddenCount > 0 && (
              <ShowMoreEntry
                navigationId={capId}
                hiddenCount={hiddenCount}
                isExpanded={showAll}
                onToggle={() =>
                  setState((value) => ({
                    ...value,
                    showAll: { ...value.showAll, [id]: !value.showAll[id] },
                  }))
                }
              />
            )}
          </SidebarSection>
        )
      )}
    </SidebarView>
  );
}
