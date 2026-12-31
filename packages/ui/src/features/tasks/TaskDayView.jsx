import React, { useCallback, useEffect, useState } from 'react';
import { EmptyEntry } from '../../components/entry/EmptyEntry.jsx';
import { Entry } from '../../components/entry/Entry.jsx';
import { InlineMessage } from '../../components/inline-message/InlineMessage.jsx';
import { SidebarTaskEntry } from '../sidebar/SidebarTaskEntry.jsx';
import { readSidebarTasks } from '../sidebar/tasks/useSidebarTasks.mjs';

/** Today is a flat date projection. Core owns membership, task state and template exclusion. */
export function TaskDayView({ model, day, now }) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [revision, setRevision] = useState(0);
  const [read, setRead] = useState({ day, status: 'loading', rows: [] });
  const [busy, setBusy] = useState(() => new Set());
  const [actionError, setActionError] = useState(null);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => model.client.subscribe(refresh), [model.client, refresh]);
  useEffect(() => {
    let current = true;
    setRead(previous => previous.day === day
      ? { ...previous, status: previous.rows.length ? previous.status : 'loading' }
      : { day, status: 'loading', rows: [] });
    readSidebarTasks(model.client, model.spaceId, { type: 'day', day },
      { now: new Date().toISOString(), timeZone }, () => current, { includeCompleted: true })
      .then(rows => {
        if (current) setRead({ day, status: 'ready', rows: rows ?? [] });
      })
      .catch(error => {
        if (current) setRead(previous => ({ day, status: 'error',
          rows: previous.day === day ? previous.rows : [], error: error.message }));
      });
    return () => { current = false; };
  }, [model.client, model.spaceId, day, timeZone, revision]);

  const run = async (task, change) => {
    setActionError(null);
    setBusy(previous => new Set(previous).add(task.pageId));
    try {
      await change();
      refresh();
    } catch (error) {
      setActionError({ message: error.message || 'Could not update the task.',
        retry: error.retryChange ? () => run(task, error.retryChange)
          : error.uncertain ? () => run(task, change) : undefined });
      refresh();
    } finally {
      setBusy(previous => {
        const next = new Set(previous);
        next.delete(task.pageId);
        return next;
      });
    }
  };

  const rows = [...read.rows].sort((a, b) => {
    const at = a.task.due?.type === 'time' ? a.task.due.at : '';
    const bt = b.task.due?.type === 'time' ? b.task.due.at : '';
    return at.localeCompare(bt) || (a.title || '').localeCompare(b.title || '');
  });

  return <div className="collection-body" data-task-day={day}>
    {actionError && <>
      <InlineMessage>{actionError.message}</InlineMessage>
      {actionError.retry && <Entry onClick={actionError.retry}>Retry task change</Entry>}
    </>}
    {read.status === 'error' && <InlineMessage>{read.error}</InlineMessage>}
    {rows.length === 0 && read.status !== 'error' && <EmptyEntry>{read.status === 'loading' ? 'Loading tasks…' : 'No tasks due on this day'}</EmptyEntry>}
    {rows.map(task => <SidebarTaskEntry key={task.pageId} task={task} now={now}
      isChecked={task.task.completed} showDueDate={false} isBusy={busy.has(task.pageId)}
      disabled={!model.canNavigate}
      onOpen={row => run(row, () => model.openSidebarTask(row))}
      onComplete={row => run(row, () => model.changeSidebarTask(row, { completed: !row.task.completed }))} />)}
  </div>;
}
