// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { TasksShortcuts } from './TasksShortcuts';
import { NewTaskDialog } from './NewTaskDialog';
import type { TasksShortcutId } from './tasksShortcuts.config';
import { getSystemLocationPresentation } from '@core/presentation/systemPresentation';

// Overlay's anchored positioning (useOverlayPosition) observes the anchor/
// surface elements via ResizeObserver, which jsdom doesn't implement — same
// stub PageHeaderMoreActionsMenu.test.tsx uses for the same reason.
class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

// Stands in for Sidebar, which now hosts the New task dialog (so the top controls' New task can
// open it too): the row only requests it, the host renders it.
function SidebarHost({
  onCreateTask,
  ...rest
}: Omit<React.ComponentProps<typeof TasksShortcuts>, 'onRequestNewTask'> & {
  onCreateTask: (title: string, dueDate: string | undefined) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <TasksShortcuts {...rest} onRequestNewTask={() => setOpen(true)} />
      <NewTaskDialog open={open} onClose={() => setOpen(false)} onCreateTask={onCreateTask} />
    </>
  );
}

// A resolved-by-default stub — every test that doesn't care about
// task creation still needs a well-typed callback for the hosted dialog.
function renderTasksShortcuts(overrides?: {
  onShortcut?: ReturnType<typeof vi.fn<(id: TasksShortcutId) => void>>;
  onCreateTask?: ReturnType<
    typeof vi.fn<(title: string, dueDate: string | undefined) => Promise<void>>
  >;
}) {
  const onShortcut = overrides?.onShortcut ?? vi.fn();
  const onCreateTask = overrides?.onCreateTask ?? vi.fn().mockResolvedValue(undefined);

  render(
    <SidebarHost
      onShortcut={onShortcut}
      onCreateTask={onCreateTask}
      incompleteCount={0}
    />
  );

  return { onShortcut, onCreateTask };
}

describe('TasksShortcuts', () => {
  it('opens a task-creation overlay on "New" click without invoking onShortcut', () => {
    const { onShortcut } = renderTasksShortcuts();

    // Clicking opens the overlay at all only if Entry's disabled guard lets
    // the click through — a stronger signal than asserting the attribute
    // directly, and the one the earlier (now removed) "renders disabled"
    // test cared about in practice.
    fireEvent.click(screen.getByText('New'));

    expect(onShortcut).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('focuses the title field on open, and Escape dismisses the New task dialog even with a title typed', () => {
    renderTasksShortcuts();

    fireEvent.click(screen.getByText('New'));

    const input = screen.getByRole('textbox');
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: 'Buy milk' } });
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('dismisses the overlay via the close button', () => {
    renderTasksShortcuts();

    fireEvent.click(screen.getByText('New'));
    expect(screen.getByRole('textbox')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Close'));

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('once a title is typed, a backdrop click still dismisses the New task overlay', () => {
    renderTasksShortcuts();

    fireEvent.click(screen.getByText('New'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Buy milk' } });

    const backdrop = document.querySelector('.overlay__backdrop');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('Create with no title shakes the title field, and with one calls onCreateTask with no due date by default', async () => {
    const { onCreateTask } = renderTasksShortcuts();

    fireEvent.click(screen.getByText('New'));

    const createButton = screen.getByText('Create').closest('button')!;
    expect(createButton).toBeEnabled();
    fireEvent.click(createButton);
    expect(screen.getByRole('textbox')).toHaveClass('editable-text--shake');
    expect(onCreateTask).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Buy milk' } });

    fireEvent.click(createButton);

    await waitFor(() => {
      expect(onCreateTask).toHaveBeenCalledWith('Buy milk', undefined);
    });

    // Closes itself once creation resolves.
    await waitFor(() => {
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });
  });

  it('keeps the overlay open and shows the error when onCreateTask rejects', async () => {
    const onCreateTask = vi.fn().mockRejectedValue(new Error('Could not reach the Daily Note'));
    renderTasksShortcuts({ onCreateTask });

    fireEvent.click(screen.getByText('New'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Buy milk' } });
    fireEvent.click(screen.getByText('Create').closest('button')!);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the Daily Note');
    });

    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it.each([
    ['tasks-all', 'all-tasks'],
    ['tasks-inbox', 'inbox'],
  ] as const)('invokes onShortcut with "%s" when clicked', (locationId, id) => {
    const { onShortcut } = renderTasksShortcuts();

    const title = getSystemLocationPresentation(locationId).label;
    fireEvent.click(screen.getByText(title));

    expect(onShortcut).toHaveBeenCalledWith(id);
  });

  it('labels the main destination Tasks and retains its existing shortcut identity', () => {
    const { onShortcut } = renderTasksShortcuts();
    expect(screen.queryByText('All tasks')).toBeNull();
    expect(screen.getByText('Inbox')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Tasks'));
    expect(onShortcut).toHaveBeenCalledExactlyOnceWith('all-tasks');
  });

  it('uses the existing sidebar-hover CountBadge only on Tasks and hides zero', () => {
    const onShortcut = vi.fn();
    const onRequestNewTask = vi.fn();
    const { container, rerender } = render(
      <TasksShortcuts onShortcut={onShortcut} onRequestNewTask={onRequestNewTask} incompleteCount={7} />
    );
    const row = () => screen.getByText('Tasks').closest('.entry')!;
    const badge = () => row().querySelector('.entry__meta .count-badge');
    expect(badge()).toHaveTextContent('7');
    expect(badge()).toHaveClass('count-badge--small', 'count-badge--on-sidebar-hover');
    expect(container.querySelectorAll('.count-badge')).toHaveLength(1);
    rerender(<TasksShortcuts onShortcut={onShortcut} onRequestNewTask={onRequestNewTask} incompleteCount={105} />);
    expect(badge()).toHaveTextContent('99+');
    expect(badge()).toHaveAttribute('aria-label', '105 items');
    fireEvent.click(screen.getByText('Tasks'));
    expect(onShortcut).toHaveBeenCalledExactlyOnceWith('all-tasks');
    rerender(<TasksShortcuts onShortcut={onShortcut} onRequestNewTask={onRequestNewTask} incompleteCount={0} />);
    expect(container.querySelector('.count-badge')).toBeNull();
  });

  it('does not render an Options row; task display preferences live in Settings', () => {
    renderTasksShortcuts();

    expect(screen.queryByText('Options')).toBeNull();
    expect(screen.queryByText('Show completed')).toBeNull();
    expect(screen.queryByText('Sort completed')).toBeNull();
  });
});
