import { AppIcon } from '@shared/icon';
import { CountBadge } from '@components/count-badge/CountBadge';
import { Section } from '@app/layouts/sidebar/section/Section';
import { Navigation } from '@app/layouts/sidebar/navigation/Navigation';
import { tasksShortcuts, type TasksNavigationShortcutId } from './tasksShortcuts.config';

interface TasksShortcutsProps {
  onShortcut: (id: TasksNavigationShortcutId) => void;
  incompleteCount: number;
  /** Opens the New task dialog hosted by Sidebar. */
  onRequestNewTask: () => void;
}

export function TasksShortcuts({ onShortcut, onRequestNewTask, incompleteCount }: TasksShortcutsProps) {
  return (
    <Section>
      {tasksShortcuts.map((shortcut) => (
        <Navigation
          key={shortcut.id}
          title={shortcut.title}
          leading={<AppIcon icon={shortcut.icon} />}
          disabled={shortcut.disabled}
          trailing={shortcut.id === 'all-tasks' ? (
            <CountBadge size="small" count={incompleteCount} className="count-badge--on-sidebar-hover" />
          ) : undefined}
          onClick={() => {
            if (shortcut.id === 'create-task') {
              onRequestNewTask();
            } else {
              onShortcut(shortcut.id);
            }
          }}
        />
      ))}
    </Section>
  );
}
