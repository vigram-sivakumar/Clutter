import { useCallback, useEffect, useState } from 'react';

/** Read transport only: Core owns membership, date facts and accepted task values. */
export async function readSidebarTasks(client, spaceId, filter, context, isCurrent = () => true, { includeCompleted = false } = {}) {
  const rows = [];
  let afterId;
  do {
    const reply = await client.execute({ apiVersion: 1, method: 'task.list', spaceId,
      filter, ...(!includeCompleted ? { completed: false } : {}), limit: 100, ...context, ...(afterId ? { afterId } : {}) });
    if (!isCurrent()) return undefined;
    if (!reply.ok) throw Error('Could not load tasks.');
    rows.push(...reply.value.tasks);
    context = reply.value.context;
    afterId = reply.value.next;
  } while (afterId);
  return rows;
}

/** Transient read projections; accepted hints/index changes and the shared clock invalidate them. */
export function useSidebarTasks({ workspace, pages, pageMetadata, now, timeZone }) {
  const { client, spaceId } = workspace;
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const [state, setState] = useState({});
  useEffect(() => client.subscribe(refresh), [client, refresh]);
  useEffect(() => {
    let current = true;
    const context = { now: new Date(now).toISOString(), timeZone };
    for (const [section, filter] of [['focus', { type: 'focus' }], ['notes', { type: 'all' }]]) {
      const key = spaceId;
      // Revalidation is not an initial load. Keep an accepted empty state (and
      // accepted rows) visible until the replacement read actually settles.
      setState(previous => ({ ...previous, [section]: previous[section]?.key === key && previous[section].status === 'ready'
        ? previous[section] : { key, status: 'loading', rows: [] } }));
      readSidebarTasks(client, spaceId, filter, context, () => current, { includeCompleted: section === 'notes' }).then(rows => {
        if (current) setState(previous => ({ ...previous, [section]: { key, status: 'ready', rows } }));
      }).catch(error => {
        if (current) setState(previous => ({ ...previous, [section]: { key, status: 'error', rows: [], error: error.message } }));
      });
    }
    return () => { current = false; };
  }, [client, spaceId, pages, pageMetadata, now, timeZone, revision]);
  const pending = { status: 'loading', rows: [] };
  return { notes: state.notes?.key === spaceId ? state.notes : pending,
    focus: state.focus?.key === spaceId ? state.focus : pending, refresh };
}
