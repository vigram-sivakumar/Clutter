import { useCallback, useEffect, useState } from 'react';

/** Read transport only: Core owns membership, date facts and accepted task values. */
export async function readSidebarTasks(client, spaceId, filter, context, isCurrent = () => true) {
  const rows = [];
  let afterId;
  do {
    const reply = await client.execute({ apiVersion: 1, method: 'task.list', spaceId,
      filter, completed: false, limit: 100, ...context, ...(afterId ? { afterId } : {}) });
    if (!isCurrent()) return undefined;
    if (!reply.ok) throw Error('Could not load tasks.');
    rows.push(...reply.value.tasks);
    context = reply.value.context;
    afterId = reply.value.next;
  } while (afterId);
  return rows;
}

/** Transient read projections; accepted hints/index changes and the shared clock invalidate them. */
export function useSidebarTasks({ workspace, noteId, pages, pageMetadata, now, timeZone }) {
  const { client, spaceId } = workspace;
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const [state, setState] = useState({});
  useEffect(() => client.subscribe(refresh), [client, refresh]);
  useEffect(() => {
    let current = true;
    const context = { now: new Date(now).toISOString(), timeZone };
    for (const [section, filter] of [['focus', { type: 'focus' }], ...(noteId ? [['note', { type: 'note', noteId }]] : [])]) {
      const key = section === 'note' ? noteId : spaceId;
      setState(previous => ({ ...previous, [section]: { key, status: 'loading', rows: previous[section]?.key === key ? previous[section].rows : [] } }));
      readSidebarTasks(client, spaceId, filter, context, () => current).then(rows => {
        if (current) setState(previous => ({ ...previous, [section]: { key, status: 'ready', rows } }));
      }).catch(error => {
        if (current) setState(previous => ({ ...previous, [section]: { key, status: 'error', rows: [], error: error.message } }));
      });
    }
    return () => { current = false; };
  }, [client, spaceId, noteId, pages, pageMetadata, now, timeZone, revision]);
  const pending = { status: 'loading', rows: [] };
  return { note: state.note?.key === noteId ? state.note : pending,
    focus: state.focus?.key === spaceId ? state.focus : pending, refresh };
}
