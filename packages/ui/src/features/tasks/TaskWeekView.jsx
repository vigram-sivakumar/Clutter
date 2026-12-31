import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyEntry } from '../../components/entry/EmptyEntry.jsx';
import { Entry } from '../../components/entry/Entry.jsx';
import { InlineMessage } from '../../components/inline-message/InlineMessage.jsx';
import { formatDateDisplay, formatDailyTitle } from '../../components/calendar/dates/dateDisplay.mjs';
import { addDays } from '../../components/calendar/dates/math';
import { DEFAULT_WEEK_START, weekdayNames } from '../../components/calendar/dates/weekStart';
import { SidebarTaskEntry } from '../sidebar/SidebarTaskEntry.jsx';
import { readSidebarTasks } from '../sidebar/tasks/useSidebarTasks.mjs';

/** Seven Core day projections in the pane's selected week. Core owns membership and task state. */
export function TaskWeekView({ model, week, today, now, pages = [], pageMetadata = [] }) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(week, index)),
    [week]
  );
  const weekdayLabels = useMemo(() => weekdayNames(DEFAULT_WEEK_START), []);
  const [revision, setRevision] = useState(0);
  const [read, setRead] = useState({ week, status: 'loading', columns: [] });
  const [busy, setBusy] = useState(() => new Set());
  const [actionError, setActionError] = useState(null);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => model.client.subscribe(refresh), [model.client, refresh]);
  useEffect(() => {
    let current = true;
    setRead(previous => previous.week === week
      ? { ...previous, status: previous.columns.length ? previous.status : 'loading' }
      : { week, status: 'loading', columns: [] });
    const context = { now: new Date().toISOString(), timeZone };
    Promise.all(weekDays.map(day => readSidebarTasks(
      model.client,
      model.spaceId,
      { type: 'day', day },
      { ...context },
      () => current,
      { includeCompleted: true }
    )))
      .then(columns => {
        if (current) setRead({
          week,
          status: 'ready',
          columns: weekDays.map((day, index) => ({ day, rows: columns[index] ?? [] })),
        });
      })
      .catch(error => {
        if (current) setRead(previous => ({
          week,
          status: 'error',
          columns: previous.week === week ? previous.columns : [],
          error: error.message,
        }));
      });
    return () => { current = false; };
  }, [model.client, model.spaceId, week, weekDays, timeZone, revision]);

  const run = async (task, change) => {
    setActionError(null);
    setBusy(previous => new Set(previous).add(task.pageId));
    try {
      await change();
      refresh();
    } catch (error) {
      setActionError({
        message: error.message || 'Could not update the task.',
        retry: error.retryChange ? () => run(task, error.retryChange)
          : error.uncertain ? () => run(task, change) : undefined,
      });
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
  const columnsByDay = new Map(read.week === week
    ? read.columns.map(column => [column.day, column.rows])
    : []);

  return (
    <div className="collection-body task-week-view" data-task-week={week}>
      {actionError && <>
        <InlineMessage>{actionError.message}</InlineMessage>
        {actionError.retry && <Entry onClick={actionError.retry}>Retry task change</Entry>}
      </>}
      {read.status === 'error' && <InlineMessage>{read.error}</InlineMessage>}
      <div className="task-week-scroll" aria-label="Tasks by day">
        <div className="task-week-grid">
          {weekDays.map((day, index) => {
            const rows = [...(columnsByDay.get(day) ?? [])].sort((a, b) => {
              const at = a.task.due?.type === 'time' ? a.task.due.at : '';
              const bt = b.task.due?.type === 'time' ? b.task.due.at : '';
              return at.localeCompare(bt) || (a.title || '').localeCompare(b.title || '');
            });
            const dateLabel = formatDateDisplay(day, now);
            return (
              <section className="task-week-column" key={day}
                aria-label={`${weekdayLabels[index]}, ${dateLabel}`}
                data-current-day={day === today ? 'true' : undefined}>
                <header className="task-week-column__heading">
                  <span className="task-week-column__weekday">{weekdayLabels[index]}</span>
                  <span className="task-week-column__date">{dateLabel}</span>
                </header>
                <div className="task-week-column__tasks">
                  {rows.length === 0 && (
                    <EmptyEntry>
                      {read.status === 'loading' ? 'Loading tasks…' : 'No tasks'}
                    </EmptyEntry>
                  )}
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
                    return (
                      <SidebarTaskEntry key={task.pageId} task={task} now={now}
                        isChecked={task.task.completed} showDueDate note={note}
                        isBusy={busy.has(task.pageId)} disabled={!model.canNavigate}
                        onOpen={row => run(row, () => model.openSidebarTask(row))}
                        onComplete={row => run(row, () => model.changeSidebarTask(row, { completed: !row.task.completed }))}
                        onOpenNote={note && (() => run(task, () => model.open(note.id)))} />
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
