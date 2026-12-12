import { Tab, Tabs } from '@components/tabs/Tabs';
import type { TaskViewKind } from '../helpers/tasksForView';

const TASK_TABS = [
  { value: 'today', label: 'Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'unscheduled', label: 'Unplanned' },
  { value: 'completed', label: 'Completed' },
] as const;

export type TasksTabValue = (typeof TASK_TABS)[number]['value'];

/** A persisted tab value back to a valid tab — anything unrecognised opens Today. */
export function resolveTasksTab(stored: string | undefined): TasksTabValue {
  return TASK_TABS.find((tab) => tab.value === stored)?.value ?? TASK_TABS[0].value;
}

/** The dataset each tab shows — `tasksForView` decides its membership. */
export const TASKS_TAB_VIEW: Readonly<Record<TasksTabValue, TaskViewKind>> = {
  today: 'tasks-today',
  upcoming: 'tasks-upcoming',
  unscheduled: 'tasks-unscheduled',
  completed: 'tasks-completed',
};

interface TasksTabsProps {
  readonly value: TasksTabValue;
  readonly id?: string;
  readonly panelId?: string;
  readonly onValueChange: (value: TasksTabValue) => void;
}

/**
 * The tab strip below the Tasks page title (the title section's `tabs` slot). Controlled: the selected tab comes from the view configuration store;
 * the page shows the matching dataset (`TASKS_TAB_VIEW`) in the list below.
 */
export function TasksTabs({ value, onValueChange, id, panelId }: TasksTabsProps) {
  return (
    <Tabs value={value} variant="ghost" id={id} panelId={panelId} aria-label="Task views" onValueChange={(next) => onValueChange(next as TasksTabValue)}>
      {TASK_TABS.map((tab) => (
        <Tab key={tab.value} value={tab.value}>
          {tab.label}
        </Tab>
      ))}
    </Tabs>
  );
}
