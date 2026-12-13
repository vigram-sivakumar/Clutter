import { useTagDisplayStyle } from '@shared/helpers/TagDisplayStyleContext';
import { useContext } from 'react';
import { IdentityImageContext } from '@shared/icon/IdentityImageContext';
import { taskInboxPath } from '@core/vault/initialize/ReservedResources';
import type { Vault } from '@core/vault/models';
import type { SourcedTask } from '@core/application/page/EffectivePageState';
import type { NavigationRouter } from '@core/application/navigation/NavigationRouter';
import type { PageOperations } from '@core/application/page/PageOperations';
import type { FolderOperations } from '@core/application/folder/FolderOperations';
import type { TaskOperations } from '@core/application/task/TaskOperations';
import type { Workspace } from '@core/workspace/Workspace';
import type { EffectivePageState } from '@core/application/page/EffectivePageState';
import type { PendingEditorReveal } from '@app/layouts/page/PendingEditorReveal';
import { View } from '@app/layouts/sidebar/View/Sidebar.View';
import { buildTasksShortcutHandler } from '@features/tasks/shortcuts/buildTasksShortcutHandler';
import { TasksShortcuts } from '@features/tasks/shortcuts/TasksShortcuts';
import { createTagResolver } from '@app/layouts/page/resolveTag';
import { createWikiLinkResolver, openSystemFolderThrough } from '@app/layouts/page/resolveWikiLink';
import { createPageEmbedResolver } from '@app/layouts/page/resolvePageEmbed';
import { useToast } from '@components/toast/ToastProvider';
import { createTaskActions } from '../helpers/createTaskActions';
import { tasksForView } from '../helpers/tasksForView';
import { useTaskDragToToday } from './useTaskDragToToday';
import { DragGhost } from '@components/drag-ghost/DragGhost';
import { DropFeedback } from '@components/drag-ghost/DropFeedback';
import { useGroupTasksByDueDate } from '@shared/helpers/groupTasksByDueDatePreference';
import { useTaskItemLimit } from '@shared/helpers/taskItemLimitPreference';
import { projectTaskSections, renderTasksByDate } from '../helpers/renderTasksByDate';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import type { TaskDisplayConfig, TaskExpansionKey } from '../helpers/groupTasks';

interface TasksPanelProps {
  /** Same reconciled occurrences as the tab indicator, including unsaved edits. */
  readonly tasks: readonly SourcedTask[];
  readonly vault: Vault;
  readonly navigation: NavigationRouter;
  readonly workspace: Workspace;
  readonly taskOperations: TaskOperations;
  readonly pageOperations: PageOperations;
  readonly folderOperations: FolderOperations;
  readonly effectivePageState: EffectivePageState;
  /**
   * Persisted sidebar presentation state. Completed tasks are always
   * excluded here; only hidden section preferences affect this panel.
   */
  readonly tasksViewConfig: TaskDisplayConfig;
  /** Groups whose "N more" row was clicked — owned by Sidebar so it outlives this panel unmounting on a tab switch, and resets on restart. */
  readonly expandedGroups: readonly TaskExpansionKey[];
  readonly onToggleGroup: (key: TaskExpansionKey) => void;
  /** See AppLayout's own doc comment on its `pendingReveal` state — set by onOpenTask below, consumed once by PageHost. */
  readonly onRequestReveal: (reveal: PendingEditorReveal) => void;
  /** Opens the sidebar-hosted New task dialog (see Sidebar.tsx). */
  readonly onRequestNewTask: () => void;
  /** Opens the Edit task modal for a task (Edit in its row's menu). */
  readonly onEditTask: (task: SourcedTask) => void;
}

export function Tasks({
  tasks,
  vault,
  navigation,
  workspace,
  taskOperations,
  pageOperations,
  folderOperations,
  effectivePageState,
  tasksViewConfig,
  expandedGroups,
  onToggleGroup,
  onRequestReveal,
  onRequestNewTask,
  onEditTask,
}: TasksPanelProps) {
  const inboxPageId = vault.getPageByPath(taskInboxPath(vault.root))?.id;
  const taskActions = createTaskActions(taskOperations, useToast());
  const { drag, press, feedback } = useTaskDragToToday(taskActions.changeDueDate);
  const groupTasksByDueDate = useGroupTasksByDueDate();
  const itemLimit = useTaskItemLimit();
  const onShortcut = buildTasksShortcutHandler(navigation);

  // Same composition PageHost.tsx/Sidebar.Notes.tsx/Sidebar.DailyNotes.tsx
  // use to inject the page editor's own WikiLink/Tag/embed resolution —
  // cheap, stateless glue, not worth memoizing
  // (resolveTag.ts/resolveWikiLink.ts/resolvePageEmbed.ts).
  const resolveIconImage = useContext(IdentityImageContext);
  const resolveWikiLink = createWikiLinkResolver(vault, pageOperations, folderOperations, effectivePageState, {
    openSystemFolder: openSystemFolderThrough(navigation),
    resolveIconImage,
  });
  const tagDisplayStyle = useTagDisplayStyle();
  const resolveTag = createTagResolver(navigation, effectivePageState, { tagDisplayStyle });
  const resolveEmbed = createPageEmbedResolver(vault, effectivePageState, resolveIconImage);

  // Clicking a task opens its source note — the same PageOperations.open()
  // every other sidebar entry (FolderTree, DailyNotesList) already uses,
  // via the sourcePageId every SourcedTask already carries. Also hands
  // the task's exact startOffset/endOffset to AppLayout's pendingReveal
  // state (one range — a task is always a single occurrence), so PageHost
  // can land the editor's highlight on this specific occurrence once the
  // note is open — positional, not a rawText search, so the second of two
  // textually-identical task lines opens correctly. Both fields are
  // always populated by TaskExtractor today; the guard only protects
  // against Occurrence's own still-optional typing.
  const onOpenTask = (task: SourcedTask): void => {
    if (task.sourcePageId === inboxPageId) { onEditTask(task); return; }
    void pageOperations.open(task.sourcePageId);
    if (task.startOffset !== undefined && task.endOffset !== undefined) {
      onRequestReveal({
        pageId: task.sourcePageId,
        snapshot: task.snapshot,
        ranges: [{ from: task.startOffset, to: task.endOffset }],
      });
    }
  };

  const projection = projectTaskSections({ tasks, workspace, displayConfig: tasksViewConfig,
    expandedGroups, groupTasksByDueDate, itemLimit });
  const rowNavigation = useRovingNavigation(projection.ids, '', 'vertical', {
    rowControls: true, recoverFocus: { enabled: () => !hasModalOverlay() },
  });
  return (
    <View
      rowNavigation={rowNavigation}
      navigation={
        <TasksShortcuts
          onShortcut={onShortcut}
          onRequestNewTask={onRequestNewTask}
          incompleteCount={tasksForView('tasks-all', tasks, { showCompleted: false }).length}
        />
      }
    >
      {renderTasksByDate({
        tasks,
        inboxPageId,
        workspace,
        onToggleComplete: taskActions.toggleComplete,
        onOpenTask,
        onChangeDueDate: taskActions.changeDueDate,
        onStartDrag: press,
        onDuplicateTask: taskActions.duplicate,
        onDeleteTask: taskActions.remove,
        onEditTask,
        navigation,
        resolveWikiLink,
        resolveTag,
        resolveEmbed,
        displayConfig: tasksViewConfig,
        expandedGroups,
        onToggleGroup,
        groupTasksByDueDate,
        itemLimit,
      }, projection)}
      {drag && <DragGhost session={drag.session} />}
      {drag && feedback && <DropFeedback shape={{ kind: 'inside', rect: feedback }} />}
    </View>
  );
}
