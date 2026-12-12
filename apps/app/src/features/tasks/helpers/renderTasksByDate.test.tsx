// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, render, fireEvent, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderTasksByDate } from './renderTasksByDate';
import { Workspace } from '@core/workspace/Workspace';
import type { NavigationRouter } from '@core/application/navigation/NavigationRouter';
import type { TaskOccurrence } from '@core/vault/models/occurrences';
import { pinDateFormat } from '@shared/testing/pinDateFormat';

pinDateFormat('full');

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

function task(overrides: Partial<TaskOccurrence>): TaskOccurrence {
  return {
    sourcePageId: 'page-1',
    text: 'task',
    completed: false,
    ...overrides,
  };
}

function fakeNavigation(): NavigationRouter {
  return {
    openAllTasks: vi.fn(),
    openTasksUnplanned: vi.fn(),
  } as unknown as NavigationRouter;
}

describe('renderTasksByDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 4)); // 2026-08-04
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps a malformed past-looking date in Unplanned without an overdue badge or fabricated date', () => {
    const invalid = task({ text: 'Correct this date', dueDate: '2026-02-30' });
    const { getByText, queryByText } = render(<>{renderTasksByDate({
      tasks: [invalid], workspace: new Workspace(),
      onToggleComplete: vi.fn(), onOpenTask: vi.fn(), onChangeDueDate: vi.fn(),
      onDuplicateTask: vi.fn(), onDeleteTask: vi.fn(),
    })}</>);
    expect(getByText('Unplanned')).toBeInTheDocument();
    expect(queryByText('Overdue')).not.toBeInTheDocument();
    const row = getByText('Correct this date').closest('.entry')!;
    expect(within(row as HTMLElement).getByText('2026-02-30')).toHaveClass('task__due-date');
    expect(row.querySelector('.task__due-date')).not.toHaveClass('is-overdue');
  });

  it('calls onToggleComplete with the clicked task when its checkbox is clicked', () => {
    const dueToday = task({ text: 'Review designs', dueDate: '2026-08-04' });
    const onToggleComplete = vi.fn();
    const onOpenTask = vi.fn();

    const { getByText } = render(
      <>
        {renderTasksByDate({
          tasks: [dueToday],
          workspace: new Workspace(),
          onToggleComplete,
          onOpenTask,
          onChangeDueDate: vi.fn(),
          onDuplicateTask: vi.fn(),
          onDeleteTask: vi.fn(),
          navigation: fakeNavigation(),
        })}
      </>
    );

    const row = getByText('Review designs').closest('.entry') as HTMLElement;
    fireEvent.click(within(row).getByRole('checkbox'));

    expect(onToggleComplete).toHaveBeenCalledWith(dueToday);
    expect(onOpenTask).not.toHaveBeenCalled();
  });

  it('calls onOpenTask, not onToggleComplete, when the task row itself is clicked', () => {
    const dueToday = task({ text: 'Review designs', dueDate: '2026-08-04' });
    const onToggleComplete = vi.fn();
    const onOpenTask = vi.fn();

    const { getByText } = render(
      <>
        {renderTasksByDate({
          tasks: [dueToday],
          workspace: new Workspace(),
          onToggleComplete,
          onOpenTask,
          onChangeDueDate: vi.fn(),
          onDuplicateTask: vi.fn(),
          onDeleteTask: vi.fn(),
          navigation: fakeNavigation(),
        })}
      </>
    );

    fireEvent.click(getByText('Review designs'));

    expect(onOpenTask).toHaveBeenCalledWith(dueToday);
    expect(onToggleComplete).not.toHaveBeenCalled();
  });

  it('does not render a trailing due-date label on a Today-section row', () => {
    const dueToday = task({ text: 'Review designs', dueDate: '2026-08-04' });

    const { getByText } = render(
      <>
        {renderTasksByDate({
          tasks: [dueToday],
          workspace: new Workspace(),
          onToggleComplete: vi.fn(),
          onOpenTask: vi.fn(),
          onChangeDueDate: vi.fn(),
          onDuplicateTask: vi.fn(),
          onDeleteTask: vi.fn(),
          navigation: fakeNavigation(),
        })}
      </>
    );

    const row = getByText('Review designs').closest('.entry') as HTMLElement;
    expect(within(row).queryByText(/Today|Tomorrow|Yesterday|\d/)).toBeNull();
  });

  it('renders a due-date label in the Upcoming section', () => {
    const dueSoon = task({ text: 'Book flights', dueDate: '2026-08-05' });

    const { getByText } = render(
      <>
        {renderTasksByDate({
          tasks: [dueSoon],
          workspace: new Workspace(),
          onToggleComplete: vi.fn(),
          onOpenTask: vi.fn(),
          onChangeDueDate: vi.fn(),
          onDuplicateTask: vi.fn(),
          onDeleteTask: vi.fn(),
          navigation: fakeNavigation(),
        })}
      </>
    );

    expect(getByText('Tomorrow')).not.toBeNull();
  });

  /**
   * Component-level coverage for every relative-label case, through the
   * real render path (renderTasksByDate -> renderTaskRow ->
   * formatTaskDueDate -> formatDateDisplay) rather than only the isolated
   * formatTaskDueDate unit tests — closing the gap this file only
   * previously covered for "Tomorrow" and the different-year case.
   * System time is faked to Tuesday, 2026-08-04.
   */
  describe('relative due-date labels, through the full render path', () => {
    function renderDueDateLabelFor(dueDate: string): string {
      const { getByText } = render(
        <>
          {renderTasksByDate({
            tasks: [task({ text: 'Some task', dueDate })],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      const row = getByText('Some task').closest('.entry') as HTMLElement;
      // The due-date label is the only text besides the task's own title
      // inside the row's trailing metadata slot.
      return within(row).getByText(/./, { selector: '.task__due-date' }).textContent ?? '';
    }

    it('yesterday', () => {
      expect(renderDueDateLabelFor('2026-08-03')).toBe('Yesterday');
    });

    it('a weekday within the current week (Friday)', () => {
      expect(renderDueDateLabelFor('2026-08-07')).toBe('7 Aug');
    });

    it('same year, outside the current week', () => {
      expect(renderDueDateLabelFor('2026-08-21')).toBe('21 Aug');
    });

    it('a different year', () => {
      expect(renderDueDateLabelFor('2027-08-21')).toBe('21 Aug 27');
    });
  });

  describe('inline bare-date deduplication in the title, through the full render path', () => {
    it('removes the bare date matching dueDate from the title, leaving the trailing label as the only date shown', () => {
      const task1 = task({
        text: 'Clean the Archive @2026-08-21',
        dueDate: '2026-08-21',
      });

      const { getByText, queryByText } = render(
        <>
          {renderTasksByDate({
            tasks: [task1],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      expect(getByText('Clean the Archive')).not.toBeNull();
      expect(queryByText(/@2026-08-21/)).toBeNull();

      const row = getByText('Clean the Archive').closest('.entry') as HTMLElement;
      expect(within(row).getByText('21 Aug')).not.toBeNull();
    });

    it('only removes the bare date matching dueDate when the title has multiple dates, formatting the other one semantically', () => {
      const task1 = task({
        text: 'Moved from @2026-08-01 to @2026-08-21',
        dueDate: '2026-08-21',
      });

      const { container } = render(
        <>
          {renderTasksByDate({
            tasks: [task1],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      // System time is faked to 2026-08-04 — @2026-08-01 is outside the
      // current week, so it renders as the shared 'long' date, day + full
      // month, no year in the current year (dateDisplay.ts' year rule) — same formatter the
      // editor's at-rest DateWidget uses — now via renderCompactMarkdown's
      // own <span class="compact-markdown-date">, not a plain string
      // formatTaskTitle produces itself, so this reads the title's
      // combined text content rather than querying one exact text node.
      const title = container.querySelector('.task-title')!;
      expect(title).toHaveTextContent('Moved from @1 August to');
      expect(title.childElementCount).toBe(0);
    });

    it('formats two tasks with different bare dates independently in the same render, without cross-contamination', () => {
      // System time is faked to 2026-08-04 (Tuesday).
      const taskA = task({
        text: 'Review @2026-08-20 and compare with @2026-08-22',
        dueDate: '2026-08-20',
      });
      const taskB = task({
        text: 'Prepare slides @2026-08-05 before @2026-08-07',
        dueDate: '2026-08-05',
      });

      const { container } = render(
        <>
          {renderTasksByDate({
            tasks: [taskA, taskB],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      const titles = Array.from(container.querySelectorAll('.task-title'));
      const titleA = titles.find((el) => el.textContent?.startsWith('Review'))!;
      const titleB = titles.find((el) => el.textContent?.startsWith('Prepare'))!;

      // Task A: its own due date (@2026-08-20) is hidden from the title;
      // its other bare date (@2026-08-22, outside the current week) is
      // reformatted via the shared 'long' style — the full month,
      // per dateDisplay.ts (rendered as its own <span>,
      // hence the combined-text-content assertion); the trailing badge
      // ('short' style) still shows its due date.
      expect(titleA).toHaveTextContent('Review and compare with @22 August');
      const rowA = titleA.closest('.entry') as HTMLElement;
      expect(within(rowA).getByText('20 Aug')).not.toBeNull();

      // Task B: its own due date (@2026-08-05) is hidden from the title;
      // its other bare date (@2026-08-07, a weekday within the current
      // week) is reformatted as its 'long' date (no weekday names any more); the trailing badge
      // still shows its own (different) due date — neither task's title
      // or badge leaks into the other's.
      expect(titleB).toHaveTextContent('Prepare slides before @7 August');
      const rowB = titleB.closest('.entry') as HTMLElement;
      expect(within(rowB).getByText('Tomorrow')).not.toBeNull();
    });

    it('leaves the title unchanged when there is no inline bare date to remove', () => {
      const task1 = task({
        text: 'Clean the Archive',
        dueDate: '2026-08-21',
      });

      const { getByText } = render(
        <>
          {renderTasksByDate({
            tasks: [task1],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      expect(getByText('Clean the Archive')).not.toBeNull();
    });
  });

  describe('section headers only expand/collapse — they never navigate', () => {
    function renderAll(workspace: Workspace, navigation: NavigationRouter) {
      const overdue = task({ text: 'Fix navigation', dueDate: '2026-08-01' });
      const upcoming = task({ text: 'Book flights', dueDate: '2026-08-05' });
      const ui = () => (
        <>
          {renderTasksByDate({
            tasks: [overdue, upcoming],
            workspace,
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation,
          })}
        </>
      );
      return { ...render(ui()), ui };
    }

    it.each([
      ['Overdue', 'tasks-overdue', 'Fix navigation'],
      ['Upcoming', 'tasks-upcoming', 'Book flights'],
    ])('%s: clicking the header collapses then expands it, with no navigation', (title, id, child) => {
      const workspace = new Workspace();
      const navigation = fakeNavigation();
      const { getByText, queryByText, rerender, ui } = renderAll(workspace, navigation);

      expect(queryByText(child)).not.toBeNull();
      const header = getByText(title).closest<HTMLElement>('.section-header')!;
      const caret = header.querySelector('.section-header__caret');
      expect(header.tabIndex).toBe(0);
      expect(caret?.tagName).toBe('SPAN');
      expect(caret?.getAttribute('aria-hidden')).toBe('true');
      expect(header.querySelector('button.caret-slot')).toBeNull();

      fireEvent.click(getByText(title));
      rerender(ui());
      expect(workspace.isSectionExpanded(id)).toBe(false);
      expect(queryByText(child)).toBeNull();

      fireEvent.click(getByText(title));
      rerender(ui());
      expect(workspace.isSectionExpanded(id)).toBe(true);
      expect(queryByText(child)).not.toBeNull();

      expect(navigation.openAllTasks).not.toHaveBeenCalled();
      expect(navigation.openTasksUnplanned).not.toHaveBeenCalled();
    });

    it('Today is not collapsible: no caret, no aria-expanded, clicking or pressing Enter leaves it open and never navigates', () => {
      const workspace = new Workspace();
      const navigation = fakeNavigation();
      const { getByText, queryByText, rerender, ui } = renderAll(workspace, navigation);
      const header = () => getByText('Today').closest('.section-header') as HTMLElement;

      expect(header().getAttribute('aria-expanded')).toBeNull();
      expect(header().querySelector('.section-header__caret')).toBeNull();

      fireEvent.click(getByText('Today'));
      fireEvent.keyDown(header(), { key: 'Enter' });
      rerender(ui());

      expect(queryByText('You’re all clear for today')).not.toBeNull();
      expect(workspace.isSectionExpanded('tasks-today')).toBe(true);
      expect(navigation.openAllTasks).not.toHaveBeenCalled();
    });

    it('marks the Today and Overdue headers (Overdue is styled; the Today pill style is switched off), and no other header', () => {
      const { getByText } = renderAll(new Workspace(), fakeNavigation());

      expect(getByText('Today').closest('.section-header')).toHaveAttribute('data-section', 'today');
      expect(getByText('Overdue').closest('.section-header')).toHaveAttribute('data-section', 'overdue');
      expect(getByText('Upcoming').closest('.section-header')).not.toHaveAttribute('data-section');
    });
  });

  describe('the Tasks-view settings action', () => {
    it('is not on any group header — Today, Overdue, and Upcoming carry no settings trigger (it lives on the All tasks row)', () => {
      const dueSoon = task({ text: 'Book flights', dueDate: '2026-08-05' });
      const overdue = task({ text: 'Fix navigation', dueDate: '2026-08-01' });

      const { getByText, queryByLabelText } = render(
        <>
          {renderTasksByDate({
            tasks: [dueSoon, overdue],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      expect(getByText('Today')).toBeInTheDocument();
      expect(getByText('Overdue')).toBeInTheDocument();
      expect(getByText('Upcoming')).toBeInTheDocument();
      expect(queryByLabelText('Task display settings')).not.toBeInTheDocument();
    });
  });

  describe('the Overdue section', () => {
    it('renders an incomplete, past-due task under Overdue, not Upcoming', () => {
      const overdue = task({ text: 'Fix navigation', dueDate: '2026-08-01' });

      const { getByText } = render(
        <>
          {renderTasksByDate({
            tasks: [overdue],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      expect(getByText('Fix navigation')).toBeInTheDocument();
      expect(getByText('Overdue')).toBeInTheDocument();
    });

    it('does not render the Overdue section at all when there are no overdue tasks', () => {
      const dueSoon = task({ text: 'Book flights', dueDate: '2026-08-05' });

      const { queryByText } = render(
        <>
          {renderTasksByDate({
            tasks: [dueSoon],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      expect(queryByText('Overdue')).not.toBeInTheDocument();
    });

    it('does not navigate when the Overdue section header is clicked', () => {
      const navigation = fakeNavigation();
      const overdue = task({ text: 'Fix navigation', dueDate: '2026-08-01' });

      const { getByText } = render(
        <>
          {renderTasksByDate({
            tasks: [overdue],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation,
          })}
        </>
      );

      fireEvent.click(getByText('Overdue'));

      expect(navigation.openAllTasks).not.toHaveBeenCalled();
    });

    it('places Overdue between Today and Upcoming', () => {
      const dueToday = task({ text: 'Submit proposal', dueDate: '2026-08-04' });
      const overdue = task({ text: 'Fix navigation', dueDate: '2026-08-01' });
      const dueSoon = task({ text: 'Book flights', dueDate: '2026-08-05' });

      render(
        <>
          {renderTasksByDate({
            tasks: [dueToday, overdue, dueSoon],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      const titles = Array.from(document.querySelectorAll('.section-header__title')).map(
        (el) => el.textContent
      );
      expect(titles).toEqual(['Today', 'Overdue', 'Upcoming']);
    });

    it('puts tasks with no due date in their own Unplanned section below Upcoming', () => {
      const dueSoon = task({ text: 'Book flights', dueDate: '2026-08-05' });
      const undated = task({ text: 'Someday idea' });

      render(
        <>
          {renderTasksByDate({
            tasks: [undated, dueSoon],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
          })}
        </>
      );

      const titles = Array.from(document.querySelectorAll('.section-header__title')).map(
        (el) => el.textContent
      );
      expect(titles).toEqual(['Today', 'Upcoming', 'Unplanned']);
    });
  });

  it('honours legacy Overdue/Upcoming visibility but never hides Unplanned', () => {
    const dueToday = task({ text: 'Submit proposal', dueDate: '2026-08-04' });
    const dueSoon = task({ text: 'Book flights', dueDate: '2026-08-05' });
    const overdue = task({ text: 'Past deadline', dueDate: '2026-08-03' });
    const undated = task({ text: 'Someday idea' });

    render(
      <>
        {renderTasksByDate({
          tasks: [dueToday, dueSoon, overdue, undated],
          workspace: new Workspace(),
          onToggleComplete: vi.fn(),
          onOpenTask: vi.fn(),
          onChangeDueDate: vi.fn(),
          onDuplicateTask: vi.fn(),
          onDeleteTask: vi.fn(),
          navigation: fakeNavigation(),
          displayConfig: {
            showCompleted: true,
            autoSortCompleted: false,
            hiddenGroups: ['overdue', 'unscheduled'],
          },
        })}
      </>
    );

    const titles = Array.from(document.querySelectorAll('.section-header__title')).map(
      (el) => el.textContent
    );
    expect(titles).toEqual(['Today', 'Upcoming', 'Unplanned']);
  });

  it('always shows Today, even if a stale hiddenGroups still lists it', () => {
    render(
      <>
        {renderTasksByDate({
          tasks: [task({ text: 'Submit proposal', dueDate: '2026-08-04' })],
          workspace: new Workspace(),
          onToggleComplete: vi.fn(),
          onOpenTask: vi.fn(),
          onChangeDueDate: vi.fn(),
          onDuplicateTask: vi.fn(),
          onDeleteTask: vi.fn(),
          navigation: fakeNavigation(),
          displayConfig: { showCompleted: true, autoSortCompleted: false, hiddenGroups: ['today'] },
        })}
      </>
    );

    const titles = Array.from(document.querySelectorAll('.section-header__title')).map((el) => el.textContent);
    expect(titles).toContain('Today');
  });

  describe('the 10-task group cap', () => {
    const manyUndated = () =>
      Array.from({ length: 12 }, (_, i) => task({ text: `Idea ${String(i).padStart(2, '0')}` }));

    function renderGroups(expandedGroups: readonly ('unscheduled' | 'today')[], onToggleGroup = vi.fn()) {
      const utils = render(
        <>
          {renderTasksByDate({
            tasks: manyUndated(),
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
            expandedGroups,
            onToggleGroup,
          })}
        </>
      );
      return { ...utils, onToggleGroup };
    }

    it('shows the first 10 and a "2 more" row for a group of 12', () => {
      const { getByText, queryByText } = renderGroups([]);

      expect(queryByText('Idea 09')).toBeInTheDocument();
      expect(queryByText('Idea 10')).not.toBeInTheDocument();
      expect(getByText('2 more')).toBeInTheDocument();
    });

    it('clicking "2 more" asks the owner to toggle that group', () => {
      const { getByText, onToggleGroup } = renderGroups([]);

      fireEvent.click(getByText('2 more'));

      expect(onToggleGroup).toHaveBeenCalledWith('unscheduled');
    });

    it('an expanded group shows every task and no "more" row', () => {
      const { getByText, queryByText } = renderGroups(['unscheduled']);

      expect(getByText('Idea 11')).toBeInTheDocument();
      expect(queryByText('2 more')).not.toBeInTheDocument();
      expect(getByText('Show less')).toBeInTheDocument();
    });
  });

  describe('completed tasks', () => {
    it('always excludes completed tasks from every sidebar group, regardless of legacy display preferences', () => {
      const completedToday = task({ text: 'Submit expenses', completed: true, dueDate: '2026-08-04' });
      const completedOverdue = task({ text: 'Old report', completed: true, dueDate: '2026-07-01' });
      const completedUnplanned = task({ text: 'Completed unplanned', completed: true });
      const activeToday = task({ text: 'Active today', dueDate: '2026-08-04' });

      const { container, queryByText } = render(
        <>
          {renderTasksByDate({
            tasks: [completedToday, completedOverdue, completedUnplanned, activeToday],
            workspace: new Workspace(),
            onToggleComplete: vi.fn(),
            onOpenTask: vi.fn(),
            onChangeDueDate: vi.fn(),
            onDuplicateTask: vi.fn(),
            onDeleteTask: vi.fn(),
            navigation: fakeNavigation(),
            displayConfig: { showCompleted: true, autoSortCompleted: true },
          })}
        </>
      );

      expect(queryByText('Submit expenses')).not.toBeInTheDocument();
      expect(queryByText('Old report')).not.toBeInTheDocument();
      expect(queryByText('Completed unplanned')).not.toBeInTheDocument();
      expect(container.querySelectorAll('.task-title')).toHaveLength(1);
      expect(container.querySelector('.task-title')).toHaveTextContent('Active today');
    });
  });
});

describe('renderTasksByDate: Today empty state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 4)); // 2026-08-04
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function renderToday(tasks: TaskOccurrence[], displayConfig?: { showCompleted: boolean; autoSortCompleted: boolean }) {
    return render(
      <>
        {renderTasksByDate({
          tasks,
          workspace: new Workspace(),
          onToggleComplete: vi.fn(),
          onOpenTask: vi.fn(),
          onChangeDueDate: vi.fn(),
          onDuplicateTask: vi.fn(),
          onDeleteTask: vi.fn(),
          navigation: fakeNavigation(),
          displayConfig,
        })}
      </>
    );
  }

  const MESSAGE = "You’re all clear for today";

  it('says one line when no task is due today, expanded rather than collapsed away', () => {
    const { getByText } = renderToday([task({ text: 'Later', dueDate: '2026-08-20' })]);

    expect(getByText(MESSAGE)).toBeVisible();
  });

  it('says the all-clear line when every task due today is completed', () => {
    const { getByText, queryByText } = renderToday(
      [task({ text: 'Done', dueDate: '2026-08-04', completed: true })],
      { showCompleted: false, autoSortCompleted: false }
    );

    expect(getByText(MESSAGE)).toBeVisible();
    expect(queryByText('Done')).toBeNull();
  });

  it('keeps completed tasks out of Today and shows the all-clear line', () => {
    const { getByText, queryByText } = renderToday(
      [task({ text: 'Done', dueDate: '2026-08-04', completed: true })],
      { showCompleted: true, autoSortCompleted: false }
    );

    expect(queryByText('Done')).toBeNull();
    expect(getByText(MESSAGE)).toBeVisible();
  });

  it('shows no line while a task is still due today', () => {
    const { queryByText } = renderToday([task({ text: 'Open', dueDate: '2026-08-04' })]);

    expect(queryByText(MESSAGE)).toBeNull();
  });
});
