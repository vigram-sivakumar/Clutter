/** A capture request, not a source of note data. The service supplies and
 * validates the complete rendering fingerprint before capture and publication.
 */
export interface SnapshotRequest {
  readonly pageId: string;
  readonly fingerprint: string;
}

export interface SnapshotImage {
  readonly png: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export const SNAPSHOT_EDIT_IDLE_MS = 2_000;
export const SNAPSHOT_QUEUE_LIMIT = 128;

export type SnapshotPriority = 'visible' | 'edited' | 'background';

const priority: Record<SnapshotPriority, number> = {
  visible: 0,
  edited: 1,
  background: 2,
};

interface Pending {
  readonly request: SnapshotRequest;
  readonly priority: SnapshotPriority;
  readonly readyAt: number;
}

interface Active {
  readonly request: SnapshotRequest;
  readonly controller: AbortController;
}

interface SnapshotSchedulerOptions {
  /** Includes effective body, dependencies, appearance and current Space. */
  isCurrent: (request: SnapshotRequest) => boolean;
  /** Must settle only after the renderer is reusable, including on abort. */
  capture: (request: SnapshotRequest, signal: AbortSignal) => Promise<SnapshotImage>;
  onReady: (request: SnapshotRequest, image: SnapshotImage) => void;
  onError: (request: SnapshotRequest, error: unknown) => void;
  /** Lets the producer refill a bounded queue, without polling or retry loops. */
  onCapacity?: () => void;
  /** Every admitted job settles, including a superseded proof. */
  onSettled?: (request: SnapshotRequest) => void;
}

/**
 * Space-local snapshot scheduling. One in-flight capture, one pending request
 * per page, one wake timer. This owns work, not source, cache or UI state.
 * A new source invalidates old work immediately; abort is cooperative and
 * does not release the serial slot until capture has actually settled.
 */
export class SnapshotScheduler {
  private readonly pending = new Map<string, Pending>();
  private active: Active | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(private readonly options: SnapshotSchedulerOptions) {}

  /** False means not admitted: the producer must retry current demand on capacity.
   * Repeated requests for the same fingerprint never extend the idle deadline.
   */
  enqueue(request: SnapshotRequest, urgency: SnapshotPriority): boolean {
    if (this.closed || !this.options.isCurrent(request)) return false;

    const active = this.active;
    if (active?.request.pageId === request.pageId) {
      if (active.request.fingerprint === request.fingerprint && !active.controller.signal.aborted) {
        return true;
      }
      active.controller.abort();
    }

    const previous = this.pending.get(request.pageId);
    const readyAt = Date.now() + (urgency === 'edited' ? SNAPSHOT_EDIT_IDLE_MS : 0);
    if (previous?.request.fingerprint === request.fingerprint) {
      this.pending.set(request.pageId, {
        request,
        priority: priority[urgency] < priority[previous.priority] ? urgency : previous.priority,
        readyAt: Math.min(previous.readyAt, readyAt),
      });
    } else {
      if (!previous && this.pending.size >= SNAPSHOT_QUEUE_LIMIT) return false;
      this.pending.set(request.pageId, { request, priority: urgency, readyAt });
    }
    this.arm();
    return true;
  }

  /** Source deletion/change or dependency invalidation before fingerprint work completes. */
  invalidate(pageId: string): void {
    const removed = this.pending.delete(pageId);
    if (this.active?.request.pageId === pageId) this.active.controller.abort();
    this.arm();
    if (removed && !this.closed) this.options.onCapacity?.();
  }

  /** Space closure: no further admission or publication. */
  dispose(): void {
    this.closed = true;
    this.clearTimer();
    this.pending.clear();
    this.active?.controller.abort();
  }

  private clearTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private arm(): void {
    this.clearTimer();
    if (this.closed || this.active || this.pending.size === 0) return;
    let earliest = Infinity;
    for (const job of this.pending.values()) earliest = Math.min(earliest, job.readyAt);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.runNext();
    }, Math.max(0, earliest - Date.now()));
  }

  private async runNext(): Promise<void> {
    if (this.closed || this.active) return;
    const now = Date.now();
    let next: Pending | undefined;
    for (const job of this.pending.values()) {
      if (job.readyAt <= now && (!next || priority[job.priority] < priority[next.priority])) next = job;
    }
    if (!next) {
      this.arm();
      return;
    }
    const { request } = next;
    this.pending.delete(request.pageId);
    const active: Active = { request, controller: new AbortController() };
    this.active = active;
    const current = () =>
      !this.closed && !active.controller.signal.aborted && this.options.isCurrent(request);
    try {
      // Reserve the slot before notifying the producer; it can synchronously enqueue.
      this.options.onCapacity?.();
      if (!current()) return;
      let image: SnapshotImage;
      try {
        image = await this.options.capture(request, active.controller.signal);
      } catch (error) {
        if (current()) this.options.onError(request, error);
        return;
      }
      if (current()) this.options.onReady(request, image);
    } finally {
      this.active = undefined;
      if (!this.closed) this.options.onSettled?.(request);
      this.arm();
    }
  }
}
