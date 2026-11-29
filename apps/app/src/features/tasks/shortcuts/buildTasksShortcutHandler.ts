import type { NavigationRouter } from '@core/application/navigation/NavigationRouter';

import type { TasksNavigationShortcutId } from './tasksShortcuts.config';

export function buildTasksShortcutHandler(
  navigation: NavigationRouter
): (id: TasksNavigationShortcutId) => void {
  return (id) => {
    switch (id) {
      case 'all-tasks':
        navigation.openAllTasks();
        break;
      case 'inbox':
        navigation.openTaskInbox();
        break;
      default: {
        const _exhaustive: never = id;
        throw new Error(`Unknown tasks shortcut: ${_exhaustive}`);
      }
    }
  };
}
