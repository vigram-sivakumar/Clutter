import { projectSelectedText } from '@features/markdown/render/projectInlineText';
import { Fragment, type PointerEvent } from 'react';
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
      key={`${task.sourcePageId}:${task.startOffset ?? task.text}`}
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

/** Renders a flat list of task rows — shared by Today and Upcoming, whose content is otherwise identical (just a different source array). */
function renderTaskList<T extends TaskOccurrence>(
  tasks: readonly T[],
  callbacks: TaskRowCallbacks<T> & TaskRowResolvers & TaskRowOptions
) {
  return (
    <Fragment>{tasks.map((task) => renderTaskRow(task, callbacks))}</Fragment>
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

export function renderTasksByDate<T extends TaskOccurrence>({
  tasks,
  workspace,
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
  displayConfig = DEFAULT_TASK_DISPLAY_CONFIG,
  expandedGroups = [],
  onToggleGroup,
  groupTasksByDueDate = false,
  itemLimit = SIDEBAR_GROUP_TASK_LIMIT,
}: RenderTasksByDateProps<T>) {
  const groups = groupTasks(tasks);
  const { today, overdue, unscheduled } = groups;
  // Unplanned is the guaranteed tail of the legacy upcoming array, and has its
  // own section here. Slice once instead of scanning unscheduled for every row.
  const upcoming = groups.upcoming.slice(0, groups.upcoming.length - unscheduled.length);
  // Only Overdue and Upcoming honour legacy hidden-group overrides.
  // Today is always present; Unplanned appears when it has active tasks.
  const hidden = displayConfig.hiddenGroups ?? [];

  // A list over the limit shows its first `itemLimit` tasks, then a "N more" row that expands it in full. A list is a
  // section, or — grouped by due date — one date group; each is keyed (and so expanded) on its own.
  const capped = (key: TaskExpansionKey, list: readonly T[]) =>
    expandedGroups.includes(key) ? list : list.slice(0, itemLimit);
  const moreRow = (key: TaskExpansionKey, list: readonly T[]) => {
    if (list.length <= itemLimit) {
      return null;
    }
    return (
      <ShowMoreEntry
        hiddenCount={list.length - itemLimit}
        isExpanded={expandedGroups.includes(key)}
        onToggle={() => onToggleGroup?.(key)}
      />
    );
  };
  const rowProps = {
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
  };
  // A section's rows. Flat: the section's own tasks, capped as one list. Grouped by due date: one non-collapsible Section
  // per date (the sidebar's shared grouping component), oldest first, headed by the date in the app's long label, each
  // capped and expanded on its own; the heading says the date, so its rows leave out the trailing one. A section with
  // nothing to group by stays flat: Today is one date (its title says so), Unplanned has none.
  const sectionBody = (id: TaskGroupId, list: readonly T[]) => {
    if (!groupTasksByDueDate || id === 'today' || id === 'unscheduled') {
      return (
        <>
          {renderTaskList(capped(id, list), rowProps)}
          {moreRow(id, list)}
        </>
      );
    }
    return (
      <>
        {groupByTaskDueDate(list, (task) => task.dueDate).map(({ date, items: tasks }) => {
          const key: TaskExpansionKey = `${id}:${date}`;
          return (
            <Section
              key={key}
              hasHeader
              interaction="subtle"
              title={date ? formatTaskDueDateLong(date) : 'Unplanned'}
            >
              {renderTaskList(capped(key, tasks), {
                ...rowProps,
                hideDueDate: true,
              })}
              {moreRow(key, tasks)}
            </Section>
          );
        })}
      </>
    );
  };

  return (
    <Fragment>
      <Section
        hasHeader
        title="Today"
        // Not collapsible: Today is always open. The hook is for the accent-pill title style (renderTasksByDate.css).
        data-section="today"
      >
        {/* Nothing due today says one line. */}
        {today.length === 0 ? (
          <EmptyEntry>You’re all clear for today</EmptyEntry>
        ) : (
          sectionBody('today', today)
        )}
      </Section>
      {!hidden.includes('overdue') && overdue.length > 0 && (
        <Section
          data-section="overdue"
          hasHeader
          title="Overdue"
          isCollapsible
          isTitleToggle
          isEmpty={overdue.length === 0}
          isExpanded={workspace.isSectionExpanded('tasks-overdue')}
          onExpandedChange={(expanded) =>
            workspace.setSectionExpanded('tasks-overdue', expanded)
          }
        >
          {sectionBody('overdue', overdue)}
        </Section>
      )}
      {!hidden.includes('upcoming') && upcoming.length > 0 && (
        <Section
          hasHeader
          title="Upcoming"
          isCollapsible
          isTitleToggle
          isEmpty={upcoming.length === 0}
          isExpanded={workspace.isSectionExpanded('tasks-upcoming')}
          onExpandedChange={(expanded) =>
            workspace.setSectionExpanded('tasks-upcoming', expanded)
          }
        >
          {sectionBody('upcoming', upcoming)}
        </Section>
      )}
      {unscheduled.length > 0 && (
        <Section
          hasHeader
          title="Unplanned"
          isCollapsible
          isTitleToggle
          isExpanded={workspace.isSectionExpanded('tasks-unscheduled')}
          onExpandedChange={(expanded) =>
            workspace.setSectionExpanded('tasks-unscheduled', expanded)
          }
        >
          {sectionBody('unscheduled', unscheduled)}
        </Section>
      )}
    </Fragment>
  );
}
