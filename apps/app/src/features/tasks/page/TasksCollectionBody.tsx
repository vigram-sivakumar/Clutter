import { useRef, useState, type ReactNode, type RefObject } from 'react';
import type { tabPanelProps } from '@components/tabs/Tabs';
import { PageBody } from '@app/layouts/page/body/Page.Body';
import { CollectionEmptyState } from '@features/collection/components/empty/CollectionEmptyState';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';
import '@features/collection/properties/CollectionSource.css';
import { CollectionDataList } from '@features/collection/components/list/CollectionDataList';
import { NavigationRows } from '@shared/interaction/rowNavigation';
import { collectionNavigationId, useCollectionNavigation } from '@features/collection/selection/collectionNavigation';
import { Section } from '@app/layouts/sidebar/section/Section';
import { groupByTaskDueDate } from '../helpers/groupByTaskDueDate';
import { classifyDueDate } from '../helpers/taskDueDate';
import '../helpers/renderTasksByDate.css';
import { formatTaskDueDateLong } from '../helpers/formatTaskDueDate';
import { useCollectionItemContextMenu } from '@app/layouts/page/body/useCollectionItemContextMenu';
import { TaskDatePicker } from '../sidebar/TaskDatePicker';
import { buildTaskMenu } from '../helpers/buildTaskMenu';
import { TaskDueDateButton } from './TaskDueDateButton';
import { TaskTitleActions } from './TaskTitleActions';
import { Checkbox } from '@components/checkbox/Checkbox';
import { projectSelectedText } from '@features/markdown/render/projectInlineText';
import { taskPropertyValues } from '../helpers/taskPropertyValues';
import { sortEntries } from '@core/properties/collectionSort';
import type { PropertyValues } from '@core/properties/collectionProperties';
import { resolveCollectionView, type ResolvedCollectionView } from '@core/presentation/collection/resolveCollectionView';
import { TASKS_COLLECTION, TASKS_COMPLETED_COLLECTION, TASK_INBOX_COLLECTION } from '@core/presentation/collection/collectionDefinitions';
import '../sidebar/Task.css';
import type { TaskOccurrence } from '@core/vault/models/occurrences';
import type { ResolveTag, ResolveWikiLink } from '@features/markdown/editor/MarkdownEditor';
import type { ResolvePageEmbed } from '@features/markdown/render/blocks/pageEmbedResolution';
import { DEFAULT_TASK_DISPLAY_CONFIG, type TaskDisplayConfig } from '../helpers/groupTasks';
import { getCompletedTasks } from '../helpers/getCompletedTasks';
import { tasksForView, type TaskViewKind } from '../helpers/tasksForView';

/** The Task Collection's views — the `tasks-*` FilteredView kinds; each is a dataset (see `tasksForView`). */
export type TasksCollectionView = TaskViewKind;

/** The note a task lives in, as the wiki-link-style link the row shows: its label and its own identity icon/emoji. */
export interface TaskSourceLink {
  readonly label: string;
  readonly icon: 'tray' | 'note' | 'calendarNote' | 'calendarDot' | 'template';
  readonly emoji: string | null;
  readonly iconImage?: string;
}

/** One All Tasks row's worth of data: the task, where it lives, and its raw property values (what the shared sort engine and layouts read). */
interface TaskEntry<T extends TaskOccurrence> {
  readonly titleText: string;
  readonly id: string;
  readonly task: T;
  readonly source: TaskSourceLink | undefined;
  readonly values: PropertyValues;
}

export interface TasksCollectionBodyProps<T extends TaskOccurrence = TaskOccurrence> {
  readonly view: TasksCollectionView;
  readonly panelProps?: ReturnType<typeof tabPanelProps>;
  readonly inboxPageId?: string;
  readonly tasks: readonly T[];
  readonly onToggleComplete: (task: T) => void;
  readonly onOpenTask: (task: T) => void;
  /** Opens a row's Change due date calendar; a date string sets it, null clears it — never moves the task. */
  readonly onChangeDueDate: (task: T, date: string | null) => void;
  /** Opens the task in the Edit task modal. The row's Edit button (beside the title) is drawn only when this is given. */
  readonly onEditTask?: (task: T) => void;
  /** Inserts an exact copy of the task directly below it — the row menu's Duplicate. Absent, the menu has none. */
  readonly onDuplicateTask?: (task: T) => void;
  /** Deletes the task's line from its source note (never the note) — the row menu's Delete. Absent, the menu has none. */
  readonly onDeleteTask?: (task: T) => void;
  /**
   * Legacy persisted completion preferences. They remain relevant to the separate Inbox collection;
   * All Tasks and its tabs now have explicit active/completed membership.
   */
  readonly displayConfig?: TaskDisplayConfig;
  /**
   * The Task Collection's resolved Configure state (visible properties, sort) — shared by all task datasets, the same
   * `resolveCollectionView` result every collection page draws from. Absent: the collection's defaults.
   */
  readonly collectionView?: ResolvedCollectionView;
  /** The note a task lives in (shown as a wiki-link-style link that opens it); absent or undefined hides the link. */
  readonly getSource?: (task: T) => TaskSourceLink | undefined;
  /** Same injected resolution boundary the page editor uses — see Note's own prop doc comment. */
  readonly resolveWikiLink?: ResolveWikiLink;
  readonly resolveTag?: ResolveTag;
  readonly resolveEmbed?: ResolvePageEmbed;
}

/**
 * The one collection PageBody wrapper every task view renders through.
 * The outer Page scroll container owns all trailing clearance.
 */
function TasksPageBody({ children, panelProps, navigation, empty = false }: {
  readonly children: ReactNode;
  readonly panelProps?: ReturnType<typeof tabPanelProps>;
  readonly empty?: boolean;
  readonly navigation: ReturnType<typeof useCollectionNavigation>;
}) {
  return (
    <NavigationRows value={navigation.rowProps}>
      <PageBody {...panelProps} {...navigation.scopeProps}
        tabIndex={panelProps && empty ? 0 : navigation.scopeProps.tabIndex}
        className="collection__content" data-task-layout="list">
        {children}
      </PageBody>
    </NavigationRows>
  );
}

/**
 * The page body of every task view — ONE renderer. The view decides the dataset (`tasksForView`, the
 * single authority on which tasks belong to Today (overdue + due today) / Upcoming / Unplanned / Completed / All), the
 * shared collection configuration (`collectionView`: layout, properties, sort) decides how that dataset
 * is drawn, through the generic `CollectionDataList`. Deliberately not a
 * CollectionBody variant — CollectionEntryModel (folder/note-shaped) has no room for
 * `completed`/`dueDate` (ADR-022) — so tasks are mapped to the shared property `values` instead
 * (ADR-045, ADR-046). The sidebar keeps its own presentation; exact-date bucketing is shared through
 * `groupByTaskDueDate` (ADR-076).
 */
export function TasksCollectionBody<T extends TaskOccurrence>({
  view,
  panelProps,
  inboxPageId,
  tasks,
  onToggleComplete,
  onOpenTask,
  onChangeDueDate,
  onEditTask,
  onDuplicateTask,
  onDeleteTask,
  displayConfig = DEFAULT_TASK_DISPLAY_CONFIG,
  collectionView,
  getSource,
  resolveWikiLink,
  resolveTag,
  resolveEmbed,
}: TasksCollectionBodyProps<T>) {
  const { visible, sort, groupBy } = collectionView ?? resolveCollectionView(
    view === 'tasks-inbox' ? TASK_INBOX_COLLECTION : view === 'tasks-completed' ? TASKS_COMPLETED_COLLECTION : TASKS_COLLECTION
  );
  const [collapsedGroups, setCollapsedGroups] = useState<readonly string[]>([]);
  const groupKey = (id: string) => `${view}:${groupBy}:${id}`;
  const isGroupExpanded = (id: string) => !collapsedGroups.includes(groupKey(id));
  const sectionProps = (id: string, title: string) => {
    const key = groupKey(id);
    return {
      hasHeader: true,
      title,
      isCollapsible: true,
      isTitleToggle: true,
      isExpanded: isGroupExpanded(id),
      onExpandedChange: (expanded: boolean) => setCollapsedGroups((current) =>
        expanded ? current.filter((id) => id !== key) : [...current.filter((id) => id !== key), key]),
    };
  };

  // Right-click on a row: the task's More actions — the same canonical task menu the sidebar row shows
  // (`buildTaskMenu`), over the operations this page supplies. Due date opens the calendar beside the row.
  const [datePickerTask, setDatePickerTask] = useState<T | null>(null);
  const datePickerAnchorRef = useRef<HTMLElement | null>(null);
  const isLocked = (task: T) => 'sourceLocked' in task && task.sourceLocked === true;
  const contextMenu = useCollectionItemContextMenu<TaskEntry<T>>((entry) => {
    const { task } = entry;
    const editable = !isLocked(task);
    const handlers = {
      ...(editable && onEditTask && { edit: () => onEditTask(task) }),
      ...(task.sourcePageId !== inboxPageId && { 'open-in-note': () => onOpenTask(task) }),
      ...(editable && { 'change-due-date': () => {
        datePickerAnchorRef.current = document.querySelector<HTMLElement>(`[data-context-entry="${CSS.escape(entry.id)}"]`);
        setDatePickerTask(task);
      } }),
      ...(editable && onDuplicateTask && { duplicate: () => onDuplicateTask(task) }),
      ...(editable && onDeleteTask && { delete: () => onDeleteTask(task) }),
    };
    return { menu: buildTaskMenu(handlers, task.dueDate, 'context'), handlers };
  });

  const toEntry = (task: T): TaskEntry<T> => {
    const source = getSource?.(task);
    const values = taskPropertyValues(task, source?.label);

    return {
      titleText: projectSelectedText(values.name ?? '', { resolveWikiLink, resolveTag, resolveEmbed }),
      task,
      source,
      // Positional, not task.text — two textually-identical tasks must never share a key.
      id: `${task.sourcePageId}:${task.startOffset ?? task.text}`,
      values,
    };
  };

  // The view decides the dataset. Ordering uses the collection's sort (Name A→Z by default). The legacy
  // auto-sort preference only has an effect on the separate Inbox collection, which can contain both states.
  const dataset = tasksForView(view, tasks, displayConfig, inboxPageId);
  const activeEntries = dataset.filter((task) => !task.completed).map(toEntry);
  const completedEntries = getCompletedTasks(dataset).map(toEntry);
  const entries = view === 'tasks-inbox' && displayConfig.autoSortCompleted
    ? [...sortEntries(activeEntries, sort), ...sortEntries(completedEntries, sort)]
    : sortEntries([...activeEntries, ...completedEntries], sort);

  // Today starts with the current day's commitments; future planning starts with the nearest date.
  // Explicit Due date sorting overrides that default. Completion history always groups newest first.
  const byCompletion = view === 'tasks-completed' && groupBy === 'completedDate';
  const dateGroups = byCompletion
    ? groupByTaskDueDate(entries, (entry) => entry.task.completedAt, 'down')
    : groupBy === 'dueDate'
      ? groupByTaskDueDate(entries, (entry) => entry.task.dueDate, sort.property === 'dueDate' ? sort.direction : view === 'tasks-today' ? 'down' : 'up')
      : undefined;

  // Match the very same groups and expansion predicate used by Section.
  // Collapsed tasks are not sequential or directional navigation targets.
  const displayed = dateGroups
    ? dateGroups.flatMap(group => isGroupExpanded(group.date) ? group.items : [])
    : entries;
  const navigation = useCollectionNavigation(displayed.map(entry => collectionNavigationId(entry.id)), undefined, undefined, view);

  if (entries.length === 0) {
    const hiddenInboxTasks = view === 'tasks-inbox' && tasksForView(view, tasks, { showCompleted: true }, inboxPageId).length > 0;
    const emptyMessage = view === 'tasks-completed'
      ? 'No completed tasks'
      : view === 'tasks-today'
        ? 'You’re all clear for today'
      : view === 'tasks-all' && tasks.some((task) => task.completed)
        ? 'No active tasks'
        : hiddenInboxTasks
          ? 'No tasks to show with the current settings'
          : (view === 'tasks-inbox' ? TASK_INBOX_COLLECTION : TASKS_COLLECTION).emptyMessage;
    return (
      <TasksPageBody panelProps={panelProps} navigation={navigation} empty>
        <CollectionEmptyState message={emptyMessage} />
      </TasksPageBody>
    );
  }

  const titleOf = ({ task, titleText }: TaskEntry<T>) => (
    <span className={`task-title ${task.completed ? 'is-completed' : ''}`}>
      {titleText}
    </span>
  );
  const checkboxOf = ({ task, titleText }: TaskEntry<T>) => (
    <Checkbox isChecked={task.completed} disabled={isLocked(task)}
      ariaLabel={`Complete task: ${titleText}`}
      onCheckedChange={() => onToggleComplete(task)} />
  );

  // The title (its own slot) and the actions drawn right after it (Edit and the due-date picker — never in an overflow menu), as
  // the title's sibling inside the entry's content.
  const titleSlotOf = (entry: TaskEntry<T>) => <span className="task-row-title">{titleOf(entry)}</span>;
  const showDueDate = visible.includes('dueDate');
  const showSource = visible.includes('source');
  const actionsOf = (entry: TaskEntry<T>) => !isLocked(entry.task) && (
    <TaskTitleActions
      dueDate={entry.task.dueDate}
      showDateAction={!showDueDate || entry.task.dueDate === undefined}
      onEdit={onEditTask && (() => onEditTask(entry.task))}
      onChangeDueDate={(date) => onChangeDueDate(entry.task, date)}
    />
  );

  // A visible dated task uses its trailing date button; otherwise the title calendar is the single direct date action.
  // Source follows the date and opens the source note independently.
  const dueDateOf = ({ task }: TaskEntry<T>) =>
    task.dueDate !== undefined && (
      <TaskDueDateButton
        date={task.dueDate}
        readOnly={isLocked(task)}
        time={task.dueTime}
        isOverdue={view === 'tasks-all' && !task.completed && classifyDueDate(task.dueDate) === 'past'}
        onChange={(date) => onChangeDueDate(task, date)}
      />
    );
  const sourceOf = ({ task, source }: TaskEntry<T>) =>
    source && (
      <Button
        variant="ghost"
        size="xs"
        className="collection-source"
        role="link"
        aria-label={`Open ${source.label}`}
        leading={<AppIcon className="collection-source__icon" icon={source.icon} emoji={source.emoji} iconImage={source.iconImage} size={14} slotSize={16} />}
        onClick={(event) => {
          event.stopPropagation();
          onOpenTask(task);
        }}
      >
        <span className="collection-source__label">{source.label}</span>
      </Button>
    );

  const menuOverlays = (
    <>
      {contextMenu.overlay}
      {datePickerTask && (
        <TaskDatePicker
          anchorRef={datePickerAnchorRef as RefObject<HTMLElement>}
          open
          onClose={() => setDatePickerTask(null)}
          date={datePickerTask.dueDate}
          onSelect={(date) => {
            setDatePickerTask(null);
            onChangeDueDate(datePickerTask, date);
          }}
          onClear={() => {
            setDatePickerTask(null);
            onChangeDueDate(datePickerTask, null);
          }}
        />
      )}
    </>
  );

  const itemOf = (entry: TaskEntry<T>) => {
    const { task, source } = entry;

    return {
      id: entry.id,
      title: task.text,
      leading: checkboxOf(entry),
      titleContent: titleSlotOf(entry),
      actions: actionsOf(entry),
      // Trailing slot, in order: the due-date control, then the source link (see `dueDateOf` / `sourceOf`).
      trailing: (
        <>
          {showDueDate && dueDateOf(entry)}
          {showSource && source && sourceOf(entry)}
        </>
      ),
      onClick: () => onOpenTask(task),
      props: contextMenu.entryProps(entry),
    };
  };

  if (!dateGroups) {
    return (
      <TasksPageBody panelProps={panelProps} navigation={navigation}>
        <CollectionDataList className="task-list" items={entries.map(itemOf)} />
        {menuOverlays}
      </TasksPageBody>
    );
  }

  return (
    <TasksPageBody panelProps={panelProps} navigation={navigation}>
      {dateGroups.map(({ date, items }) => {
        const isOverdueGroup = (view === 'tasks-today' || view === 'tasks-all') && items.some(({ task }) =>
          !task.completed && classifyDueDate(task.dueDate) === 'past'
        );
        return (
          <Section
            key={date || 'unscheduled'}
            data-section={isOverdueGroup ? 'overdue' : undefined}
            {...sectionProps(date, date ? formatTaskDueDateLong(date) : byCompletion ? 'No completed date' : 'No date')}
          >
            <CollectionDataList className="task-list" items={items.map(itemOf)} />
          </Section>
        );
      })}
      {menuOverlays}
    </TasksPageBody>
  );
}
