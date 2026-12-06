/** Frame delivery for the isolated, native-polled snapshot document only.
 * Hidden WebKit may never dispatch real animation frames. Preserve the
 * callback/cancellation contract without introducing another timer or
 * changing the visible editor's scheduling or PDF rendering intent. */
export function installSnapshotFrameClock(target: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'>) {
  const originalRequest = target.requestAnimationFrame;
  const originalCancel = target.cancelAnimationFrame;
  const pending = new Map<number, FrameRequestCallback>();
  let sequence = 0;
  let disposed = false;
  const request = (callback: FrameRequestCallback): number => {
    if (disposed) throw new Error('Snapshot frame clock disposed');
    const id = ++sequence;
    pending.set(id, callback);
    return id;
  };
  const cancel = (id: number): void => { pending.delete(id); };
  target.requestAnimationFrame = request;
  target.cancelAnimationFrame = cancel;
  return {
    advance(timestamp: number): void {
      if (disposed) return;
      // A callback that requests another frame must not run it in this
      // batch. Do not drain unbounded work within a single native poll.
      const ids = [...pending.keys()].slice(0, 256);
      for (const id of ids) {
        const callback = pending.get(id);
        if (!callback) continue;
        pending.delete(id);
        callback(timestamp);
      }
    },
    clear(): void { pending.clear(); },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      pending.clear();
      target.requestAnimationFrame = originalRequest;
      target.cancelAnimationFrame = originalCancel;
    },
  };
}
