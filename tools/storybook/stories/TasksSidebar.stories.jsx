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
    <TasksSidebarView notes={read('notes')} focusTasks={read('focusTasks')}
      now={now} state={state} setState={setState} selectedViewId={selectedViewId} onOpenView={setView}
      onOpenNote={note => setOpened(`Opened note: ${note.pageId}`)}
      onOpen={task => setOpened(`Opened task: ${task.pageId}`)} onRefresh={() => {}}
      onComplete={task => setData(value => ({ ...value,
        notes: { ...value.notes, rows: value.notes.rows.map(note => note.pageId === task.task.noteId
          ? { ...note, completed: note.completed + 1 } : note).filter(note => note.completed < note.total) },
        focusTasks: { ...value.focusTasks, rows: value.focusTasks.rows.filter(row => row.pageId !== task.pageId) } }))} />
    <span role="status">{opened || 'No task opened'}</span>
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
    await userEvent.click(canvas.getByRole('button', { name: 'Product review' }));
    expect(canvas.getByText('Opened note: sample-note')).toBeVisible();
    expect(canvasElement.querySelector('[data-note-tasks], [data-note-id] .tree-entry-leading__caret')).toBeNull();
    const progress = canvas.getByRole('progressbar', { name: 'Tasks completed in Product review' });
    expect(progress.closest('.entry__meta')).not.toBeNull();
    expect(progress).toHaveTextContent('2/5');
    expect(canvas.getAllByRole('checkbox', { name: 'Complete task: Review navigation' })).toHaveLength(1);
    const title = canvas.getAllByRole('button', { name: 'Review navigation' })[0];
    expect(title).toHaveClass('entry', 'sidebar-task-entry');
    expect(title.querySelector('.entry__leading > .checkbox')).not.toBeNull();
    expect(title.querySelector('.entry__content')).toHaveTextContent('Review navigation');
    title.focus(); await userEvent.keyboard('{Enter}');
    expect(canvas.getByText('Opened task: sample-review')).toBeVisible();
    await userEvent.keyboard('{ArrowUp}');
    expect(canvas.getByRole('button', { name: 'Send proposal' })).toHaveFocus();
    await userEvent.tab();
    expect(canvas.getByRole('checkbox', { name: 'Complete task: Send proposal' })).toHaveFocus();
    const checkbox = canvas.getAllByRole('checkbox', { name: 'Complete task: Review navigation' })[0];
    checkbox.focus(); await userEvent.keyboard(' ');
    await waitFor(() => expect(canvas.queryAllByRole('checkbox', { name: 'Complete task: Review navigation' })).toHaveLength(0));
    expect(progress).toHaveTextContent('3/5');
    expect(canvas.getByText('Opened task: sample-review')).toBeVisible();
    expect(document.activeElement).not.toBe(document.body);
  },
};
export const Empty = { render: () => <Example empty /> };
export const Loading = { render: () => <Example status="loading" /> };
export const Failure = { render: () => <Example status="error" /> };
