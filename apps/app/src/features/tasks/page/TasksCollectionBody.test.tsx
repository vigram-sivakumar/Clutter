// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { TasksCollectionBody } from './TasksCollectionBody';
import { TasksTabs } from './TasksTabs';
import { tabPanelProps } from '@components/tabs/Tabs';
import { buildTaskMenu } from '../helpers/buildTaskMenu';
import { DEFAULT_TASK_DISPLAY_CONFIG } from '../helpers/groupTasks';
import { resolveCollectionView } from '@core/presentation/collection/resolveCollectionView';
import { formatTaskDueTime } from '../helpers/formatTaskDueDate';
import { TASKS_COLLECTION, TASKS_COMPLETED_COLLECTION } from '@core/presentation/collection/collectionDefinitions';
import type { TaskOccurrence } from '@core/vault/models/occurrences';
import type { SourcedTask } from '@core/application/page/EffectivePageState';
import { EditTaskDialog } from '../shortcuts/EditTaskDialog';
import { useTaskEditSurface } from '../shortcuts/useTaskEditSurface';
import { pinDateFormat } from '@shared/testing/pinDateFormat';

pinDateFormat('full');

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
});

function task(overrides: Partial<TaskOccurrence>): TaskOccurrence {
  return {
    sourcePageId: 'page-1',
    text: 'task',
    completed: false,
    ...overrides,
  };
}

// Explicit Source visibility remains supported; it is now also visible by default.
const LIST_WITH_SOURCE = resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none', listPropertyOverrides: { source: true } });

describe('TasksCollectionBody', () => {
  it('uses the actual collection body as the named task panel, including a keyboard-reachable empty dataset', () => {
    const handlers = { onToggleComplete: vi.fn(), onOpenTask: vi.fn(), onChangeDueDate: vi.fn() };
    const onChange = vi.fn();
    function View({ populated }: { populated: boolean }) {
      const value = populated ? 'unscheduled' : 'completed';
      return <>
        <TasksTabs id="task-views" panelId="task-panel" value={value} onValueChange={onChange} />
        <TasksCollectionBody
          view={populated ? 'tasks-unscheduled' : 'tasks-completed'}
          panelProps={tabPanelProps('task-views', value, 'task-panel')}
          tasks={populated ? [task({ text: 'Unplanned work' })] : []}
          {...handlers}
        />
      </>;
    }
    const { rerender } = render(<View populated={false} />);
    const empty = screen.getByRole('tabpanel', { name: 'Completed' });
    expect(empty).toHaveClass('collection__content');
    expect(empty).toHaveTextContent('No completed tasks');
    expect(empty.tabIndex).toBe(0);
    expect(screen.getByRole('tab', { name: 'Completed' })).toHaveAttribute('aria-controls', empty.id);
    rerender(<View populated />);
    const panel = screen.getByRole('tabpanel', { name: 'Unplanned' });
    expect(panel).toHaveClass('collection__content');
    expect(panel).toHaveTextContent('Unplanned work');
    // The populated panel is a recovery target, not an extra sequential stop.
    expect(panel.tabIndex).toBe(-1);
    expect(panel.querySelector('[data-roving-navigation-item]')).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Unplanned' })).toHaveAttribute('aria-controls', panel.id);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps an invalid explicit date in Unplanned and shows its original value for correction', () => {
    const { container, getByText } = render(<TasksCollectionBody
      view="tasks-unscheduled"
      tasks={[task({ text: 'Correct this date', dueDate: '2026-02-30' })]}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none' })}
      onToggleComplete={vi.fn()} onOpenTask={vi.fn()} onChangeDueDate={vi.fn()}
    />);
    expect(getByText('Correct this date')).toBeInTheDocument();
    expect(getByText('@2026-02-30')).toBeInTheDocument();
    expect(container.querySelector('.task-row__due')).not.toHaveClass('is-overdue');
  });

  it.each([false, true])('retains stable completion-date ties in Inbox (auto sort: %s)', (autoSortCompleted) => {
    const tasks = [
      task({ sourcePageId: 'inbox', text: 'Same', completed: true, completedAt: '2026-08-01', startOffset: 1 }),
      task({ sourcePageId: 'inbox', text: 'Same', completed: false, startOffset: 2 }),
      task({ sourcePageId: 'inbox', text: 'Same', completed: true, completedAt: '2026-08-03', startOffset: 3 }),
    ];
    const { container } = render(<TasksCollectionBody
      view="tasks-inbox" inboxPageId="inbox" tasks={tasks}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none' })}
      displayConfig={{ showCompleted: true, autoSortCompleted }}
      onToggleComplete={vi.fn()} onOpenTask={vi.fn()} onChangeDueDate={vi.fn()}
    />);
    const ids = [...container.querySelectorAll('[data-context-entry]')].map(row => row.getAttribute('data-context-entry'));
    expect(ids).toEqual(['inbox:2', 'inbox:3', 'inbox:1']);
  });

  it.each(['list', 'table'] as const)('%s groups All Tasks by exact due date when grouping is enabled', (layout) => {
    const onToggleComplete = vi.fn();
    const onOpenTask = vi.fn();
    const tasks = [
      task({ text: 'Zebra', dueDate: '2026-08-02' }),
      task({ text: 'Alpha', dueDate: '2026-08-02' }),
      task({ text: 'Future', dueDate: '2026-08-08' }),
      task({ text: 'No date' }),
    ];
    const { container, getByText, getAllByRole } = render(<TasksCollectionBody
      view="tasks-all" tasks={tasks}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { layout, groupBy: 'dueDate' })}
      onToggleComplete={onToggleComplete} onOpenTask={onOpenTask} onChangeDueDate={vi.fn()}
    />);
    expect(container.querySelectorAll('.section-header')).toHaveLength(3);
    expect(container.querySelectorAll('.section-header[data-section="overdue"]')).toHaveLength(1);
    expect(container.querySelectorAll('.task-row__due.is-overdue')).toHaveLength(2);
    expect([...container.querySelectorAll('.task-title')].map((node) => node.textContent)).toEqual(['Alpha', 'Zebra', 'Future', 'No date']);
    expect(container.querySelectorAll('.collection__bottom-spacer')).toHaveLength(0);
    expect(container.querySelectorAll('.task-row__due')).toHaveLength(3);
    expect(container.querySelectorAll('button[aria-label="Set due date"]')).toHaveLength(1);
    expect(container.querySelector('button[aria-label="Change due date"]')).toBeNull();
    expect(container.querySelector('.collection-table')).toBeNull();
    expect(container.querySelector('.collection-list')).not.toBeNull();
    fireEvent.click(getAllByRole('checkbox')[0]!);
    expect(onToggleComplete).toHaveBeenCalledWith(tasks[1]);
    fireEvent.click(getByText('Alpha'));
    expect(onOpenTask).toHaveBeenCalledWith(tasks[1]);
  });

  it.each([
    { property: 'dueDate', direction: 'down', expected: ['Later', 'Zebra', 'Alpha', 'Undated'] },
    { property: 'dueDate', direction: 'up', expected: ['Zebra', 'Alpha', 'Later', 'Undated'] },
    { property: 'name', direction: 'up', expected: ['Zebra', 'Alpha', 'Later', 'Undated'] },
  ] as const)('honours grouped sort $property $direction and keeps No date last', ({ property, direction, expected }) => {
    const tasks = [
      task({ text: 'Later', dueDate: '2026-08-08', startOffset: 1 }),
      task({ text: 'Zebra', dueDate: '2026-08-02', startOffset: 2 }),
      task({ text: 'Undated', startOffset: 3 }),
      task({ text: 'Alpha', dueDate: '2026-08-02', startOffset: 4 }),
    ];
    const { container } = render(<TasksCollectionBody
      view="tasks-all" tasks={tasks}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'dueDate', sort: { property, direction } })}
      onToggleComplete={vi.fn()} onOpenTask={vi.fn()} onChangeDueDate={vi.fn()}
    />);
    const headers = [...container.querySelectorAll('.section-header')];
    expect(headers).toHaveLength(3);
    expect(headers[2]).toHaveTextContent('No date');
    expect([...container.querySelectorAll('.task-title')].map((node) => node.textContent)).toEqual(expected);
    expect(container.querySelectorAll('.collection__bottom-spacer')).toHaveLength(0);
  });

  it.each([
    { view: 'tasks-today', dates: ['2026-08-04', '2026-08-03', '2026-08-02'], expected: ['Z', 'A', 'M'] },
    { view: 'tasks-upcoming', dates: ['2026-08-06', '2026-08-05', '2026-08-07'], expected: ['A', 'Z', 'M'] },
  ] as const)('uses the planning default group order for $view', ({ view, dates, expected }) => {
    const { container } = render(<TasksCollectionBody
      view={view} tasks={['Z', 'A', 'M'].map((text, i) => task({ text, dueDate: dates[i], startOffset: i }))}
      collectionView={resolveCollectionView(TASKS_COLLECTION)}
      onToggleComplete={vi.fn()} onOpenTask={vi.fn()} onChangeDueDate={vi.fn()}
    />);
    expect([...container.querySelectorAll('.task-title')].map(node => node.textContent)).toEqual(expected);
  });

  it('lets explicit due-date sorting override Today’s newest-first default', () => {
    const { container } = render(<TasksCollectionBody
      view="tasks-today" tasks={[task({ text: 'Today task', dueDate: '2026-08-04' }), task({ text: 'Overdue task', dueDate: '2026-08-03' })]}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { sort: { property: 'dueDate', direction: 'up' } })}
      onToggleComplete={vi.fn()} onOpenTask={vi.fn()} onChangeDueDate={vi.fn()}
    />);
    expect([...container.querySelectorAll('.task-title')].map(node => node.textContent)).toEqual(['Overdue task', 'Today task']);
  });

  it('groups Completed by actual completion dates newest first, with unknown dates last and due dates still visible', () => {
    const tasks = [
      task({ text: 'Recently completed Z', completed: true, completedAt: '2026-08-03', dueDate: '2026-08-01', startOffset: 1 }),
      task({ text: 'Recently completed A', completed: true, completedAt: '2026-08-03', dueDate: '2026-08-02', startOffset: 2 }),
      task({ text: 'Older completion', completed: true, completedAt: '2026-08-02', dueDate: '2026-08-03', startOffset: 3 }),
      task({ text: 'Missing completion', completed: true, dueDate: '2026-08-04', startOffset: 4 }),
      task({ text: 'Invalid completion', completed: true, completedAt: '2026-02-30', dueDate: '2026-08-05', startOffset: 5 }),
      task({ text: 'Still active', completedAt: '2026-08-04', startOffset: 6 }),
    ];
    const props = { view: 'tasks-completed' as const, tasks, onToggleComplete: vi.fn(), onOpenTask: vi.fn(), onChangeDueDate: vi.fn() };
    const { container, rerender } = render(<TasksCollectionBody {...props}
      collectionView={resolveCollectionView(TASKS_COMPLETED_COLLECTION, { completedGroupBy: 'completedDate' })}
    />);
    const titles = () => [...container.querySelectorAll('.task-title')].map(node => node.textContent);
    expect(titles()).toEqual(['Recently completed A', 'Recently completed Z', 'Older completion', 'Invalid completion', 'Missing completion']);
    const headers = [...container.querySelectorAll('.section-header')];
    expect(headers).toHaveLength(3);
    expect(headers[2]).toHaveTextContent('No completed date');
    expect(container.querySelectorAll('.task-row__due')).toHaveLength(5);
    rerender(<TasksCollectionBody {...props}
      collectionView={resolveCollectionView(TASKS_COMPLETED_COLLECTION, { completedGroupBy: 'completedDate', sort: { property: 'dueDate', direction: 'up' } })}
    />);
    expect(titles()).toEqual(['Recently completed Z', 'Recently completed A', 'Older completion', 'Missing completion', 'Invalid completion']);
    rerender(<TasksCollectionBody {...props} collectionView={resolveCollectionView(TASKS_COMPLETED_COLLECTION)} />);
    expect(titles()).toEqual(['Recently completed Z', 'Recently completed A', 'Older completion', 'Missing completion', 'Invalid completion']);
    expect(container.querySelectorAll('.section-header')).toHaveLength(5);
    expect(container.querySelectorAll('.task-row__due')).toHaveLength(5);
  });

  it('Today combines overdue and due-today tasks, marks overdue date groups, and excludes future and completed tasks', () => {
    const { container } = render(
      <TasksCollectionBody
        view="tasks-today"
        tasks={[
          task({ text: 'Overdue task', dueDate: '2026-08-02' }),
          task({ text: 'Today task', dueDate: '2026-08-04' }),
          task({ text: 'Upcoming task', dueDate: '2026-08-08' }),
          task({ text: 'Completed overdue', dueDate: '2026-08-01', completed: true }),
        ]}
        collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'dueDate' })}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
      />
    );

    expect(container.querySelectorAll('.section-header[data-section="overdue"]')).toHaveLength(1);
    expect([...container.querySelectorAll('.task-title')].map((node) => node.textContent).sort()).toEqual([
      'Overdue task',
      'Today task',
    ]);
  });

  it('keeps All Tasks as one flat list with due dates shown on rows', () => {
    const { container } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[
          task({ text: 'Overdue task', dueDate: '2026-08-02' }),
          task({ text: 'Today task', dueDate: '2026-08-04' }),
          task({ text: 'Tomorrow task', dueDate: '2026-08-05' }),
          task({ text: 'Later task', dueDate: '2026-08-08' }),
          task({ text: 'No date task' }),
        ]}
        collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none' })}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
      />
    );

    expect(container.querySelectorAll('.section-header')).toHaveLength(0);
    expect([...container.querySelectorAll('.task-title')].map((node) => node.textContent).sort()).toEqual([
      'Overdue task',
      'Today task',
      'Tomorrow task',
      'Later task',
      'No date task',
    ].sort());
    expect(container.querySelectorAll('.task-row__due')).toHaveLength(4);
    expect(container.querySelectorAll('.task-row__due.is-overdue')).toHaveLength(1);
  });

  it('honours the saved date-grouping choice in All Tasks and keeps No date as a group', () => {
    const props = {
      view: 'tasks-all' as const,
      tasks: [task({ text: 'Dated', dueDate: '2026-08-02' }), task({ text: 'Undated' })],
      onToggleComplete: vi.fn(), onOpenTask: vi.fn(), onChangeDueDate: vi.fn(),
    };
    const { container, rerender, queryByText } = render(<TasksCollectionBody {...props}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { layout: 'list', groupBy: 'dueDate' })} />);
    expect(container.querySelectorAll('.section-header')).toHaveLength(2);
    expect(queryByText('Dated')).toBeInTheDocument();
    expect(queryByText('Undated')).toBeInTheDocument();
    expect(container).toHaveTextContent('No date');
    expect(container.querySelector('.task-row__due')).not.toBeNull();
    rerender(<TasksCollectionBody {...props}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { layout: 'table', groupBy: 'none' })} />);
    expect(container.querySelector('.section-header')).toBeNull();
    expect(queryByText('Dated')).toBeInTheDocument();
    expect(container.querySelector('.task-row__due')).not.toBeNull();
  });

  it.each(['list', 'table'] as const)('%s keeps completed tasks out of active All Tasks when grouped', (layout) => {
    const tasks = [
      task({ text: 'Alpha completed', completed: true, dueDate: '2026-08-02' }),
      task({ text: 'Zebra open', dueDate: '2026-08-02' }),
      task({ text: 'Only completed', completed: true, dueDate: '2026-08-03' }),
    ];
    const props = {
      view: 'tasks-all' as const, tasks,
      onToggleComplete: vi.fn(), onOpenTask: vi.fn(), onChangeDueDate: vi.fn(),
      collectionView: resolveCollectionView(TASKS_COLLECTION, { layout, groupBy: 'dueDate' }),
    };
    const { container, rerender } = render(<TasksCollectionBody {...props}
      displayConfig={{ showCompleted: true, autoSortCompleted: true }} />);
    expect([...container.querySelectorAll('.task-title')].map((node) => node.textContent)).toEqual([
      'Zebra open',
    ]);
    rerender(<TasksCollectionBody {...props} displayConfig={{ showCompleted: false, autoSortCompleted: true }} />);
    expect([...container.querySelectorAll('.task-title')].map((node) => node.textContent)).toEqual(['Zebra open']);
    expect(container.querySelectorAll('.section-header')).toHaveLength(1);
  });

  it('groups Inbox tasks without including tasks stored in other notes', () => {
    const { container, queryByText } = render(<TasksCollectionBody
      view="tasks-inbox" inboxPageId="inbox"
      tasks={[task({ text: 'Inbox task', sourcePageId: 'inbox', dueDate: '2026-08-02' }), task({ text: 'Note task', dueDate: '2026-08-03' })]}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'dueDate' })}
      onToggleComplete={vi.fn()} onOpenTask={vi.fn()} onChangeDueDate={vi.fn()}
    />);
    expect(queryByText('Inbox task')).toBeInTheDocument();
    expect(queryByText('Note task')).toBeNull();
    expect(container.querySelectorAll('.section-header')).toHaveLength(1);
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 4)); // 2026-08-04
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders only incomplete tasks in the tasks-all view', () => {
    const incomplete = task({ text: 'Still open' });
    const completed = task({
      text: 'Done already',
      completed: true,
      completedAt: '2026-08-01',
    });

    const { getByText, queryByText } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[incomplete, completed]}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
      />
    );

    expect(getByText('Still open')).not.toBeNull();
    expect(queryByText('Done already')).toBeNull();
  });

  it('renders a dated tasks-all row with its due date as a button in the trailing slot: no pill, no add-due-date icon button, no More actions', () => {
    const { getByText, queryByRole, container } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[task({ text: 'Plan trip', dueDate: '2026-08-20' })]}
        collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none' })}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
      />
    );

    expect(getByText('Plan trip')).not.toBeNull();
    expect(
      container.querySelector('.collection__bottom-spacer')
    ).toBeNull();
    expect(
      container.querySelector('.collection-entry__trailing')
    ).toHaveTextContent('@20 August');
    expect(container.querySelector('.pill')).toBeNull();
    expect(queryByRole('button', { name: 'Set due date' })).toBeNull();
    expect(queryByRole('button', { name: 'Change due date' })).toBeNull();
    expect(queryByRole('button', { name: /more actions/i })).toBeNull();
  });

  it('shows the source note as a wiki-link-style link in the trailing slot and opens it on click', () => {
    const onOpenTask = vi.fn();
    const target = task({ text: 'Plan trip', dueDate: '2026-08-20' });

    const { getByRole, container } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[target]}
        onToggleComplete={vi.fn()}
        onOpenTask={onOpenTask}
        onChangeDueDate={vi.fn()}
        getSource={() => ({ label: 'Trips', icon: 'note', emoji: '✈️' })}
        collectionView={LIST_WITH_SOURCE}
      />
    );

    // Not a pill, and it sits in the metadata (trailing) slot.
    expect(container.querySelector('.pill')).toBeNull();
    const link = container.querySelector(
      '.collection-entry__trailing .collection-source'
    );
    expect(link).toHaveTextContent('Trips');
    // Identity emoji first, like a WikiLink in the editor.
    expect(
      link!.querySelector('.collection-source__icon')
    ).toHaveTextContent('✈️');

    const sourceButton = getByRole('link', { name: 'Open Trips' });
    expect(sourceButton.tagName).toBe('BUTTON');
    expect(sourceButton).toHaveClass('button--ghost', 'button--xs');
    expect(sourceButton.querySelector('.collection-source__label')).toHaveTextContent('Trips');
    fireEvent.click(sourceButton, { detail: 0 });
    expect(onOpenTask).toHaveBeenCalledTimes(1);
    expect(onOpenTask).toHaveBeenCalledWith(target);
  });

  it('the List shows due date followed by Source by default', () => {
    const { container } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[task({ text: 'Plan trip', dueDate: '2026-08-20' })]}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
        getSource={() => ({ label: 'Trips', icon: 'note', emoji: null })}
        collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none' })}
      />
    );

    expect(container.querySelector('.task-row__due')).toHaveTextContent('@20 August');
    expect(container.querySelector('.collection-source')).toHaveTextContent('Trips');
  });

  it('a task with a due time shows it after the date, as the sidebar does, in List, including an obsolete Table preference', () => {
    const timed = task({ text: 'Call TJ', dueDate: '2026-08-20', dueTime: '16:00' });
    const props = {
      view: 'tasks-all' as const,
      tasks: [timed],
      onToggleComplete: vi.fn(),
      onOpenTask: vi.fn(),
      onChangeDueDate: vi.fn(),
    };

    const list = render(<TasksCollectionBody {...props} collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none' })} />);
    expect(list.container.querySelector('.task-row__due')).toHaveTextContent(`@20 August, ${formatTaskDueTime('16:00')}`);
    list.unmount();

    const table = render(
      <TasksCollectionBody {...props} collectionView={resolveCollectionView(TASKS_COLLECTION, { layout: 'table', groupBy: 'none' })} />
    );
    expect(table.container.querySelector('.task-row__due')).toHaveTextContent(`@20 August, ${formatTaskDueTime('16:00')}`);
  });

  it('an undated tasks-all row retains the title calendar and only the wiki link trails the title', () => {
    const { container, queryByRole } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[task({ text: 'Someday' })]}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
        getSource={() => ({ label: 'Trips', icon: 'note', emoji: null })}
        collectionView={LIST_WITH_SOURCE}
      />
    );

    expect(queryByRole('button', { name: 'Set due date' })).toBeInTheDocument();
    expect(container.querySelector('.task-row__due')).toBeNull();
    expect(
      container.querySelector('.task-row-title')!.firstElementChild
    ).toHaveClass('task-title');
    const trailing = container.querySelector('.collection-entry-properties')!;
    expect(trailing.children).toHaveLength(1);
    expect(trailing.firstElementChild).toHaveClass(
      'collection-source'
    );
  });

  it('the due-date button of a dated row opens the calendar to change or clear the date, without opening the note', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    const onChangeDueDate = vi.fn();
    const onOpenTask = vi.fn();
    const target = task({ text: 'Plan trip', dueDate: '2026-08-20' });

    const { getByRole, getByText } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[target]}
        collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none' })}
        onToggleComplete={vi.fn()}
        onOpenTask={onOpenTask}
        onChangeDueDate={onChangeDueDate}
      />
    );

    fireEvent.click(getByRole('button', { name: '@20 August' }));
    expect(onOpenTask).not.toHaveBeenCalled();

    fireEvent.click(getByText('Clear'));
    expect(onChangeDueDate).toHaveBeenLastCalledWith(target, null);

    fireEvent.click(getByRole('button', { name: '@20 August' }));
    fireEvent.click(getByText('15'));
    expect(onChangeDueDate).toHaveBeenCalledTimes(2);
    expect(onChangeDueDate.mock.calls[1]![0]).toBe(target);
    expect(typeof onChangeDueDate.mock.calls[1]![1]).toBe('string');
    expect(onOpenTask).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("orders a dated row's trailing slot: due date, then the wiki link", () => {
    const { container } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[task({ text: 'Plan trip', dueDate: '2026-08-20' })]}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
        getSource={() => ({ label: 'Trips', icon: 'note', emoji: null })}
        collectionView={LIST_WITH_SOURCE}
      />
    );

    const trailing = container.querySelector('.collection-entry-properties')!;
    expect(trailing.firstElementChild).toHaveClass(
      'button', 'button--ghost', 'button--xs',
      'task-row__due'
    );
    expect(trailing.firstElementChild).toHaveTextContent('@20 August');
    expect(trailing.lastElementChild).toHaveClass(
      'collection-source'
    );
  });

  it.each(['tasks-unscheduled', 'tasks-all'] as const)(
    '%s leaves scroll clearance to the shared Page container',
    (view) => {
      const { container } = render(
        <TasksCollectionBody
          view={view}
          tasks={[task({ text: 'A task', dueDate: '2026-08-04' })]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
        />
      );

      const spacers = container.querySelectorAll(
        '.collection__content > .collection__bottom-spacer'
      );
      expect(spacers).toHaveLength(0);
      expect(container.querySelector('.collection__content')).not.toBeNull();
    }
  );

  it('leaves scroll clearance to Page on an empty tasks-all page too', () => {
    const { container } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[]}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
      />
    );

    expect(
      container.querySelectorAll('.collection__bottom-spacer')
    ).toHaveLength(0);
  });

  describe('the All tasks collection follows the shared Configure state', () => {
    const noop = {
      onToggleComplete: vi.fn(),
      onOpenTask: vi.fn(),
      onChangeDueDate: vi.fn(),
    };
    const source = (task: { sourcePageId: string }) => ({
      label: task.sourcePageId === 'p-b' ? 'Beta note' : 'Alpha note',
      icon: 'note' as const,
      emoji: null,
    });

    it('falls back from saved Table to List, preserving Name, Due date and saved Source visibility', () => {
      const view = resolveCollectionView(TASKS_COLLECTION, { layout: 'table', groupBy: 'none', listPropertyOverrides: { source: true } });
      const { container, getAllByRole } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[task({ text: 'Plan trip', dueDate: '2026-08-20' })]}
          collectionView={view}
          getSource={source}
          {...noop}
        />
      );

      expect(container.querySelector('.collection-table')).toBeNull();
      expect(container.querySelector('.collection-list')).not.toBeNull();
      const row = container.querySelector('.collection-entry')!;
      expect(row).toHaveTextContent('Plan trip');
      expect(row.querySelector('.task-row__due')).toHaveTextContent('@20 August');
      const link = row.querySelector('.collection-source');
      expect(link).toHaveAttribute('role', 'link');
      expect(link).toHaveTextContent('Alpha note');
      expect(getAllByRole('checkbox')).toHaveLength(1);
    });

    it('Completion with a legacy Table preference still works: the checkbox toggles the task without opening it', () => {
      const onToggleComplete = vi.fn();
      const onOpenTask = vi.fn();
      const target = task({ text: 'Plan trip' });
      const { getByRole } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[target]}
          collectionView={resolveCollectionView(TASKS_COLLECTION, {
            layout: 'table',
            groupBy: 'none',
          })}
          {...noop}
          onToggleComplete={onToggleComplete}
          onOpenTask={onOpenTask}
        />
      );

      fireEvent.click(getByRole('checkbox'));
      expect(onToggleComplete).toHaveBeenCalledWith(target);
    });

    it('saved hidden properties remain hidden after falling back from Table to List', () => {
      const view = resolveCollectionView(TASKS_COLLECTION, {
        layout: 'table',
        groupBy: 'none',
        propertyOverrides: { dueDate: false, source: false },
      });
      const { container } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[task({ text: 'Plan trip', dueDate: '2026-08-20' })]}
          collectionView={view}
          getSource={source}
          {...noop}
        />
      );

      expect(container.querySelector('.collection-list')).not.toBeNull();
      expect(container.querySelector('.task-row__due')).toBeNull();
      expect(container.querySelector('.collection-source')).toBeNull();
    });

    it('List layout: the Due date and Source properties drive the due-date controls and the source link', () => {
      const view = resolveCollectionView(TASKS_COLLECTION, {
        groupBy: 'none',
        propertyOverrides: { dueDate: false, source: false },
      });
      const { container } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[
            task({ text: 'Plan trip', dueDate: '2026-08-20' }),
            task({ text: 'Someday' }),
          ]}
          collectionView={view}
          getSource={source}
          {...noop}
        />
      );

      expect(container.querySelector('.task-row__due')).toBeNull();
      expect(
        container.querySelector('.collection-source')
      ).toBeNull();
      expect(container.querySelectorAll('.collection-entry')).toHaveLength(2);
      expect(container.querySelectorAll('button[aria-label="Change due date"]')).toHaveLength(1);
      expect(container.querySelectorAll('button[aria-label="Set due date"]')).toHaveLength(1);
    });

    it('sorts active tasks by the chosen property with the shared engine', () => {
      const tasks = [
        task({ text: 'Banana', startOffset: 0 }),
        task({ text: 'Apple', startOffset: 1 }),
        task({
          text: 'Cherry (done)',
          completed: true,
          completedAt: '2026-08-01',
          startOffset: 2,
        }),
        task({
          text: 'Avocado (done)',
          completed: true,
          completedAt: '2026-08-02',
          startOffset: 3,
        }),
      ];
      const titles = (sort: {
        property: 'name' | 'dueDate' | 'source';
        direction: 'down' | 'up';
      }) => {
        const { container, unmount } = render(
          <TasksCollectionBody
            view="tasks-all"
            tasks={tasks}
            collectionView={resolveCollectionView(TASKS_COLLECTION, { sort, groupBy: 'none' })}
            displayConfig={{ showCompleted: true, autoSortCompleted: true }}
            {...noop}
          />
        );
        const result = [
          ...container.querySelectorAll('.collection-entry .task-title'),
        ].map((el) => el.textContent);
        unmount();
        return result;
      };

      expect(titles({ property: 'name', direction: 'down' })).toEqual(['Apple', 'Banana']);
      expect(titles({ property: 'name', direction: 'up' })).toEqual(['Banana', 'Apple']);
    });

    describe('completed-task membership in All Tasks', () => {
      const tasks = [
        task({ text: 'Banana', startOffset: 0 }),
        task({
          text: 'Apple (done)',
          completed: true,
          completedAt: '2026-08-02',
          startOffset: 1,
        }),
        task({ text: 'Cherry', startOffset: 2 }),
      ];
      const titles = (displayConfig: {
        showCompleted: boolean;
        autoSortCompleted: boolean;
      }) => {
        const { container, unmount } = render(
          <TasksCollectionBody
            view="tasks-all"
            tasks={tasks}
            displayConfig={displayConfig}
            {...noop}
          />
        );
        const result = [
          ...container.querySelectorAll('.collection-entry .task-title'),
        ].map((el) => el.textContent);
        unmount();
        return result;
      };

      it('keeps completed tasks out of All Tasks regardless of legacy Inbox preferences', () => {
        expect(
          titles({ showCompleted: false, autoSortCompleted: false })
        ).toEqual(['Banana', 'Cherry']);
        expect(
          titles({ showCompleted: true, autoSortCompleted: false })
        ).toEqual(['Banana', 'Cherry']);
        expect(
          titles({ showCompleted: true, autoSortCompleted: true })
        ).toEqual(['Banana', 'Cherry']);
      });

      it('shows the empty state when all tasks are completed', () => {
        const { getByRole } = render(
          <TasksCollectionBody
            view="tasks-all"
            tasks={[
              task({
                text: 'Done',
                completed: true,
                completedAt: '2026-08-01',
              }),
            ]}
            displayConfig={{ showCompleted: false, autoSortCompleted: false }}
            {...noop}
          />
        );

        expect(getByRole('status')).toHaveTextContent(
          'No active tasks'
        );
      });
    });

    it('sorts by Due date: dated tasks in date order, undated ones last', () => {
      const tasks = [
        task({ text: 'No date', startOffset: 0 }),
        task({ text: 'Later', dueDate: '2026-09-01', startOffset: 1 }),
        task({ text: 'Sooner', dueDate: '2026-08-10', startOffset: 2 }),
      ];
      const { container } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={tasks}
          // 'up' on a date property is oldest first (its arrow semantics: 'down' is newest first).
          collectionView={resolveCollectionView(TASKS_COLLECTION, {
            sort: { property: 'dueDate', direction: 'up' },
            groupBy: 'none',
          })}
          {...noop}
        />
      );

      expect(
        [...container.querySelectorAll('.collection-entry .task-title')].map(
          (el) => el.textContent
        )
      ).toEqual(['Sooner', 'Later', 'No date']);
    });
  });

  it('does not draw the tab strip in the page body — it lives in the page header', () => {
    for (const view of ['tasks-all', 'tasks-unscheduled'] as const) {
      const { container, unmount } = render(
        <TasksCollectionBody
          view={view}
          tasks={[task({ text: 'Plan trip' })]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
        />
      );
      expect(container.querySelector('.tabs'), view).toBeNull();
      unmount();
    }
  });

  describe("the actions beside each task's title (Edit and the due-date picker)", () => {
    const edit = (container: HTMLElement) =>
      container.querySelector<HTMLButtonElement>(
        'button[aria-label="Edit task"]'
      );
    const calendar = (container: HTMLElement) =>
      container.querySelector<HTMLButtonElement>(
        'button[aria-label="Set due date"], button[aria-label="Change due date"]'
      );

    const renderBody = (
      layout: 'list' | 'table',
      {
        onEditTask,
        onChangeDueDate = vi.fn(),
        onOpenTask = vi.fn(),
        dueDate,
      }: {
        onEditTask?: (task: TaskOccurrence) => void;
        onChangeDueDate?: ReturnType<
          typeof vi.fn<(task: TaskOccurrence, date: string | null) => void>
        >;
        onOpenTask?: (task: TaskOccurrence) => void;
        dueDate?: string;
      } = {}
    ) => {
      const target = task({ text: 'Plan trip', dueDate });
      const utils = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[target]}
          collectionView={resolveCollectionView(TASKS_COLLECTION, { layout, groupBy: 'none' })}
          onToggleComplete={vi.fn()}
          onOpenTask={onOpenTask}
          onChangeDueDate={onChangeDueDate}
          onEditTask={onEditTask}
        />
      );

      return { ...utils, target, onOpenTask, onChangeDueDate };
    };

    it.each(['list', 'table'] as const)(
      "%s: both actions are the shared Button, wrapped in one collection-entry__actions div that is the body's SIBLING in the entry's main row",
      (layout) => {
        const { container } = renderBody(layout, { onEditTask: vi.fn() });
        const actions = container.querySelector('.collection-entry__actions')!;
        const title = container.querySelector('.collection-entry__title')!;
        const body = container.querySelector('.collection-entry__body')!;
        const main = container.querySelector('.collection-entry__main')!;

        expect(
          container.querySelectorAll('.collection-entry__actions')
        ).toHaveLength(1);
        // The title lives in the body; the actions are the body's sibling in the main row — in neither the body nor the title.
        expect(title.closest('.collection-entry__body')).toBe(body);
        expect(actions.parentElement).toBe(main);
        expect(body.nextElementSibling).toBe(actions);
        expect(body.contains(actions)).toBe(false);
        expect(title.contains(actions)).toBe(false);
        expect(title).toHaveTextContent('Plan trip');
        expect(
          title.querySelector('.task-row-title')!.firstElementChild
        ).toHaveClass('task-title');
        expect([...actions.children]).toEqual([
          edit(container),
          calendar(container),
        ]);
        for (const button of [edit(container)!, calendar(container)!]) {
          expect(button).toHaveClass('button', 'button--icon');
          expect(button.getAttribute('title')).toBe(
            button.getAttribute('aria-label')
          );
          expect(button.querySelector('svg')).not.toBeNull();
        }
      }
    );

    it('uses the title calendar only when the trailing date is absent', () => {
      expect(calendar(renderBody('list').container)).toHaveAttribute('aria-label', 'Set due date');
      cleanup();
      const { container } = renderBody('list', { dueDate: '2026-08-20', onEditTask: vi.fn() });
      expect(calendar(container)).toBeNull();
      expect(edit(container)).not.toBeNull();
      expect(container.querySelector('button.task-row__due')).toHaveTextContent('@20 August');
      expect(container.querySelector('.collection-entry__actions')!.children).toHaveLength(1);
    });

    it.each(['list', 'table'] as const)(
      "%s: clicking Edit reports that task and does not open the task's note",
      (layout) => {
        const onEditTask = vi.fn();
        const { container, target, onOpenTask } = renderBody(layout, {
          onEditTask,
        });

        fireEvent.click(edit(container)!);

        expect(onEditTask).toHaveBeenCalledTimes(1);
        expect(onEditTask).toHaveBeenCalledWith(target);
        expect(onOpenTask).not.toHaveBeenCalled();
      }
    );

    it('without onEditTask there is no Edit button (and never an overflow menu) — the due-date button remains', () => {
      const { container } = renderBody('list');

      expect(edit(container)).toBeNull();
      expect(calendar(container)).not.toBeNull();
      expect(container.querySelector('[aria-haspopup="menu"]')).toBeNull();
    });

    it.each(['list', 'table'] as const)(
      '%s: the due-date button opens the existing picker; choosing a day updates THAT task through onChangeDueDate, without opening the note',
      (layout) => {
        vi.stubGlobal(
          'ResizeObserver',
          class {
            observe() {}
            unobserve() {}
            disconnect() {}
          }
        );
        const { container, getByText, target, onChangeDueDate, onOpenTask } =
          renderBody(layout, { onEditTask: vi.fn() });

        fireEvent.click(calendar(container)!);
        expect(calendar(container)).toHaveAttribute('aria-expanded', 'true');
        fireEvent.click(getByText('15'));

        expect(onChangeDueDate).toHaveBeenCalledTimes(1);
        expect(onChangeDueDate.mock.calls[0]![0]).toBe(target);
        expect(onChangeDueDate.mock.calls[0]![1]).toMatch(/^\d{4}-\d{2}-15$/);
        expect(onOpenTask).not.toHaveBeenCalled();
        vi.unstubAllGlobals();
      }
    );

    it('for a dated task the picker can clear the date', () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe() {}
          unobserve() {}
          disconnect() {}
        }
      );
      const { container, getByText, target, onChangeDueDate } = renderBody(
        'list',
        { dueDate: '2026-08-20' }
      );

      fireEvent.click(container.querySelector('button.task-row__due')!);
      fireEvent.click(getByText('Clear'));

      expect(onChangeDueDate).toHaveBeenCalledWith(target, null);
      vi.unstubAllGlobals();
    });
  });

  describe('one Task Collection: every task view renders through the shared collection renderer', () => {
    const VIEWS = ['tasks-all', 'tasks-completed', 'tasks-unscheduled'] as const;
    const noop = {
      onToggleComplete: vi.fn(),
      onOpenTask: vi.fn(),
      onChangeDueDate: vi.fn(),
    };
    // 2026-08-04 is "today" (the file's fake clock); one task per dataset.
    const everyDataset = [
      task({ text: 'T-unscheduled', startOffset: 0 }),
      task({ text: 'T-today', dueDate: '2026-08-04', startOffset: 1 }),
      task({ text: 'T-overdue', dueDate: '2026-08-01', startOffset: 2 }),
      task({ text: 'T-upcoming', dueDate: '2026-08-09', startOffset: 3 }),
      task({
        text: 'T-done',
        completed: true,
        completedAt: '2026-08-02',
        startOffset: 4,
      }),
    ];
    const expected: Record<(typeof VIEWS)[number], string[]> = {
      'tasks-all': [
        'T-overdue',
        'T-today',
        'T-unscheduled',
        'T-upcoming',
      ],
      'tasks-completed': ['T-done'],
      'tasks-unscheduled': ['T-unscheduled'],
    };
    const titlesIn = (container: HTMLElement) =>
      [...container.querySelectorAll('.collection-entry .task-title')].map(
        (el) => el.textContent
      );

    it.each(VIEWS)(
      '%s: draws its dataset as generic CollectionDataList rows, without a local spacer',
      (view) => {
        const { container } = render(
          <TasksCollectionBody
            view={view}
            tasks={everyDataset}
            collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'none' })}
            {...noop}
          />
        );

        expect(container.querySelector('.collection-list')).not.toBeNull();
        expect(titlesIn(container)).toEqual(expected[view]);
        expect(
          container.querySelectorAll('.collection__bottom-spacer')
        ).toHaveLength(0);
      }
    );

    it.each(VIEWS)(
      '%s: keeps generic CollectionDataList rows for an obsolete Table preference',
      (view) => {
        const { container } = render(
          <TasksCollectionBody
            view={view}
            tasks={everyDataset}
            collectionView={resolveCollectionView(TASKS_COLLECTION, {
              layout: 'table',
              groupBy: 'none',
            })}
            {...noop}
          />
        );

        expect(container.querySelector('.collection-list')).not.toBeNull();
        expect(container.querySelector('.collection-table')).toBeNull();
        expect(
          container.querySelectorAll('.collection-list .task-title').length
        ).toBe(expected[view].length);
      }
    );

    it.each(VIEWS)(
      '%s: follows the SAME shared properties and sort',
      (view) => {
        const { container } = render(
          <TasksCollectionBody
            view={view}
            tasks={everyDataset}
            collectionView={resolveCollectionView(TASKS_COLLECTION, {
              layout: 'table',
              groupBy: 'none',
              propertyOverrides: { source: false },
              sort: { property: 'name', direction: 'up' },
            })}
            {...noop}
          />
        );

        expect(container.querySelector('.collection-list')).not.toBeNull();
        expect(container.querySelector('.collection-source')).toBeNull();
        const shown = [
          ...container.querySelectorAll('.collection-list .task-title'),
        ].map((el) => el.textContent);
        // Name Z→A for every view.
        expect(shown).toEqual([...expected[view]].sort().reverse());
      }
    );

    it.each(VIEWS)(
      '%s: uses the canonical collection row — none of the legacy sidebar-task row UI',
      (view) => {
        const { container, queryByRole } = render(
          <TasksCollectionBody
            view={view}
            tasks={everyDataset}
            getSource={() => ({ label: 'Src', icon: 'note', emoji: null })}
            collectionView={LIST_WITH_SOURCE}
            {...noop}
          />
        );

        expect(container.querySelector('.collection-entry')).not.toBeNull();
        expect(container.querySelector('.entry')).toBeNull();
        expect(container.querySelector('.task__due-date')).toBeNull();
        expect(container.querySelector('.pill')).toBeNull();
        expect(queryByRole('button', { name: /more actions/i })).toBeNull();
        // the canonical trailing UX: the source link and a due-date control are still there
        expect(
          container.querySelector('.collection-source')
        ).not.toBeNull();
      }
    );

    it("a view's empty dataset shows the collection empty state, not an empty list", () => {
      const { getByRole, container } = render(
        <TasksCollectionBody
          view="tasks-unscheduled"
          tasks={[task({ text: 'Later', dueDate: '2026-09-01' })]}
          {...noop}
        />
      );

      expect(getByRole('status')).toBeInTheDocument();
      expect(container.querySelector('.collection-list')).toBeNull();
    });
  });

  it('shows the collection empty state for tasks-all with no tasks', () => {
    const { getByRole } = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[]}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
      />
    );

    expect(getByRole('status')).toHaveTextContent(
      'Tasks you create or add to notes will appear here'
    );
  });

  it('renders only incomplete tasks with no due date for the tasks-unscheduled view, regardless of displayConfig', () => {
    const unscheduled = task({ text: 'No due date' });
    const scheduled = task({ text: 'Has due date', dueDate: '2026-08-10' });
    const completedUnplanned = task({
      text: 'Completed, no due date',
      completed: true,
      completedAt: '2026-08-01',
    });

    const { getByText, queryByText } = render(
      <TasksCollectionBody
        view="tasks-unscheduled"
        tasks={[unscheduled, scheduled, completedUnplanned]}
        onToggleComplete={vi.fn()}
        onOpenTask={vi.fn()}
        onChangeDueDate={vi.fn()}
        // Even with Show completed enabled, the Unplanned view keeps its
        // pre-existing, unaffected behavior — it isn't one of the two
        // sections (Today/Everything else) the setting targets.
        displayConfig={{ showCompleted: true, autoSortCompleted: false }}
      />
    );

    expect(getByText('No due date')).not.toBeNull();
    expect(queryByText('Has due date')).toBeNull();
    expect(queryByText('Completed, no due date')).toBeNull();
  });

  it('shows a dedicated empty state when there are no completed tasks', () => {
    render(<TasksCollectionBody
      view="tasks-completed"
      tasks={[task({ text: 'Still active' })]}
      onToggleComplete={vi.fn()}
      onOpenTask={vi.fn()}
      onChangeDueDate={vi.fn()}
    />);

    expect(screen.getByRole('status')).toHaveTextContent('No completed tasks');
  });

  describe('displayConfig', () => {
    it('keeps completed tasks out of tasks-all', () => {
      const completedToday = task({
        text: 'Submit expenses',
        completed: true,
        dueDate: '2026-08-04',
      });

      const { queryByText } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[completedToday]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
          displayConfig={{ showCompleted: false, autoSortCompleted: false }}
        />
      );

      expect(queryByText('Submit expenses')).toBeNull();
    });

    it('shows completed tasks in the dedicated tasks-completed view', () => {
      const completedToday = task({
        text: 'Submit expenses',
        completed: true,
        dueDate: '2026-08-04',
      });

      const { getByText } = render(
        <TasksCollectionBody
          view="tasks-completed"
          tasks={[completedToday]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
        />
      );

      expect(getByText('Submit expenses')).toBeInTheDocument();
    });

    it('keeps completed tasks out of tasks-all even when auto-sort is enabled', () => {
      const completed = task({
        text: 'Completed task',
        completed: true,
        dueDate: '2026-08-04',
      });
      const active = task({ text: 'Active task', dueDate: '2026-08-04' });

      const { container } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[completed, active]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
          displayConfig={{ showCompleted: true, autoSortCompleted: true }}
        />
      );

      const titles = Array.from(container.querySelectorAll('.task-title')).map(
        (el) => el.textContent
      );
      expect(titles).toEqual(['Active task']);
    });
  });

  describe('compact Markdown title rendering, with resolvers threaded to every view', () => {
    it('renders WikiLink/Tag titles as compact Markdown in the tasks-all view, resolving through injected resolvers', () => {
      const dueToday = task({
        text: '[[Project Alpha]] #urgent',
        dueDate: '2026-08-04',
      });
      const resolveWikiLink = vi.fn().mockReturnValue({
        status: 'resolved' as const,
        displayLabel: 'Resolved Link',
        activate: () => {},
      });
      const resolveTag = vi.fn().mockReturnValue({
        status: 'resolved' as const,
        displayLabel: 'Resolved Tag',
        activate: () => {},
      });

      const { container } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[dueToday]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
          resolveWikiLink={resolveWikiLink}
          resolveTag={resolveTag}
        />
      );

      expect(resolveWikiLink).toHaveBeenCalledWith('Project Alpha', null);
      expect(resolveTag).toHaveBeenCalledWith('urgent');
      const title = container.querySelector('.task-title')!;
      expect(title).toHaveTextContent('Resolved Link #Resolved Tag');
      expect(title.childElementCount).toBe(0);
    });

    it('renders bold/italic Markdown in the tasks-unscheduled and tasks-all views', () => {
      const completed = task({
        text: '**Ship** it',
        completed: true,
        completedAt: '2026-08-01',
      });

      const completedResult = render(
        <TasksCollectionBody
          view="tasks-completed"
          tasks={[completed]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
        />
      );
      expect(
        completedResult.container.querySelector('.task-title')
      ).toHaveTextContent('Ship');
      completedResult.unmount();

      const unscheduled = task({ text: '*urgent* work' });
      const unscheduledResult = render(
        <TasksCollectionBody
          view="tasks-unscheduled"
          tasks={[unscheduled]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
        />
      );
      expect(unscheduledResult.container.querySelector('.task-title')).toHaveTextContent('urgent work');
      expect(unscheduledResult.container.querySelector('.task-title em')).toBeNull();
      unscheduledResult.unmount();

      const all = task({ text: '~~old~~ new' });
      const allResult = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[all]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
        />
      );
      expect(allResult.container.querySelector('.task-title')).toHaveTextContent('old new');
      expect(allResult.container.querySelector('.task-title s')).toBeNull();
    });

    it('falls back to unresolved raw-text rendering when no resolvers are passed', () => {
      const dueToday = task({
        text: '[[Project Alpha]]',
        dueDate: '2026-08-04',
      });

      const { container } = render(
        <TasksCollectionBody
          view="tasks-all"
          tasks={[dueToday]}
          onToggleComplete={vi.fn()}
          onOpenTask={vi.fn()}
          onChangeDueDate={vi.fn()}
        />
      );

      const title = container.querySelector('.task-title')!;
      expect(title).toHaveTextContent('Project Alpha');
      expect(title.childElementCount).toBe(0);
    });
  });
});

describe('TasksCollectionBody — right-click menu', () => {
  const task = (text: string, extra: Partial<TaskOccurrence> = {}): TaskOccurrence =>
    ({ text, completed: false, sourcePageId: `page-${text}`, startOffset: 0, endOffset: 5, ...extra }) as TaskOccurrence;

  const setup = () => {
    const fns = {
      onEditTask: vi.fn(),
      onOpenTask: vi.fn(),
      onDuplicateTask: vi.fn(),
      onDeleteTask: vi.fn(),
    };
    const result = render(
      <TasksCollectionBody
        view="tasks-all"
        tasks={[task('Alpha'), task('Beta')]}
        onToggleComplete={vi.fn()}
        onChangeDueDate={vi.fn()}
        displayConfig={{ ...DEFAULT_TASK_DISPLAY_CONFIG, showCompleted: true }}
        {...fns}
      />
    );
    return { ...result, ...fns };
  };
  const rowOf = (text: string) => screen.getByText(text).closest('.collection-entry')!;
  const rightClick = (el: Element) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 });
    act(() => {
      el.dispatchEvent(event);
    });
    return event;
  };

  it('opens the shared task menu on the clicked row and suppresses the native one', () => {
    setup();
    const event = rightClick(rowOf('Alpha'));

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    const expected = buildTaskMenu(
      Object.fromEntries(['edit', 'open-in-note', 'change-due-date', 'duplicate', 'delete'].map((id) => [id, () => {}])),
      undefined,
      'context'
    );
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(expected.map((item) => item.label));
  });

  it('Edit, Duplicate and Delete run the existing operations on the right-clicked task', () => {
    const { onEditTask, onDuplicateTask, onDeleteTask } = setup();

    rightClick(rowOf('Beta'));
    fireEvent.click(screen.getByText('Edit'));
    expect(onEditTask).toHaveBeenCalledWith(expect.objectContaining({ text: 'Beta' }));

    rightClick(rowOf('Beta'));
    fireEvent.click(screen.getByText('Duplicate'));
    expect(onDuplicateTask).toHaveBeenCalledWith(expect.objectContaining({ text: 'Beta' }));

    rightClick(rowOf('Alpha'));
    fireEvent.click(screen.getByText('Delete'));
    expect(onDeleteTask).toHaveBeenCalledOnce();
    expect(onDeleteTask).toHaveBeenCalledWith(expect.objectContaining({ text: 'Alpha' }));
  });

  it('forces the row\'s hover look while the menu is open and clears it after', () => {
    const { container } = setup();
    rightClick(rowOf('Alpha'));
    expect(Array.from(container.querySelectorAll("[data-context-menu-open='true']"))).toEqual([rowOf('Alpha')]);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector("[data-context-menu-open='true']")).toBeNull();
  });

  it('keeps the hover Edit button working', () => {
    const { onEditTask } = setup();
    fireEvent.click(within(rowOf('Alpha') as HTMLElement).getByLabelText('Edit task'));
    expect(onEditTask).toHaveBeenCalledWith(expect.objectContaining({ text: 'Alpha' }));
  });
});


it('distinguishes an empty Inbox from completed tasks hidden by settings', () => {
  render(<TasksCollectionBody
    view="tasks-inbox" inboxPageId="inbox" tasks={[task({ sourcePageId: 'inbox', text: 'Hidden completed task', completed: true })]}
    displayConfig={{ ...DEFAULT_TASK_DISPLAY_CONFIG, showCompleted: false }}
    onToggleComplete={vi.fn()} onOpenTask={vi.fn()} onChangeDueDate={vi.fn()}
  />);
  expect(screen.getByText('No tasks to show with the current settings')).toBeInTheDocument();
  expect(screen.queryByText('Hidden completed task')).toBeNull();
});


describe('task collection Markdown links', () => {
  it.each(['list', 'table'] as const)('shows URL and labeled-link text as one title, and activates the row in %s layout', (layout) => {
    const onOpenTask = vi.fn();
    render(<TasksCollectionBody
      view="tasks-all"
      tasks={[task({ text: 'Read [Clutter](https://clutter.app/docs) and https://example.com/help', startOffset: 0 })]}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { layout })}
      onOpenTask={onOpenTask}
      onToggleComplete={vi.fn()} onChangeDueDate={vi.fn()}
    />);
    const title = screen.getByText('Read Clutter and https://example.com/help');
    expect(title.childElementCount).toBe(0);
    expect(screen.queryByRole('link', { name: 'Clutter' })).toBeNull();
    expect(screen.queryByText('https://clutter.app/docs')).toBeNull();
    fireEvent.click(title);
    expect(onOpenTask).toHaveBeenCalledTimes(1);
  });
});

describe('Task collection real-focus navigation', () => {
  const first = task({ text: 'Alpha', startOffset: 0, dueDate: '2026-08-02' });
  const second = task({ text: 'Beta', startOffset: 20, dueDate: '2026-08-08' });
  const third = task({ text: 'Gamma', startOffset: 40 });
  const row = (text: string) => screen.getByText(text).closest<HTMLElement>('[data-roving-navigation-item]')!;
  const controls = (element: HTMLElement) => [...element.querySelectorAll<HTMLElement>(
    '[role="checkbox"], button[aria-label="Edit task"], button[aria-label="Change due date"], button[aria-label="Set due date"], button.task-row__due, [role="link"]'
  )];
  const indices = (element: HTMLElement) => controls(element).map(control => control.tabIndex);

  it('exposes every visible row and its actual controls, keeping navigation separate from completion and activation', () => {
    const onOpenTask = vi.fn();
    const onToggleComplete = vi.fn();
    const onEditTask = vi.fn();
    render(<TasksCollectionBody view="tasks-all" tasks={[first, second]} collectionView={LIST_WITH_SOURCE}
      onOpenTask={onOpenTask} onToggleComplete={onToggleComplete} onEditTask={onEditTask}
      onChangeDueDate={vi.fn()} getSource={() => ({ label: 'Project', icon: 'note', emoji: null })} />);
    const a = row('Alpha'), b = row('Beta');
    expect(a.tabIndex).toBe(0);
    expect(b.tabIndex).toBe(0);
    expect(indices(a)).toEqual([0, 0, 0, 0]);
    expect(indices(b)).toEqual([0, 0, 0, 0]);
    act(() => a.focus());
    fireEvent.keyDown(a, { key: 'ArrowDown' });
    expect(b).toHaveFocus();
    expect(indices(a)).toEqual([0, 0, 0, 0]);
    expect(indices(b)).toEqual([0, 0, 0, 0]);
    expect(onToggleComplete).not.toHaveBeenCalled();
    expect(onOpenTask).not.toHaveBeenCalled();
    expect(onEditTask).not.toHaveBeenCalled();
    const checkbox = within(b).getByRole('checkbox', { name: 'Complete task: Beta' });
    act(() => checkbox.focus());
    fireEvent.keyDown(checkbox, { key: 'ArrowUp' });
    expect(checkbox).toHaveFocus();
    fireEvent.click(checkbox);
    expect(onToggleComplete).toHaveBeenCalledExactlyOnceWith(second);
    expect(onOpenTask).not.toHaveBeenCalled();
    act(() => b.focus());
    fireEvent.keyDown(b, { key: 'Enter' });
    expect(onOpenTask).toHaveBeenCalledExactlyOnceWith(second);
  });

  it('moves across visible date sections and skips collapsed tasks without changing section activation', () => {
    const onOpenTask = vi.fn();
    const { container } = render(<TasksCollectionBody view="tasks-all" tasks={[first, second, third]}
      collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'dueDate' })}
      onOpenTask={onOpenTask} onToggleComplete={vi.fn()} onChangeDueDate={vi.fn()} />);
    act(() => row('Alpha').focus());
    fireEvent.keyDown(row('Alpha'), { key: 'ArrowDown' });
    expect(row('Beta')).toHaveFocus();
    const header = row('Beta').closest('.section')!.querySelector<HTMLElement>('.section-header')!;
    act(() => header.focus());
    fireEvent.keyDown(header, { key: 'Enter' });
    expect(header).toHaveFocus();
    expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Beta')).toBeNull();
    act(() => row('Alpha').focus());
    fireEvent.keyDown(row('Alpha'), { key: 'ArrowDown' });
    expect(row('Gamma')).toHaveFocus();
    expect(container.querySelectorAll('[data-roving-navigation-item][tabindex="0"]')).toHaveLength(2);
    expect(onOpenTask).not.toHaveBeenCalled();
    act(() => header.focus());
    fireEvent.keyDown(header, { key: 'Enter' });
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(row('Beta').tabIndex).toBe(0);
    expect(row('Gamma').tabIndex).toBe(0);
  });

  it('recovers the surviving row when keyboard completion removes the current task from the active dataset', async () => {
    function Host() {
      const [tasks, setTasks] = useState([first, second]);
      return <TasksCollectionBody view="tasks-all" tasks={tasks} collectionView={LIST_WITH_SOURCE}
        onOpenTask={vi.fn()} onChangeDueDate={vi.fn()}
        onToggleComplete={changed => setTasks(current => current.map(item => item === changed ? { ...item, completed: true } : item))} />;
    }
    render(<Host />);
    const a = row('Alpha');
    act(() => a.focus());
    const checkbox = within(a).getByRole('checkbox');
    act(() => checkbox.focus());
    fireEvent.click(checkbox, { detail: 0 });
    expect(screen.queryByText('Alpha')).toBeNull();
    await waitFor(() => expect(row('Beta')).toHaveFocus());
    expect(row('Beta').tabIndex).toBe(0);
  });

  it('restores the real task row when regrouping replaces its DOM node', async () => {
    const props = { view: 'tasks-all' as const, tasks: [first, second], onOpenTask: vi.fn(),
      onToggleComplete: vi.fn(), onChangeDueDate: vi.fn() };
    const { rerender } = render(<TasksCollectionBody {...props} collectionView={LIST_WITH_SOURCE} />);
    const beta = row('Beta');
    act(() => beta.focus());
    rerender(<TasksCollectionBody {...props} collectionView={resolveCollectionView(TASKS_COLLECTION, { groupBy: 'dueDate' })} />);
    await waitFor(() => expect(row('Beta')).toHaveFocus());
    expect(row('Beta')).not.toBe(beta);
    expect(row('Beta').tabIndex).toBe(0);
  });

  it.each(['direct', 'menu'] as const)('returns from the shared Edit task modal to the %s keyboard origin', async origin => {
    const sourced: SourcedTask = { ...first, snapshot: {
      pageId: first.sourcePageId, source: { markdown: '- [ ] Alpha' }, markdown: '- [ ] Alpha',
    } };
    const update = vi.fn().mockResolvedValue(undefined);
    function Host() {
      const editing = useTaskEditSurface();
      return <>
        <TasksCollectionBody view="tasks-all" tasks={[sourced]} collectionView={LIST_WITH_SOURCE}
          onOpenTask={vi.fn()} onToggleComplete={vi.fn()} onChangeDueDate={vi.fn()} onEditTask={editing.open} />
        {editing.editing && <EditTaskDialog task={editing.editing.task} returnFocusRef={editing.editing.returnFocusRef}
          taskOperations={{ update }} onClose={editing.close} />}
      </>;
    }
    render(<Host />);
    const a = row('Alpha');
    act(() => a.focus());
    let target: HTMLElement = a;
    if (origin === 'direct') {
      target = within(a).getByRole('button', { name: 'Edit task' });
      act(() => target.focus());
      fireEvent.keyDown(target, { key: 'Enter' });
      fireEvent.click(target, { detail: 0 });
    } else {
      fireEvent.keyDown(a, { key: 'ContextMenu' });
      expect(screen.getByRole('menu')).toHaveFocus();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }), { detail: 0 });
    }
    expect(screen.getByRole('dialog', { name: 'Edit task' })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(target).toHaveFocus());
    expect(update).not.toHaveBeenCalled();
  });
});
