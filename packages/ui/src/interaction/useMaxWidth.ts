import { useMemo, useSyncExternalStore } from 'react';

export function useMaxWidth(view: Window | null, width: number): boolean {
  const query = useMemo(() => view?.matchMedia?.(`(max-width: ${width}px)`), [view, width]);
  const subscribe = useMemo(() => (notify: () => void) => {
    query?.addEventListener('change', notify);
    return () => query?.removeEventListener('change', notify);
  }, [query]);
  return useSyncExternalStore(subscribe, () => query?.matches ?? false);
}
