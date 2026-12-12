import { projectSelectedText } from '@features/markdown/render/projectInlineText';
import { Fragment, type PointerEvent } from 'react';
import type { RovingRowProps } from '@shared/interaction/useRovingNavigation';
import { groupByTaskDueDate } from './groupByTaskDueDate';
import './renderTasksByDate.css';

// Components
import { Task } from '../sidebar/Task';
import { Section } from '@app/layouts/sidebar/section/Section';

// Models
import type { TaskOccurrence } from '@core/vault/models/occurrences';
import type { Workspace } from '@core/workspace/Workspace';
import type { NavigationRouter } from '@core/application/navigation/NavigationRouter';
import type {
  ResolveTag,
  ResolveWikiLink,
} from '@features/markdown/editor/MarkdownEditor';
import type { ResolvePageEmbed } from '@features/markdown/render/blocks/pageEmbedResolution';

// Helpers
import {
  groupTasks,
  DEFAULT_TASK_DISPLAY_CONFIG,
  type TaskDisplayConfig,
  type TaskGroupId,
  type TaskExpansionKey,
} from './groupTasks';
import { formatTaskDueDate, formatTaskDueDateLong, formatTaskDueTime } from './formatTaskDueDate';
import { formatTaskTitle } from './formatTaskTitle';
import { classifyDueDate } from './taskDueDate';
import { EmptyEntry } from '@components/entry/EmptyEntry';
import { ShowMoreEntry } from '@components/entry/ShowMoreEntry';

/** A sidebar list shows this many tasks unless the caller passes the user's own limit; the rest sit behind its "N more" row. */
export const SIDEBAR_GROUP_TASK_LIMIT = 10;

interface TaskRowCallbacks<T extends TaskOccurrence> {
  readonly inboxPageId?: string;
  readonly onToggleComplete: (task: T) => void;
  /** Also what "Show in note" in the row's More Actions menu invokes — same action, same destination. */
  readonly onOpenTask: (task: T) => void;
  /** Opens the row's Change due date calendar; a date string sets it, null clears it. Reuses TaskOperations.setDate()/clearDate() — never moves the task. */
  readonly onChangeDueDate: (task: T, date: string | null) => void;
  /** Inserts an exact copy of the task's line directly below the original. */
  readonly onDuplicateTask: (task: T) => void;
  /** Deletes the task's line from its source note. */
  readonly onDeleteTask: (task: T) => void;
  /** Opens the task in the Edit task modal (Edit in the row's menu); absent, the row has no Edit. */
  readonly onEditTask?: (task: T) => void;
  /** Only the Tasks sidebar supplies a drag press; other task row consumers stay unchanged. */
  readonly onStartDrag?: (event: PointerEvent<HTMLElement>, task: T) => void;
}

/** Same injected resolution boundary the page editor uses — see Note's own prop doc comment. */
interface TaskRowResolvers {
  readonly resolveWikiLink?: ResolveWikiLink;
  readonly resolveTag?: ResolveTag;
  readonly resolveEmbed?: ResolvePageEmbed;
}

/** Row presentation switches, separate from the callbacks and resolvers a row is wired with. */
interface TaskRowOptions {
  /** Leaves the due-date label out of the row's trailing slot — for a row under a heading that already says the date. */
  readonly hideDueDate?: boolean;
  readonly rowNavigation?: RovingRowProps;
}

// A due date is never worth showing when it's today — whichever section a
// row is in already conveys "today" by construction, so the label would
// just repeat it. Any other date is
// shown normally.
//
// Time follows the same "don't repeat what the context already says"
// rule, one level down: whenever the date itself is suppressed — today's
// section, or a date-grouped section's per-date heading (`hideDueDate`) —
// only the time shows (nothing at all for a date-only task). Otherwise
// (an ungrouped, non-today row) a timed task shows both, joined the same
// way `formatDateTimeDisplay` joins a date and a time elsewhere.
export function renderTaskRow<T extends TaskOccurrence>(
  task: T,
  {
    onToggleComplete,
    onOpenTask,
    inboxPageId,
    onChangeDueDate,
    onDuplicateTask,
    onDeleteTask,
    onEditTask,
    onStartDrag,
    resolveWikiLink,
    resolveTag,
    resolveEmbed,
    hideDueDate = false,
    rowNavigation,
  }: TaskRowCallbacks<T> & TaskRowResolvers & TaskRowOptions
) {
  const locked = 'sourceLocked' in task && task.sourceLocked === true;
  const dueDate = task.dueDate;
  const relation = classifyDueDate(dueDate);
  const isDueToday = relation === 'today';
  const isOverdue = !task.completed && relation === 'past';
  const dueTimeLabel = task.dueTime ? formatTaskDueTime(task.dueTime) : undefined;
  const showFullDate = dueDate != null && !isDueToday && !hideDueDate;
  const dueDateLabel = dueDate == null
    ? undefined
    : showFullDate
      ? dueTimeLabel
        ? `${formatTaskDueDate(dueDate)}, ${dueTimeLabel}`
        : formatTaskDueDate(dueDate)
      : dueTimeLabel;

  return (
    <Task
      // Positional, not task.text — two textually-identical tasks (e.g. one
      // just made by Duplicate, or the same line in two notes) must never
      // share a React key. See TaskOccurrence's own positional-identity note.
      key={taskRowId(task)}
      rowNavigation={rowNavigation}
      title={projectSelectedText(formatTaskTitle(task.text, dueDate, task.dueTime), { resolveWikiLink, resolveTag, resolveEmbed })}
      dueDate={dueDateLabel}
      isOverdue={isOverdue}
      date={dueDate}
      isChecked={task.completed}
      readOnly={locked}
      onCheckedChange={locked ? undefined : () => onToggleComplete(task)}
      onClick={() => onOpenTask(task)}
      onPointerDown={!locked && !isDueToday && !task.completed && onStartDrag ? (event) => {
        // Portaled controls can bubble through React without belonging to the row DOM.
        if (event.currentTarget.contains(event.target as Node)) onStartDrag(event, task);
      } : undefined}
      onChangeDueDate={locked ? undefined : (next) => onChangeDueDate(task, next)}
      onOpenInNote={task.sourcePageId === inboxPageId ? undefined : () => onOpenTask(task)}
      onDuplicate={locked ? undefined : () => onDuplicateTask(task)}
      onDelete={locked ? undefined : () => onDeleteTask(task)}
      onEdit={!locked && onEditTask ? () => onEditTask(task) : undefined}
    />
  );
}

interface RenderTasksByDateProps<T extends TaskOccurrence> extends TaskRowCallbacks<T>, TaskRowResolvers {
  readonly tasks: readonly T[];
  readonly workspace: Workspace;
  /** Unused by the section headers now (they only expand/collapse); kept so callers and the Collection routes stay untouched. */
  readonly navigation?: NavigationRouter;
  /** Presentation preferences for the sidebar, currently only its hidden groups. */
  readonly displayConfig?: TaskDisplayConfig;
  /** Groups the user has expanded with their "N more" row — shown in full, with a "Show less" row to fold back. Session-only; the owner decides its lifetime. */
  readonly expandedGroups?: readonly TaskExpansionKey[];
  /** Called when a list's "N more" / "Show less" row is clicked. */
  readonly onToggleGroup?: (key: TaskExpansionKey) => void;
  /** The "Group by due date" Tasks setting: each section lists one group per due date. Off (a flat list per section) by default. */
  readonly groupTasksByDueDate?: boolean;
  /** The Tasks "Show" setting: how many tasks each list (a section, or a date group) shows before its "N more" row. Infinity shows all. */
  readonly itemLimit?: number;
}


interface TaskList<T extends TaskOccurrence> {
  readonly key: TaskExpansionKey;
  readonly title?: string;
  readonly tasks: readonly T[];
  readonly hiddenCount: number;
  readonly expanded: boolean;
}
interface TaskSection<T extends TaskOccurrence> {
  readonly id: TaskGroupId;
  readonly title: string;
  readonly expanded: boolean;
  readonly lists: readonly TaskList<T>[];
}
const taskRowId = (task: TaskOccurrence) => `task:${task.sourcePageId}:${task.startOffset ?? task.text}`;
const capRowId = (key: TaskExpansionKey) => `cap:${key}`;

/** One render-local projection for layout and navigation. No task data or
 * expansion state is stored here; Workspace and the existing cap owner remain authoritative. */
export function projectTaskSections<T extends TaskOccurrence>({
  tasks, workspace, displayConfig = DEFAULT_TASK_DISPLAY_CONFIG,
  expandedGroups = [], groupTasksByDueDate = false, itemLimit = SIDEBAR_GROUP_TASK_LIMIT,
}: Pick<RenderTasksByDateProps<T>, 'tasks' | 'workspace' | 'displayConfig' | 'expandedGroups' | 'groupTasksByDueDate' | 'itemLimit'>) {
  const { today, overdue, upcoming, unscheduled } = groupTasks(tasks);
  const hidden = displayConfig.hiddenGroups ?? [];
  const sections: TaskSection<T>[] = [];
  const makeList = (key: TaskExpansionKey, items: readonly T[], title?: string): TaskList<T> => {
    const expanded = expandedGroups.includes(key);
    return { key, title, tasks: expanded ? items : items.slice(0, itemLimit),
      hiddenCount: Math.max(0, items.length - itemLimit), expanded };
  };
  const add = (id: TaskGroupId, title: string, items: readonly T[]) => {
    if (id !== 'today' && !items.length) return;
    if ((id === 'overdue' || id === 'upcoming') && hidden.includes(id)) return;
    const expanded = id === 'today' || workspace.isSectionExpanded(`tasks-${id}`);
    const lists = !expanded ? [] : groupTasksByDueDate && id !== 'today' && id !== 'unscheduled'
      ? groupByTaskDueDate(items, task => task.dueDate).map(({ date, items }) =>
          makeList(`${id}:${date}`, items, date ? formatTaskDueDateLong(date) : 'Unplanned'))
      : [makeList(id, items)];
    sections.push({ id, title, expanded, lists });
  };
  add('today', 'Today', today);
  add('overdue', 'Overdue', overdue);
  add('upcoming', 'Upcoming', upcoming.slice(0, upcoming.length - unscheduled.length));
  add('unscheduled', 'Unplanned', unscheduled);
  const ids = sections.flatMap(section => section.lists.flatMap(list => [
    ...list.tasks.map(taskRowId), ...(list.hiddenCount > 0 ? [capRowId(list.key)] : []),
  ]));
  return { sections, ids };
}

export function renderTasksByDate<T extends TaskOccurrence>(
  props: RenderTasksByDateProps<T>,
  projection = projectTaskSections(props),
  rowNavigation?: (id: string) => RovingRowProps
) {
  const { workspace, onToggleGroup } = props;
  const renderList = (list: TaskList<T>) => (
    <>
      {list.tasks.map(task => renderTaskRow(task, {
        ...props, hideDueDate: list.title !== undefined,
        rowNavigation: rowNavigation?.(taskRowId(task)),
      }))}
      {list.hiddenCount > 0 && <ShowMoreEntry hiddenCount={list.hiddenCount}
        isExpanded={list.expanded} onToggle={() => onToggleGroup?.(list.key)}
        rowNavigation={rowNavigation?.(capRowId(list.key))} />}
    </>
  );
  return (
    <Fragment>
      {projection.sections.map(section => (
        <Section key={section.id}
          data-section={section.id === 'today' || section.id === 'overdue' ? section.id : undefined}
          hasHeader title={section.title}
          isCollapsible={section.id !== 'today'} isTitleToggle={section.id !== 'today'}
          isExpanded={section.expanded}
          onExpandedChange={section.id === 'today' ? undefined : expanded =>
            workspace.setSectionExpanded(`tasks-${section.id}`, expanded)}>
          {section.id === 'today' && section.lists.every(list => list.tasks.length === 0 && list.hiddenCount === 0)
            ? <EmptyEntry>You’re all clear for today</EmptyEntry>
            : section.lists.map(list => list.title !== undefined
              ? <Section key={list.key} hasHeader interaction="subtle" title={list.title}>{renderList(list)}</Section>
              : <Fragment key={list.key}>{renderList(list)}</Fragment>)}
        </Section>
      ))}
    </Fragment>
  );
}
