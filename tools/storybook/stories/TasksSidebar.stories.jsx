import React, { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { TasksSidebarView } from '../../../packages/ui/src/features/sidebar/tasks/TasksSidebarView.jsx';
import { createSampleTaskSidebar } from '../../../packages/ui/src/features/sidebar/samples/sidebarSamples.mjs';

export default { title: 'Features/Tasks sidebar' };
const now = new Date('2026-03-14T12:00:00.000Z');
function Example({ status = 'ready', empty = false }) {
  const [data, setData] = useState(() => createSampleTaskSidebar('2026-03-14'));
  const [state, setState] = useState({ collapsed: {}, showAll: {} });
  const [opened, setOpened] = useState('');
  const [selectedViewId, setView] = useState('task-today');
  const read = key => ({ ...data[key], status, error: status === 'error' ? 'Could not load tasks.' : undefined,
    rows: empty || status !== 'ready' ? [] : data[key].rows });
  return <div className="sidebar" style={{ width: 280, height: 580 }}>
    <TasksSidebarView note={data.note} noteTasks={read('noteTasks')} focusTasks={read('focusTasks')}
      now={now} state={state} setState={setState} selectedViewId={selectedViewId} onOpenView={setView}
      onOpen={task => setOpened(task.pageId)} onRefresh={() => {}}
      onComplete={task => setData(value => ({ ...value,
        noteTasks: { ...value.noteTasks, rows: value.noteTasks.rows.filter(row => row.pageId !== task.pageId) },
        focusTasks: { ...value.focusTasks, rows: value.focusTasks.rows.filter(row => row.pageId !== task.pageId) } }))} />
    <span role="status">{opened ? `Opened task: ${opened}` : 'No task opened'}</span>
  </div>;
}
export const Ready = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText('New task')).toBeVisible();
    const today = canvas.getByRole('button', { name: 'Today' });
    expect(today).toHaveClass('entry-selected');
    canvas.getByRole('button', { name: 'Week' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(canvas.getByRole('button', { name: 'Week' })).toHaveClass('entry-selected');
    const focus = canvas.getByRole('button', { name: 'Focus' });
    focus.focus(); await userEvent.keyboard(' ');
    expect(focus).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard(' ');
    expect(focus).toHaveAttribute('aria-expanded', 'true');
    const title = canvas.getAllByRole('button', { name: 'Review navigation' })[0];
    title.focus(); await userEvent.keyboard('{Enter}');
    expect(canvas.getByText('Opened task: sample-review')).toBeVisible();
    const checkbox = canvas.getAllByRole('checkbox', { name: 'Complete task: Review navigation' })[0];
    checkbox.focus(); await userEvent.keyboard(' ');
    await waitFor(() => expect(canvas.queryAllByRole('checkbox', { name: 'Complete task: Review navigation' })).toHaveLength(0));
    expect(canvas.getByText('Opened task: sample-review')).toBeVisible();
    expect(document.activeElement).not.toBe(document.body);
  },
};
export const Empty = { render: () => <Example empty /> };
export const Loading = { render: () => <Example status="loading" /> };
export const Failure = { render: () => <Example status="error" /> };
