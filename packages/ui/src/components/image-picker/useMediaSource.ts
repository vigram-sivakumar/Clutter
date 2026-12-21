import { useMemo, useState, useSyncExternalStore } from 'react';
import { mediaResources } from './mediaResources.mjs';

const absent = Object.freeze({ status: 'absent', src: undefined });
const empty = { getSnapshot: () => absent, subscribe: () => () => {} };

export function useMediaSource(scope: object | undefined, ownerId: string | null | undefined,
  reference: string | undefined, load: () => Promise<Blob | undefined>, contentId?: string,
  retainWhileAuthorising = false) {
  const source = useMemo(() => scope && ownerId && reference
    ? mediaResources.reference(scope, [ownerId, reference], load, contentId) : empty,
  [scope, ownerId, reference, load, contentId]);
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const [previous, setPrevious] = useState<{ source: typeof source; scope: object; contentId: string }>();
  if (retainWhileAuthorising && snapshot.status === 'loaded' && source !== previous?.source && scope && contentId)
    setPrevious({ source, scope, contentId });
  // Preserve an already authorised, visible identity during a same-content
  // transition only. Its lease stays mounted until the new scoped read settles.
  // Failure, different content and a different reader never retain old pixels.
  const retained = retainWhileAuthorising && snapshot.status === 'loading' &&
    previous?.scope === scope && previous?.contentId === contentId ? previous.source : empty;
  const prior = useSyncExternalStore(retained.subscribe, retained.getSnapshot);
  return prior.src ? { ...snapshot, src: prior.src } : snapshot;
}
