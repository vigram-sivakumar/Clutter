import React, { useCallback, useEffect, useState } from 'react';
import { EmptyEntry } from '../../components/entry/EmptyEntry.jsx';
import { Entry } from '../../components/entry/Entry.jsx';
import { InlineMessage } from '../../components/inline-message/InlineMessage.jsx';
import { SidebarTaskEntry } from '../sidebar/SidebarTaskEntry.jsx';
import { readSidebarTasks } from '../sidebar/tasks/useSidebarTasks.mjs';
import { formatDailyTitle } from '../../components/calendar/dates/dateDisplay.mjs';

/** Today is a flat date projection. Core owns membership, task state and template exclusion. */
export function TaskDayView({ model, day, now, pages = [], pageMetadata = [] }) {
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

  const pageById = new Map(pages.map(page => [page.pageId, page]));
  const metadataById = new Map(pageMetadata.map(item => [item.pageId, item]));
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
    {rows.map(task => {
      const noteId = task.task.noteId;
      const page = noteId ? pageById.get(noteId) : undefined;
      const metadata = noteId ? metadataById.get(noteId) : undefined;
      const note = noteId ? {
        id: noteId,
        title: metadata?.role === 'daily-note' && metadata.day
          ? formatDailyTitle(metadata.day, now)
          : page?.title || 'New note',
        role: metadata?.role,
        day: metadata?.day,
        icon: metadata?.icon,
      } : undefined;
      return <SidebarTaskEntry key={task.pageId} task={task} now={now}
        isChecked={task.task.completed} showDueDate={true} note={note}
        isBusy={busy.has(task.pageId)} disabled={!model.canNavigate}
        onOpen={row => run(row, () => model.openSidebarTask(row))}
        onComplete={row => run(row, () => model.changeSidebarTask(row, { completed: !row.task.completed }))}
        onOpenNote={note && (() => run(task, () => model.open(note.id)))} />;
    })}
  </div>;
}
