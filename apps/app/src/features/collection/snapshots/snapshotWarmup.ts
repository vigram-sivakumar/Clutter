import type { SnapshotService } from './SnapshotService';

/** Incremental low-priority demand; await one page at a time, no queue flood
 * or periodic polling. All other demand uses the same scheduler. */
export function startSnapshotWarmup(
  service: Pick<SnapshotService, 'request' | 'getState' | 'subscribe'>,
  ids: Iterator<string>,
): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: string | undefined;
  let admitted = false;

  function schedule(): void {
    if (stopped || timer !== undefined) return;
    timer = setTimeout(pump, 25);
  }

  function pump(): void {
    timer = undefined;
    if (stopped) return;
    for (let scanned = 0; scanned < 16; scanned++) {
      if (current === undefined) {
        const next = ids.next();
        if (next.done) { stop(); return; }
        current = next.value;
        admitted = false;
      }
      if (service.getState(current).status === 'pending') {
        if (!admitted) admitted = service.request(current, 'background');
        if (service.getState(current).status === 'pending') return;
      }
      current = undefined;
    }
    schedule();
  }

  const unsubscribe = service.subscribe(schedule);
  function stop(): void {
    if (stopped) return;
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    unsubscribe();
    ids.return?.();
  }
  schedule();
  return stop;
}
